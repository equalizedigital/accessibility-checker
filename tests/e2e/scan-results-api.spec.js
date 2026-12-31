/**
 * Stored scan results: what the scanner's REST route accepts, how it stores and
 * replaces issues across rescans, how the summary is derived from them, and when
 * stored issues are cleared.
 *
 * Every test seeds results through `post-scan-results/<id>`, the same route the block
 * editor's scan posts to, so the outcome does not depend on how long a real scan
 * takes. See e2e-fixtures.js for why no seeded post is ever opened in the editor.
 */
const { test, expect } = require( '@playwright/test' );
const {
	API,
	uid,
	rest,
	createPost,
	deletePost,
	violation,
	seededFixture,
	seedScan,
	sidebarData,
	issueRows,
	rowFor,
	postDismiss,
} = require( './e2e-fixtures' );

/**
 * Create a page from a seeded fixture and store its results.
 *
 * @param {Object} page Playwright page.
 * @return {Promise<{post: Object, fixture: Object, seeded: Object}>} Post, fixture and the seed response.
 */
async function seededPage( page ) {
	const fixture = seededFixture( uid() );
	const post = await createPost( page, { title: `Scan results ${ uid() }`, content: fixture.content } );
	const seeded = await seedScan( page, post.id, fixture.violations );
	return { post, fixture, seeded };
}

test.describe( 'stored scan results', () => {
	let post;
	let fixture;
	let seeded;
	let data;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		( { post, fixture, seeded } = await seededPage( page ) );
		// Add one contrast failure on top of the fixture, so contrast is counted separately.
		const contrast = violation( 'color_contrast_failure', {
			selector: `#${ fixture.ids.justified }`,
			html: '<p>Justified copy for the fixture.</p>',
		} );
		seeded = await seedScan( page, post.id, [ ...fixture.violations, contrast ] );
		data = ( await sidebarData( page, post.id ) ).body.data;
		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		const page = await browser.newPage();
		await deletePost( page, post );
		await page.close();
	} );

	test( 'storing results answers with the post id and a timestamp', async () => {
		expect( seeded.status ).toBe( 200 );
		expect( seeded.body.success ).toBe( true );
		expect( seeded.body.id ).toBe( post.id );
		expect( typeof seeded.body.timestamp ).toBe( 'number' );
		// Server time, so allow generous clock skew between Node and PHP-WASM.
		expect( Math.abs( seeded.body.timestamp - ( Date.now() / 1000 ) ) ).toBeLessThan( 3600 );
	} );

	test( 'issues are grouped into errors and warnings by rule', async () => {
		expect( data.post_id ).toBe( post.id );

		const errorSlugs = data.details.errors.map( ( rule ) => rule.slug );
		const warningSlugs = data.details.warnings.map( ( rule ) => rule.slug );

		expect( errorSlugs ).toEqual( expect.arrayContaining( [
			'empty_button',
			'empty_link',
			'incorrect_heading_order',
			'color_contrast_failure',
		] ) );
		expect( errorSlugs ).toHaveLength( 4 );
		expect( warningSlugs ).toEqual( [ 'text_justified' ] );

		for ( const rule of [ ...data.details.errors, ...data.details.warnings ] ) {
			expect( rule.count, rule.slug ).toBe( 1 );
		}
	} );

	test( 'the summary counts contrast problems apart from other problems', async () => {
		expect( data.summary.errors ).toBe( 3 );
		expect( data.summary.contrast_errors ).toBe( 1 );
		expect( data.summary.warnings ).toBe( 1 );
		expect( data.summary.ignored ).toBe( 0 );
	} );

	test( 'the passed-checks percentage is the share of rules with no open issues', async () => {
		const total = data.details.errors.length + data.details.warnings.length + data.details.passed.length;
		expect( total ).toBeGreaterThan( 5 );
		expect( data.summary.passed_tests ).toBe( Math.round( ( data.details.passed.length / total ) * 100 ) );

		const passedSlugs = data.details.passed.map( ( rule ) => rule.slug );
		expect( passedSlugs ).not.toContain( 'empty_button' );
		expect( passedSlugs ).not.toContain( 'text_justified' );
	} );

	test( 'the PHP rule type wins over the impact the scanner reported', async () => {
		const rows = issueRows( data );
		// Seeded as impact "minor", stored as the rule's type.
		expect( rows.find( ( row ) => 'empty_button' === row.rule ).ruletype ).toBe( 'error' );
		// Seeded as impact "critical", stored as the rule's type.
		expect( rows.find( ( row ) => 'text_justified' === row.rule ).ruletype ).toBe( 'warning' );
	} );

	test( 'each rule with issues carries its WCAG criterion and link', async () => {
		const button = data.details.errors.find( ( rule ) => 'empty_button' === rule.slug );
		expect( button.wcag ).toBe( '4.1.2' );
		expect( button.wcag_title ).toBe( 'Name, Role, Value' );
		expect( button.wcag_url ).toMatch( /^https:\/\/www\.w3\.org\/TR\/WCAG2\d\/#name-role-value$/ );
	} );

	test( 'each stored row keeps the selector and the offending markup', async () => {
		const row = issueRows( data ).find( ( item ) => 'empty_button' === item.rule );
		expect( row.selector ).toBe( `#${ fixture.ids.button }` );
		expect( row.object ).toContain( fixture.ids.button );
		expect( String( row.ignre ) ).toBe( '0' );
		expect( Number( row.id ) ).toBeGreaterThan( 0 );
	} );
} );

