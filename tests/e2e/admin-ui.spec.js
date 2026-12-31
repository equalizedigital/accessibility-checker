/**
 * Admin chrome an administrator uses every day: the admin-bar menu (display modes
 * from the profile screen, keyboard flyouts), the dashboard widget, and keyboard use
 * of the meta box's tabs in the block editor.
 */
const { test, expect } = require( '@playwright/test' );
const {
	sel,
	FIXTURE_CONTENT,
	createPage,
	openBlockEditor,
	expandMetaBoxes,
	trackScanSaveEvents,
	waitForScanSaveEvents,
} = require( './helpers' );
const { rest, deletePost, withUserMeta } = require( './e2e-fixtures' );

const PROFILE_PAGE = '/wp-admin/profile.php';
const ROOT = '#wp-admin-bar-accessibility-checker';

/**
 * Pick an admin-bar display mode on the profile screen and save.
 *
 * @param {Object} page Playwright page.
 * @param {string} mode 'full', 'icon' or 'hidden'.
 */
async function setToolbarMode( page, mode ) {
	await page.goto( PROFILE_PAGE, { waitUntil: 'load' } );
	await page.locator( `#edac-admin-toolbar-display-${ mode }` ).check();
	await Promise.all( [
		page.waitForURL( /updated=1/ ),
		page.locator( '#submit' ).click(),
	] );
}

/**
 * Read the saved display mode from the profile screen.
 *
 * @param {Object} page Playwright page.
 * @return {Promise<string>} Mode.
 */
async function currentToolbarMode( page ) {
	await page.goto( PROFILE_PAGE, { waitUntil: 'load' } );
	return page.locator( 'input[name="edac_admin_toolbar_display"]:checked' ).inputValue();
}

test.describe( 'admin-bar menu', () => {
	let original;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		original = await currentToolbarMode( page );
		await page.close();
	} );

	test.afterEach( async ( { page } ) => {
		await setToolbarMode( page, original );
	} );

	test( 'the profile screen offers the three display modes', async ( { page } ) => {
		await page.goto( PROFILE_PAGE, { waitUntil: 'load' } );
		const group = page.getByRole( 'group', { name: 'Admin bar menu' } );
		await expect( group.getByLabel( 'Icon and text' ) ).toBeAttached();
		await expect( group.getByLabel( 'Icon only' ) ).toBeAttached();
		await expect( group.getByLabel( 'Hidden' ) ).toBeAttached();
	} );

	test( '"Icon and text" shows the label and links every settings screen', async ( { page } ) => {
		await setToolbarMode( page, 'full' );
		await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );

		const root = page.locator( `${ ROOT } > .ab-item` );
		await expect( root ).toContainText( 'Accessibility Checker' );
		await expect( root ).toHaveAttribute( 'href', /admin\.php\?page=accessibility_checker$/ );

		await expect( page.locator( `${ ROOT }-settings > .ab-item` ) ).toHaveAttribute( 'href', /page=accessibility_checker_settings$/ );
		await expect( page.locator( `${ ROOT }-fixes > .ab-item` ) ).toHaveAttribute( 'href', /tab=fixes$/ );
		await expect( page.locator( `${ ROOT }-permissions > .ab-item` ) ).toHaveAttribute( 'href', /tab=permissions$/ );
		await expect( page.locator( `${ ROOT }-pro` ) ).toHaveCount( 1 );
	} );

	test( '"Icon only" keeps an accessible name and a tooltip', async ( { page } ) => {
		await setToolbarMode( page, 'icon' );
		await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );

		const root = page.locator( `${ ROOT } > .ab-item` );
		await expect( root.locator( '.screen-reader-text' ) ).toHaveText( 'Accessibility Checker' );
		await expect( root ).toHaveAttribute( 'title', 'Accessibility Checker' );
		// The visible label is gone: everything but the screen-reader text is the icon.
		expect( await root.evaluate( ( el ) => {
			const clone = el.cloneNode( true );
			clone.querySelectorAll( '.screen-reader-text' ).forEach( ( node ) => node.remove() );
			return clone.textContent.trim();
		} ) ).toBe( '' );
	} );

	test( '"Hidden" removes the menu from the admin bar and the front end', async ( { page } ) => {
		await setToolbarMode( page, 'hidden' );
		await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
		await expect( page.locator( ROOT ) ).toHaveCount( 0 );

		await page.goto( '/', { waitUntil: 'domcontentloaded' } );
		await expect( page.locator( '#wpadminbar' ) ).toBeAttached();
		await expect( page.locator( ROOT ) ).toHaveCount( 0 );
	} );

	test( 'the Settings flyout opens and is navigable from the keyboard', async ( { page } ) => {
		await setToolbarMode( page, 'full' );
		await page.goto( '/wp-admin/index.php', { waitUntil: 'load' } );

		// Reveal the first level the way a pointer user does; the plugin's script adds the
		// keyboard support for the nested flyout under it.
		await page.locator( ROOT ).hover();
		const settings = page.locator( `${ ROOT }-settings > .ab-item` );
		await expect( settings ).toBeVisible();
		await settings.focus();

		await page.keyboard.press( 'ArrowRight' );
		await expect( page.locator( `${ ROOT }-settings` ) ).toHaveClass( /\bhover\b/ );
		await expect( settings ).toHaveAttribute( 'aria-expanded', 'true' );
		await expect( page.locator( `${ ROOT }-settings-general > .ab-item` ) ).toBeFocused();

		await page.keyboard.press( 'ArrowDown' );
		await expect( page.locator( `${ ROOT }-fixes > .ab-item` ) ).toBeFocused();

		await page.keyboard.press( 'ArrowUp' );
		await expect( page.locator( `${ ROOT }-settings-general > .ab-item` ) ).toBeFocused();

		await page.keyboard.press( 'ArrowLeft' );
		await expect( settings ).toBeFocused();
		await expect( settings ).toHaveAttribute( 'aria-expanded', 'false' );
		await expect( page.locator( `${ ROOT }-settings` ) ).not.toHaveClass( /\bhover\b/ );

		// Enter toggles the flyout without following the link. A followed link shows up as
		// a navigation request as soon as it starts; the URL alone would not change until
		// the next page answered.
		const navigations = [];
		page.on( 'request', ( request ) => {
			if ( request.isNavigationRequest() && request.frame() === page.mainFrame() ) {
				navigations.push( request.url() );
			}
		} );
		await page.keyboard.press( 'Enter' );
		await expect( settings ).toHaveAttribute( 'aria-expanded', 'true' );
		await page.keyboard.press( 'Escape' );
		await expect( settings ).toHaveAttribute( 'aria-expanded', 'false' );
		expect( navigations ).toEqual( [] );
		await expect( page ).toHaveURL( /\/wp-admin\/(index\.php)?$/ );
	} );
} );

