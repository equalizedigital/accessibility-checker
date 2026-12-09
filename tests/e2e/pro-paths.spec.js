/**
 * PRO-ONLY SPECS — safe to delete this whole file if Pro is not installed.
 *
 * Every test in this file calls `test.skip()` when the Pro plugin is not active,
 * so the file can stay in the suite on a free-only bed and report as skipped
 * rather than failed. Nothing else in `tests/e2e` imports from it.
 *
 * Detection is the plugins screen: Pro's main file is
 * `accessibility-checker-pro/accessibility-checker-pro.php`, which is what
 * WordPress itself keys activation on.
 */
/* global __dirname */
const fs = require( 'fs' );
const path = require( 'path' );
const { test, expect } = require( '@playwright/test' );
const {
	createPost,
	deletePost,
	seedIssues,
	readState,
	openHighlighter,
	openHighlighterPanel,
	tooltips,
	ensureScannablePostTypes,
	restoreOptionSnapshot,
} = require( './e2e-fixtures' );

const PRO_PLUGIN_ROW = 'tr[data-plugin="accessibility-checker-pro/accessibility-checker-pro.php"]';
const PREFIX = 'edac-pro';

let proAvailable = false;
let proLicensed = false;

/**
 * The Version header from the main plugin file.
 *
 * @return {string|null} Version.
 */
function freeVersion() {
	const file = fs.readFileSync( path.resolve( __dirname, '..', '..', 'accessibility-checker.php' ), 'utf8' );
	const match = file.match( /^\s*\*?\s*Version:\s*(.+)$/m );
	return match ? match[ 1 ].trim() : null;
}

