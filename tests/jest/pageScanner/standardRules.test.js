/**
 * The plugin runs a number of axe-core's own rules and checks by id. These tests fail when an
 * axe-core update removes one of them, or changes what the plugin's users are told.
 */
import axe from 'axe-core';
import { rulesArray, checksArray, standardRuleIdsArray } from '../../../src/pageScanner/config/rules';

describe( 'standard axe-core rules', () => {
	test.each( standardRuleIdsArray )( 'axe-core still has the %s rule', ( ruleId ) => {
		expect( axe.getRules().map( ( rule ) => rule.ruleId ) ).toContain( ruleId );
	} );

	test( 'every rule and check the plugin configures is accepted', () => {
		expect( () => axe.configure( { rules: rulesArray, checks: checksArray } ) ).not.toThrow();
		axe.reset();
	} );
} );

describe( 'meta-viewport', () => {
	afterEach( () => {
		document.head.innerHTML = '';
	} );

	const getViolations = async ( content ) => {
		document.head.innerHTML = `<meta name="viewport" content="${ content }">`;
		const results = await axe.run( document, { runOnly: [ 'meta-viewport' ] } );
		return results.violations;
	};

	test.each( [
		'width=device-width, user-scalable=no',
		'width=device-width, user-scalable=0',
		'width=device-width, maximum-scale=1',
		// Unknown words count as a value that stops zooming.
		'width=device-width, user-scalable=foo',
		'width=device-width, maximum-scale=no',
		'width=device-width, maximum-scale=foo',
	] )( 'flags "%s"', async ( content ) => {
		expect( await getViolations( content ) ).toHaveLength( 1 );
	} );

	test.each( [
		'width=device-width, initial-scale=1',
		'width=device-width, user-scalable=yes',
		'width=device-width, user-scalable=1',
		'width=device-width, maximum-scale=5',
		'width=device-width, maximum-scale=-1',
		'width=device-width, maximum-scale=',
	] )( 'passes "%s"', async ( content ) => {
		expect( await getViolations( content ) ).toHaveLength( 0 );
	} );
} );
