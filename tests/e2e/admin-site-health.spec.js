/**
 * Site Health integration.
 *
 * The plugin's three direct tests read the same cached summary as the dashboard,
 * so this file flushes the cache and derives its expectation from
 * `/scans-stats` rather than hard-coding "there are issues on this site" — a
 * fixture leaking into another spec must not turn a good status into a failure.
 */
/* global __dirname */
const fs = require( 'fs' );
const path = require( 'path' );
const { test, expect } = require( '@playwright/test' );
const {
	createPost,
	deletePost,
	flushStats,
	seedIssues,
	pluginApi,
	withOptions,
	ensureScannablePostTypes,
	restoreOptionSnapshot,
} = require( './e2e-fixtures' );

const SITE_HEALTH = '/wp-admin/site-health.php';

/**
 * The accordion block for a registered test.
 *
 * @param {Object} page Playwright page.
 * @param {string} key  Test key.
 * @return {Object} Locator.
 */
function block( page, key ) {
	return page.locator( `#health-check-accordion-block-${ key }` );
}

/**
 * The accordion trigger for a registered test; it carries the result label.
 *
 * @param {Object} page Playwright page.
 * @param {string} key  Test key.
 * @return {Object} Locator.
 */
function trigger( page, key ) {
	return page.locator( `button[aria-controls="health-check-accordion-block-${ key }"]` );
}

test.describe( 'site health', () => {
	let snapshot;
	let cleanFixture;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
		snapshot = await ensureScannablePostTypes( page );

		cleanFixture = await createPost( page, {
			title: `Site health fixture ${ Date.now() }`,
			content: `<h1>Clean fixture</h1><p>Body copy with a good alt image.</p><img alt="Logo" src="/wp-content/plugins/accessibility-checker/assets/images/logo.svg">`,
		} );
		// posts_scanned counts scan metadata, which only a scan writes; an empty
		// violation list still records the scan (class-rest-api.php:636-652).
		await seedIssues( page, cleanFixture.id, [] );
		await flushStats( page );
		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		const page = await browser.newPage();
		await deletePost( page, cleanFixture?.id );
		await flushStats( page );
		await restoreOptionSnapshot( page, snapshot );
		await page.close();
	} );

	test( 'the status tab lists all three Accessibility Checker tests', async ( { page } ) => {
		await page.goto( SITE_HEALTH, { waitUntil: 'load' } );
		await expect( block( page, 'edac_issues' ) ).toBeAttached();
		await expect( block( page, 'edac_scanned' ) ).toBeAttached();
		await expect( block( page, 'edac_post_types' ) ).toBeAttached();
	} );

	test( 'the test labels name the checks', async ( { page } ) => {
		await page.goto( SITE_HEALTH, { waitUntil: 'load' } );
		await expect( trigger( page, 'edac_issues' ) ).toContainText( /accessibility issues/i );
		await expect( trigger( page, 'edac_scanned' ) ).toContainText( /content/i );
		await expect( trigger( page, 'edac_post_types' ) ).toContainText( /post types/i );
	} );

	test( 'unconfigured post types report the critical result', async ( { page } ) => {
		await page.goto( SITE_HEALTH, { waitUntil: 'load' } );
		await withOptions( page, { edac_post_types: [] }, async () => {
			await page.goto( SITE_HEALTH, { waitUntil: 'load' } );
			// WordPress groups results under Status headings rather than tagging the
			// panel with a status class, so the result label is the assertion.
			await expect( trigger( page, 'edac_post_types' ) ).toContainText(
				'No post types selected for accessibility checking'
			);
		} );
	} );

	test( 'configured post types report the good result', async ( { page } ) => {
		await page.goto( SITE_HEALTH, { waitUntil: 'load' } );
		await expect( trigger( page, 'edac_post_types' ) ).toContainText(
			'Post types are configured for accessibility checking'
		);
	} );

	test( 'the scanned test reports content as checked once a post is scanned', async ( { page } ) => {
		await page.goto( SITE_HEALTH, { waitUntil: 'load' } );
		await flushStats( page );
		await page.goto( SITE_HEALTH, { waitUntil: 'load' } );

		await expect( trigger( page, 'edac_scanned' ) ).toContainText( 'Content is being checked for accessibility' );
	} );

	test( 'the scanned test label follows the scanned-post count', async ( { page } ) => {
		await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
		await flushStats( page );
		const stats = await pluginApi( page, '/scans-stats' );
		const scanned = stats.body.stats.posts_scanned;

		await page.goto( SITE_HEALTH, { waitUntil: 'load' } );
		if ( scanned === 0 ) {
			await expect( trigger( page, 'edac_scanned' ) ).toContainText( 'Content has not been checked' );
		} else {
			await expect( trigger( page, 'edac_scanned' ) ).toContainText( 'Content is being checked' );
		}
	} );

	test( 'the issues test matches the site-wide stats', async ( { page } ) => {
		await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
		await flushStats( page );
		const stats = await pluginApi( page, '/scans-stats' );
		const errors = stats.body.stats.distinct_errors_without_contrast;
		const warnings = stats.body.stats.distinct_warnings;

		await page.goto( SITE_HEALTH, { waitUntil: 'load' } );
		if ( errors > 0 || warnings > 0 ) {
			await expect( trigger( page, 'edac_issues' ) ).toContainText( 'Accessibility issues detected' );
		} else {
			await expect( trigger( page, 'edac_issues' ) ).toContainText( 'No accessibility issues detected' );
		}
	} );

	test( 'every result carries the Accessibility badge', async ( { page } ) => {
		await page.goto( SITE_HEALTH, { waitUntil: 'load' } );
		await expect( block( page, 'edac_issues' ) ).toContainText( 'Accessibility' );
		await expect( block( page, 'edac_scanned' ) ).toContainText( 'Accessibility' );
		await expect( block( page, 'edac_post_types' ) ).toContainText( 'Accessibility' );
	} );

	test( 'the debug tab includes the free plugin section', async ( { page } ) => {
		await page.goto( `${ SITE_HEALTH }?tab=debug`, { waitUntil: 'load' } );
		await expect( page.locator( 'h3', { hasText: 'Accessibility Checker — Free' } ) ).toBeAttached();
	} );

	test( 'the debug section reports the plugin version', async ( { page } ) => {
		const file = fs.readFileSync( path.resolve( __dirname, '..', '..', 'accessibility-checker.php' ), 'utf8' );
		const match = file.match( /^\s*\*?\s*Version:\s*(.+)$/m );
		expect( match ).toBeTruthy();

		await page.goto( `${ SITE_HEALTH }?tab=debug`, { waitUntil: 'load' } );
		// Site Health prints one two-column table per section; the version is a value
		// cell, so look for the cell rather than trying to walk back up the markup.
		await expect( page.locator( 'td', { hasText: match[ 1 ].trim() } ).first() ).toBeAttached();
	} );

	test( 'the debug section reflects the configured post types', async ( { page } ) => {
		await page.goto( `${ SITE_HEALTH }?tab=debug`, { waitUntil: 'load' } );
		const row = page.locator( 'tr', { hasText: 'Post Types' } ).first();
		await expect( row ).toContainText( 'post' );
		await expect( row ).toContainText( 'page' );
	} );

	test( 'the debug section reflects the footer statement setting', async ( { page } ) => {
		await withOptions( page, { edac_add_footer_accessibility_statement: 1 }, async () => {
			await page.goto( `${ SITE_HEALTH }?tab=debug`, { waitUntil: 'load' } );
			await expect( page.locator( 'tr', { hasText: 'Footer Statement' } ).first() ).toContainText( 'Enabled' );
		} );
	} );
} );
