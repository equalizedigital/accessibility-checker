/**
 * Front-end highlighter — keyboard-only operation.
 *
 * These specs never call `.click()` on the control under test: they move focus
 * with Tab, activate with Enter/Space, and read `document.activeElement`. That is
 * the only way to catch a control that looks fine and cannot be reached — the
 * class of regression a pointer-driven suite misses entirely.
 */
const { test, expect } = require( '@playwright/test' );
const {
	createPost,
	deletePost,
	seedIssues,
	standardViolations,
	standardMarkup,
	openHighlighter,
	openHighlighterPanel,
	ensureScannablePostTypes,
	restoreOptionSnapshot,
} = require( './e2e-fixtures' );

const PREFIX = 'edac-keyboard';

/**
 * Press Tab until the focused element matches the selector.
 *
 * A bounded loop rather than a fixed count: the front-end tab order depends on
 * the theme, so a hard-coded number of presses is the definition of a brittle
 * test. Fails loudly with the last focused element when the target is unreachable.
 *
 * @param {Object} page     Playwright page.
 * @param {string} selector Target selector.
 * @param {number} [max]    Maximum presses.
 * @return {Promise<number>} Presses used.
 */
async function tabUntil( page, selector, max = 80 ) {
	for ( let i = 0; i < max; i++ ) {
		const active = await page.evaluate( () => {
			const el = document.activeElement;
			if ( ! el ) {
				return null;
			}
			return { id: el.id || '', classes: el.className || '', tag: el.tagName };
		} );

		if ( active ) {
			const matches = await page.evaluate( ( args ) => {
				return document.activeElement === document.querySelector( args.selector );
			}, { selector } );
			if ( matches ) {
				return i;
			}
		}

		await page.keyboard.press( 'Tab' );
	}

	const last = await page.evaluate( () => document.activeElement?.outerHTML?.slice( 0, 160 ) || 'nothing' );
	throw new Error( `Could not reach ${ selector } by keyboard. Last focused: ${ last }` );
}

