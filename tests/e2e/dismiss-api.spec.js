/**
 * Dismissing and reopening issues through the REST route the meta box, the editor
 * sidebar and the front-end highlighter all post to, and what a dismissal changes in
 * the counts and panels a user sees afterwards.
 *
 * The UI round trip (meta box Details tab) is already covered by dismiss.spec.js; these
 * pin down the contract behind it: input handling, the stored fields, the effect on the
 * summary, and the requests it must refuse.
 */
const { test, expect } = require( '@playwright/test' );
const {
	uid,
	createPost,
	deletePost,
	seededFixture,
	seedScan,
	sidebarData,
	rowFor,
	postDismiss,
	ajaxNonce,
	metaBoxAjax,
	currentUsername,
} = require( './e2e-fixtures' );

test.describe( 'dismissing an issue over REST', () => {
	let post;
	let fixture;

	test.beforeEach( async ( { page } ) => {
		fixture = seededFixture( uid() );
		post = await createPost( page, { title: `Dismiss API ${ uid() }`, content: fixture.content } );
		await seedScan( page, post.id, fixture.violations );
	} );

	test.afterEach( async ( { page } ) => {
		await deletePost( page, post );
	} );

	test( 'a dismissal records who, when, why and the comment', async ( { page } ) => {
		const username = await currentUsername( page );
		const row = await rowFor( page, post.id, 'empty_button' );
		const res = await postDismiss( page, row.id, {
			action: 'dismiss',
			reason: 'accessible',
			comment: 'Checked with a screen reader.',
		} );

		expect( res.status ).toBe( 200 );
		expect( res.body.success ).toBe( true );
		expect( res.body.issue_id ).toBe( Number( row.id ) );
		expect( res.body.ignre ).toBe( true );
		expect( res.body.ignre_global ).toBe( 0 );
		expect( res.body.ignre_reason ).toBe( 'accessible' );
		expect( res.body.ignre_comment ).toBe( 'Checked with a screen reader.' );
		expect( res.body.ignre_user_name ).toBe( username );
		expect( res.body.ignre_date ).not.toBe( '' );

		const stored = await rowFor( page, post.id, 'empty_button' );
		expect( String( stored.ignre ) ).toBe( '1' );
		expect( stored.ignre_reason ).toBe( 'accessible' );
		expect( stored.ignre_user_name ).toBe( username );
	} );

	test( 'a dismissed issue moves from the problem count to the dismissed count', async ( { page } ) => {
		const before = ( await sidebarData( page, post.id ) ).body.data.summary;
		const row = await rowFor( page, post.id, 'empty_button' );

		expect( ( await postDismiss( page, row.id, { action: 'dismiss', reason: 'false_positive' } ) ).status ).toBe( 200 );
		// The summary is regenerated when the panel asks for it, as the meta box does after a dismissal.
		const nonce = await ajaxNonce( page );
		await metaBoxAjax( page, 'edac_summary_ajax', post.id, nonce );

		const after = ( await sidebarData( page, post.id ) ).body.data.summary;
		expect( after.errors ).toBe( before.errors - 1 );
		expect( after.ignored ).toBe( before.ignored + 1 );
		expect( after.warnings ).toBe( before.warnings );
		// The fixture's only empty_button issue is now dismissed, so that rule passes.
		expect( after.passed_tests ).toBeGreaterThan( before.passed_tests );
	} );

	test( 'reopening clears the reason, comment, user and date', async ( { page } ) => {
		const row = await rowFor( page, post.id, 'empty_link' );
		expect( ( await postDismiss( page, row.id, { action: 'dismiss', reason: 'remediated', comment: 'Fixed in theme.' } ) ).status ).toBe( 200 );

		const res = await postDismiss( page, row.id, { action: 'undismiss' } );
		expect( res.status ).toBe( 200 );
		expect( res.body.ignre ).toBe( false );
		expect( res.body.ignre_reason ).toBeNull();
		expect( res.body.ignre_comment ).toBeNull();
		expect( res.body.ignre_user_name ).toBe( '' );

		const stored = await rowFor( page, post.id, 'empty_link' );
		expect( String( stored.ignre ) ).toBe( '0' );
		expect( stored.ignre_reason ?? '' ).toBe( '' );
		expect( stored.ignre_comment ?? '' ).toBe( '' );
	} );

	for ( const [ action, dismissed ] of [ [ 'enable', true ], [ 'ignore', true ], [ 'disable', false ], [ 'unignore', false ] ] ) {
		test( `the legacy "${ action }" action still ${ dismissed ? 'dismisses' : 'reopens' }`, async ( { page } ) => {
			const row = await rowFor( page, post.id, 'incorrect_heading_order' );
			if ( ! dismissed ) {
				expect( ( await postDismiss( page, row.id, { action: 'dismiss' } ) ).status ).toBe( 200 );
			}

			const res = await postDismiss( page, row.id, { action } );
			expect( res.status ).toBe( 200 );
			expect( res.body.ignre ).toBe( dismissed );
			expect( String( ( await rowFor( page, post.id, 'incorrect_heading_order' ) ).ignre ) ).toBe( dismissed ? '1' : '0' );
		} );
	}

	test( 'an unknown action is rejected and changes nothing', async ( { page } ) => {
		const row = await rowFor( page, post.id, 'empty_button' );
		const res = await postDismiss( page, row.id, { action: 'delete' } );
		expect( res.status ).toBe( 400 );
		expect( res.body.code ).toBe( 'rest_invalid_param' );
		expect( String( ( await rowFor( page, post.id, 'empty_button' ) ).ignre ) ).toBe( '0' );
	} );

	test( 'a request with no action is rejected', async ( { page } ) => {
		const row = await rowFor( page, post.id, 'empty_button' );
		const res = await postDismiss( page, row.id, { reason: 'accessible' } );
		expect( res.status ).toBe( 400 );
		expect( res.body.code ).toBe( 'rest_missing_callback_param' );
	} );

	test( 'markup in a comment is stripped to the allowed tags and stored escaped', async ( { page } ) => {
		const row = await rowFor( page, post.id, 'empty_button' );
		const res = await postDismiss( page, row.id, {
			action: 'dismiss',
			reason: 'accessible',
			comment: 'Tom & Jerry <strong>ok</strong><script>alert(1)</script><img src=x onerror=alert(2)>',
		} );

		expect( res.status ).toBe( 200 );
		const comment = res.body.ignre_comment;
		expect( comment ).not.toMatch( /<script|<img|onerror/i );
		expect( comment ).toContain( 'Tom &amp; Jerry' );
		expect( comment ).toContain( '&lt;strong&gt;ok&lt;/strong&gt;' );
	} );

	test( 'the meta box shows the saved comment as plain text, not markup', async ( { page } ) => {
		const row = await rowFor( page, post.id, 'empty_button' );
		expect( ( await postDismiss( page, row.id, { action: 'dismiss', reason: 'accessible', comment: 'Tom & Jerry <em>said</em> so' } ) ).status ).toBe( 200 );

		const nonce = await ajaxNonce( page );
		const details = await metaBoxAjax( page, 'edac_details_ajax', post.id, nonce );
		expect( details.success ).toBe( true );

		// Parse the panel the way the browser would and read the textarea's value.
		const value = await page.evaluate( ( { html, id } ) => {
			const doc = new DOMParser().parseFromString( html, 'text/html' );
			return doc.querySelector( `#edac-details-rule-records-record-ignore-comment-${ id }` )?.value ?? null;
		}, { html: details.html, id: row.id } );

		expect( value ).toBe( 'Tom & Jerry <em>said</em> so' );
	} );

	test( 'the meta box Details panel shows the dismissed count next to the open count', async ( { page } ) => {
		const row = await rowFor( page, post.id, 'empty_button' );
		expect( ( await postDismiss( page, row.id, { action: 'dismiss', reason: 'accessible' } ) ).status ).toBe( 200 );

		const nonce = await ajaxNonce( page );
		const { html } = await metaBoxAjax( page, 'edac_details_ajax', post.id, nonce );

		const counts = await page.evaluate( ( markup ) => {
			const doc = new DOMParser().parseFromString( markup, 'text/html' );
			const heading = doc.querySelector( '#edac-details-rule-heading-empty_button' );
			const rule = heading?.closest( '.edac-details-rule' );
			return {
				open: rule?.querySelector( '.edac-details-rule-count' )?.textContent.replace( /\D/g, '' ),
				dismissed: rule?.querySelector( '.edac-details-rule-count-ignore' )?.textContent.trim(),
			};
		}, html );

		expect( counts.open ).toBe( '0' );
		expect( counts.dismissed ).toBe( '1 Dismissed Issue' );
	} );

	test( 'dismissing across every page (largeBatch) needs a capability the free plugin does not grant', async ( { page } ) => {
		const row = await rowFor( page, post.id, 'empty_button' );
		const res = await postDismiss( page, row.id, { action: 'dismiss', largeBatch: true } );

		expect( res.status ).toBe( 403 );
		expect( String( ( await rowFor( page, post.id, 'empty_button' ) ).ignre ) ).toBe( '0' );
	} );

	test( 'issue id 0 is refused', async ( { page } ) => {
		// The route pattern accepts 0; the permission callback refuses any id below 1.
		const res = await postDismiss( page, 0, { action: 'dismiss' } );
		expect( res.status ).toBe( 403 );
	} );

	test( 'dismissing an issue id that does not exist is reported as not found', async ( { page } ) => {
		const res = await postDismiss( page, 987654321, { action: 'dismiss', reason: 'accessible' } );
		// Validate the response before marking the known failure: a server crash must
		// fail the test as a setup error, not count as the expected failure below.
		expect( res.status ).toBeLessThan( 500 );

		// Probable bug. For a user who can dismiss on any post (administrators always can),
		// the permission check never looks the issue up, and the single-row UPDATE matching
		// no row returns 0, not false, so the route answers success for an issue that does
		// not exist. The highlighter and meta box then report "dismissed" for nothing.
		test.fail( true, 'Probable bug: dismissing a missing issue answers success' );
		expect( res.status ).toBe( 404 );
	} );

	test( 'the sidebar data reflects a dismissal without the meta box refreshing it', async ( { page } ) => {
		const beforeRes = await sidebarData( page, post.id );
		expect( beforeRes.status ).toBe( 200 );
		const before = beforeRes.body.data.summary;
		const row = await rowFor( page, post.id, 'empty_button' );
		expect( ( await postDismiss( page, row.id, { action: 'dismiss', reason: 'accessible' } ) ).status ).toBe( 200 );

		// Read the second response before marking the known failure, so an error body
		// cannot throw away the expected-failure result.
		const afterRes = await sidebarData( page, post.id );
		expect( afterRes.status ).toBe( 200 );

		// Probable bug. sidebar-data reads the cached `_edac_summary` post meta, which only
		// Summary_Generator writes, and dismiss-issue never calls it. The meta box happens to
		// regenerate it (its edac_summary_ajax call does), so the counts look right in the
		// default setup; with "Block Editor Metabox" turned off nothing regenerates it, and
		// the sidebar's Problems / Dismissed cards stay at their pre-dismissal values.
		test.fail( true, 'Probable bug: the cached summary is not regenerated after a dismissal' );
		const after = afterRes.body.data.summary;
		expect( after.errors ).toBe( before.errors - 1 );
		expect( after.ignored ).toBe( before.ignored + 1 );
	} );

	// Worth a decision rather than a fix: the reason is only sanitized, never checked
	// against the registered reasons (IgnoreUI::get_reasons()), so any string is stored.
	// This pins the current behaviour so a change to it is deliberate.
	test( 'a reason outside the registered list is stored as sent', async ( { page } ) => {
		const row = await rowFor( page, post.id, 'empty_button' );
		const res = await postDismiss( page, row.id, { action: 'dismiss', reason: 'because-i-said-so' } );
		expect( res.status ).toBe( 200 );
		expect( ( await rowFor( page, post.id, 'empty_button' ) ).ignre_reason ).toBe( 'because-i-said-so' );
	} );
} );
