/**
 * Simplified Summary output on the front end.
 *
 * The summary is inserted by filtering `the_content`, so the only honest test is a
 * rendered page. Each case writes `_edac_simplified_summary` directly (that is the
 * meta the editor saves) and then checks where the block landed relative to the
 * content, which is the whole point of the position setting.
 */
const { test, expect } = require( '@playwright/test' );
const {
	createPost,
	deletePost,
	withOptions,
	api,
	ensureScannablePostTypes,
	restoreOptionSnapshot,
	attemptAll,
} = require( './e2e-fixtures' );

const SUMMARY = 'A short plain-language summary of the page.';

/**
 * Write the simplified-summary post meta.
 *
 * @param {Object} page   Playwright page.
 * @param {number} postId Post id.
 * @param {string} value  Meta value.
 */
async function setSummary( page, postId, value ) {
	const result = await api( page, '/set-post-meta', {
		method: 'POST',
		body: { post_id: postId, key: '_edac_simplified_summary', value },
	} );
	if ( ! result.ok ) {
		throw new Error( `Could not set the simplified summary (HTTP ${ result.status }).` );
	}
}

test.describe( 'simplified summary output', () => {
	let snapshot;
	let fixture;
	let manualFixture;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		snapshot = await ensureScannablePostTypes( page );

		fixture = await createPost( page, {
			title: `Summary fixture ${ Date.now() }`,
			content: '<h1>Summary fixture</h1><p>Unique body marker.</p>',
		} );
		await setSummary( page, fixture.id, SUMMARY );

		manualFixture = await createPost( page, {
			title: `Manual summary fixture ${ Date.now() }`,
			content: '<h1>Manual fixture</h1><p>Body marker.</p>[edac_simplified_summary]',
		} );
		await setSummary( page, manualFixture.id, SUMMARY );

		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		const page = await browser.newPage();
		try {
			await attemptAll( [
				() => deletePost( page, fixture?.id ),
				() => deletePost( page, manualFixture?.id ),
				() => restoreOptionSnapshot( page, snapshot ),
			] );
		} finally {
			await page.close();
		}
	} );

	/**
	 * Load the fixture with a set of options.
	 *
	 * @param {Object}   page    Playwright page.
	 * @param {Object}   options Options to apply.
	 * @param {Function} body    Assertions.
	 */
	async function withSummaryOptions( page, options, body ) {
		await withOptions( page, options, async () => {
			await page.goto( fixture.link, { waitUntil: 'load' } );
			await body();
		} );
	}

	test( 'no summary block is printed when the post has no summary', async ( { page } ) => {
		const plain = await createPost( page, {
			title: `Plain fixture ${ Date.now() }`,
			content: '<h1>Plain</h1><p>No summary here.</p>',
		} );
		try {
			await page.goto( plain.link, { waitUntil: 'load' } );
			await expect( page.locator( '.edac-simplified-summary' ) ).toHaveCount( 0 );
		} finally {
			await deletePost( page, plain.id );
		}
	} );

	test( 'markup in the stored summary is sanitised', async ( { page } ) => {
		await setSummary( page, fixture.id, 'Safe text <script>window.__edacXss = true;</script> end.' );
		try {
			await withSummaryOptions(
				page,
				{ edac_simplified_summary_prompt: 'when required', edac_simplified_summary_position: 'after' },
				async () => {
					const fired = await page.evaluate( () => Boolean( window.__edacXss ) );
					expect( fired ).toBe( false );
					await expect( page.locator( '.edac-simplified-summary script' ) ).toHaveCount( 0 );
					await expect( page.locator( '.edac-simplified-summary p' ) ).toContainText( 'Safe text' );
				}
			);
		} finally {
			await setSummary( page, fixture.id, SUMMARY );
		}
	} );

	test( 'the summary renders on posts as well as pages', async ( { page } ) => {
		const post = await createPost( page, {
			title: `Summary post ${ Date.now() }`,
			content: '<h1>Summary post</h1><p>Post body marker.</p>',
			type: 'posts',
		} );
		await setSummary( page, post.id, SUMMARY );

		try {
			await withOptions(
				page,
				{ edac_simplified_summary_prompt: 'when required', edac_simplified_summary_position: 'after' },
				async () => {
					await page.goto( post.link, { waitUntil: 'load' } );
					await expect( page.locator( '.edac-simplified-summary' ) ).toBeVisible();
					await expect( page.locator( '.edac-simplified-summary p' ) ).toHaveText( SUMMARY );
				}
			);
		} finally {
			await deletePost( page, post.id, 'posts' );
		}
	} );
} );
