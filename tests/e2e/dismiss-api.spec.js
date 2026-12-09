/**
 * Dismissing and reopening issues through the REST route the meta box, the editor
 * sidebar and the front-end highlighter all post to, and what a dismissal changes in
 * the counts and panels a user sees afterwards.
 *
 * The UI round trip (meta box Details tab) is already covered by dismiss.spec.js; these
 * pin down the contract behind it: input handling, the stored fields, the effect on the
 * summary, and the requests it must refuse.
 */
/* global process */
const { test, expect } = require( '@playwright/test' );
const {
	uid,
	createPost,
	deletePost,
	seededFixture,
	seedScan,
	rowFor,
	dismissIssue,
} = require( './scenario-helpers' );

const ADMIN_USER = process.env.E2E_ADMIN_USER || 'admin';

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
		const row = await rowFor( page, post.id, 'empty_button' );
		const res = await dismissIssue( page, row.id, {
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
		expect( res.body.ignre_user_name ).toBe( ADMIN_USER );
		expect( res.body.ignre_date ).not.toBe( '' );

		const stored = await rowFor( page, post.id, 'empty_button' );
		expect( String( stored.ignre ) ).toBe( '1' );
		expect( stored.ignre_reason ).toBe( 'accessible' );
		expect( stored.ignre_user_name ).toBe( ADMIN_USER );
	} );
} );
