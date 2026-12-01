/**
 * Tests for turning axe selectors back into elements.
 *
 * The scanner saves the element's HTML with each issue, and the server compares that HTML to tell
 * whether a dismissed issue is still about the same element.
 */
import { getElementForSelector } from '../../../../src/pageScanner/helpers/getElementForSelector';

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
