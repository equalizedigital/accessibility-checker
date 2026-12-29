/**
 * Tests for the accessibility button dialog behavior.
 */

import { initAccessibilityButton } from '../../../src/accessibilityStatement';

/**
 * Build the button and dialog markup used by the tests.
 *
 * @return {HTMLElement} Root element containing the trigger and dialog.
 */
function setupMarkup() {
	const root = document.createElement( 'div' );
	root.innerHTML = `
		<button type="button" data-edac-accessibility-open>Accessibility Information</button>
		<dialog data-edac-accessibility-dialog>
			<button type="button" data-edac-accessibility-close>Close</button>
			<h2>Accessibility</h2>
		</dialog>
	`;
	document.body.appendChild( root );
	return root;
}

/**
 * Add native dialog methods to the test dialog.
 *
 * @param {HTMLDialogElement} dialog Dialog element.
 */
function mockNativeDialog( dialog ) {
	dialog.showModal = jest.fn( () => {
		dialog.setAttribute( 'open', '' );
	} );
	dialog.close = jest.fn( () => {
		dialog.removeAttribute( 'open' );
		dialog.dispatchEvent( new Event( 'close' ) );
	} );
}

describe( 'initAccessibilityButton', () => {
	beforeEach( () => {
		document.body.innerHTML = '';
		document.documentElement.classList.remove( 'edac-accessibility-dialog-open' );
	} );

	it( 'opens the dialog, moves focus inside, and restores focus on close', () => {
		const root = setupMarkup();
		const trigger = root.querySelector( '[data-edac-accessibility-open]' );
		const dialog = root.querySelector( '[data-edac-accessibility-dialog]' );
		const closeButton = root.querySelector( '[data-edac-accessibility-close]' );
		mockNativeDialog( dialog );

		initAccessibilityButton( root );

		trigger.click();

		expect( dialog.showModal ).toHaveBeenCalledTimes( 1 );
		expect( document.documentElement.classList.contains( 'edac-accessibility-dialog-open' ) ).toBe( true );
		expect( document.activeElement ).toBe( closeButton );

		closeButton.click();

		expect( dialog.close ).toHaveBeenCalledTimes( 1 );
		expect( document.documentElement.classList.contains( 'edac-accessibility-dialog-open' ) ).toBe( false );
		expect( document.activeElement ).toBe( trigger );
	} );

	it( 'closes when the dialog backdrop is clicked', () => {
		const root = setupMarkup();
		const trigger = root.querySelector( '[data-edac-accessibility-open]' );
		const dialog = root.querySelector( '[data-edac-accessibility-dialog]' );
		mockNativeDialog( dialog );

		initAccessibilityButton( root );
		trigger.click();
		dialog.click();

		expect( dialog.close ).toHaveBeenCalledTimes( 1 );
		expect( document.activeElement ).toBe( trigger );
	} );

	it( 'keeps the dialog open when content inside it is clicked', () => {
		const root = setupMarkup();
		const trigger = root.querySelector( '[data-edac-accessibility-open]' );
		const dialog = root.querySelector( '[data-edac-accessibility-dialog]' );
		const heading = dialog.querySelector( 'h2' );
		mockNativeDialog( dialog );

		initAccessibilityButton( root );
		trigger.click();
		heading.click();

		expect( dialog.close ).not.toHaveBeenCalled();
		expect( dialog.hasAttribute( 'open' ) ).toBe( true );
	} );

	it( 'falls back to the open attribute and handles Escape when showModal is unavailable', () => {
		const root = setupMarkup();
		const trigger = root.querySelector( '[data-edac-accessibility-open]' );
		const dialog = root.querySelector( '[data-edac-accessibility-dialog]' );
		const closeButton = root.querySelector( '[data-edac-accessibility-close]' );
		dialog.showModal = undefined;

		initAccessibilityButton( root );

		trigger.click();

		expect( dialog.hasAttribute( 'open' ) ).toBe( true );
		expect( document.activeElement ).toBe( closeButton );

		const cancel = new Event( 'cancel', { cancelable: true } );
		dialog.dispatchEvent( cancel );

		expect( cancel.defaultPrevented ).toBe( true );
		expect( dialog.hasAttribute( 'open' ) ).toBe( false );
		expect( document.activeElement ).toBe( trigger );

		trigger.click();
		const escape = new KeyboardEvent( 'keydown', { key: 'Escape', bubbles: true, cancelable: true } );
		dialog.dispatchEvent( escape );

		expect( escape.defaultPrevented ).toBe( true );
		expect( dialog.hasAttribute( 'open' ) ).toBe( false );
		expect( document.activeElement ).toBe( trigger );
	} );

	it( 'does nothing when there is no dialog on the page', () => {
		document.body.innerHTML = '<button type="button" data-edac-accessibility-open>Open</button>';
		expect( () => initAccessibilityButton( document ) ).not.toThrow();
	} );
} );
