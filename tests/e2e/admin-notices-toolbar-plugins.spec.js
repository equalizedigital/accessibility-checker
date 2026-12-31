/**
 * Admin notices, the admin-bar menu, and the Plugins screen row.
 *
 * The review notice is time-gated in normal use (`edac_days_active() > 14`), so
 * the specs set `edac_review_notice` directly to `play` — the same state a site
 * 15 days old reaches on its own. That keeps the test about the notice's
 * behaviour rather than about the clock.
 */
/* global __dirname */
const { test, expect } = require( '@playwright/test' );
const { withOptions, withUserMeta } = require( './e2e-fixtures' );
const { optionValue } = require( './e2e-admin' );

const DASHBOARD = '/wp-admin/index.php';

test.describe( 'review notice', () => {
	test( 'the notice renders with all three actions when due', async ( { page } ) => {
		await withOptions( page, { edac_review_notice: 'play' }, async () => {
			await page.goto( DASHBOARD, { waitUntil: 'load' } );
			await expect( page.locator( '.notice.edac-review-notice' ) ).toBeVisible();
			await expect( page.locator( '.edac-review-notice-review' ) ).toHaveText( 'Write A Review' );
			await expect( page.locator( '.edac-review-notice-remind' ) ).toHaveText( 'Remind Me In Two Weeks' );
			await expect( page.locator( '.edac-review-notice-dismiss' ) ).toHaveText( 'Never Ask Again' );
		} );
	} );

	test( 'reminding later stores a pause', async ( { page } ) => {
		await withOptions( page, { edac_review_notice: 'play' }, async () => {
			await page.goto( DASHBOARD, { waitUntil: 'load' } );
			const request = page.waitForResponse(
				( response ) =>
					response.url().includes( 'action=edac_review_notice_ajax' ) && response.status() === 200,
				{ timeout: 60_000 }
			);
			await page.locator( '.edac-review-notice-remind' ).click();
			await request;

			expect( await optionValue( page, 'edac_review_notice' ) ).toBe( 'pause' );
		} );
	} );

	test( 'never asking again stores a stop', async ( { page } ) => {
		await withOptions( page, { edac_review_notice: 'play' }, async () => {
			await page.goto( DASHBOARD, { waitUntil: 'load' } );
			const request = page.waitForResponse(
				( response ) =>
					response.url().includes( 'action=edac_review_notice_ajax' ) && response.status() === 200,
				{ timeout: 60_000 }
			);
			await page.locator( '.edac-review-notice-dismiss' ).click();
			await request;

			expect( await optionValue( page, 'edac_review_notice' ) ).toBe( 'stop' );
		} );
	} );

	test( 'the notice is not shown once it is stopped', async ( { page } ) => {
		await withOptions( page, { edac_review_notice: 'stop' }, async () => {
			await page.goto( DASHBOARD, { waitUntil: 'load' } );
			await expect( page.locator( '.edac-review-notice' ) ).toHaveCount( 0 );
		} );
	} );

	test( 'a dismissed seasonal notice does not render', async ( { page } ) => {
		await withOptions(
			page,
			{
				edac_black_friday_2026_notice_dismiss: 1,
				edac_gaad_sale_notice_dismiss_2026: 1,
				edac_gaad_presale_notice_dismiss_2026: 1,
			},
			async () => {
				await page.goto( DASHBOARD, { waitUntil: 'load' } );
				await expect( page.locator( '.edac_black_friday_notice' ) ).toHaveCount( 0 );
				await expect( page.locator( '.edac_gaad_sale_notice' ) ).toHaveCount( 0 );
				await expect( page.locator( '.edac_gaad_presale_notice' ) ).toHaveCount( 0 );
			}
		);
	} );
} );

