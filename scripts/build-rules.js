/* global __dirname, module */
/**
 * Builds the files that the plugin loads from the rule files in src/rules/.
 *
 * - includes/classes/Rules/rules.php: the user-facing data of every rule. It is PHP with
 *   literal strings because WordPress.org finds no strings to translate in JSON files.
 * - src/pageScanner/config/axe-rules.json: the axe-core rules that the rule files name in
 *   `combines`, with the impact that matches the severity.
 *
 * Both are committed. Run `npm run build:rules` after changing a rule file or updating axe-core.
 * See "Rules" in AGENTS.md for the format of a rule file.
 */
const fs = require( 'fs' );
const path = require( 'path' );

const ROOT = path.join( __dirname, '..' );
const RULES_DIR = path.join( ROOT, 'src/rules' );
const PHP_FILE = path.join( ROOT, 'includes/classes/Rules/rules.php' );
const AXE_RULES_FILE = path.join( ROOT, 'src/pageScanner/config/axe-rules.json' );

// The axe impact for each severity, which is a number from 1 (Critical) to 4 (Low).
const IMPACTS = [ null, 'critical', 'serious', 'moderate', 'minor' ];

const REQUIRED = [ 'title', 'rule_type', 'severity', 'wcag', 'summary', 'summary_plural', 'how_to_fix', 'info_url', 'affected_disabilities' ];
const OPTIONAL = [ 'why_it_matters', 'references', 'combines', 'fixes', 'viewable' ];

/**
 * Read the rule files.
 *
 * @param {string} folder The folder with the rule files.
 * @return {Array} The rules, sorted by slug. The slug is the name of the file.
 */
function readRules( folder = RULES_DIR ) {
	return fs.readdirSync( folder )
		.filter( ( file ) => file.endsWith( '.json' ) )
		.sort()
		.map( ( file ) => ( {
			slug: path.basename( file, '.json' ),
			...JSON.parse( fs.readFileSync( path.join( folder, file ), 'utf8' ) ),
		} ) );
}

/**
 * Get axe-core's own rules by ID, with their default impact.
 *
 * @return {Map} The rules of axe-core.
 */
function getAxeRules() {
	const axe = require( 'axe-core' );
	axe.reset();
	const impacts = new Map( axe._audit.rules.map( ( { id, impact } ) => [ id, impact ] ) );
	return new Map( axe.getRules().map( ( rule ) => [ rule.ruleId, { ...rule, impact: impacts.get( rule.ruleId ) } ] ) );
}

/**
 * Get what axe-core knows about one of its rules, in our format.
 *
 * @param {Object} axeRule The rule of axe-core.
 * @return {Object} The values to use where the rule file has none.
 */
function getDefaults( axeRule ) {
	const { help, description, helpUrl, tags, impact } = axeRule;
	const url = helpUrl.split( '?' )[ 0 ];
	const criterion = tags.map( ( tag ) => /^wcag(\d)(\d)(\d+)$/.exec( tag ) ).find( Boolean );
	const summary = `${ description.replace( /\.$/, '' ) }.`;
	const severity = IMPACTS.indexOf( impact );
	return {
		title: help,
		rule_type: 'error',
		...( severity > 0 && { severity } ),
		...( criterion && { wcag: criterion.slice( 1 ).join( '.' ) } ),
		summary,
		summary_plural: summary,
		info_url: url,
		references: [ { text: `Deque University: ${ help }`, url } ],
	};
}

/**
 * Fill in the defaults of a rule and stop if something is missing or unknown.
 *
 * @param {Object} rule     The rule as in its file.
 * @param {Map}    axeRules The rules of axe-core.
 * @return {Object} The complete rule.
 */
function completeRule( rule, axeRules ) {
	const axeId = ( rule.combines || [] ).find( ( id ) => axeRules.has( id ) );
	const complete = {
		why_it_matters: '',
		references: [],
		...( axeId && getDefaults( axeRules.get( axeId ) ) ),
		...rule,
	};

	const missing = REQUIRED.filter( ( key ) => ! complete[ key ] || 0 === complete[ key ].length );
	if ( missing.length ) {
		throw new Error( `${ rule.slug }: add ${ missing.join( ', ' ) }` );
	}
	const unknown = Object.keys( rule ).filter( ( key ) => ! [ 'slug', ...REQUIRED, ...OPTIONAL ].includes( key ) );
	if ( unknown.length ) {
		throw new Error( `${ rule.slug }: unknown ${ unknown.join( ', ' ) }` );
	}
	if ( ! IMPACTS[ complete.severity ] ) {
		throw new Error( `${ rule.slug }: severity must be a number from 1 to 4` );
	}
	if ( ! [ 'error', 'warning' ].includes( complete.rule_type ) ) {
		throw new Error( `${ rule.slug }: rule_type must be error or warning` );
	}
	if ( ! /^\d+(\.\d+)+$/.test( complete.wcag ) ) {
		throw new Error( `${ rule.slug }: wcag must be a string such as "1.1.1"` );
	}
	return complete;
}

const quote = ( text ) => `'${ text.replace( /\\/g, '\\\\' ).replace( /'/g, "\\'" ) }'`;
const code = ( text ) => `<code>${ text.replace( /&/g, '&amp;' ).replace( /</g, '&lt;' ).replace( />/g, '&gt;' ) }</code>`;

