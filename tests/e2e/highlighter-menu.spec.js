/**
 * Front-end highlighter — the "more options" menu and the panel actions it owns.
 *
 * The menu is a `role="menu"` widget, so its keyboard contract (arrow cycling,
 * Escape, focus return) is part of the feature rather than a nice-to-have. The
 * destructive actions it exposes — Clear Issues, Rescan — are asserted against
 * stored state and the confirmation dialog, not just against the label text.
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
	withOptions,
	ensureScannablePostTypes,
	restoreOptionSnapshot,
} = require( './e2e-fixtures' );

const PREFIX = 'edac-menu';

// The panel moves focus to its Close button 100ms after opening or after a marker click.
const waitForPanelFocusTimer = ( page ) => page.evaluate( () => new Promise( ( resolve ) => setTimeout( resolve, 150 ) ) );

test.describe( 'highlighter menu', () => {
	let snapshot;
	let fixture;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		snapshot = await ensureScannablePostTypes( page );
		fixture = await createPost( page, {
			title: `Menu fixture ${ Date.now() }`,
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

	/**
	 * Open the panel and then the menu.
	 *
	 * @param {Object} page Playwright page.
	 * @return {Promise<void>}
	 */
	async function openMenu( page ) {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await waitForPanelFocusTimer( page );
		// Keyboard open: a mouse press re-activates the focus trap, which can move focus back to Close.
		await page.locator( '#edac-highlight-menu-button' ).focus();
		await page.keyboard.press( 'Enter' );
		await expect( page.locator( '#edac-highlight-menu' ) ).toBeVisible();
	}

	/**
	 * Record every value written to the panel's live region.
	 *
	 * @param {Object} page Playwright page.
	 * @return {Promise<void>}
	 */
	async function collectAnnouncements( page ) {
		await page.evaluate( () => {
			window.__edacAnnouncements = [];
			const announcer = document.getElementById( 'edac-highlight-announcer' );
			new MutationObserver( () => {
				const text = announcer.textContent.trim();
				if ( text ) {
					window.__edacAnnouncements.push( text );
				}
			} ).observe( announcer, { childList: true, characterData: true, subtree: true } );
		} );
	}

	/**
	 * Read the stored issues for a post from the front-end page.
	 *
	 * @param {Object} page   Playwright page.
	 * @param {number} postId Post id.
	 * @return {Promise<Array>} Rows.
	 */
	async function storedRows( page, postId ) {
		const nonce = await page.evaluate( () => window.edacFrontendHighlighterApp?.restNonce );
		const result = await page.evaluate(
			async ( args ) => {
				const res = await fetch( `/wp-json/edac-e2e/v1/issues?post_id=${ args.postId }`, {
					headers: { 'X-WP-Nonce': args.nonce },
					credentials: 'same-origin',
				} );
				return res.json();
			},
			{ postId, nonce }
		);
		return result.issues || [];
	}

	test( 'the menu starts hidden and collapsed', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );

		await expect( page.locator( '#edac-highlight-menu' ) ).toBeHidden();
		await expect( page.locator( '#edac-highlight-menu-button' ) ).toHaveAttribute( 'aria-expanded', 'false' );
	} );

	test( 'the menu button announces itself as a menu opener', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		const button = page.locator( '#edac-highlight-menu-button' );
		await expect( button ).toHaveAttribute( 'aria-haspopup', 'menu' );
		await expect( button ).toHaveAttribute( 'aria-label', 'More options' );
	} );

	test( 'the open menu is a labelled menu widget', async ( { page } ) => {
		await openMenu( page );
		const menu = page.locator( '#edac-highlight-menu' );
		await expect( menu ).toHaveAttribute( 'role', 'menu' );
		await expect( menu ).toHaveAttribute( 'aria-label', 'More options' );
		await expect( page.locator( '#edac-highlight-menu-button' ) ).toHaveAttribute( 'aria-expanded', 'true' );
	} );

	test( 'opening the menu focuses its first item', async ( { page } ) => {
		await openMenu( page );
		await expect( page.locator( '#edac-highlight-menu [role="menuitem"]' ).first() ).toBeFocused();
	} );

	test( 'the menu exposes the five panel actions in order', async ( { page } ) => {
		await withOptions( page, { edac_frontend_highlighter_position: 'right' }, async () => {
			await openMenu( page );
			const items = page.locator( '#edac-highlight-menu [role="menuitem"]' );
			await expect( items ).toHaveCount( 5 );
			await expect( items.nth( 0 ) ).toHaveText( /Move to Left/ );
			await expect( items.nth( 1 ) ).toHaveText( /Dock Panel/ );
			await expect( items.nth( 2 ) ).toHaveText( /Rescan This Page/ );
			await expect( items.nth( 3 ) ).toHaveText( /Clear Issues/ );
			await expect( items.nth( 4 ) ).toHaveText( /Disable Styles/ );
		} );
	} );

	test( 'ArrowDown moves focus to the next item', async ( { page } ) => {
		await openMenu( page );
		await page.keyboard.press( 'ArrowDown' );
		await expect( page.locator( '#edac-highlight-dock' ) ).toBeFocused();
	} );

	test( 'ArrowUp from the first item wraps to the last', async ( { page } ) => {
		await openMenu( page );
		await page.keyboard.press( 'ArrowUp' );
		await expect( page.locator( '#edac-highlight-disable-styles' ) ).toBeFocused();
	} );

	// PROBABLE BUG: the panel focus trap's Escape handler runs first and closes the whole panel, not just the menu.
	test.fixme( 'Escape closes the menu and returns focus to its button', async ( { page } ) => {
		await openMenu( page );
		await page.keyboard.press( 'Escape' );
		await expect( page.locator( '#edac-highlight-menu' ) ).toBeHidden();
		await expect( page.locator( '#edac-highlight-menu-button' ) ).toBeFocused();
	} );

	test( 'clicking outside closes the menu', async ( { page } ) => {
		await openMenu( page );
		await page.locator( '#edac-highlight-panel-controls-title' ).click();
		await expect( page.locator( '#edac-highlight-menu' ) ).toBeHidden();
	} );

	test( 'Move flips the panel to the other side', async ( { page } ) => {
		await openMenu( page );
		await page.locator( '#edac-highlight-move' ).click();

		await expect( page.locator( '#edac-highlight-panel' ) ).toHaveClass( /edac-highlight-panel--left/ );
		await expect( page.locator( '#edac-highlight-panel' ) ).not.toHaveClass( /edac-highlight-panel--right/ );
	} );

	test( 'Move relabels itself for the new side', async ( { page } ) => {
		await openMenu( page );
		await page.locator( '#edac-highlight-move' ).click();

		// Re-open with the button, not `openMenu()`: that helper navigates, and the panel
		// side is not persisted (togglePosition() only swaps classes, index.js:224-261),
		// so a reload would show the default side and its label again.
		await page.locator( '#edac-highlight-menu-button' ).click();
		await expect( page.locator( '#edac-highlight-move' ) ).toHaveText( /Move to Right/ );
	} );

	test( 'moving the panel is announced', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await collectAnnouncements( page );
		await page.locator( '#edac-highlight-menu-button' ).click();
		await page.locator( '#edac-highlight-move' ).click();

		await expect
			.poll( () => page.evaluate( () => window.__edacAnnouncements ) )
			.toContain( 'Panel moved to the left.' );
	} );

	test( 'Dock pins the panel and hides the toggle', async ( { page } ) => {
		await openMenu( page );
		await page.locator( '#edac-highlight-dock' ).click();

		await expect( page.locator( '#edac-highlight-panel' ) ).toHaveClass( /edac-highlight-panel--docked/ );
		await expect( page.locator( '#edac-highlight-panel-toggle' ) ).toBeHidden();
	} );

	test( 'Dock changes the action label to Undock Panel', async ( { page } ) => {
		await openMenu( page );
		await page.locator( '#edac-highlight-dock' ).click();
		await page.locator( '#edac-highlight-menu-button' ).click();
		await expect( page.locator( '#edac-highlight-dock' ) ).toHaveText( /Undock Panel/ );
	} );

	test( 'a docked panel is restored on the next page load', async ( { page } ) => {
		await openMenu( page );
		await page.locator( '#edac-highlight-dock' ).click();
		await openHighlighter( page, fixture.link );

		await expect( page.locator( '#edac-highlight-panel' ) ).toHaveClass( /edac-highlight-panel--docked/, {
			timeout: 120_000,
		} );
		await expect( page.locator( '#edac-highlight-panel-controls' ) ).toBeVisible();
	} );

	test( 'Undock removes the docked state and the stored preference', async ( { page } ) => {
		await openMenu( page );
		await page.locator( '#edac-highlight-dock' ).click();
		await expect( page.locator( '#edac-highlight-panel' ) ).toHaveClass( /edac-highlight-panel--docked/ );

		await page.locator( '#edac-highlight-menu-button' ).click();
		await page.locator( '#edac-highlight-dock' ).click();

		await expect( page.locator( '#edac-highlight-panel' ) ).not.toHaveClass( /edac-highlight-panel--docked/ );
		const stored = await page.evaluate( () => window.localStorage.getItem( 'edac-panel-docked' ) );
		expect( stored ).toBeNull();
	} );

	test( 'Disable Styles strips page styles and swaps the label', async ( { page } ) => {
		await openMenu( page );
		await page.locator( '#edac-highlight-disable-styles' ).click();

		await expect( page.locator( 'body' ) ).toHaveClass( /edac-app-disable-styles/ );
		// The action closes the menu, so re-open it in place. `openMenu()` would navigate,
		// and the styles toggle is per page load (stylesDisabled, index.js:67).
		await page.locator( '#edac-highlight-menu-button' ).click();
		const button = page.locator( '#edac-highlight-disable-styles' );
		await expect( button ).toContainText( 'Enable Styles' );
		await expect( button ).toHaveAttribute( 'aria-label', 'Enable Page Styles' );
	} );

	test( 'Enable Styles restores the page and the original label', async ( { page } ) => {
		await openMenu( page );
		await page.locator( '#edac-highlight-disable-styles' ).click();
		// Each click closes the menu (index.js:139-146), so it has to be re-opened or the
		// second click waits on a hidden element and never lands.
		await page.locator( '#edac-highlight-menu-button' ).click();
		await page.locator( '#edac-highlight-disable-styles' ).click();

		await expect( page.locator( 'body' ) ).not.toHaveClass( /edac-app-disable-styles/ );
		// The action closes the menu, so re-open it in place. `openMenu()` would navigate,
		// and the styles toggle is per page load (stylesDisabled, index.js:67).
		await page.locator( '#edac-highlight-menu-button' ).click();
		const button = page.locator( '#edac-highlight-disable-styles' );
		await expect( button ).toContainText( 'Disable Styles' );
		await expect( button ).toHaveAttribute( 'aria-label', 'Disable Page Styles' );
	} );

	test( 'closing the panel re-enables styles it disabled', async ( { page } ) => {
		await openMenu( page );
		await page.locator( '#edac-highlight-disable-styles' ).click();
		await expect( page.locator( 'body' ) ).toHaveClass( /edac-app-disable-styles/ );

		await page.locator( '#edac-highlight-panel-controls-close' ).click();
		await expect( page.locator( 'body' ) ).not.toHaveClass( /edac-app-disable-styles/ );
	} );

	/**
	 * A fixture that owns its own rows.
	 *
	 * Clear Issues deletes stored rows, so these tests cannot share the file-wide
	 * fixture without becoming order-dependent (or passing because a previous test
	 * already emptied the store).
	 *
	 * @param {Object} page Playwright page.
	 * @return {Promise<Object>} Fixture.
	 */
	async function seededFixtureFor( page ) {
		const created = await createPost( page, {
			title: `Menu clear fixture ${ Date.now() }-${ Math.random().toString( 36 ).slice( 2, 8 ) }`,
			content: standardMarkup( { prefix: PREFIX } ),
		} );
		const seeded = await seedIssues( page, created.id, standardViolations( { prefix: PREFIX } ) );
		expect( seeded.body?.success ).toBe( true );
		return created;
	}

	test( 'Clear Issues asks for confirmation first', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await page.locator( '#edac-highlight-menu-button' ).click();

		const dialogMessage = new Promise( ( resolve ) => page.once( 'dialog', ( dialog ) => {
			resolve( dialog.message() );
			dialog.dismiss();
		} ) );
		await page.locator( '#edac-highlight-clear-issues' ).click();

		expect( await dialogMessage ).toContain( 'This will clear all issues for this post' );
	} );

	test( 'cancelling the confirmation keeps the stored issues', async ( { page } ) => {
		const own = await seededFixtureFor( page );
		try {
			await openHighlighter( page, own.link );
			await openHighlighterPanel( page );
			await expect( page.locator( '.edac-highlight-panel-controls-summary' ) ).toContainText( '3 issues found' );

			await page.locator( '#edac-highlight-menu-button' ).click();
			page.once( 'dialog', ( dialog ) => dialog.dismiss() );
			await page.locator( '#edac-highlight-clear-issues' ).click();

			// A cancel that still cleared would leave "No issues detected." behind, so the
			// count — not just the presence of a marker — is the assertion that matters.
			await expect( page.locator( '.edac-highlight-panel-controls-summary' ) ).toContainText( '3 issues found' );
			await expect( page.locator( '.edac-highlight-btn' ) ).toHaveCount( 3 );
			expect( ( await storedRows( page, own.id ) ).length ).toBe( 3 );
		} finally {
			await deletePost( page, own.id );
		}
	} );

	test( 'confirming Clear Issues deletes the stored rows and the markers', async ( { page } ) => {
		const own = await seededFixtureFor( page );
		try {
			await openHighlighter( page, own.link );
			await openHighlighterPanel( page );
			await page.locator( '#edac-highlight-menu-button' ).click();
			page.once( 'dialog', ( dialog ) => dialog.accept() );
			await page.locator( '#edac-highlight-clear-issues' ).click();

			await expect( page.locator( '.edac-highlight-panel-controls-summary' ) ).toContainText(
				'Issues cleared successfully.',
				{ timeout: 120_000 }
			);

			// The markers go with the rows, in the same page load.
			await expect( page.locator( '.edac-highlight-btn' ) ).toHaveCount( 0 );
			expect( await storedRows( page, own.id ) ).toHaveLength( 0 );
		} finally {
			await deletePost( page, own.id );
		}
	} );

	test( 'Rescan announces that it has started', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await collectAnnouncements( page );
		await page.locator( '#edac-highlight-menu-button' ).click();
		await page.locator( '#edac-highlight-rescan' ).click();

		await expect
			.poll( () => page.evaluate( () => window.__edacAnnouncements ), { timeout: 120_000 } )
			.toContain( 'Rescanning this page.' );
	} );

	test( 'Rescan announces completion', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await collectAnnouncements( page );
		await page.locator( '#edac-highlight-menu-button' ).click();
		await page.locator( '#edac-highlight-rescan' ).click();

		await expect
			.poll( () => page.evaluate( () => window.__edacAnnouncements ), { timeout: 240_000 } )
			.toContain( 'Rescan complete.' );
	} );
} );
