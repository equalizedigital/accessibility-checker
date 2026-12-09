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
} = require( './e2e-fixtures' );

const PREFIX = 'edac-ajax';

/**
 * Call an admin-ajax action with the plugin's own nonce and parse the payload.
 *
 * @param {Object} page   Playwright page.
 * @param {string} action Action name.
 * @param {Object} params Extra query params.
 * @return {Promise<Object>} `{ httpOk, success, data, raw }`.
 */
async function ajax( page, action, params = {} ) {
	const nonce = await page.evaluate( () => window.edac_script_vars?.nonce || null );

	const result = await page.evaluate(
		async ( args ) => {
			const query = new URLSearchParams( { action: args.action, ...args.params } );
			if ( args.nonce ) {
				query.set( 'nonce', args.nonce );
			}
			const res = await fetch( `/wp-admin/admin-ajax.php?${ query.toString() }`, {
				credentials: 'same-origin',
			} );
			const text = await res.text();
			let body = null;
			try {
				body = JSON.parse( text );
			} catch ( error ) {
				body = { raw: text };
			}
			return { ok: res.ok, body };
		},
		{ action, params, nonce }
	);

	let data = result.body?.data;
	if ( typeof data === 'string' ) {
		try {
			data = JSON.parse( data );
		} catch ( error ) {
			// Leave it as the raw string; the caller asserts on it.
		}
	}

	return {
		httpOk: result.ok,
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
		await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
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

	test( 'the details endpoint returns grouped rule markup', async ( { page } ) => {
		await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
		const response = await ajax( page, 'edac_details_ajax', { post_id: fixture.id } );

		expect( response.success ).toBe( true );
		expect( response.data ).toContain( 'edac-details-rule' );
	} );

	test( 'the details endpoint includes a heading per failing rule', async ( { page } ) => {
		await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
		const response = await ajax( page, 'edac_details_ajax', { post_id: fixture.id } );

		expect( response.data ).toContain( 'edac-details-rule-heading-empty_button' );
		expect( response.data ).toContain( 'edac-details-rule-heading-img_alt_missing' );
	} );

	test( 'the details endpoint links each issue to its front-end highlight', async ( { page } ) => {
		await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
		const response = await ajax( page, 'edac_details_ajax', { post_id: fixture.id } );

		expect( response.data ).toContain( 'edac-details-rule-records-record-actions-highlight-front' );
		expect( response.data ).toContain( 'edac=' );
	} );

	test( 'the details endpoint exposes an ignore control per issue', async ( { page } ) => {
		await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
		const response = await ajax( page, 'edac_details_ajax', { post_id: fixture.id } );

		expect( response.data ).toContain( 'edac-details-rule-records-record-actions-ignore' );
		expect( response.data ).toContain( 'aria-expanded="false"' );
	} );

	test( 'the details endpoint reports how many issues were dismissed', async ( { page } ) => {
		await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
		await flushStats( page );
		const response = await ajax( page, 'edac_details_ajax', { post_id: dismissedFixture.id } );

		expect( response.success ).toBe( true );
		expect( response.data ).toContain( 'Dismissed Issue' );
	} );

	test( 'the details endpoint renders the stored comment on a dismissed issue', async ( { page } ) => {
		await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
		const response = await ajax( page, 'edac_details_ajax', { post_id: dismissedFixture.id } );

		expect( response.data ).toContain( 'Fixed in the template.' );
	} );

	test( 'the details endpoint offers a reopen action on a dismissed issue', async ( { page } ) => {
		await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
		const response = await ajax( page, 'edac_details_ajax', { post_id: dismissedFixture.id } );

		expect( response.data ).toMatch( /data-action="disable"/ );
		expect( response.data ).toContain( 'Reopen Issue' );
	} );

	test( 'the details endpoint rejects a bad nonce', async ( { page } ) => {
		await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
		const nonce = 'not-a-nonce';
		const result = await page.evaluate(
			async ( args ) => {
				const res = await fetch(
					`/wp-admin/admin-ajax.php?action=edac_details_ajax&post_id=${ args.postId }&nonce=${ args.nonce }`,
					{ credentials: 'same-origin' }
				);
				return res.json();
			},
			{ postId: fixture.id, nonce }
		);

		expect( result.success ).toBe( false );
		expect( String( errorCode( result.data ) ) ).toBe( '-1' );
	} );

	test( 'the details endpoint requires a post id', async ( { page } ) => {
		await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
		const nonce = await page.evaluate( () => window.edac_script_vars.nonce );
		const result = await page.evaluate(
			async ( args ) => {
				const res = await fetch( `/wp-admin/admin-ajax.php?action=edac_details_ajax&nonce=${ args.nonce }`, {
					credentials: 'same-origin',
				} );
				return res.json();
			},
			{ nonce }
		);

		expect( result.success ).toBe( false );
		expect( String( errorCode( result.data ) ) ).toBe( '-2' );
	} );

	test( 'the summary endpoint returns the passed-checks markup', async ( { page } ) => {
		await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
		const response = await ajax( page, 'edac_summary_ajax', { post_id: fixture.id } );

		expect( response.success ).toBe( true );
		expect( response.data.content ).toContain( 'edac-summary' );
		expect( response.data.content ).toMatch( /Passed|passed/ );
	} );

	test( 'the summary endpoint includes the simplified summary guidance', async ( { page } ) => {
		await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
		const response = await ajax( page, 'edac_summary_ajax', { post_id: fixture.id } );

		expect( response.data.content ).toContain( 'Simplified summary' );
	} );

	test( 'the readability endpoint returns a grade', async ( { page } ) => {
		await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
		const response = await ajax( page, 'edac_readability_ajax', { post_id: fixture.id } );

		expect( response.success ).toBe( true );
		expect( response.data ).toMatch( /grade|Grade|reading/i );
	} );

	test( 'the readability endpoint reports a missing summary', async ( { page } ) => {
		await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
		const response = await ajax( page, 'edac_readability_ajax', { post_id: fixture.id } );

		expect( response.data ).toMatch( /does not contain enough content|not necessary|higher than 9th grade/i );
	} );

	test( 'the summary endpoint rejects a bad nonce', async ( { page } ) => {
		await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
		const result = await page.evaluate(
			async ( args ) => {
				const res = await fetch(
					`/wp-admin/admin-ajax.php?action=edac_summary_ajax&post_id=${ args.postId }&nonce=bad`,
					{ credentials: 'same-origin' }
				);
				return res.json();
			},
			{ postId: fixture.id }
		);

		expect( result.success ).toBe( false );
		expect( String( errorCode( result.data ) ) ).toBe( '-1' );
	} );
} );
