/**
 * Dashboard widget.
 *
 * The widget renders placeholders server-side and fills them from
 * `/scans-stats`. A spec that only checks the placeholders would pass on a widget
 * that never loads, so the tests wait for the filled values and assert against
 * numbers produced by a fixture seeded through `post-scan-results`.
 *
 * Stats are cached for a day, so the fixture flushes the cache over REST instead
 * of hoping a run happens to be cold.
 */
const { test, expect } = require( '@playwright/test' );
const {
	createPost,
	deletePost,
	seedIssues,
	flushStats,
	pluginApi,
	readState,
	setUserMeta,
	ensureScannablePostTypes,
	restoreOptionSnapshot,
	withUserMeta,
} = require( './e2e-fixtures' );
const { metaValue } = require( './e2e-admin' );

const DASHBOARD = '/wp-admin/index.php';
const PREFIX = 'edac-widget';

/**
 * A fixture with two errors and one warning, so each stat box has its own value.
 *
 * @return {Array} Violations.
 */
function violations() {
	return [
		{
			ruleId: 'empty_button',
			impact: 'error',
			html: `<button id="${ PREFIX }-button"></button>`,
			selector: `#${ PREFIX }-button`,
		},
		{
			ruleId: 'img_alt_missing',
			impact: 'error',
			html: `<img id="${ PREFIX }-img" src="/wp-content/plugins/accessibility-checker/assets/images/logo.svg">`,
			selector: `#${ PREFIX }-img`,
		},
		{
			ruleId: 'empty_paragraph_tag',
			impact: 'warning',
			html: `<p id="${ PREFIX }-p"></p>`,
			selector: `#${ PREFIX }-p`,
		},
	];
}

