/**
 * Tests for turning axe selectors back into elements.
 *
 * The scanner saves the element's HTML with each issue, and the server compares that HTML to tell
 * whether a dismissed issue is still about the same element.
 */
import {
	compareElementOrder,
	getElementForSavedSelector,
	getElementForSelector,
	getParentAcrossShadow,
} from '../../../../src/pageScanner/helpers/getElementForSelector';

describe( 'getElementForSelector', () => {
	beforeEach( () => {
		document.body.innerHTML = '<x-card></x-card><i class="two" data-where="light"></i>';
		document.querySelector( 'x-card' ).attachShadow( { mode: 'open' } ).innerHTML =
			'<i class="one"></i><x-inner></x-inner>';
		document.querySelector( 'x-card' ).shadowRoot.querySelector( 'x-inner' )
			.attachShadow( { mode: 'open' } ).innerHTML = '<i class="two" data-where="nested"></i>';
	} );

	test( 'finds an element in the document', () => {
		expect( getElementForSelector( [ '.two' ] ).dataset.where ).toBe( 'light' );
		expect( getElementForSelector( '.two' ).dataset.where ).toBe( 'light' );
	} );

	test( 'finds the element inside shadow DOM, not its host', () => {
		expect( getElementForSelector( [ [ 'x-card', '.one' ] ] ).outerHTML ).toBe( '<i class="one"></i>' );
	} );

	test( 'walks nested shadow roots', () => {
		expect( getElementForSelector( [ [ 'x-card', 'x-inner', '.two' ] ] ).dataset.where ).toBe( 'nested' );
	} );

	test( 'returns null when any step is missing', () => {
		expect( getElementForSelector( [ [ 'x-gone', '.one' ] ] ) ).toBeNull();
		expect( getElementForSelector( [ [ 'x-card', '.gone' ] ] ) ).toBeNull();
		expect( getElementForSelector( [ [ '.two', '.one' ] ] ) ).toBeNull();
		expect( getElementForSelector( [] ) ).toBeNull();
	} );
} );

describe( 'saved selectors, parents and order across shadow DOM', () => {
	let inFirst;
	let inSecond;

	beforeEach( () => {
		document.body.innerHTML = '<main><x-a></x-a></main><p></p><x-b></x-b>';
		document.querySelector( 'x-a' ).attachShadow( { mode: 'open' } ).innerHTML = '<div><i class="x"></i></div>';
		document.querySelector( 'x-b' ).attachShadow( { mode: 'open' } ).innerHTML = '<i class="x"></i>';
		inFirst = getElementForSavedSelector( 'x-a >>> .x' );
		inSecond = getElementForSavedSelector( 'x-b >>> .x' );
	} );

	test( 'resolves a saved shadow path and an ordinary selector', () => {
		expect( inFirst.parentElement.tagName ).toBe( 'DIV' );
		expect( inSecond.getRootNode().host.tagName ).toBe( 'X-B' );
		expect( getElementForSavedSelector( 'main > x-a' ).tagName ).toBe( 'X-A' );
		expect( getElementForSavedSelector( 'x-a >>> .gone' ) ).toBeNull();
	} );

	test( 'walks out of a shadow root to the landmark around its host', () => {
		const tags = [];
		for ( let el = inFirst; el && el !== document.body; el = getParentAcrossShadow( el ) ) {
			tags.push( el.tagName );
		}

		expect( tags ).toEqual( [ 'I', 'DIV', 'X-A', 'MAIN' ] );
	} );

	test( 'orders elements across shadow roots, with missing ones last', () => {
		const paragraph = document.querySelector( 'p' );
		const sorted = [ null, inSecond, paragraph, inFirst, document.querySelector( 'x-a' ) ].sort( compareElementOrder );

		expect( sorted ).toEqual( [ document.querySelector( 'x-a' ), inFirst, paragraph, inSecond, null ] );
	} );
} );
