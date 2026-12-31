/**
 * Settings → General, save-time sanitising.
 *
 * Two sanitisers on this form can silently rewrite what was submitted:
 * `edac_sanitize_post_types()` (drops post types the plugin does not offer, and
 * purges the data of every type left unselected), and
 * `edac_sanitize_accessibility_policy_page()` (runs `esc_url()`, which strips
 * disallowed characters and rejects disallowed protocols). The tests here submit
 * the real form — including a tampered POST — and assert what is stored and what
 * the redirect target re-renders, because a sanitiser that only affects the
 * database but leaves the form echoing the submitted value is still broken for
 * the next person who opens the screen.
 *
 * Persistence of valid values is covered in `admin-settings-scan.spec.js` and
 * `admin-settings-content.spec.js`; nothing here repeats it.
 */
const { test, expect } = require( '@playwright/test' );
const fs = require( 'fs' );
const { gotoSettings, submitSettings, withSettings, optionValue } = require( './e2e-admin' );
const { DISPOSABLE_MARKER } = require( './helpers' );

const DISPOSABLE_INSTANCE = fs.existsSync( DISPOSABLE_MARKER );
const {
	createPost,
	deletePost,
	getIssues,
	seedIssues,
	setOption,
	standardViolations,
} = require( './e2e-fixtures' );

const SANITISE_OPTIONS = [ 'edac_post_types', 'edac_accessibility_policy_page' ];

