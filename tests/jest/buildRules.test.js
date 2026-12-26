import fs from 'fs';
import { AXE_RULES_FILE, IMPACTS, PHP_FILE, buildRules, getAxeRules, readRules } from '../../scripts/build-rules';
import { rulesArray, customRuleIdsArray, standardRuleIdsArray } from '../../src/pageScanner/config/rules';

const minimalAxeRule = {
	slug: 'meta_refresh',
	combines: [ 'meta-refresh' ],
	how_to_fix: 'Remove the `<meta http-equiv="refresh">` tag.',
	affected_disabilities: [ 'blind', 'cognitive' ],
};
const customRule = {
	...minimalAxeRule,
	slug: 'example',
	combines: undefined,
	title: 'Example',
	rule_type: 'warning',
	severity: 3,
	wcag: '1.1.1',
	summary: 'An example.',
	summary_plural: 'Examples.',
	info_url: 'https://example.com/',
};
const build = ( rule ) => buildRules( [ rule ] );

describe( 'rule files', () => {
	const rules = readRules();
	const ruleOf = ( id ) => rules.find( ( { slug, combines = [ slug ] } ) => combines.includes( id ) );

	test( 'the generated files are up to date (npm run build:rules)', () => {
		const files = buildRules();
		expect( fs.readFileSync( PHP_FILE, 'utf8' ) ).toBe( files.php );
		expect( fs.readFileSync( AXE_RULES_FILE, 'utf8' ) ).toBe( files.axeRules );
	} );

	test.each( [ ...customRuleIdsArray, ...standardRuleIdsArray ] )( '%s has a rule file with a severity that matches its impact', ( id ) => {
		const rule = ruleOf( id );
		expect( rule ).toBeDefined();
		expect( rulesArray.find( ( scannerRule ) => scannerRule.id === id ).impact ).toBe( IMPACTS[ rule.severity ] );
	} );

	test.each( rules.map( ( rule ) => [ rule.slug, rule ] ) )( '%s is run by the scanner', ( slug, { combines = [ slug ] } ) => {
		combines.forEach( ( id ) => expect( [ ...customRuleIdsArray, ...standardRuleIdsArray ] ).toContain( id ) );
	} );

	test( 'every axe-core rule is run once', () => {
		const ids = [ ...customRuleIdsArray, ...standardRuleIdsArray ];
		expect( new Set( ids ).size ).toBe( ids.length );
		expect( standardRuleIdsArray ).not.toContain( 'label' );
	} );
} );

describe( 'buildRules', () => {
	test( 'takes what a rule file leaves out from axe-core', () => {
		const { php, axeRules } = build( minimalAxeRule );
		const { help } = getAxeRules().get( 'meta-refresh' );
		expect( php ).toContain( `esc_html__( '${ help }', 'accessibility-checker' )` );
		expect( php ).toMatch( /'wcag' +=> '2\.2\.1'/ );
		expect( php ).toMatch( /'severity' +=> 1,/ );
		expect( php ).toMatch( /'info_url' +=> 'https:\/\/dequeuniversity\.com\/rules\/axe\/[\d.]+\/meta-refresh'/ );
		expect( JSON.parse( axeRules ) ).toEqual( [ { id: 'meta-refresh', impact: 'critical' } ] );
	} );

	test( 'prefers what the rule file says', () => {
		const { php, axeRules } = build( { ...minimalAxeRule, title: 'Page Reloads', severity: 3 } );
		expect( php ).toContain( "esc_html__( 'Page Reloads', 'accessibility-checker' )" );
		expect( JSON.parse( axeRules ) ).toEqual( [ { id: 'meta-refresh', impact: 'moderate' } ] );
	} );

	test( 'does not list custom rules as rules of axe-core', () => {
		expect( JSON.parse( build( customRule ).axeRules ) ).toEqual( [] );
	} );

	test.each( [
		[ 'Use `lang`.', "'Use %s.'", [ "'<code>lang</code>'" ] ],
		[ 'Use `<b>` or `a&b`, not `<b>`.', "'Use %1$s or %2$s, not %1$s.'", [ "'<code>&lt;b&gt;</code>'", "'<code>a&amp;b</code>'" ] ],
		[ 'At most {300} characters.', "'At most %s characters.'", [ "'300'" ] ],
		[ 'Set {2:`b`} and {1:`a`}.', "'Set %2$s and %1$s.'", [ "'<code>a</code>'", "'<code>b</code>'" ] ],
		[ "Don't use 100% or \\.", "'Don\\'t use 100% or \\\\.'", [] ],
	] )( 'translates %j', ( text, string, values ) => {
		const { php } = build( { ...customRule, how_to_fix: text } );
		expect( php ).toContain( `esc_html__( ${ string }, 'accessibility-checker' )` );
		values.forEach( ( value ) => expect( php ).toContain( value ) );
	} );

	test.each( [
		[ 'a missing text', { how_to_fix: '' }, 'example: add how_to_fix' ],
		[ 'no affected disabilities', { affected_disabilities: [] }, 'example: add affected_disabilities' ],
		[ 'an unknown field', { tittle: 'x' }, 'example: unknown tittle' ],
		[ 'a wrong severity', { severity: 5 }, 'severity must be' ],
		[ 'a wrong type', { rule_type: 'notice' }, 'rule_type must be' ],
		[ 'a wrong criterion', { wcag: 'A' }, 'wcag must be' ],
		[ 'a placeholder next to a percent sign', { summary: '100% of `a`' }, 'percent sign' ],
	] )( 'stops at %s', ( name, change, message ) => {
		expect( () => build( { ...customRule, ...change } ) ).toThrow( message );
	} );
} );