/**
 * Turn a text into a PHP expression that translates it.
 *
 * What is between backticks or braces becomes a placeholder, so that translators can't change it:
 * `lang` for code and {300} for anything else. They are numbered in the order of the text, unless they
 * have a number, as in {2:`lang`}. That keeps a string as it was when translations of it exist.
 *
 * @param {string} text   The text.
 * @param {string} indent The indentation of the line.
 * @return {string} The PHP code.
 */
function translate( text, indent ) {
	const values = [];
	let numbered = false;
	const parts = text.split( /(\{\d+:`[^`]+`\}|\{[^{}`]+\}|`[^`]+`)/ ).map( ( part, index ) => {
		if ( index % 2 === 0 ) {
			return part;
		}
		const explicit = /^\{(\d+):`(.+)`\}$/.exec( part );
		if ( explicit ) {
			numbered = true;
			values[ explicit[ 1 ] - 1 ] = code( explicit[ 2 ] );
			return Number( explicit[ 1 ] );
		}
		const value = part.startsWith( '`' ) ? code( part.slice( 1, -1 ) ) : part.slice( 1, -1 );
		if ( ! values.includes( value ) ) {
			values.push( value );
		}
		return values.indexOf( value ) + 1;
	} );

	if ( text.includes( '%' ) && values.length ) {
		throw new Error( `A text with placeholders can't have a percent sign: ${ text }` );
	}
	if ( ! values.length ) {
		return `esc_html__( ${ quote( text ) }, 'accessibility-checker' )`;
	}

	const placeholder = ( number ) => ( 1 === values.length && ! numbered ? '%s' : `%${ number }$s` );
	const string = parts.map( ( part ) => ( 'number' === typeof part ? placeholder( part ) : part ) ).join( '' );
	return [
		'sprintf(',
		`${ indent }\t// translators: ${ values.map( ( value, index ) => `${ placeholder( index + 1 ) } is ${ value }` ).join( ', ' ) }.`,
		`${ indent }\tesc_html__( ${ quote( string ) }, 'accessibility-checker' ),`,
		values.map( ( value ) => `${ indent }\t${ quote( value ) }` ).join( ',\n' ),
		`${ indent })`,
	].join( '\n' );
}

/**
 * Turn a complete rule into a PHP array.
 *
 * @param {Object} rule The rule.
 * @return {string} The PHP code.
 */
function toPhp( rule ) {
	const indent = '\t\t';
	const text = ( value ) => ( value ? translate( value, indent ) : "''" );
	const list = ( values ) => `[ ${ values.map( quote ).join( ', ' ) } ]`;
	const references = rule.references.map( ( reference ) => [
		'\t\t\t[',
		`\t\t\t\t'text' => ${ translate( reference.text, '\t\t\t\t' ) },`,
		`\t\t\t\t'url'  => ${ quote( reference.url ) },`,
		'\t\t\t],\n',
	].join( '\n' ) );

	const fields = {
		title: text( rule.title ),
		info_url: quote( rule.info_url ),
		slug: quote( rule.slug ),
		rule_type: quote( rule.rule_type ),
		summary: text( rule.summary ),
		summary_plural: text( rule.summary_plural ),
		why_it_matters: text( rule.why_it_matters ),
		how_to_fix: text( rule.how_to_fix ),
		references: references.length ? `[\n${ references.join( '' ) }\t\t]` : '[]',
		ruleset: "'js'",
		wcag: quote( rule.wcag ),
		severity: rule.severity,
		affected_disabilities: list( rule.affected_disabilities ),
		...( rule.combines && { combines: list( rule.combines ) } ),
		...( rule.fixes && { fixes: list( rule.fixes ) } ),
		...( undefined !== rule.viewable && { viewable: rule.viewable } ),
	};
	const width = Math.max( ...Object.keys( fields ).map( ( key ) => key.length ) );
	const lines = Object.entries( fields )
		.map( ( [ key, value ] ) => `${ indent }${ `'${ key }'`.padEnd( width + 2 ) } => ${ value },\n` );
	return `\t[\n${ lines.join( '' ) }\t],\n`;
}

/**
 * Build the contents of the generated files.
 *
 * @param {Array} rules    The rules as in their files.
 * @param {Map}   axeRules The rules of axe-core.
 * @return {{php: string, axeRules: string}} The contents.
 */
function buildRules( rules = readRules(), axeRules = getAxeRules() ) {
	const complete = rules.map( ( rule ) => completeRule( rule, axeRules ) );
	const used = complete.flatMap( ( { combines = [], severity } ) => combines
		.filter( ( id ) => axeRules.has( id ) )
		.map( ( id ) => ( { id, impact: IMPACTS[ severity ] } ) ) );

	const header = [
		'<?php',
		'/**',
		' * The data of all rules.',
		' *',
		' * Generated from src/rules/ by `npm run build:rules`. Do not edit.',
		' *',
		' * @package EqualizeDigital\\AccessibilityChecker',
		' */',
		'',
		'return [',
		'',
	].join( '\n' );
	return {
		php: `${ header }${ complete.map( toPhp ).join( '' ) }];\n`,
		axeRules: `${ JSON.stringify( used, null, '\t' ) }\n`,
	};
}

module.exports = { AXE_RULES_FILE, IMPACTS, PHP_FILE, buildRules, getAxeRules, readRules };

if ( require.main === module ) {
	const files = buildRules();
	fs.writeFileSync( PHP_FILE, files.php );
	fs.writeFileSync( AXE_RULES_FILE, files.axeRules );
}