test.describe( 'settings — sanitising on save', () => {
	test( 'a post type the plugin does not offer is discarded on save', async ( { page } ) => {
		await withSettings( page, SANITISE_OPTIONS, async () => {
			await setOption( page, 'edac_post_types', [ 'post', 'page' ] );
			await gotoSettings( page );
			await expect( page.locator( '#edac_post_types_post' ) ).toBeChecked();
			await expect( page.locator( '#edac_post_types_page' ) ).toBeChecked();

			// The checkboxes are the only caller of the sanitiser, so an unsupported
			// value can only arrive as a tampered POST. `attachment` is a registered
			// post type that `edac_post_types()` does not offer (it returns post and
			// page, includes/helper-functions.php:197); the second value is not
			// registered at all. `edac_sanitize_post_types()` unsets both
			// (includes/options-page.php:1332-1334), which also keeps them out of the
			// purge loop further down.
			await page.evaluate( () => {
				const form = document.querySelector( '#submit' ).form;
				[ 'attachment', 'edac_not_a_post_type' ].forEach( ( value ) => {
					const input = document.createElement( 'input' );
					input.type = 'checkbox';
					input.name = 'edac_post_types[]';
					input.value = value;
					input.checked = true;
					form.appendChild( input );
				} );
			} );
			await submitSettings( page );

			expect( await optionValue( page, 'edac_post_types' ) ).toEqual( [ 'post', 'page' ] );
		} );
	} );

	test( 'saving with nothing selected purges every scannable type and stores an empty selection', async ( { page } ) => {
		test.skip(
			! DISPOSABLE_INSTANCE,
			'Unchecking a post type purges that type\'s scan data site-wide; only the throwaway instance this run booted is safe.'
		);
		await withSettings( page, SANITISE_OPTIONS, async () => {
			// The purge this test provokes is site-wide for the selected types, so
			// the only rows it may take are its own: both fixtures are created here
			// and removed in `finally`, and this bed exists for one run of the suite.
			const pageFixture = await createPost( page, {
				title: `Sanitise page ${ Date.now() }`,
				content: '<h1>Sanitise page</h1><button id="sanitise-page-button"></button>',
				type: 'pages',
			} );
			const postFixture = await createPost( page, {
				title: `Sanitise post ${ Date.now() }`,
				content: '<h1>Sanitise post</h1><button id="sanitise-post-button"></button>',
				type: 'posts',
			} );

			try {
				// `post-scan-results` refuses a type that is not set to be scanned.
				await setOption( page, 'edac_post_types', [ 'post', 'page' ] );
				await seedIssues( page, pageFixture.id, standardViolations( { prefix: 'sanitise-page' } ) );
				await seedIssues( page, postFixture.id, standardViolations( { prefix: 'sanitise-post' } ) );
				expect( await getIssues( page, pageFixture.id ) ).toHaveLength( 3 );
				expect( await getIssues( page, postFixture.id ) ).toHaveLength( 3 );

				await gotoSettings( page );
				// Uncheck every checkbox the bed renders, not just post and page: on a
				// bed that registers a custom post type the box for it is enabled too,
				// and the test is about "nothing selected", not about two specific ids.
				const boxes = page.locator( 'input[name="edac_post_types[]"]' );
				const boxCount = await boxes.count();
				for ( let index = 0; index < boxCount; index++ ) {
					if ( await boxes.nth( index ).isEnabled() ) {
						await boxes.nth( index ).uncheck();
					}
				}
				await submitSettings( page );

				// With nothing ticked WordPress posts no `edac_post_types` key at all, so
				// the sanitiser is handed null: the unset loop is skipped
				// (includes/options-page.php:1330-1336) and the null is returned unchanged
				// (1366). null, '' and [] all mean "nothing selected"; a leftover
				// selection is a non-empty array (or string) and fails here.
				const stored = await optionValue( page, 'edac_post_types' );
				expect( stored || [] ).toHaveLength( 0 );

				// The empty selection is the only input that takes the fallback at
				// 1339-1340: `$unselected_post_types` starts as the whole supported list
				// and is only narrowed by `array_diff()` when something *is* selected.
				// Both seeded types are therefore purged, rows and `_edac*` meta
				// (`Purge_Post_Data::delete_cpt_posts()`, admin/class-purge-post-data.php:77-104).
				await expect.poll( async () => ( await getIssues( page, pageFixture.id ) ).length ).toBe( 0 );
				await expect.poll( async () => ( await getIssues( page, postFixture.id ) ).length ).toBe( 0 );

				// And the redirect target re-renders that empty selection unchecked.
				await expect( page.locator( '#edac_post_types_post' ) ).not.toBeChecked();
				await expect( page.locator( '#edac_post_types_page' ) ).not.toBeChecked();
			} finally {
				await deletePost( page, postFixture.id, 'posts' );
				await deletePost( page, pageFixture.id, 'pages' );
			}
		} );
	} );

	test( 'a javascript: policy page URL is discarded on save', async ( { page } ) => {
		await withSettings( page, SANITISE_OPTIONS, async () => {
			// This form posts every field on the General tab, and on a bed whose stored
			// `edac_post_types` is empty the empty-selection fallback (includes/options-page.php:1339-1340)
			// would purge every post and page row from a test whose subject is a URL
			// field — `withSettings()` restores the option, not the rows. Pin the selection.
			await setOption( page, 'edac_post_types', [ 'post', 'page' ] );
			await setOption( page, 'edac_accessibility_policy_page', 'https://example.com/accessibility/' );
			await gotoSettings( page );
			const field = page.locator( '#edac_accessibility_policy_page' );
			await expect( field ).toHaveValue( 'https://example.com/accessibility/' );

			await field.fill( 'javascript:alert(1)' );
			await submitSettings( page );

			// The callback returns `esc_url( $page )` unchanged
			// (includes/options-page.php:1428-1432). esc_url() rejects a protocol
			// outside wp_allowed_protocols() and returns '' rather than the input, so
			// the empty string — not the script URL — is what gets stored.
			expect( await optionValue( page, 'edac_accessibility_policy_page' ) ).toBe( '' );
			await expect( page.locator( '#edac_accessibility_policy_page' ) ).toHaveValue( '' );
		} );
	} );

	test( 'markup in the policy page URL is stripped before it is stored', async ( { page } ) => {
		await withSettings( page, SANITISE_OPTIONS, async () => {
			// This form posts every field on the General tab, and on a bed whose stored
			// `edac_post_types` is empty the empty-selection fallback (includes/options-page.php:1339-1340)
			// would purge every post and page row from a test whose subject is a URL
			// field — `withSettings()` restores the option, not the rows. Pin the selection.
			await setOption( page, 'edac_post_types', [ 'post', 'page' ] );
			await setOption( page, 'edac_accessibility_policy_page', 'https://example.com/accessibility/' );
			await gotoSettings( page );
			await page.locator( '#edac_accessibility_policy_page' ).fill( 'https://example.com/policy<script>' );
			await submitSettings( page );

			// esc_url() removes every character outside its URL set before the
			// protocol check, so the angle brackets never reach the database even
			// though the scheme is allowed (same callback,
			// includes/options-page.php:1428-1432).
			expect( await optionValue( page, 'edac_accessibility_policy_page' ) ).toBe(
				'https://example.com/policyscript'
			);
			await expect( page.locator( '#edac_accessibility_policy_page' ) ).toHaveValue(
				'https://example.com/policyscript'
			);
		} );
	} );
} );