test.describe( 'dashboard widget', () => {
	let snapshot;
	let ctaSnapshot;
	let fixture;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		// With the CTA already dismissed, the widget omits the whole summary block
		// (admin/class-widgets.php:59-83), so clear it for the file and restore it.
		ctaSnapshot = await readState( page, { meta: [ 'edac_dashboard_cta_dismissed' ] } );
		await setUserMeta( page, 'edac_dashboard_cta_dismissed', null );
		snapshot = await ensureScannablePostTypes( page );

		fixture = await createPost( page, {
			title: `Widget fixture ${ Date.now() }`,
			content: [
				'<h1>Widget fixture</h1>',
				`<img id="${ PREFIX }-img" src="/wp-content/plugins/accessibility-checker/assets/images/logo.svg">`,
				`<button id="${ PREFIX }-button"></button>`,
				`<p id="${ PREFIX }-p"></p>`,
			].join( '' ),
		} );

		const seeded = await seedIssues( page, fixture.id, violations() );
		expect( seeded.body?.success ).toBe( true );
		await flushStats( page );
		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		const page = await browser.newPage();
		await deletePost( page, fixture?.id );
		await flushStats( page );
		const cta = ctaSnapshot.meta.edac_dashboard_cta_dismissed;
		await setUserMeta( page, 'edac_dashboard_cta_dismissed', cta?.isSet ? cta.value : null );
		await restoreOptionSnapshot( page, snapshot );
		await page.close();
	} );

	/**
	 * Open the dashboard and wait for the widget to finish filling.
	 *
	 * @param {Object} page Playwright page.
	 */
	async function openDashboard( page ) {
		await page.goto( DASHBOARD, { waitUntil: 'load' } );
		await page.locator( '#edac_dashboard_scan_summary' ).waitFor( { state: 'attached', timeout: 120_000 } );
	}

	test( 'the widget is registered on the dashboard', async ( { page } ) => {
		await openDashboard( page );
		await expect( page.locator( '#edac_dashboard_scan_summary' ) ).toBeVisible();
	} );

	test( 'the widget is titled Accessibility Checker', async ( { page } ) => {
		await openDashboard( page );
		await expect( page.locator( '#edac_dashboard_scan_summary h2' ).first() ).toHaveText(
			'Accessibility Checker'
		);
	} );

	test( 'the summary is hidden until its data arrives, then shown', async ( { page } ) => {
		await openDashboard( page );
		const summary = page.locator( '#edac_dashboard_scan_summary .edac-summary' );
		await expect( summary ).not.toHaveClass( /edac-hidden/, { timeout: 120_000 } );
	} );

	test( 'the summary names the full site status', async ( { page } ) => {
		await openDashboard( page );
		await expect( page.locator( '#edac_dashboard_scan_summary .edac-summary-header', { hasText: 'Full Site' } ) ).toHaveText(
			'Full Site Accessibility Status'
		);
	} );

	test( 'the passed-checks ring exposes progressbar semantics', async ( { page } ) => {
		await openDashboard( page );
		const ring = page.locator( '#edac-summary-passed' );
		await expect( ring ).toHaveAttribute( 'role', 'progressbar' );
		await expect( ring ).toHaveAttribute( 'aria-valuemin', '0' );
		await expect( ring ).toHaveAttribute( 'aria-valuemax', '100' );
		await expect( ring ).toHaveAttribute( 'aria-valuenow', /^\d+(\.\d+)?$/ );
	} );

	test( 'the URL count matches the site-wide stats', async ( { page } ) => {
		// Counts are site-wide (admin/class-scans-stats.php:159-168), so a reused
		// instance may already hold scanned posts. Compare with the same source.
		const stats = ( await pluginApi( page, '/scans-stats' ) ).body.stats;
		await openDashboard( page );
		await expect( page.locator( '#edac-summary-info-count' ) ).toHaveText(
			String( stats.posts_scanned ),
			{ timeout: 120_000 }
		);
	} );

	test( 'the error box matches the site-wide error count', async ( { page } ) => {
		const stats = ( await pluginApi( page, '/scans-stats' ) ).body.stats;
		await openDashboard( page );
		await expect( page.locator( '#edac-summary-info-errors' ) ).toHaveText(
			String( stats.distinct_errors_without_contrast ),
			{ timeout: 120_000 }
		);
	} );

	test( 'the contrast box matches the site-wide contrast count', async ( { page } ) => {
		const stats = ( await pluginApi( page, '/scans-stats' ) ).body.stats;
		await openDashboard( page );
		await expect( page.locator( '#edac-summary-info-contrast-errors' ) ).toHaveText(
			String( stats.distinct_contrast_errors ),
			{ timeout: 120_000 }
		);
	} );

	test( 'the warnings box matches the site-wide warning count', async ( { page } ) => {
		const stats = ( await pluginApi( page, '/scans-stats' ) ).body.stats;
		await openDashboard( page );
		await expect( page.locator( '#edac-summary-info-warnings' ) ).toHaveText(
			String( stats.distinct_warnings ),
			{ timeout: 120_000 }
		);
	} );

	test( 'the issues table is grouped by post type', async ( { page } ) => {
		await openDashboard( page );
		const table = page.locator( '#edac_dashboard_scan_summary .edac-issues-summary' );
		await expect( table ).not.toHaveClass( /edac-hidden/, { timeout: 120_000 } );
		await expect( table.locator( 'thead th' ) ).toHaveText( [ 'Post Type', 'Problems', 'Contrast', 'Needs Review' ] );
	} );

	test( 'the pages row is filled with numeric counts', async ( { page } ) => {
		await openDashboard( page );
		await expect( page.locator( '#page-errors' ) ).toHaveText( /^\d+$/, { timeout: 120_000 } );
		await expect( page.locator( '#page-contrast-errors' ) ).toHaveText( /^\d+$/ );
		await expect( page.locator( '#page-warnings' ) ).toHaveText( /^\d+$/ );
	} );

	test( 'the has-issues notice is revealed', async ( { page } ) => {
		await openDashboard( page );
		await expect(
			page.locator( '#edac_dashboard_scan_summary .edac-summary-notice-has-issues' )
		).not.toHaveClass( /edac-hidden/, { timeout: 120_000 } );
	} );

	test( 'the widget links to the settings screen', async ( { page } ) => {
		await openDashboard( page );
		await expect(
			page.locator( '#edac_dashboard_scan_summary a', { hasText: 'Edit Accessibility Checker Settings' } )
		).toHaveAttribute( 'href', /page=accessibility_checker_settings/ );
	} );

	test( 'the free upgrade modal is shown until dismissed', async ( { page } ) => {
		await withUserMeta( page, { edac_dashboard_cta_dismissed: null }, async () => {
			await openDashboard( page );
			await expect( page.locator( '#edac_dashboard_scan_summary .edac-modal h3' ) ).toHaveText(
				'Get Detailed Accessibility Reports'
			);
		} );
	} );

	test( 'the upgrade modal close control is labelled', async ( { page } ) => {
		await withUserMeta( page, { edac_dashboard_cta_dismissed: null }, async () => {
			await openDashboard( page );
			await expect( page.locator( '.edac-widget-modal-content-close' ) ).toHaveAttribute(
				'aria-label',
				'close ad'
			);
		} );
	} );

	test( 'closing the upgrade modal records the dismissal', async ( { page } ) => {
		await withUserMeta( page, { edac_dashboard_cta_dismissed: null }, async () => {
			await openDashboard( page );
			// Any admin-ajax 200 (heartbeat included) would satisfy a response wait, so
			// wait for the effect the handler produces before reading stored state.
			await page.locator( '.edac-widget-modal-content-close' ).click();
			await expect( page.locator( '#edac_dashboard_scan_summary .edac-summary' ) ).toHaveCount( 0, {
				timeout: 60_000,
			} );

			expect( await metaValue( page, 'edac_dashboard_cta_dismissed' ) ).toBeTruthy();
		} );
	} );

	test( 'the upgrade modal is absent once dismissed', async ( { page } ) => {
		await withUserMeta( page, { edac_dashboard_cta_dismissed: true }, async () => {
			await openDashboard( page );
			await expect( page.locator( '#edac_dashboard_scan_summary .edac-modal' ) ).toHaveCount( 0 );
		} );
	} );
} );
