/**
 * Tests for turning axe selectors back into elements.
 *
 * The scanner saves the element's HTML with each issue, and the server compares that HTML to tell
 * whether a dismissed issue is still about the same element.
 */
import {
	compareElementOrder,
	getElementForSavedSelector,
	getDocumentTreeElement,
	getElementForSelector,
	getViolationMarkup,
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

	test( 'gives the outermost host for an element in shadow DOM, and others unchanged', () => {
		const paragraph = document.querySelector( 'p' );
		inFirst.parentElement.innerHTML = '<nav><x-c></x-c></nav>';
		const nestedHost = getElementForSavedSelector( 'x-a >>> x-c' );
		nestedHost.attachShadow( { mode: 'open' } ).innerHTML = '<i></i>';

		expect( getDocumentTreeElement( nestedHost.shadowRoot.querySelector( 'i' ) ).tagName ).toBe( 'X-A' );
		expect( getDocumentTreeElement( paragraph ) ).toBe( paragraph );
	} );

	test( 'orders elements across shadow roots, with missing ones last', () => {
		const paragraph = document.querySelector( 'p' );
		const sorted = [ null, inSecond, paragraph, inFirst, document.querySelector( 'x-a' ) ].sort( compareElementOrder );

		expect( sorted ).toEqual( [ document.querySelector( 'x-a' ), inFirst, paragraph, inSecond, null ] );
	} );
} );

describe( 'elements that cannot be looked up again', () => {
	beforeEach( () => {
		document.body.innerHTML = '<main><img id="here"></main>';
	} );

	test( 'a selector the browser rejects gives null instead of throwing', () => {
		expect( getElementForSelector( 'div:::nope(' ) ).toBeNull();
		expect( getElementForSelector( [ [ 'main', 'div:::nope(' ] ] ) ).toBeNull();
		expect( getElementForSelector( undefined ) ).toBeNull();
	} );

	test( 'the markup of an element that is there is its own', () => {
		expect( getViolationMarkup( [ '#here' ], '<img>' ) ).toEqual( { html: '<img id="here">', htmlIsFallback: false } );
	} );

	test( 'a removed element falls back to the copy axe took, and says so', () => {
		document.getElementById( 'here' ).remove();

		expect( getViolationMarkup( [ '#here' ], '<img id="here">' ) ).toEqual( { html: '<img id="here">', htmlIsFallback: true } );
		expect( getViolationMarkup( [ '#here' ] ) ).toEqual( { html: '', htmlIsFallback: true } );
	} );
} );
