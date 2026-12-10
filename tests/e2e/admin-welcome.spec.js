/**
 * Admin → Welcome screen.
 *
 * The welcome page is mostly static markup, so these specs focus on the two
 * things that do change: the version shown (it must match the plugin header, not
 * package.json) and the dismissible upsell banner, which is user meta and so is
 * the only per-user state on the page.
 */
/* global __dirname */
const fs = require( 'fs' );
const path = require( 'path' );
const { test, expect } = require( '@playwright/test' );
const { metaValue, isProInstalled } = require( './e2e-admin' );
const { withUserMeta } = require( './e2e-fixtures' );

const WELCOME = '/wp-admin/admin.php?page=accessibility_checker';

/**
 * The Version header from the main plugin file.
 *
 * @return {string|null} Version.
 */
function pluginVersion() {
	const file = fs.readFileSync( path.resolve( __dirname, '..', '..', 'accessibility-checker.php' ), 'utf8' );
	const match = file.match( /^\s*\*?\s*Version:\s*(.+)$/m );
	return match ? match[ 1 ].trim() : null;
}

test.describe( 'admin welcome page', () => {
	test( 'the heading names the plugin and its version', async ( { page } ) => {
		// A licensed Pro renders EDACP_VERSION instead (partials/welcome-page.php:24-36),
		// which is a different product version, so only the free branch pins the string.
		test.skip( await isProInstalled( page ), 'Pro is installed; the header shows the Pro version.' );
		await page.goto( WELCOME, { waitUntil: 'domcontentloaded' } );
		const version = pluginVersion();
		expect( version ).toBeTruthy();

		await expect( page.locator( '.edac-welcome-title' ) ).toContainText( 'Accessibility Checker' );
		await expect( page.locator( '.edac-welcome-header-version' ) ).toContainText( version );
	} );

	test( 'the quick start guide is present', async ( { page } ) => {
		await page.goto( WELCOME, { waitUntil: 'domcontentloaded' } );
		await expect( page.locator( '.edac-welcome-quick-start h2' ) ).toHaveText( 'Quick Start Guide' );
	} );

	test( 'the quick start links to the getting started video', async ( { page } ) => {
		await page.goto( WELCOME, { waitUntil: 'domcontentloaded' } );
		await expect(
			page.locator( '.edac-welcome-quick-start a[href*="getting-started-quick-guide"]' )
		).toHaveCount( 1 );
	} );

	test( 'the documentation section lists the FAQ links and a docs button', async ( { page } ) => {
		await page.goto( WELCOME, { waitUntil: 'domcontentloaded' } );
		const links = page.locator( '.edac-welcome-documentation a' );
		expect( await links.count() ).toBeGreaterThanOrEqual( 7 );
		await expect( page.locator( '.edac-welcome-documentation a.button' ) ).toContainText(
			'Read Full Documentation'
		);
	} );

	test( 'every documentation link that opens a new window says so', async ( { page } ) => {
		await page.goto( WELCOME, { waitUntil: 'domcontentloaded' } );
		const newWindowLinks = page.locator( '.edac-welcome-documentation a[target="_blank"]' );
		const count = await newWindowLinks.count();
		expect( count ).toBeGreaterThanOrEqual( 7 );

		// Each one, not just the first: a single missing suffix is the regression.
		for ( let i = 0; i < count; i++ ) {
			await expect( newWindowLinks.nth( i ).locator( '.screen-reader-text' ) ).toContainText(
				'opens in a new window'
			);
		}
	} );

	test( 'the support section covers the free support routes', async ( { page } ) => {
		test.skip( await isProInstalled( page ), 'Pro replaces the free support card with a ticket link.' );
		await page.goto( WELCOME, { waitUntil: 'domcontentloaded' } );

		const headings = await page.locator( '.edac-support-section h3' ).allTextContents();
		// Free and licensed Pro are alternatives, never both (partials/welcome-page.php:134-158).
		expect( headings ).toEqual(
			expect.arrayContaining( [ 'Free Plugin Support', 'Office Hours', 'Auditing and Remediation' ] )
		);
		expect( headings ).not.toContain( 'Plugin Support' );
	} );

	test( 'the free support route points at the WordPress.org forum', async ( { page } ) => {
		test.skip( await isProInstalled( page ), 'Pro replaces the free support card with a ticket link.' );
		await page.goto( WELCOME, { waitUntil: 'domcontentloaded' } );
		await expect( page.locator( 'a', { hasText: 'Go to Support Forum' } ) ).toHaveAttribute(
			'href',
			'https://wordpress.org/support/plugin/accessibility-checker/'
		);
	} );

	test( 'the pro callout lists what Pro adds', async ( { page } ) => {
		test.skip( await isProInstalled( page ), 'Pro is installed, so the upsell is not rendered.' );
		await page.goto( WELCOME, { waitUntil: 'domcontentloaded' } );
		const callout = page.locator( '.edac-pro-callout' );
		await expect( callout ).toBeVisible();
		await expect( callout.locator( '.edac-pro-callout-title' ) ).toHaveText(
			'Upgrade to Accessibility Checker Pro'
		);
		await expect( callout.locator( '.edac-pro-callout-list li' ) ).toHaveCount( 8 );
	} );

	test( 'the pro button says it opens a new window', async ( { page } ) => {
		test.skip( await isProInstalled( page ), 'Pro is installed, so the upsell is not rendered.' );
		await page.goto( WELCOME, { waitUntil: 'domcontentloaded' } );
		const button = page.locator( '.edac-pro-callout-button' );
		await expect( button ).toHaveAttribute( 'target', '_blank' );
		await expect( button.locator( '.screen-reader-text' ) ).toContainText( 'opens in a new window' );
	} );

	test( 'the upsell banner is shown when it has not been dismissed', async ( { page } ) => {
		test.skip( await isProInstalled( page ), 'Pro is installed, so the free upsell banner is not rendered.' );
		await withUserMeta( page, { edac_welcome_cta_dismissed: null }, async () => {
			await page.goto( WELCOME, { waitUntil: 'domcontentloaded' } );
			await expect( page.locator( '#dismiss_welcome_cta' ) ).toBeVisible();
			await expect( page.locator( '#dismiss_welcome_cta' ) ).toHaveText( 'Hide banner' );
		} );
	} );

	test( 'dismissing the banner persists the choice', async ( { page } ) => {
		test.skip( await isProInstalled( page ), 'Pro is installed, so the free upsell banner is not rendered.' );
		await withUserMeta( page, { edac_welcome_cta_dismissed: null, edac_email_optin_seen_modal: true }, async () => {
			await page.goto( WELCOME, { waitUntil: 'domcontentloaded' } );
			await expect( page.locator( '#dismiss_welcome_cta' ) ).toBeVisible();

			// The handler hides the summary on success; waiting on that instead of on
			// any admin-ajax 200 (which WP heartbeat also satisfies) keeps the meta
			// read from racing the write.
			await page.locator( '#dismiss_welcome_cta' ).click();
			await expect( page.locator( '#edac_welcome_page_summary' ) ).toBeHidden( { timeout: 60_000 } );

			expect( await metaValue( page, 'edac_welcome_cta_dismissed' ) ).toBeTruthy();

			await page.reload( { waitUntil: 'domcontentloaded' } );
			await expect( page.locator( '#dismiss_welcome_cta' ) ).toHaveCount( 0 );
		} );
	} );

	test( 'the banner is gone once dismissed', async ( { page } ) => {
		test.skip( await isProInstalled( page ), 'Pro is installed, so the free upsell banner is not rendered.' );
		await withUserMeta( page, { edac_welcome_cta_dismissed: true }, async () => {
			await page.goto( WELCOME, { waitUntil: 'domcontentloaded' } );
			await expect( page.locator( '#dismiss_welcome_cta' ) ).toHaveCount( 0 );
		} );
	} );

	test( 'the banner leads with the site-wide reports upsell', async ( { page } ) => {
		test.skip( await isProInstalled( page ), 'Pro is installed, so the free upsell banner is not rendered.' );
		await withUserMeta( page, { edac_welcome_cta_dismissed: null }, async () => {
			await page.goto( WELCOME, { waitUntil: 'domcontentloaded' } );
			await expect( page.locator( '#edac_welcome_page_summary' ) ).toContainText(
				'Unlock Detailed Accessibility Reports'
			);
		} );
	} );
} );
