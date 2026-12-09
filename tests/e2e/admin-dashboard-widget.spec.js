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
	let fixture;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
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
		await expect( page.locator( '#edac_dashboard_scan_summary .edac-summary-header' ) ).toHaveText(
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

	test( 'the URL count reflects the scanned fixture', async ( { page } ) => {
		await openDashboard( page );
		await expect( page.locator( '#edac-summary-info-count' ) ).not.toHaveText( '-', { timeout: 120_000 } );
		await expect( page.locator( '#edac-summary-info-count' ) ).toHaveText( '1' );
	} );

	test( 'the error box counts the two seeded errors', async ( { page } ) => {
		await openDashboard( page );
		await expect( page.locator( '#edac-summary-info-errors' ) ).toHaveText( '2', { timeout: 120_000 } );
	} );

	test( 'the contrast box stays at zero without contrast issues', async ( { page } ) => {
		await openDashboard( page );
		await expect( page.locator( '#edac-summary-info-contrast-errors' ) ).toHaveText( '0', {
			timeout: 120_000,
		} );
	} );

	test( 'the warnings box counts the seeded warning', async ( { page } ) => {
		await openDashboard( page );
		await expect( page.locator( '#edac-summary-info-warnings' ) ).toHaveText( '1', { timeout: 120_000 } );
	} );

	test( 'the issues table is grouped by post type', async ( { page } ) => {
		await openDashboard( page );
		const table = page.locator( '#edac_dashboard_scan_summary .edac-issues-summary' );
		await expect( table ).not.toHaveClass( /edac-hidden/, { timeout: 120_000 } );
		await expect( table.locator( 'th' ) ).toHaveText( [ 'Post Type', 'Problems', 'Contrast', 'Needs Review' ] );
	} );

	test( 'the pages row gets its own cells', async ( { page } ) => {
		await openDashboard( page );
		await expect( page.locator( '#page-errors' ) ).toHaveText( '2', { timeout: 120_000 } );
		await expect( page.locator( '#page-warnings' ) ).toHaveText( '1' );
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
			const request = page.waitForResponse(
				( response ) => response.url().includes( 'admin-ajax.php' ) && response.status() === 200,
				{ timeout: 60_000 }
			);
			await page.locator( '.edac-widget-modal-content-close' ).click();
			await request;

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