test.describe( 'admin bar menu', () => {
	test( 'the menu item, icon, link and submenu are rendered for an administrator', async ( { page } ) => {
		await page.goto( DASHBOARD, { waitUntil: 'load' } );

		await test.step( 'the menu item is present for an administrator', async () => {
			await expect( page.locator( '#wp-admin-bar-accessibility-checker' ) ).toBeVisible();
		} );

		await test.step( 'the parent item links to the welcome screen', async () => {
			await expect(
				page.locator( '#wp-admin-bar-accessibility-checker > a.ab-item' )
			).toHaveAttribute( 'href', /page=accessibility_checker$/ );
		} );

		await test.step( 'the menu item carries the accessibility icon', async () => {
			await expect(
				page.locator( '#wp-admin-bar-accessibility-checker .ab-icon.dashicons-universal-access-alt' )
			).toBeAttached();
		} );

		await test.step( 'the submenu lists settings, fixes, permissions and reports', async () => {
			for ( const id of [
				'wp-admin-bar-accessibility-checker-settings',
				'wp-admin-bar-accessibility-checker-fixes',
				'wp-admin-bar-accessibility-checker-permissions',
				'wp-admin-bar-accessibility-checker-accessibility-reports',
			] ) {
				await expect( page.locator( `#${ id }` ) ).toBeAttached();
			}
		} );

		await test.step( 'the fixes shortcut points at the fixes tab', async () => {
			await expect(
				page.locator( '#wp-admin-bar-accessibility-checker-fixes > a.ab-item' )
			).toHaveAttribute( 'href', /tab=fixes/ );
		} );
	} );

	test( 'the pro shortcut opens in a new window and says so', async ( { page } ) => {
		await page.goto( DASHBOARD, { waitUntil: 'load' } );
		const link = page.locator( '#wp-admin-bar-accessibility-checker-pro > a.ab-item' );
		await expect( link ).toHaveAttribute( 'target', '_blank' );
		await expect( link ).toHaveAttribute( 'rel', /noopener/ );
		// PROBABLE BUG: the toolbar sets meta aria-label but WP_Admin_Bar does not render it, so the new-window warning is never exposed.
		test.fail( true, 'The admin bar item does not expose the new-window aria-label.' );
		await expect( link ).toHaveAttribute( 'aria-label', /opens in new window/ );
	} );

	test( 'the menu appears on a front-end page too', async ( { page } ) => {
		await page.goto( '/', { waitUntil: 'load' } );
		await expect( page.locator( '#wp-admin-bar-accessibility-checker' ) ).toBeAttached();
	} );

	test( 'the profile screen offers the three display modes', async ( { page } ) => {
		await page.goto( '/wp-admin/profile.php', { waitUntil: 'load' } );
		await expect( page.locator( '#edac-admin-toolbar-display-full' ) ).toBeAttached();
		await expect( page.locator( '#edac-admin-toolbar-display-icon' ) ).toBeAttached();
		await expect( page.locator( '#edac-admin-toolbar-display-hidden' ) ).toBeAttached();
	} );

	test( 'icon-only mode keeps an accessible name', async ( { page } ) => {
		await withUserMeta( page, { edac_admin_toolbar_display: 'icon' }, async () => {
			await page.goto( DASHBOARD, { waitUntil: 'load' } );
			const item = page.locator( '#wp-admin-bar-accessibility-checker > a.ab-item' );
			await expect( item ).toHaveAttribute( 'title', 'Accessibility Checker' );
			await expect( item.locator( '.screen-reader-text' ) ).toHaveText( 'Accessibility Checker' );
		} );
	} );

	test( 'the full mode shows icon and text', async ( { page } ) => {
		await withUserMeta( page, { edac_admin_toolbar_display: 'full' }, async () => {
			await page.goto( DASHBOARD, { waitUntil: 'load' } );
			await expect(
				page.locator( '#wp-admin-bar-accessibility-checker > a.ab-item' )
			).toContainText( 'Accessibility Checker' );
		} );
	} );

	test( 'hidden mode removes the menu item', async ( { page } ) => {
		await withUserMeta( page, { edac_admin_toolbar_display: 'hidden' }, async () => {
			await page.goto( DASHBOARD, { waitUntil: 'load' } );
			await expect( page.locator( '#wp-admin-bar-accessibility-checker' ) ).toHaveCount( 0 );
		} );
	} );
} );

test.describe( 'plugins screen row', () => {
	const ROW = 'tr[data-plugin="accessibility-checker/accessibility-checker.php"]';

	test( 'the plugin row, its action links, new-window labels and version are rendered', async ( { page } ) => {
		const fs = require( 'fs' );
		const path = require( 'path' );
		const file = fs.readFileSync( path.resolve( __dirname, '..', '..', 'accessibility-checker.php' ), 'utf8' );
		const match = file.match( /^\s*\*?\s*Version:\s*(.+)$/m );
		expect( match ).toBeTruthy();

		await page.goto( '/wp-admin/plugins.php', { waitUntil: 'load' } );
		const row = page.locator( ROW );

		await test.step( 'the plugin row is marked active', async () => {
			await expect( row ).toHaveClass( /\bactive\b/ );
		} );

		await test.step( 'the row has a Settings action link', async () => {
			await expect( row.locator( 'a', { hasText: 'Settings' } ).first() ).toHaveAttribute(
				'href',
				/page=accessibility_checker_settings/
			);
		} );

		await test.step( 'the Get Pro action link is labelled for screen readers', async () => {
			const link = page.locator( '.edac-plugin-action-links__go-pro' );
			await expect( link ).toHaveAttribute( 'target', '_blank' );
			await expect( link ).toHaveAttribute( 'aria-label', 'Get Accessibility Checker Pro, opens in new window' );
		} );

		await test.step( 'the row meta links documentation, support and a review', async () => {
			await expect( row.locator( 'a', { hasText: 'Documentation' } ) ).toHaveAttribute( 'target', '_blank' );
			await expect( row.locator( 'a', { hasText: 'Support' } ) ).toHaveAttribute( 'target', '_blank' );
			await expect( row.locator( 'a', { hasText: 'Rate plugin' } ) ).toHaveAttribute( 'href', /reviews/ );
		} );

		await test.step( 'the row meta links carry new-window labels', async () => {
			await expect(
				row.locator( 'a', { hasText: 'Documentation' } )
			).toHaveAttribute( 'aria-label', 'View Accessibility Checker Documentation (opens in new window)' );
		} );

		await test.step( 'the plugin version on screen matches the plugin header', async () => {
			await expect( row ).toContainText( match[ 1 ].trim() );
		} );
	} );
} );
