/**
 * Front-end highlighter — who is allowed to see it.
 *
 * The highlighter exposes stored issue data, including the HTML of elements the
 * visitor may not be allowed to see. These specs cover the gates that keep it off
 * pages and out of requests: password protection, non-scannable post types,
 * logged-out visitors, and the scanner-only query argument.
 */
const { test, expect } = require( '@playwright/test' );
const {
	createPost,
	deletePost,
	openHighlighter,
	withOptions,
	ensureScannablePostTypes,
	restoreOptionSnapshot,
	attemptAll,
} = require( './e2e-fixtures' );

const HIGHLIGHTER = '#edac-highlight-panel';

test.describe( 'highlighter access gates', () => {
	let snapshot;
	let fixture;
	let passwordFixture;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		snapshot = await ensureScannablePostTypes( page );

		fixture = await createPost( page, {
			title: `Gate fixture ${ Date.now() }`,
			content: '<h1>Gate fixture</h1><button id="gate-button"></button>',
		} );

		passwordFixture = await createPost( page, {
			title: `Password fixture ${ Date.now() }`,
			content: '<h1>Protected</h1>',
			password: 'secret',
		} );

		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		const page = await browser.newPage();
		try {
			await attemptAll( [
				() => deletePost( page, fixture?.id ),
				() => deletePost( page, passwordFixture?.id ),
				() => restoreOptionSnapshot( page, snapshot ),
			] );
		} finally {
			await page.close();
		}
	} );

	test( 'the highlighter is not enqueued on a non-scannable post type', async ( { page } ) => {
		await withOptions( page, { edac_post_types: [ 'post' ] }, async () => {
			await page.goto( fixture.link, { waitUntil: 'domcontentloaded' } );
			await expect( page.locator( HIGHLIGHTER ) ).toHaveCount( 0 );
		} );
	} );

	test( 'the highlighter is not enqueued in the scanner iframe mode', async ( { page } ) => {
		await page.goto( `${ fixture.link }${ fixture.link.includes( '?' ) ? '&' : '?' }edac_pageScanner=1`, {
			waitUntil: 'domcontentloaded',
		} );
		await expect( page.locator( HIGHLIGHTER ) ).toHaveCount( 0 );
	} );

	test( 'a password-protected page does not offer the highlighter', async ( { page } ) => {
		await page.goto( passwordFixture.link, { waitUntil: 'domcontentloaded' } );
		await expect( page.locator( 'form.post-password-form' ) ).toBeAttached();
		await expect( page.locator( HIGHLIGHTER ) ).toHaveCount( 0 );
	} );

	test( 'the highlighter data endpoint refuses a password-protected post', async ( { page } ) => {
		// This endpoint needs the `frontend-highlighter` nonce, which the front-end app
		// localises; the admin bundle's `edac_script_vars.nonce` is a different action.
		await openHighlighter( page, fixture.link );
		const nonce = await page.evaluate( () => window.edacFrontendHighlighterApp.nonce );

		const body = await page.evaluate(
			async ( args ) => {
				const res = await fetch(
					`/wp-admin/admin-ajax.php?action=edac_frontend_highlight_ajax&post_id=${ args.postId }&nonce=${ args.nonce }`,
					{ credentials: 'same-origin' }
				);
				return res.json();
			},
			{ postId: passwordFixture.id, nonce }
		);

		expect( body.success ).toBe( false );
	} );

	test( 'the highlighter data endpoint refuses a bad nonce', async ( { page } ) => {
		await page.goto( fixture.link, { waitUntil: 'domcontentloaded' } );

		const body = await page.evaluate(
			async ( args ) => {
				const res = await fetch(
					`/wp-admin/admin-ajax.php?action=edac_frontend_highlight_ajax&post_id=${ args.postId }&nonce=nope`,
					{ credentials: 'same-origin' }
				);
				return res.json();
			},
			{ postId: fixture.id }
		);

		expect( body.success ).toBe( false );
	} );

	test( 'the dismiss endpoint refuses a logged-out request', async ( { browser } ) => {
		// A fresh context has no cookies: the REST permission callback must reject it
		// before it can touch the issue row.
		const context = await browser.newContext( { storageState: { cookies: [], origins: [] } } );
		const page = await context.newPage();
		await page.goto( '/', { waitUntil: 'domcontentloaded' } );

		const response = await page.evaluate( async () => {
			const res = await fetch( '/wp-json/accessibility-checker/v1/dismiss-issue/1', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify( { action: 'dismiss', reason: 'false_positive' } ),
			} );
			return { status: res.status, body: await res.json() };
		} );

		expect( [ 401, 403 ] ).toContain( response.status );
		expect( response.body.code ).toBe( 'rest_forbidden' );
		await context.close();
	} );

	test( 'the clear-issues endpoint refuses a logged-out request', async ( { browser } ) => {
		const context = await browser.newContext( { storageState: { cookies: [], origins: [] } } );
		const page = await context.newPage();
		await page.goto( '/', { waitUntil: 'domcontentloaded' } );

		const response = await page.evaluate( async ( args ) => {
			const res = await fetch( `/wp-json/accessibility-checker/v1/clear-issues/${ args.id }`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify( { id: args.id, flush: true } ),
			} );
			return { status: res.status, body: await res.json() };
		}, { id: fixture.id } );

		expect( [ 401, 403 ] ).toContain( response.status );
		expect( response.body.code ).toBe( 'rest_forbidden' );
		await context.close();
	} );

	test( 'a feed does not carry the highlighter', async ( { page } ) => {
		await page.goto( '/feed/', { waitUntil: 'domcontentloaded' } );
		await expect( page.locator( HIGHLIGHTER ) ).toHaveCount( 0 );
	} );
} );