test.describe( 'pro paths', () => {
	let snapshot;
	let fixture;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		await page.goto( '/wp-admin/plugins.php', { waitUntil: 'load' } );
		// A row proves installation only; the licence-dependent screens also need the
		// plugin active and a valid key.
		const row = page.locator( PRO_PLUGIN_ROW );
		proAvailable =
			( await row.count() ) > 0 &&
			( await row.evaluate( ( el ) => String( el.className ) ) ).includes( 'active' );

		if ( proAvailable ) {
			const state = await readState( page, { options: [ 'edacp_license_status' ] } );
			proLicensed = 'valid' === state.options.edacp_license_status?.value;
		}

		if ( proAvailable ) {
			snapshot = await ensureScannablePostTypes( page );
			fixture = await createPost( page, {
				title: `Pro fixture ${ Date.now() }`,
				content: [
					'<h1>Pro fixture</h1>',
					'<p>Body copy.</p>',
					`<button id="${ PREFIX }-button"></button>`,
					`<img id="${ PREFIX }-img" src="/wp-content/plugins/accessibility-checker/assets/images/logo.svg">`,
					`<a id="${ PREFIX }-link" href="/"></a>`,
				].join( '' ),
			} );
			await seedIssues( page, fixture.id, [
				{
					ruleId: 'empty_button',
					impact: 'error',
					html: `<button id="${ PREFIX }-button"></button>`,
					selector: `#${ PREFIX }-button`,
				},
				{
					ruleId: 'empty_link',
					impact: 'error',
					html: `<a id="${ PREFIX }-link" href="/"></a>`,
					selector: `#${ PREFIX }-link`,
				},
			] );
		}

		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		if ( ! proAvailable ) {
			return;
		}
		const page = await browser.newPage();
		await deletePost( page, fixture?.id );
		await restoreOptionSnapshot( page, snapshot );
		await page.close();
	} );

	test( 'Pro is active', async ( { page } ) => {
		test.skip( ! proAvailable, 'Accessibility Checker Pro is not installed.' );
		await page.goto( '/wp-admin/plugins.php', { waitUntil: 'load' } );
		await expect( page.locator( PRO_PLUGIN_ROW ) ).toHaveClass( /\bactive\b/ );
	} );

	test( 'the welcome header names Pro', async ( { page } ) => {
		test.skip( ! proLicensed, 'Pro is not installed with a valid licence.' );
		await page.goto( '/wp-admin/admin.php?page=accessibility_checker', { waitUntil: 'load' } );
		await expect( page.locator( '.edac-welcome-title' ) ).toContainText( 'Accessibility Checker Pro' );
		await expect( page.locator( '.edac-welcome-header-version' ) ).toContainText( 'v' );
	} );

	test( 'the welcome page shows the most recent test summary', async ( { page } ) => {
		test.skip( ! proLicensed, 'Pro is not installed with a valid licence.' );
		await page.goto( '/wp-admin/admin.php?page=accessibility_checker', { waitUntil: 'load' } );
		await expect( page.locator( '#edac_welcome_page_summary h2' ).first() ).toContainText(
			'Most Recent Test Summary'
		);
	} );

	test( 'the summary ring exposes a percentage', async ( { page } ) => {
		test.skip( ! proLicensed, 'Pro is not installed with a valid licence.' );
		await page.goto( '/wp-admin/admin.php?page=accessibility_checker', { waitUntil: 'load' } );
		const ring = page.locator( '.edac-circle-progress' ).first();
		await expect( ring ).toHaveAttribute( 'role', 'progressbar' );
		await expect( ring ).toHaveAttribute( 'aria-valuemax', '100' );
	} );

	test( 'the summary offers an update-counts action', async ( { page } ) => {
		test.skip( ! proLicensed, 'Pro is not installed with a valid licence.' );
		await page.goto( '/wp-admin/admin.php?page=accessibility_checker', { waitUntil: 'load' } );
		await expect( page.locator( '#edac_clear_cached_stats' ) ).toHaveText( 'Update Counts' );
	} );

	test( 'the summary links to the issues explorer', async ( { page } ) => {
		test.skip( ! proLicensed, 'Pro is not installed with a valid licence.' );
		await page.goto( '/wp-admin/admin.php?page=accessibility_checker', { waitUntil: 'load' } );
		await expect( page.locator( 'a', { hasText: 'View All Open Issues' } ) ).toHaveAttribute(
			'href',
			/page=accessibility_checker_issues/
		);
	} );

	test( 'the submenu exposes the issues explorer', async ( { page } ) => {
		test.skip( ! proAvailable, 'Accessibility Checker Pro is not installed.' );
		await page.goto( '/wp-admin/admin.php?page=accessibility_checker', { waitUntil: 'load' } );
		await expect(
			page.locator( '#toplevel_page_accessibility_checker .wp-submenu a[href*="accessibility_checker_issues_explorer"]' )
		).toHaveCount( 1 );
	} );

	test( 'the submenu exposes the full site scan', async ( { page } ) => {
		test.skip( ! proAvailable, 'Accessibility Checker Pro is not installed.' );
		await page.goto( '/wp-admin/admin.php?page=accessibility_checker', { waitUntil: 'load' } );
		await expect(
			page.locator( '#toplevel_page_accessibility_checker .wp-submenu a[href*="accessibility_checker_full_site_scan"]' )
		).toHaveCount( 1 );
	} );

	test( 'the submenu exposes audit history and export', async ( { page } ) => {
		test.skip( ! proAvailable, 'Accessibility Checker Pro is not installed.' );
		await page.goto( '/wp-admin/admin.php?page=accessibility_checker', { waitUntil: 'load' } );
		const submenu = page.locator( '#toplevel_page_accessibility_checker .wp-submenu' );
		await expect( submenu.locator( 'a[href*="accessibility_checker_audit_history"]' ) ).toHaveCount( 1 );
		await expect( submenu.locator( 'a[href*="accessibility_checker_export_data"]' ) ).toHaveCount( 1 );
	} );

	test( 'the admin bar offers an issues shortcut', async ( { page } ) => {
		test.skip( ! proAvailable, 'Accessibility Checker Pro is not installed.' );
		await page.goto( '/wp-admin/index.php', { waitUntil: 'load' } );
		// Matched by href rather than menu id: the id is Pro's to choose, the slug is
		// the page that has to exist.
		await expect(
			page.locator( '#wp-admin-bar-accessibility-checker a[href*="accessibility_checker_issues_explorer"]' )
		).toBeAttached();
	} );

	test( 'the highlighter offers a global dismissal', async ( { page } ) => {
		test.skip( ! proLicensed, 'Pro is not installed with a valid licence.' );
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await tooltips( page ).first().waitFor( { state: 'attached', timeout: 120_000 } );
		await tooltips( page ).first().click();
		await page.locator( '.edac-highlight-panel-description-dismiss-toggle' ).click();

		await expect( page.locator( '.edac-highlight-dismiss-submit--global' ) ).toBeVisible();
	} );

	test( 'a global dismissal updates every matching issue locally', async ( { page } ) => {
		test.skip( ! proLicensed, 'Pro is not installed with a valid licence.' );
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await tooltips( page ).first().waitFor( { state: 'attached', timeout: 120_000 } );
		await tooltips( page ).first().click();
		await page.locator( '.edac-highlight-panel-description-dismiss-toggle' ).click();
		await page.locator( '.edac-highlight-dismiss-submit--global' ).click();

		await expect( page.locator( '.edac-highlight-dismissed-heading' ) ).toContainText( 'Issue Dismissed', {
			timeout: 120_000,
		} );
		await expect( page.locator( '.edac-highlight-dismissed-meta' ) ).toContainText( 'All pages' );
	} );

	test( 'the highlighter explains issues in an expandable panel', async ( { page } ) => {
		test.skip( ! proLicensed, 'Pro is not installed with a valid licence.' );
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await tooltips( page ).first().waitFor( { state: 'attached', timeout: 120_000 } );
		await tooltips( page ).first().click();

		const toggle = page.locator( '.edac-highlight-panel-description-explanation-toggle' );
		await expect( toggle ).toBeVisible();
		await expect( toggle ).toHaveAttribute( 'aria-expanded', 'false' );
		await toggle.click();

		await expect( toggle ).toHaveAttribute( 'aria-expanded', 'true' );
		await expect( page.locator( '#edac-highlight-panel-description-explanation' ) ).toBeVisible();
		await expect( page.locator( '.edac-highlight-panel-description-how-to-fix-title' ).first() ).toHaveText(
			/Why It Matters|How to Fix/
		);
	} );

	test( 'the scan speed setting is editable in Pro', async ( { page } ) => {
		test.skip( ! proLicensed, 'Pro is not installed with a valid licence.' );
		await page.goto( '/wp-admin/admin.php?page=accessibility_checker_settings', { waitUntil: 'load' } );
		await expect( page.locator( '#edacp_full_site_scan_speed' ) ).toBeEnabled();
	} );

	test( 'archive scanning is editable in Pro', async ( { page } ) => {
		test.skip( ! proLicensed, 'Pro is not installed with a valid licence.' );
		await page.goto( '/wp-admin/admin.php?page=accessibility_checker_settings', { waitUntil: 'load' } );
		await expect( page.locator( '#edacp_enable_archive_scanning' ) ).toBeEnabled();
	} );

	test( 'Pro adds a license tab', async ( { page } ) => {
		test.skip( ! proLicensed, 'Pro is not installed with a valid licence.' );
		await page.goto( '/wp-admin/admin.php?page=accessibility_checker_settings', { waitUntil: 'load' } );
		await expect( page.locator( '.nav-tab-wrapper a[href*="tab=license"]' ) ).toHaveCount( 1 );
	} );

	test( 'the free plugin is still at a valid version alongside Pro', async ( { page } ) => {
		test.skip( ! proAvailable, 'Accessibility Checker Pro is not installed.' );
		expect( freeVersion() ).toBeTruthy();
		await page.goto( '/wp-admin/plugins.php', { waitUntil: 'load' } );
		await expect( page.locator( 'tr[data-plugin="accessibility-checker/accessibility-checker.php"]' ) ).toBeVisible();
	} );
} );
