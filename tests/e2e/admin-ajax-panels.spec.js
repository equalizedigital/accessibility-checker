/**
 * The admin-ajax contract behind the Details / Summary / Readability panels.
 *
 * The panels are rendered server-side and injected into the metabox, so the
 * request and its HTML are the actual contract between PHP and the editor. Testing
 * the endpoint directly is both faster and stricter than driving the metabox: the
 * assertion is on the markup the user will get, including the error codes the
 * panel switches on.
 *
 * Every response is `wp_send_json_success( wp_json_encode( $html ) )`, so `data` is
 * a JSON *string* that has to be parsed a second time. A spec that reads `data`
 * as an object sees `undefined` and silently passes.
 */
const { test, expect } = require( '@playwright/test' );
const {
	createPost,
	deletePost,
	seedIssues,
	getIssues,
	dismissIssue,
	flushStats,
	ensureScannablePostTypes,
	restoreOptionSnapshot,
	ajaxNonce,
} = require( './e2e-fixtures' );

const PREFIX = 'edac-ajax';
let ajaxNonceValue;

/**
 * Call admin-ajax with an explicit query, returning its parsed JSON body.
 *
 * @param {Object} page   Playwright page.
 * @param {Object} params Query params, including action and nonce.
 * @return {Promise<{ httpOk: boolean, body: Object }>} Raw response.
 */
async function adminAjax( page, params ) {
	const query = new URLSearchParams( params );
	const res = await page.request.get( `/wp-admin/admin-ajax.php?${ query.toString() }` );
	const text = await res.text();
	let body = null;
	try {
		body = JSON.parse( text );
	} catch ( error ) {
		body = { raw: text };
	}
	return { httpOk: res.ok(), body };
}

/**
 * Call an admin-ajax action with the plugin's own nonce and parse the payload.
 *
 * @param {Object} page   Playwright page.
 * @param {string} action Action name.
 * @param {Object} params Extra query params.
 * @return {Promise<Object>} `{ httpOk, success, data, raw }`.
 */
async function ajax( page, action, params = {} ) {
	const result = await adminAjax( page, { action, ...params, nonce: ajaxNonceValue } );

	let data = result.body?.data;
	if ( typeof data === 'string' ) {
		try {
			data = JSON.parse( data );
		} catch ( error ) {
			// Leave it as the raw string; the caller asserts on it.
		}
	}

	return {
		httpOk: result.httpOk,
		success: Boolean( result.body?.success ),
		data,
		raw: result.body,
	};
}

/**
 * The error code from a `wp_send_json_error( WP_Error )` payload.
 *
 * WordPress has shipped both shapes (a list of `{ code, message }` entries and a
 * code-keyed map), so accept either rather than pinning one core version.
 *
 * @param {*} data Response `data`.
 * @return {string|undefined} Error code.
 */
function errorCode( data ) {
	if ( Array.isArray( data ) ) {
		return data[ 0 ]?.code;
	}
	if ( data && typeof data === 'object' ) {
		return Object.keys( data )[ 0 ];
	}
	return undefined;
}

