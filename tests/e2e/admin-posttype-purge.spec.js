/**
 * Settings — deselecting a post type purges that type's scan data.
 *
 * This is the most destructive thing the settings screen does without a
 * confirmation step, and the existing suite deliberately skipped it outside a
 * disposable instance. Here it is safe because both posts are fixtures: the spec
 * asserts the purge lands on the deselected type only, then deletes its own posts.
 */
const { test, expect } = require( '@playwright/test' );
const {
	createPost,
	deletePost,
	seedIssues,
	getIssues,
	standardViolations,
	ensureScannablePostTypes,
	restoreOptionSnapshot,
	attemptAll,
	api,
} = require( './e2e-fixtures' );
const fs = require( 'fs' );
const { gotoSettings, submitSettings, withSettings, isProInstalled } = require( './e2e-admin' );
const { DISPOSABLE_MARKER } = require( './helpers' );

const DISPOSABLE_INSTANCE = fs.existsSync( DISPOSABLE_MARKER );

test.describe( 'settings — post type purge', () => {
	let snapshot;
	let pageFixture;
	let postFixture;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		snapshot = await ensureScannablePostTypes( page );

		pageFixture = await createPost( page, {
			title: `Purge page ${ Date.now() }`,
			content: '<h1>Purge page</h1><button id="purge-page-button"></button>',
			type: 'pages',
		} );
		postFixture = await createPost( page, {
			title: `Purge post ${ Date.now() }`,
			content: '<h1>Purge post</h1><button id="purge-post-button"></button>',
			type: 'posts',
		} );

		await seedIssues( page, pageFixture.id, standardViolations( { prefix: 'purge-page' } ) );
		await seedIssues( page, postFixture.id, standardViolations( { prefix: 'purge-post' } ) );
		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		const page = await browser.newPage();
		try {
			await attemptAll( [
				() => deletePost( page, pageFixture?.id, 'pages' ),
				() => deletePost( page, postFixture?.id, 'posts' ),
				() => restoreOptionSnapshot( page, snapshot ),
			] );
		} finally {
			await page.close();
		}
	} );

	test( 'deselecting pages deletes the page scan rows', async ( { page } ) => {
		test.skip(
			! DISPOSABLE_INSTANCE,
			'This save purges scan data site-wide for the deselected post type; it only runs on the throwaway instance this run booted.'
		);
		await withSettings( page, [ 'edac_post_types' ], async () => {
			await gotoSettings( page );
			await page.locator( '#edac_post_types_page' ).uncheck();
			await submitSettings( page );

			await expect.poll( async () => ( await getIssues( page, pageFixture.id ) ).length ).toBe( 0 );
		} );
	} );

	test( 'deselecting pages leaves post scan rows alone', async ( { page } ) => {
		test.skip(
			! DISPOSABLE_INSTANCE,
			'This save purges scan data site-wide for the deselected post type; it only runs on the throwaway instance this run booted.'
		);
		await withSettings( page, [ 'edac_post_types' ], async () => {
			await gotoSettings( page );
			await page.locator( '#edac_post_types_page' ).uncheck();
			await submitSettings( page );

			await expect.poll( async () => ( await getIssues( page, postFixture.id ) ).length ).toBe( 3 );
		} );
	} );

	test( 'the purge removes the stored summary meta too', async ( { page } ) => {
		test.skip(
			! DISPOSABLE_INSTANCE,
			'This save purges scan data site-wide for the deselected post type; it only runs on the throwaway instance this run booted.'
		);
		// Earlier tests purged the page rows and summary meta, so seed again and
		// prove the precondition before the destructive save.
		await seedIssues( page, pageFixture.id, standardViolations( { prefix: 'purge-page' } ) );
		expect( await getIssues( page, pageFixture.id ) ).toHaveLength( 3 );
		const before = await api( page, `/post-meta?post_id=${ pageFixture.id }&keys[]=_edac_summary` );
		expect( before.body.meta._edac_summary.isSet ).toBe( true );

		await withSettings( page, [ 'edac_post_types' ], async () => {
			await gotoSettings( page );
			await page.locator( '#edac_post_types_page' ).uncheck();
			await submitSettings( page );

			const meta = await page.evaluate( async ( args ) => {
				const res = await fetch(
					`/wp-json/edac-e2e/v1/post-meta?post_id=${ args.id }&keys[]=_edac_summary`,
					{ headers: { 'X-WP-Nonce': args.nonce } }
				);
				return res.json();
			}, { id: pageFixture.id, nonce: await page.evaluate( () => window.wpApiSettings?.nonce ) } );

			expect( meta.meta._edac_summary.isSet ).toBe( false );
		} );
	} );

	test( 're-selecting the type does not bring the scan data back', async ( { page } ) => {
		test.skip(
			! DISPOSABLE_INSTANCE,
			'This save purges scan data site-wide for the deselected post type; it only runs on the throwaway instance this run booted.'
		);
		// Seed before the destructive save so an empty table afterwards means the
		// purge and the re-save did not restore the rows.
		await seedIssues( page, pageFixture.id, standardViolations( { prefix: 'purge-page' } ) );
		expect( await getIssues( page, pageFixture.id ) ).toHaveLength( 3 );

		await withSettings( page, [ 'edac_post_types' ], async () => {
			await gotoSettings( page );
			await page.locator( '#edac_post_types_page' ).uncheck();
			await submitSettings( page );
			await expect.poll( async () => ( await getIssues( page, pageFixture.id ) ).length ).toBe( 0 );

			await page.locator( '#edac_post_types_page' ).check();
			await submitSettings( page );

			expect( await getIssues( page, pageFixture.id ) ).toHaveLength( 0 );
		} );
	} );

	test( 'saving an unchanged selection does not purge', async ( { page } ) => {
		await seedIssues( page, pageFixture.id, standardViolations( { prefix: 'purge-page' } ) );

		await withSettings( page, [ 'edac_post_types' ], async () => {
			await gotoSettings( page );
			await expect( page.locator( '#edac_post_types_page' ) ).toBeChecked();
			await submitSettings( page );

			expect( ( await getIssues( page, pageFixture.id ) ).length ).toBe( 3 );
		} );
	} );

	test( 'a free install shows the upgrade pointer where the data-loss warning would be', async ( { page } ) => {
		test.skip( await isProInstalled( page ), 'Pro is installed, so the upgrade pointer is not rendered.' );
		await gotoSettings( page );

		// EDAC_KEY_VALID is defined and false on a free install, so the pointer branch
		// wins (includes/options-page.php:1302-1317) and the warning is not rendered.
		await expect(
			page.locator( '.edac-description a', { hasText: 'upgrade to pro' } )
		).toHaveAttribute( 'href', /equalizedigital\.com/ );
	} );
} );