test.describe( 'rescanning a post', () => {
	let post;
	let fixture;

	test.beforeEach( async ( { page } ) => {
		( { post, fixture } = await seededPage( page ) );
	} );

	test.afterEach( async ( { page } ) => {
		await deletePost( page, post );
	} );

	test( 'resubmitting the same results keeps the same issue ids', async ( { page } ) => {
		const before = issueRows( ( await sidebarData( page, post.id ) ).body.data );

		const again = await seedScan( page, post.id, fixture.violations );
		expect( again.status ).toBe( 200 );

		const after = issueRows( ( await sidebarData( page, post.id ) ).body.data );
		expect( after ).toHaveLength( before.length );
		expect( after.map( ( row ) => row.id ).sort() ).toEqual( before.map( ( row ) => row.id ).sort() );
	} );

	test( 'the same violation reported twice in one scan is stored once', async ( { page } ) => {
		const button = fixture.violations.find( ( item ) => 'empty_button' === item.ruleId );
		await seedScan( page, post.id, [ button, button ] );

		const rows = issueRows( ( await sidebarData( page, post.id ) ).body.data );
		expect( rows ).toHaveLength( 1 );
		expect( rows[ 0 ].rule ).toBe( 'empty_button' );
	} );

	test( 'two elements failing the same rule are stored as two issues', async ( { page } ) => {
		const second = violation( 'empty_button', { selector: '#another-empty-button', html: '<button id="another-empty-button"></button>' } );
		await seedScan( page, post.id, [ ...fixture.violations, second ] );

		const { body } = await sidebarData( page, post.id );
		const button = body.data.details.errors.find( ( rule ) => 'empty_button' === rule.slug );
		expect( button.count ).toBe( 2 );
		expect( body.data.summary.errors ).toBe( 4 );
	} );

	test( 'an issue the next scan no longer finds is removed', async ( { page } ) => {
		const withoutLink = fixture.violations.filter( ( item ) => 'empty_link' !== item.ruleId );
		await seedScan( page, post.id, withoutLink );

		const { body } = await sidebarData( page, post.id );
		const rules = issueRows( body.data ).map( ( row ) => row.rule );
		expect( rules ).not.toContain( 'empty_link' );
		expect( rules ).toHaveLength( 3 );
		expect( body.data.details.passed.map( ( rule ) => rule.slug ) ).toContain( 'empty_link' );
	} );

	test( 'a dismissed issue stays dismissed when a rescan finds it again', async ( { page } ) => {
		const row = await rowFor( page, post.id, 'empty_button' );
		expect( ( await postDismiss( page, row.id, { action: 'dismiss', reason: 'false_positive' } ) ).status ).toBe( 200 );

		await seedScan( page, post.id, fixture.violations );

		const after = await rowFor( page, post.id, 'empty_button' );
		expect( after.id ).toBe( row.id );
		expect( String( after.ignre ) ).toBe( '1' );
		expect( after.ignre_reason ).toBe( 'false_positive' );
	} );

	test( 'a dismissed issue that is fixed and later comes back is open again', async ( { page } ) => {
		const row = await rowFor( page, post.id, 'empty_button' );
		await postDismiss( page, row.id, { action: 'dismiss', reason: 'remediated' } );

		// Fixed: the next scan does not report it, so the row (and its dismissal) goes.
		await seedScan( page, post.id, fixture.violations.filter( ( item ) => 'empty_button' !== item.ruleId ) );
		// Reintroduced: it is a new issue, not the old dismissed one.
		await seedScan( page, post.id, fixture.violations );

		const after = await rowFor( page, post.id, 'empty_button' );
		expect( String( after.ignre ) ).toBe( '0' );
		// A fresh row. MySQL never reuses an AUTO_INCREMENT id, and the old row was not
		// the newest one, so SQLite's max-rowid reuse cannot hand it back either.
		expect( after.id ).not.toBe( row.id );
	} );

	test( 'violations for rules the plugin does not know are ignored', async ( { page } ) => {
		const unknown = violation( 'not_a_real_rule', { selector: '#nope', html: '<div id="nope"></div>' } );
		const res = await seedScan( page, post.id, [ ...fixture.violations, unknown ] );
		expect( res.status ).toBe( 200 );

		const rules = issueRows( ( await sidebarData( page, post.id ) ).body.data ).map( ( row ) => row.rule );
		expect( rules ).not.toContain( 'not_a_real_rule' );
		expect( rules ).toHaveLength( 4 );
	} );

	test( 'a scan that finds nothing clears every issue and passes every check', async ( { page } ) => {
		await seedScan( page, post.id, [] );

		const { body } = await sidebarData( page, post.id );
		expect( issueRows( body.data ) ).toHaveLength( 0 );
		expect( body.data.summary.errors ).toBe( 0 );
		expect( body.data.summary.warnings ).toBe( 0 );
		expect( body.data.summary.passed_tests ).toBe( 100 );
	} );
} );

