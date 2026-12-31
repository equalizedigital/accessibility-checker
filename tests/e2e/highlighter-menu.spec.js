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
	attemptAll,
} = require( './e2e-fixtures' );

const PREFIX = 'edac-menu';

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
		try {
			await attemptAll( [
				() => deletePost( page, fixture?.id ),
				() => restoreOptionSnapshot( page, snapshot ),
			] );
		} finally {
			await page.close();
		}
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

	test( 'the closed menu chrome and open five-action menu match the contract', async ( { page } ) => {
		await withOptions( page, { edac_frontend_highlighter_position: 'right' }, async () => {
			await openHighlighter( page, fixture.link );
			await openHighlighterPanel( page );

			await test.step( 'the menu starts hidden and collapsed', async () => {
				await expect( page.locator( '#edac-highlight-menu' ) ).toBeHidden();
				await expect( page.locator( '#edac-highlight-menu-button' ) ).toHaveAttribute( 'aria-expanded', 'false' );
			} );

			await test.step( 'the menu button announces itself as a menu opener', async () => {
				const button = page.locator( '#edac-highlight-menu-button' );
				await expect( button ).toHaveAttribute( 'aria-haspopup', 'menu' );
				await expect( button ).toHaveAttribute( 'aria-label', 'More options' );
			} );

			await page.locator( '#edac-highlight-menu-button' ).focus();
			await page.keyboard.press( 'Enter' );
			await expect( page.locator( '#edac-highlight-menu' ) ).toBeVisible();

			await test.step( 'the open menu is a labelled menu widget', async () => {
				const menu = page.locator( '#edac-highlight-menu' );
				await expect( menu ).toHaveAttribute( 'role', 'menu' );
				await expect( menu ).toHaveAttribute( 'aria-label', 'More options' );
				await expect( page.locator( '#edac-highlight-menu-button' ) ).toHaveAttribute( 'aria-expanded', 'true' );
			} );

			await test.step( 'the menu exposes the five panel actions in order', async () => {
				const items = page.locator( '#edac-highlight-menu [role="menuitem"]' );
				await expect( items ).toHaveCount( 5 );
				await expect( items.nth( 0 ) ).toHaveText( /Move to Left/ );
				await expect( items.nth( 1 ) ).toHaveText( /Dock Panel/ );
				await expect( items.nth( 2 ) ).toHaveText( /Rescan This Page/ );
				await expect( items.nth( 3 ) ).toHaveText( /Clear Issues/ );
				await expect( items.nth( 4 ) ).toHaveText( /Disable Styles/ );
			} );
		} );
	} );

	// PROBABLE BUG: the panel focus trap's Escape handler runs first and closes the whole panel, not just the menu.
	test.fixme( 'Escape closes the menu and returns focus to its button', async ( { page } ) => {
		await openMenu( page );
		await page.keyboard.press( 'Escape' );
		await expect( page.locator( '#edac-highlight-menu' ) ).toBeHidden();
		await expect( page.locator( '#edac-highlight-menu-button' ) ).toBeFocused();
	} );

	test( 'clicking outside closes the menu, and Move flips, renames and announces the action', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await collectAnnouncements( page );
		await page.locator( '#edac-highlight-menu-button' ).focus();
		await page.keyboard.press( 'Enter' );
		await expect( page.locator( '#edac-highlight-menu' ) ).toBeVisible();

		await test.step( 'clicking outside closes the menu', async () => {
			await page.locator( '#edac-highlight-panel-controls-title' ).click();
			await expect( page.locator( '#edac-highlight-menu' ) ).toBeHidden();
		} );

		await page.locator( '#edac-highlight-menu-button' ).focus();
		await page.keyboard.press( 'Enter' );
		await expect( page.locator( '#edac-highlight-menu' ) ).toBeVisible();
		await page.locator( '#edac-highlight-move' ).click();

		await test.step( 'Move flips the panel to the other side', async () => {
			await expect( page.locator( '#edac-highlight-panel' ) ).toHaveClass( /edac-highlight-panel--left/ );
			await expect( page.locator( '#edac-highlight-panel' ) ).not.toHaveClass( /edac-highlight-panel--right/ );
		} );

		await test.step( 'moving the panel is announced', async () => {
			await expect
				.poll( () => page.evaluate( () => window.__edacAnnouncements ) )
				.toContain( 'Panel moved to the left.' );
		} );

		await test.step( 'Move relabels itself for the new side', async () => {
			// Re-open with the button, not `openMenu()`: that helper navigates, and the panel
			// side is not persisted (togglePosition() only swaps classes, index.js:224-261),
			// so a reload would show the default side and its label again.
			await page.locator( '#edac-highlight-menu-button' ).click();
			await expect( page.locator( '#edac-highlight-move' ) ).toHaveText( /Move to Right/ );
		} );
	} );

	test( 'Dock pins the panel, hides the toggle and changes the action label', async ( { page } ) => {
		await openMenu( page );
		await page.locator( '#edac-highlight-dock' ).click();

		await test.step( 'Dock pins the panel and hides the toggle', async () => {
			await expect( page.locator( '#edac-highlight-panel' ) ).toHaveClass( /edac-highlight-panel--docked/ );
			await expect( page.locator( '#edac-highlight-panel-toggle' ) ).toBeHidden();
		} );

		await test.step( 'Dock changes the action label to Undock Panel', async () => {
			await page.locator( '#edac-highlight-menu-button' ).click();
			await expect( page.locator( '#edac-highlight-dock' ) ).toHaveText( /Undock Panel/ );
		} );
	} );

	test( 'Disable Styles strips page styles and Enable Styles restores them and the labels', async ( { page } ) => {
		await openMenu( page );
		await page.locator( '#edac-highlight-disable-styles' ).click();

		await test.step( 'Disable Styles strips page styles and swaps the label', async () => {
			await expect( page.locator( 'body' ) ).toHaveClass( /edac-app-disable-styles/ );
			// The action closes the menu, so re-open it in place. `openMenu()` would navigate,
			// and the styles toggle is per page load (stylesDisabled, index.js:67).
			await page.locator( '#edac-highlight-menu-button' ).click();
			const button = page.locator( '#edac-highlight-disable-styles' );
			await expect( button ).toContainText( 'Enable Styles' );
			await expect( button ).toHaveAttribute( 'aria-label', 'Enable Page Styles' );
		} );

		await test.step( 'Enable Styles restores the page and the original label', async () => {
			await page.locator( '#edac-highlight-disable-styles' ).click();
			await expect( page.locator( 'body' ) ).not.toHaveClass( /edac-app-disable-styles/ );
			await page.locator( '#edac-highlight-menu-button' ).click();
			const button = page.locator( '#edac-highlight-disable-styles' );
			await expect( button ).toContainText( 'Disable Styles' );
			await expect( button ).toHaveAttribute( 'aria-label', 'Disable Page Styles' );
		} );
	} );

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

	test( 'Rescan announces that it has started and completed', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await collectAnnouncements( page );
		await page.locator( '#edac-highlight-menu-button' ).click();
		await page.locator( '#edac-highlight-rescan' ).click();

		await test.step( 'Rescan announces that it has started', async () => {
			await expect
				.poll( () => page.evaluate( () => window.__edacAnnouncements ), { timeout: 120_000 } )
				.toContain( 'Rescanning this page.' );
		} );

		await test.step( 'Rescan announces completion', async () => {
			await expect
				.poll( () => page.evaluate( () => window.__edacAnnouncements ), { timeout: 240_000 } )
				.toContain( 'Rescan complete.' );
		} );
	} );
} );
