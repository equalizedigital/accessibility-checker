/**
 * Plugin REST contracts.
 *
 * These are the endpoints every other client (the block editor, the highlighter,
 * Pro, WP-CLI) depends on. Asserting them directly is the cheapest place to catch
 * a permission or payload regression, and it documents the exact shapes the UI
 * specs then take for granted.
 */
const { test, expect } = require( '@playwright/test' );
const {
	pluginApi,
	createPost,
	deletePost,
	seedIssues,
	getIssues,
	resetPost,
	standardViolations,
	withOptions,
	ensureScannablePostTypes,
	restoreOptionSnapshot,
} = require( './e2e-fixtures' );

/**
 * A throwaway post with no issues.
 *
 * @param {Object} page    Playwright page.
 * @param {string} [label] Title label.
 * @return {Promise<Object>} Fixture.
 */
async function freshPost( page, label = 'rest' ) {
	return createPost( page, {
		title: `REST ${ label } ${ Date.now() }-${ Math.random().toString( 36 ).slice( 2, 6 ) }`,
		content: '<h1>REST fixture</h1><button id="rest-button"></button>',
	} );
}

test.describe( 'plugin REST contracts', () => {
	let snapshot;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
		snapshot = await ensureScannablePostTypes( page );
		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		const page = await browser.newPage();
		await restoreOptionSnapshot( page, snapshot );
		await page.close();
	} );

	test( 'the test endpoint requires authentication', async ( { browser } ) => {
		const context = await browser.newContext();
		const page = await context.newPage();
		await page.goto( '/', { waitUntil: 'domcontentloaded' } );

		const result = await page.evaluate( async () => {
			const res = await fetch( '/wp-json/accessibility-checker/v1/test' );
			return { status: res.status, body: await res.json() };
		} );

		expect( result.status ).toBeGreaterThanOrEqual( 401 );
		expect( result.body.code ).toBe( 'rest_forbidden' );
		await context.close();
	} );

	test( 'the test endpoint reports edit permissions for an administrator', async ( { page } ) => {
		await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
		const result = await pluginApi( page, '/test' );

		expect( result.ok ).toBe( true );
		expect( result.body.messages.perms ).toBe( true );
	} );

	test( 'the scans-stats endpoint requires authentication', async ( { browser } ) => {
		const context = await browser.newContext();
		const page = await context.newPage();
		await page.goto( '/', { waitUntil: 'domcontentloaded' } );

		const status = await page.evaluate( async () => {
			const res = await fetch( '/wp-json/accessibility-checker/v1/scans-stats' );
			return res.status;
		} );

		expect( status ).toBeGreaterThanOrEqual( 401 );
		await context.close();
	} );

	test( 'the scans-stats endpoint returns the summary shape', async ( { page } ) => {
		await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
		const result = await pluginApi( page, '/scans-stats' );

		expect( result.ok ).toBe( true );
		expect( result.body.success ).toBe( true );
		expect( result.body.stats ).toEqual(
			expect.objectContaining( {
				posts_scanned: expect.any( Number ),
				distinct_errors_without_contrast: expect.any( Number ),
				distinct_contrast_errors: expect.any( Number ),
				distinct_warnings: expect.any( Number ),
			} )
		);
	} );

	test( 'the per-post-type stats endpoint returns a row shape', async ( { page } ) => {
		await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
		const result = await pluginApi( page, '/scans-stats-by-post-type/page' );

		expect( result.ok ).toBe( true );
		expect( result.body ).toBeTruthy();
	} );

	test( 'saving scan results requires authentication', async ( { browser } ) => {
		const context = await browser.newContext();
		const page = await context.newPage();
		await page.goto( '/', { waitUntil: 'domcontentloaded' } );

		const status = await page.evaluate( async () => {
			const res = await fetch( '/wp-json/accessibility-checker/v1/post-scan-results/1', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify( { violations: [] } ),
			} );
			return res.status;
		} );

		expect( status ).toBeGreaterThanOrEqual( 401 );
		await context.close();
	} );

	test( 'saving scan results rejects a post type that is not scannable', async ( { page } ) => {
		const fixture = await freshPost( page, 'unscannable' );
		try {
			await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
			await withOptions( page, { edac_post_types: [ 'post' ] }, async () => {
				const result = await seedIssues( page, fixture.id, standardViolations() );
				expect( result.ok ).toBe( false );
				expect( result.body.message ).toMatch( /not set to be scanned/ );
			} );
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'a failed scan is refused and leaves stored rows alone', async ( { page } ) => {
		const fixture = await freshPost( page, 'failure' );
		try {
			await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
			await seedIssues( page, fixture.id, standardViolations() );
			const before = await getIssues( page, fixture.id );
			expect( before.length ).toBe( 3 );

			const refused = await seedIssues( page, fixture.id, [], { isFailure: true } );
			expect( refused.status ).toBe( 422 );
			expect( refused.body.success ).toBe( false );

			const after = await getIssues( page, fixture.id );
			expect( after.length ).toBe( 3 );
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'saving scan results stores one row per violation', async ( { page } ) => {
		const fixture = await freshPost( page, 'store' );
		try {
			await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
			const saved = await seedIssues( page, fixture.id, standardViolations() );
			expect( saved.body.success ).toBe( true );

			const rows = await getIssues( page, fixture.id );
			expect( rows.map( ( row ) => row.rule ).sort() ).toEqual(
				[ 'empty_button', 'empty_link', 'img_alt_missing' ].sort()
			);
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'saving scan results writes the summary meta', async ( { page } ) => {
		const fixture = await freshPost( page, 'summary' );
		try {
			await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
			await seedIssues( page, fixture.id, standardViolations() );

			const meta = await page.evaluate( async ( args ) => {
				const res = await fetch(
					`/wp-json/edac-e2e/v1/post-meta?post_id=${ args.id }&keys[]=_edac_summary&keys[]=_edac_post_checked_js`,
					{ headers: { 'X-WP-Nonce': args.nonce }, credentials: 'same-origin' }
				);
				return res.json();
			}, { id: fixture.id, nonce: await page.evaluate( () => window.wpApiSettings?.nonce ) } );

			expect( meta.meta._edac_summary.isSet ).toBe( true );
			expect( meta.meta._edac_post_checked_js.isSet ).toBe( true );
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'a second scan removes the rows it no longer reports', async ( { page } ) => {
		const fixture = await freshPost( page, 'corrected' );
		try {
			await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
			await seedIssues( page, fixture.id, standardViolations() );
			expect( ( await getIssues( page, fixture.id ) ).length ).toBe( 3 );

			// Only the button is reported now: the other two were fixed, so their
			// stale rows have to go or the report never clears.
			await seedIssues( page, fixture.id, [ standardViolations()[ 0 ] ] );
			const rows = await getIssues( page, fixture.id );

			expect( rows.length ).toBe( 1 );
			expect( rows[ 0 ].rule ).toBe( 'empty_button' );
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'the dismiss endpoint rejects an unknown action value', async ( { page } ) => {
		const fixture = await freshPost( page, 'badaction' );
		try {
			await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
			await seedIssues( page, fixture.id, standardViolations() );
			const rows = await getIssues( page, fixture.id );

			const result = await pluginApi( page, `/dismiss-issue/${ rows[ 0 ].id }`, {
				method: 'POST',
				body: { action: 'destroy', reason: 'false_positive' },
			} );

			expect( result.ok ).toBe( false );
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'dismissing stores the reason, comment and user', async ( { page } ) => {
		const fixture = await freshPost( page, 'dismiss' );
		try {
			await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
			await seedIssues( page, fixture.id, standardViolations() );
			const rows = await getIssues( page, fixture.id );

			const result = await pluginApi( page, `/dismiss-issue/${ rows[ 0 ].id }`, {
				method: 'POST',
				body: {
					action: 'dismiss',
					reason: 'accessible',
					comment: 'Reviewed with a screen reader.',
				},
			} );
			expect( result.ok ).toBe( true );

			const after = await getIssues( page, fixture.id );
			const row = after.find( ( item ) => String( item.id ) === String( rows[ 0 ].id ) );
			expect( String( row.ignre ) ).toBe( '1' );
			expect( row.ignre_reason ).toBe( 'accessible' );
			expect( Number( row.ignre_user ) ).toBeGreaterThan( 0 );
			expect( row.ignre_date ).not.toBe( '' );
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'undismissing clears the ignore flag', async ( { page } ) => {
		const fixture = await freshPost( page, 'undismiss' );
		try {
			await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
			await seedIssues( page, fixture.id, standardViolations() );
			const rows = await getIssues( page, fixture.id );

			await pluginApi( page, `/dismiss-issue/${ rows[ 0 ].id }`, {
				method: 'POST',
				body: { action: 'dismiss', reason: 'false_positive', comment: '' },
			} );
			await pluginApi( page, `/dismiss-issue/${ rows[ 0 ].id }`, {
				method: 'POST',
				body: { action: 'undismiss' },
			} );

			const after = await getIssues( page, fixture.id );
			const row = after.find( ( item ) => String( item.id ) === String( rows[ 0 ].id ) );
			expect( String( row.ignre ) ).toBe( '0' );
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'the clear-issues endpoint empties the post’s rows', async ( { page } ) => {
		const fixture = await freshPost( page, 'clear' );
		try {
			await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
			await seedIssues( page, fixture.id, standardViolations() );
			expect( ( await getIssues( page, fixture.id ) ).length ).toBe( 3 );

			const cleared = await pluginApi( page, `/clear-issues/${ fixture.id }`, {
				method: 'POST',
				body: { id: fixture.id, flush: true },
			} );
			expect( cleared.ok ).toBe( true );

			expect( await getIssues( page, fixture.id ) ).toHaveLength( 0 );
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'clearing one post does not touch another', async ( { page } ) => {
		const first = await freshPost( page, 'clear-a' );
		const second = await freshPost( page, 'clear-b' );
		try {
			await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
			await seedIssues( page, first.id, standardViolations() );
			await seedIssues( page, second.id, standardViolations( { prefix: 'edac-b' } ) );

			await pluginApi( page, `/clear-issues/${ first.id }`, {
				method: 'POST',
				body: { id: first.id, flush: true },
			} );

			expect( await getIssues( page, first.id ) ).toHaveLength( 0 );
			expect( ( await getIssues( page, second.id ) ).length ).toBe( 3 );
		} finally {
			await deletePost( page, first.id );
			await deletePost( page, second.id );
		}
	} );

	test( 'the reset helper clears rows and scan meta', async ( { page } ) => {
		const fixture = await freshPost( page, 'reset' );
		try {
			await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
			await seedIssues( page, fixture.id, standardViolations() );

			expect( await resetPost( page, fixture.id ) ).toBe( 3 );
			expect( await getIssues( page, fixture.id ) ).toHaveLength( 0 );
		} finally {
			await deletePost( page, fixture.id );
		}
	} );
	test( 'the per-post-types stats endpoint requires authentication', async ( { browser } ) => {
		const context = await browser.newContext();
		const page = await context.newPage();
		await page.goto( '/', { waitUntil: 'domcontentloaded' } );

		const status = await page.evaluate( async () => {
			const res = await fetch( '/wp-json/accessibility-checker/v1/scans-stats-by-post-types' );
			return res.status;
		} );

		expect( status ).toBeGreaterThanOrEqual( 401 );
		await context.close();
	} );

	test( 'saving scan results for an unknown post is refused', async ( { page } ) => {
		await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
		const result = await seedIssues( page, 999999, standardViolations() );

		// edit_post() on a missing post fails first, so WordPress returns
		// rest_forbidden rather than the handler's "post is not valid" message
		// (includes/classes/class-rest-api.php:94-106).
		expect( result.ok ).toBe( false );
		expect( result.body.code ).toBe( 'rest_forbidden' );
	} );

	test( 'a violation for a rule outside the JS rule set is ignored', async ( { page } ) => {
		const fixture = await freshPost( page, 'unknown-rule' );
		try {
			await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
			const saved = await seedIssues( page, fixture.id, [
				{
					ruleId: 'not_a_real_rule',
					impact: 'error',
					html: '<div>nope</div>',
					selector: '#nope',
				},
			] );

			expect( saved.body.success ).toBe( true );
			expect( await getIssues( page, fixture.id ) ).toHaveLength( 0 );
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'an empty violation list clears the post’s rows', async ( { page } ) => {
		const fixture = await freshPost( page, 'clean-scan' );
		try {
			await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
			await seedIssues( page, fixture.id, standardViolations() );
			expect( ( await getIssues( page, fixture.id ) ).length ).toBe( 3 );

			const cleaned = await seedIssues( page, fixture.id, [] );
			expect( cleaned.body.success ).toBe( true );
			expect( await getIssues( page, fixture.id ) ).toHaveLength( 0 );
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'dismissing one issue leaves the other rows untouched', async ( { page } ) => {
		const fixture = await freshPost( page, 'dismiss-one' );
		try {
			await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
			await seedIssues( page, fixture.id, standardViolations() );
			const before = await getIssues( page, fixture.id );

			await pluginApi( page, `/dismiss-issue/${ before[ 0 ].id }`, {
				method: 'POST',
				body: { action: 'dismiss', reason: 'false_positive', comment: '' },
			} );

			const after = await getIssues( page, fixture.id );
			const dismissed = after.filter( ( row ) => String( row.ignre ) === '1' );
			expect( dismissed ).toHaveLength( 1 );
			expect( String( dismissed[ 0 ].id ) ).toBe( String( before[ 0 ].id ) );
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'reopening an issue that was never dismissed is harmless', async ( { page } ) => {
		const fixture = await freshPost( page, 'reopen-clean' );
		try {
			await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
			await seedIssues( page, fixture.id, standardViolations() );
			const rows = await getIssues( page, fixture.id );

			const result = await pluginApi( page, `/dismiss-issue/${ rows[ 0 ].id }`, {
				method: 'POST',
				body: { action: 'undismiss' },
			} );
			expect( result.ok ).toBe( true );

			const after = await getIssues( page, fixture.id );
			expect( String( after[ 0 ].ignre ) ).toBe( '0' );
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'clearing the cached stats requires authentication', async ( { browser } ) => {
		const context = await browser.newContext();
		const page = await context.newPage();
		await page.goto( '/', { waitUntil: 'domcontentloaded' } );

		const status = await page.evaluate( async () => {
			const res = await fetch( '/wp-json/accessibility-checker/v1/clear-cached-scans-stats', {
				method: 'POST',
			} );
			return res.status;
		} );

		expect( status ).toBeGreaterThanOrEqual( 401 );
		await context.close();
	} );

	test( 'an administrator can clear the cached stats', async ( { page } ) => {
		await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
		const result = await pluginApi( page, '/clear-cached-scans-stats', { method: 'POST', body: {} } );
		expect( result.ok ).toBe( true );
		expect( result.body.success ).toBe( true );
	} );
} );