test.describe( 'dashboard widget', () => {
	test( 'fills in the per-post-type counts from the REST stats', async ( { page } ) => {
		// Skipped on SQLite (wp-env). Issues_Query::distinct_count() uses
		// `COUNT( DISTINCT rule, object )`, which MySQL accepts and SQLite does not, so there
		// every distinct_* stat is null and the widget shows "0" errors and blank contrast
		// and warning cells. The suite is moving to wp-env, which runs MySQL.
		const env = await rest( page, 'GET', '/edac-e2e/v1/environment' );
		expect( env.status ).toBe( 200 );
		test.skip( 'sqlite' === env.body.db_engine, 'Multi-column COUNT(DISTINCT) is not supported on SQLite' );

		await withUserMeta( page, { edac_dashboard_cta_dismissed: null }, async () => {
			await page.goto( '/wp-admin/index.php', { waitUntil: 'load' } );
			const widget = page.locator( '#edac_dashboard_scan_summary' );
			await expect( widget ).toBeVisible();

			// Server-rendered as "-" and replaced by the scans-stats-by-post-types response.
			for ( const id of [ '#page-errors', '#page-contrast-errors', '#page-warnings', '#post-errors' ] ) {
				await expect( widget.locator( id ), id ).toHaveText( /^\d[\d,.\s]*$/ );
			}
		} );
	} );
} );

test.describe( 'meta box tabs from the keyboard', () => {
	test.use( { viewport: { width: 1440, height: 1100 } } );

	let fixture;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		fixture = await createPage( page, { title: 'Meta box keyboard fixture', content: FIXTURE_CONTENT } );
		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		const page = await browser.newPage();
		await deletePost( page, { id: fixture.id, type: 'pages' } );
		await page.close();
	} );

	test( 'the arrow, Home and End keys move between the tabs and wrap', async ( { page } ) => {
		await trackScanSaveEvents( page );
		await openBlockEditor( page, fixture.id );
		await expandMetaBoxes( page );
		// The panel resets to its first tab when the on-load scan saves, so start after it.
		await waitForScanSaveEvents( page );

		const tabs = {
			summary: page.locator( sel.summaryTab ),
			details: page.locator( sel.detailsTab ),
			readability: page.locator( '#edac-readability-tab' ),
		};
		const panels = {
			summary: page.locator( '#edac-summary-panel' ),
			details: page.locator( '#edac-details-panel' ),
			readability: page.locator( '#edac-readability-panel' ),
		};

		/**
		 * Assert one tab is the selected, focused, visible one and the others are not.
		 *
		 * @param {string} name Tab key.
		 */
		const expectSelected = async ( name ) => {
			for ( const key of Object.keys( tabs ) ) {
				const selected = key === name;
				await expect( tabs[ key ], key ).toHaveAttribute( 'aria-selected', String( selected ) );
				if ( selected ) {
					await expect( tabs[ key ] ).toBeFocused();
					await expect( tabs[ key ] ).not.toHaveAttribute( 'tabindex', '-1' );
					await expect( panels[ key ] ).toBeVisible();
				} else {
					await expect( tabs[ key ] ).toHaveAttribute( 'tabindex', '-1' );
					await expect( panels[ key ] ).toBeHidden();
				}
			}
		};

		await tabs.summary.focus();

		await page.keyboard.press( 'ArrowRight' );
		await expectSelected( 'details' );

		await page.keyboard.press( 'ArrowRight' );
		await expectSelected( 'readability' );

		await page.keyboard.press( 'ArrowRight' );
		await expectSelected( 'summary' );

		await page.keyboard.press( 'ArrowLeft' );
		await expectSelected( 'readability' );

		await page.keyboard.press( 'Home' );
		await expectSelected( 'summary' );

		await page.keyboard.press( 'End' );
		await expectSelected( 'readability' );
	} );
} );
