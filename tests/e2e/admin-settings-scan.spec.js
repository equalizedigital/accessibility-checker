/**
 * Settings → General (scan configuration).
 *
 * Every mutating test snapshots `edac_post_types` and the pro-prefixed scan
 * options first. Those options decide what the highlighter enqueues and what
 * <code>post-scan-results</code> accepts, so a leaked value does not fail this
 * file — it fails a highlighter spec three files later, which is the worst kind
 * of test pollution to debug.
 */
const { test, expect } = require( '@playwright/test' );
const fs = require( 'fs' );
const { DISPOSABLE_MARKER } = require( './helpers' );

const DISPOSABLE_INSTANCE = fs.existsSync( DISPOSABLE_MARKER );

const {
	gotoSettings,
	submitSettings,
	withSettings,
	optionValue,
	successNotice,
	isProInstalled,
} = require( './e2e-admin' );
const { setOption } = require( './e2e-fixtures' );

const SCAN_OPTIONS = [
	'edac_post_types',
	'edacp_full_site_scan_speed',
	'edacp_enable_archive_scanning',
	'edacp_scan_all_taxonomies',
];

test.describe( 'settings — scan configuration', () => {
	test( 'the General tab is the default landing tab and is marked current', async ( { page } ) => {
		await gotoSettings( page );
		// Label, `.nav-tab-active` and `aria-current` are all emitted by the same
		// `if ( $edac_settings_tab === $edac_slug )` (partials/settings-page.php:136-142),
		// so one page load proves all three and each assertion stays independently
		// breakable.
		const activeTab = page.locator( '.nav-tab-wrapper .nav-tab-active' );
		await expect( activeTab ).toHaveText( /General/ );
		await expect( activeTab ).toHaveAttribute( 'aria-current', 'true' );
	} );

	test( 'the scan settings section explains what it configures', async ( { page } ) => {
		await gotoSettings( page );
		await expect( page.locator( 'h2', { hasText: 'Scan Settings' } ) ).toBeVisible();
		await expect( page.locator( '.edac-settings-general' ) ).toContainText( 'types of content' );
	} );

	test( 'the post-type list offers posts and pages', async ( { page } ) => {
		await gotoSettings( page );
		await expect( page.locator( '#edac_post_types_post' ) ).toBeVisible();
		await expect( page.locator( '#edac_post_types_page' ) ).toBeVisible();
	} );

	test( 'unchecking a post type persists after saving', async ( { page } ) => {
		test.skip(
			! DISPOSABLE_INSTANCE,
			'Unchecking a post type purges that type\'s scan data site-wide; only the throwaway instance this run booted is safe.'
		);
		await withSettings( page, SCAN_OPTIONS, async () => {
			await setOption( page, 'edac_post_types', [ 'post', 'page' ] );
			await gotoSettings( page );
			await expect( page.locator( '#edac_post_types_post' ) ).toBeChecked();

			await page.locator( '#edac_post_types_post' ).uncheck();
			await submitSettings( page );

			expect( await optionValue( page, 'edac_post_types' ) ).toEqual( [ 'page' ] );
			// The redirect target renders `checked()` from the stored option
			// (includes/options-page.php:1290), so this is the re-render half of the same
			// branch without a second page load.
			await expect( page.locator( '#edac_post_types_post' ) ).not.toBeChecked();
		} );
	} );

	test( 're-checking a post type adds it back', async ( { page } ) => {
		test.skip(
			! DISPOSABLE_INSTANCE,
			'Unchecking a post type purges that type\'s scan data site-wide; only the throwaway instance this run booted is safe.'
		);
		await withSettings( page, SCAN_OPTIONS, async () => {
			await setOption( page, 'edac_post_types', [ 'page' ] );
			await gotoSettings( page );
			await expect( page.locator( '#edac_post_types_post' ) ).not.toBeChecked();

			await page.locator( '#edac_post_types_post' ).check();
			await submitSettings( page );

			const stored = await optionValue( page, 'edac_post_types' );
			expect( stored ).toContain( 'post' );
			expect( stored ).toContain( 'page' );
		} );
	} );

	test( 'a free install points the post-type section at Pro instead of the data-loss warning', async ( { page } ) => {
		test.skip( await isProInstalled( page ), 'Pro is installed, so the licence branch may differ.' );
		await gotoSettings( page );

		// `edac_post_types_cb()` renders the upgrade pointer while EDAC_KEY_VALID is
		// false and the "removing a type deletes its data" warning otherwise
		// (includes/options-page.php:1302-1317). The two are mutually exclusive, so
		// assert the branch this bed renders rather than the one it cannot reach.
		const pointer = page.locator( '.edac-description', {
			hasText: 'To check content other than posts and pages',
		} );
		await expect( pointer ).toHaveCount( 1 );
		await expect( pointer.locator( 'a' ) ).toHaveAttribute( 'href', /equalizedigital/ );
		await expect( pointer ).toContainText( 'opens in a new window' );
		// `.edac-description` matches every field's help text, so the absence check has
		// to be on the copy itself rather than on the class.
		await expect( page.getByText( 'removing a previously selected post type' ) ).toHaveCount( 0 );
	} );

	test( 'the scan speed control lists all four speeds', async ( { page } ) => {
		await gotoSettings( page );
		const select = page.locator( '#edacp_full_site_scan_speed' );
		await expect( select ).toBeVisible();
		await expect( select.locator( 'option' ) ).toHaveCount( 4 );
		await expect( select.locator( 'option' ) ).toHaveText( [ 'Fast', 'Normal', 'Slow', 'Slowest' ] );
	} );

	test( 'the scan speed control is described by its help text', async ( { page } ) => {
		await gotoSettings( page );
		await expect( page.locator( '#edacp_full_site_scan_speed' ) ).toHaveAttribute(
			'aria-describedby',
			'edac_scan_speed_desc'
		);
		await expect( page.locator( '#edac_scan_speed_desc' ) ).toContainText( 'resource intensive' );
	} );

	test( 'the Pro scan controls are disabled upsells on a free install', async ( { page } ) => {
		test.skip( await isProInstalled( page ), 'Pro is installed, so these controls are editable.' );
		await gotoSettings( page );

		// Each control is server-rendered `disabled( ! edac_is_pro() )` inside a
		// `class="edac-setting--upsell"` fieldset (includes/options-page.php:1037-1110),
		// so all three are locked for the same reason and one test covers them.
		for ( const id of [
			'edacp_full_site_scan_speed',
			'edacp_enable_archive_scanning',
			'edacp_scan_all_taxonomies',
		] ) {
			const control = page.locator( `#${ id }` );
			await expect( control, id ).toBeVisible();
			await expect( control, id ).toBeDisabled();
			await expect( control.locator( 'xpath=ancestor::fieldset[1]' ), id ).toHaveClass(
				/edac-setting--upsell/
			);
		}

	// Taxonomy scanning additionally depends on the archive toggle
	// (`disabled( ! $enable_archives || ! edac_is_pro() )`), but on a free bed it
	// is disabled either way — that dependency needs a Pro bed to prove.
	} );

	test( 'saving shows a success notice naming the settings page', async ( { page } ) => {
		await withSettings( page, SCAN_OPTIONS, async () => {
			await gotoSettings( page );
			await submitSettings( page );

			const notice = successNotice( page );
			await expect( notice ).toHaveClass( /notice-success/ );
			await expect( notice ).toContainText( 'Accessibility Checker settings saved.' );
		} );
	} );
} );