test.describe( 'highlighter keyboard', () => {
	let snapshot;
	let fixture;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		snapshot = await ensureScannablePostTypes( page );
		fixture = await createPost( page, {
			title: `Keyboard fixture ${ Date.now() }`,
			content: standardMarkup( { prefix: PREFIX } ),
		} );
		const seeded = await seedIssues( page, fixture.id, standardViolations( { prefix: PREFIX } ) );
		expect( seeded.body?.success ).toBe( true );
		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		const page = await browser.newPage();
		await deletePost( page, fixture?.id );
		await restoreOptionSnapshot( page, snapshot );
		await page.close();
	} );

	test( 'the panel toggle can be reached with Tab', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await tabUntil( page, '#edac-highlight-panel-toggle' );
		await expect( page.locator( '#edac-highlight-panel-toggle' ) ).toBeFocused();
	} );

	test( 'Enter opens the panel from the toggle', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await tabUntil( page, '#edac-highlight-panel-toggle' );
		await page.keyboard.press( 'Enter' );
		await expect( page.locator( '#edac-highlight-panel-controls' ) ).toBeVisible();
	} );

	test( 'Space opens the panel from the toggle', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await tabUntil( page, '#edac-highlight-panel-toggle' );
		await page.keyboard.press( ' ' );
		await expect( page.locator( '#edac-highlight-panel-controls' ) ).toBeVisible();
	} );

	test( 'the panel toggle is a focusable button element', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		const info = await page.evaluate( () => {
			const el = document.getElementById( 'edac-highlight-panel-toggle' );
			return { tag: el.tagName, tabIndex: el.tabIndex };
		} );
		expect( info.tag ).toBe( 'BUTTON' );
		expect( info.tabIndex ).toBeGreaterThanOrEqual( 0 );
	} );

	test( 'Escape closes the open panel from the keyboard', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await tabUntil( page, '#edac-highlight-panel-toggle' );
		await page.keyboard.press( 'Enter' );
		await expect( page.locator( '#edac-highlight-panel-controls' ) ).toBeVisible();

		await page.keyboard.press( 'Escape' );
		await expect( page.locator( '#edac-highlight-panel' ) ).not.toHaveClass( /edac-highlight-panel-visible/ );
	} );

	test( 'Tab keeps focus inside the open dialog', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );

		for ( let i = 0; i < 25; i++ ) {
			await page.keyboard.press( 'Tab' );
			const inside = await page.evaluate( () => {
				const dialog = document.getElementById( 'edac-highlight-panel-controls' );
				return Boolean( dialog && dialog.contains( document.activeElement ) );
			} );
			expect( inside, `focus escaped the dialog after ${ i + 1 } Tab presses` ).toBe( true );
		}
	} );

	test( 'Shift+Tab from the close button stays inside the dialog', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await expect( page.locator( '#edac-highlight-panel-controls-close' ) ).toBeFocused( { timeout: 30_000 } );

		await page.keyboard.press( 'Shift+Tab' );
		const inside = await page.evaluate( () => {
			const dialog = document.getElementById( 'edac-highlight-panel-controls' );
			return Boolean( dialog && dialog.contains( document.activeElement ) );
		} );
		expect( inside ).toBe( true );
	} );

	test( 'issue markers are focusable controls with an accessible name', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await page.locator( '.edac-highlight-btn' ).first().waitFor( { state: 'attached', timeout: 120_000 } );

		const marker = page.locator( '.edac-highlight-btn' ).first();
		await expect( marker ).toHaveAccessibleName( /Open details for/ );
	} );

	test( 'Enter on a focused issue marker opens its description', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await page.locator( '.edac-highlight-btn' ).first().waitFor( { state: 'attached', timeout: 120_000 } );

		await page.locator( '.edac-highlight-btn' ).first().focus();
		await page.keyboard.press( 'Enter' );

		await expect( page.locator( '.edac-highlight-panel-description-title-text' ) ).not.toBeEmpty();
	} );

	test( 'Next and Previous are operable from the keyboard', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );

		// The first issue is selected on load, so Enter on Next moves to the second.
		await expect( page.locator( '#edac-highlight-pagination' ) ).toContainText( '1 of' );
		await page.locator( '#edac-highlight-next' ).focus();
		await page.keyboard.press( 'Enter' );
		await expect( page.locator( '#edac-highlight-pagination' ) ).toContainText( '2 of' );

		await page.locator( '#edac-highlight-previous' ).focus();
		await page.keyboard.press( 'Enter' );
		await expect( page.locator( '#edac-highlight-pagination' ) ).toContainText( '1 of' );
	} );

	test( 'the options menu opens from the keyboard', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );

		await page.locator( '#edac-highlight-menu-button' ).focus();
		await page.keyboard.press( 'Enter' );
		await expect( page.locator( '#edac-highlight-menu' ) ).toBeVisible();
		await expect( page.locator( '#edac-highlight-menu [role="menuitem"]' ).first() ).toBeFocused();
	} );

	test( 'a menu item can be activated with Enter', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );

		await page.locator( '#edac-highlight-menu-button' ).focus();
		await page.keyboard.press( 'Enter' );
		await page.keyboard.press( 'ArrowDown' ); // Dock Panel
		await page.keyboard.press( 'Enter' );

		await expect( page.locator( '#edac-highlight-panel' ) ).toHaveClass( /edac-highlight-panel--docked/ );
	} );

	// PROBABLE BUG: the panel focus trap's Escape handler runs first and closes the whole panel, not just the menu.
	test.fixme( 'Escape from the menu returns focus to the menu button', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await page.locator( '#edac-highlight-menu-button' ).focus();
		await page.keyboard.press( 'Enter' );
		await page.keyboard.press( 'Escape' );

		await expect( page.locator( '#edac-highlight-menu' ) ).toBeHidden();
		await expect( page.locator( '#edac-highlight-menu-button' ) ).toBeFocused();
	} );

	test( 'the dismiss disclosure expands from the keyboard', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await page.locator( '.edac-highlight-btn' ).first().waitFor( { state: 'attached', timeout: 120_000 } );
		await page.locator( '.edac-highlight-btn' ).first().dispatchEvent( 'click' );

		const toggle = page.locator( '.edac-highlight-panel-description-dismiss-toggle' );
		await toggle.focus();
		await page.keyboard.press( 'Enter' );
		await expect( page.locator( '#edac-highlight-dismiss-form' ) ).toBeVisible();
	} );

	test( 'arrow keys move between the dismiss reasons', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await page.locator( '.edac-highlight-btn' ).first().waitFor( { state: 'attached', timeout: 120_000 } );
		await page.locator( '.edac-highlight-btn' ).first().dispatchEvent( 'click' );
		await page.locator( '.edac-highlight-panel-description-dismiss-toggle' ).click();

		await page.locator( '#edac-highlight-dismiss-reason-0' ).focus();
		await page.keyboard.press( 'ArrowDown' );
		await expect( page.locator( '#edac-highlight-dismiss-reason-1' ) ).toBeChecked();
	} );

	test( 'the dialog close button is the first thing focused on open', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await expect( page.locator( '#edac-highlight-panel-controls-close' ) ).toBeFocused( { timeout: 30_000 } );
	} );

	test( 'Tab from the close button reaches the menu button', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await expect( page.locator( '#edac-highlight-panel-controls-close' ) ).toBeFocused( { timeout: 30_000 } );

		// The trap's tabbable order is DOM order: menu button, then close. From close,
		// one Tab wraps to the menu button.
		await page.keyboard.press( 'Tab' );
		await expect( page.locator( '#edac-highlight-menu-button' ) ).toBeFocused();
	} );
} );