test.describe( 'rejected scan results', () => {
	let post;
	let fixture;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		( { post, fixture } = await seededPage( page ) );
		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		const page = await browser.newPage();
		await deletePost( page, post );
		await page.close();
	} );

	test( 'a scan that did not complete leaves the stored results alone', async ( { page } ) => {
		const before = issueRows( ( await sidebarData( page, post.id ) ).body.data );

		const res = await seedScan( page, post.id, [], { isFailure: true } );
		expect( res.status ).toBe( 422 );
		expect( res.body.success ).toBe( false );

		const after = issueRows( ( await sidebarData( page, post.id ) ).body.data );
		expect( after.map( ( row ) => row.id ).sort() ).toEqual( before.map( ( row ) => row.id ).sort() );
	} );

	test( 'a request with no violations field is rejected', async ( { page } ) => {
		const res = await rest( page, 'POST', `${ API }/post-scan-results/${ post.id }`, { densityMetrics: {} } );
		expect( res.status ).toBe( 400 );
		expect( issueRows( ( await sidebarData( page, post.id ) ).body.data ) ).toHaveLength( fixture.violations.length );
	} );

	test( 'results for a post that does not exist are refused', async ( { page } ) => {
		const res = await seedScan( page, 987654321, fixture.violations );
		expect( res.status ).toBe( 403 );
	} );

	test( 'results for a post type that is not scanned are refused', async ( { page } ) => {
		// A synced pattern (wp_block) is never in "Post Types To Be Checked".
		const pattern = await createPost( page, { type: 'blocks', title: `Pattern ${ uid() }`, content: '<button></button>' } );
		try {
			const res = await seedScan( page, pattern.id, fixture.violations );
			expect( res.status ).toBe( 400 );
			expect( res.body.message ).toMatch( /not set to be scanned/ );
		} finally {
			await deletePost( page, pattern );
		}
	} );

	test( 'a request without a REST nonce is refused', async ( { page } ) => {
		const res = await rest( page, 'POST', `${ API }/post-scan-results/${ post.id }`, { violations: [] }, { nonce: '' } );
		expect( res.status ).toBe( 401 );
		expect( issueRows( ( await sidebarData( page, post.id ) ).body.data ) ).toHaveLength( fixture.violations.length );
	} );
} );