test.describe( 'admin ajax panels', () => {
	let snapshot;
	let fixture;
	let dismissedFixture;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		snapshot = await ensureScannablePostTypes( page );

		fixture = await createPost( page, {
			title: `Ajax fixture ${ Date.now() }`,
			content: [
				'<h1>Ajax fixture</h1>',
				'<p>Some body copy for the scan and the readability check.</p>',
				`<img id="${ PREFIX }-img" src="/wp-content/plugins/accessibility-checker/assets/images/logo.svg">`,
				`<button id="${ PREFIX }-button"></button>`,
				`<a id="${ PREFIX }-link" href="/"></a>`,
			].join( '' ),
		} );
		const seeded = await seedIssues( page, fixture.id, [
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
				ruleId: 'empty_link',
				impact: 'error',
				html: `<a id="${ PREFIX }-link" href="/"></a>`,
				selector: `#${ PREFIX }-link`,
			},
		] );
		expect( seeded.body?.success ).toBe( true );

		dismissedFixture = await createPost( page, {
			title: `Ajax dismissed fixture ${ Date.now() }`,
			content: `<h1>Dismissed fixture</h1><button id="${ PREFIX }-dismissed"></button>`,
		} );
		await seedIssues( page, dismissedFixture.id, [
			{
				ruleId: 'empty_button',
				impact: 'error',
				html: `<button id="${ PREFIX }-dismissed"></button>`,
				selector: `#${ PREFIX }-dismissed`,
			},
		] );
		const rows = await getIssues( page, dismissedFixture.id );
		await dismissIssue( page, Number( rows[ 0 ].id ), { reason: 'remediated', comment: 'Fixed in the template.' } );

		await flushStats( page );
		ajaxNonceValue = await ajaxNonce( page );
		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		const page = await browser.newPage();
		await deletePost( page, fixture?.id );
		await deletePost( page, dismissedFixture?.id );
		await flushStats( page );
		await restoreOptionSnapshot( page, snapshot );
		await page.close();
	} );

	test( 'the details endpoint returns grouped rule markup, headings, highlight links and ignore controls', async ( { page } ) => {
		const response = await ajax( page, 'edac_details_ajax', { post_id: fixture.id } );
		const data = typeof response.data === 'string' ? response.data : '';

		await test.step( 'the details endpoint returns grouped rule markup', async () => {
			expect.soft( response.success ).toBe( true );
			expect.soft( data ).toContain( 'edac-details-rule' );
		} );

		await test.step( 'the details endpoint includes a heading per failing rule', async () => {
			expect.soft( data ).toContain( 'edac-details-rule-heading-empty_button' );
			expect.soft( data ).toContain( 'edac-details-rule-heading-img_alt_missing' );
		} );

		await test.step( 'the details endpoint links each issue to its front-end highlight', async () => {
			expect.soft( data ).toContain( 'edac-details-rule-records-record-actions-highlight-front' );
			expect.soft( data ).toContain( 'edac=' );
		} );

		await test.step( 'the details endpoint exposes an ignore control per issue', async () => {
			expect.soft( data ).toContain( 'edac-details-rule-records-record-actions-ignore' );
			expect.soft( data ).toContain( 'aria-expanded="false"' );
		} );
	} );

	test( 'the details endpoint reports dismissed issues with their comment and reopen action', async ( { page } ) => {
		await flushStats( page );
		const response = await ajax( page, 'edac_details_ajax', { post_id: dismissedFixture.id } );
		const data = typeof response.data === 'string' ? response.data : '';

		await test.step( 'the details endpoint reports how many issues were dismissed', async () => {
			expect.soft( response.success ).toBe( true );
			expect.soft( data ).toContain( 'Dismissed Issue' );
		} );

		await test.step( 'the details endpoint renders the stored comment on a dismissed issue', async () => {
			expect.soft( data ).toContain( 'Fixed in the template.' );
		} );

		await test.step( 'the details endpoint offers a reopen action on a dismissed issue', async () => {
			expect.soft( data ).toMatch( /data-action="disable"/ );
			expect.soft( data ).toContain( 'Reopen Issue' );
		} );
	} );

	test( 'the details and summary endpoints reject a bad nonce', async ( { page } ) => {
		const details = await adminAjax( page, {
			action: 'edac_details_ajax',
			post_id: fixture.id,
			nonce: 'not-a-nonce',
		} );
		expect( details.body?.success ).toBe( false );
		expect( String( errorCode( details.body?.data ) ) ).toBe( '-1' );

		const summary = await adminAjax( page, {
			action: 'edac_summary_ajax',
			post_id: fixture.id,
			nonce: 'bad',
		} );
		expect( summary.body?.success ).toBe( false );
		expect( String( errorCode( summary.body?.data ) ) ).toBe( '-1' );
	} );

	test( 'the details endpoint requires a post id', async ( { page } ) => {
		const result = await adminAjax( page, {
			action: 'edac_details_ajax',
			nonce: ajaxNonceValue,
		} );

		expect( result.body?.success ).toBe( false );
		expect( String( errorCode( result.body?.data ) ) ).toBe( '-2' );
	} );

	test( 'the summary endpoint returns the passed-checks markup and simplified summary guidance', async ( { page } ) => {
		const response = await ajax( page, 'edac_summary_ajax', { post_id: fixture.id } );
		const content = response.data?.content || '';

		await test.step( 'the summary endpoint returns the passed-checks markup', async () => {
			expect.soft( response.success ).toBe( true );
			expect.soft( content ).toContain( 'edac-summary' );
			expect.soft( content ).toMatch( /Passed|passed/ );
		} );

		await test.step( 'the summary endpoint includes the simplified summary guidance', async () => {
			expect.soft( content ).toContain( 'Simplified summary' );
		} );
	} );

	test( 'the readability endpoint returns a grade or a missing-summary message', async ( { page } ) => {
		const response = await ajax( page, 'edac_readability_ajax', { post_id: fixture.id } );

		await test.step( 'the readability endpoint returns a grade', async () => {
			expect.soft( response.success ).toBe( true );
			expect.soft( response.data ).toMatch( /grade|Grade|reading/i );
		} );

		await test.step( 'the readability endpoint reports a missing summary', async () => {
			expect.soft( response.data ).toMatch(
				/does not contain enough content|not necessary|higher than 9th grade/i
			);
		} );
	} );
} );