test.describe( 'a post with no stored results', () => {
	test( 'a post that was never scanned reports zeroed defaults', async ( { page } ) => {
		const fresh = await createPost( page, { title: `Never scanned ${ uid() }`, content: '<p>Hello.</p>' } );
		try {
			const { status, body } = await sidebarData( page, fresh.id );
			expect( status ).toBe( 200 );
			expect( body.data.summary ).toMatchObject( {
				passed_tests: 0,
				errors: 0,
				contrast_errors: 0,
				warnings: 0,
				ignored: 0,
			} );
			expect( issueRows( body.data ) ).toHaveLength( 0 );
			expect( body.data.readability.simplified_summary ).toBe( '' );
		} finally {
			await deletePost( page, fresh );
		}
	} );
} );

test.describe( 'clearing stored issues', () => {
	let post;
	let fixture;

	test.beforeEach( async ( { page } ) => {
		( { post, fixture } = await seededPage( page ) );
	} );

	test.afterEach( async ( { page } ) => {
		await deletePost( page, post );
	} );

	test( 'clear-issues with flush removes every issue for the post', async ( { page } ) => {
		const res = await rest( page, 'POST', `${ API }/clear-issues/${ post.id }`, { flush: true } );
		expect( res.status ).toBe( 200 );
		expect( res.body.success ).toBe( true );
		expect( res.body.flushed ).toBe( true );
		expect( issueRows( ( await sidebarData( page, post.id ) ).body.data ) ).toHaveLength( 0 );
	} );

	test( 'clear-issues without flush reports success and keeps the issues', async ( { page } ) => {
		const res = await rest( page, 'POST', `${ API }/clear-issues/${ post.id }`, {} );
		expect( res.status ).toBe( 200 );
		expect( res.body.flushed ).toBe( false );
		expect( issueRows( ( await sidebarData( page, post.id ) ).body.data ) ).toHaveLength( fixture.violations.length );
	} );

	test( 'moving a page to the trash from the Pages screen clears its issues', async ( { page } ) => {
		await page.goto( '/wp-admin/edit.php?post_type=page', { waitUntil: 'domcontentloaded' } );
		const trashLink = page.locator( `#post-${ post.id } a.submitdelete` );
		await expect( trashLink ).toHaveCount( 1 );

		await page.goto( await trashLink.getAttribute( 'href' ), { waitUntil: 'domcontentloaded' } );

		// Trashed, not deleted: the post still exists, its issues do not.
		const { status, body } = await sidebarData( page, post.id );
		expect( status ).toBe( 200 );
		expect( issueRows( body.data ) ).toHaveLength( 0 );
	} );

	test( 'moving a page to the trash over REST, as the block editor does, clears its issues', async ( { page } ) => {
		const trashed = await rest( page, 'DELETE', `/wp/v2/pages/${ post.id }` );
		expect( trashed.status ).toBe( 200 );
		expect( trashed.body.status ).toBe( 'trash' );

		// Read and validate the sidebar response before marking the known failure, so an
		// error response fails the test as a setup error rather than the expected failure.
		const sidebar = await sidebarData( page, post.id );
		expect( sidebar.status ).toBe( 200 );

		// Probable bug. The purge is hooked from EDAC\Admin\Admin (wp_trash_post, and
		// save_post via Post_Save, whose comment says it exists for Gutenberg), but that
		// class is only set up when is_admin() is true, and a REST request is not. The block
		// editor trashes over REST, so its issues stay counted in the site stats. The
		// orphaned-issues cron does not catch it either: it only looks for posts that are
		// gone or not scannable.
		test.fail( true, 'Probable bug: trashing over REST leaves the post\'s issues behind' );
		expect( issueRows( sidebar.body.data ) ).toHaveLength( 0 );
	} );
} );
