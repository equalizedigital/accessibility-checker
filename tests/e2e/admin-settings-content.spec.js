/**
 * Settings → General, content sections: Simplified Summary and the footer
 * accessibility statement.
 *
 * The footer statement is asserted where it actually lands — in `wp_footer` on a
 * real front-end page — not only in the settings preview. The preview calls the
 * same class, so a preview-only assertion would pass while the front end stayed
 * empty.
 */
const { test, expect } = require( '@playwright/test' );
const {
	gotoSettings,
	submitSettings,
	withSettings,
	optionValue,
	isProInstalled,
} = require( './e2e-admin' );
const {
	createPost,
	deletePost,
	ensureScannablePostTypes,
	restoreOptionSnapshot,
	setOption,
} = require( './e2e-fixtures' );

const CONTENT_OPTIONS = [
	'edac_simplified_summary_prompt',
	'edac_simplified_summary_position',
	'edacp_simplified_summary_heading',
	'edac_add_footer_accessibility_statement',
	'edac_include_accessibility_statement_link',
	'edac_accessibility_policy_page',
];

test.describe( 'settings — simplified summary', () => {
	test( 'the summary section explains when a summary is prompted for', async ( { page } ) => {
		await gotoSettings( page );
		await expect( page.locator( 'h2', { hasText: 'Simplified Summary Settings' } ) ).toBeVisible();
		await expect( page.locator( '.edac-settings-general' ) ).toContainText( 'reading level' );
	} );

	test( 'the prompt group is a named group of three choices', async ( { page } ) => {
		await gotoSettings( page );
		const group = page.locator( 'fieldset', {
			has: page.locator( 'input[name="edac_simplified_summary_prompt"]' ),
		} );

		// The legend is the fieldset's accessible name
		// (`edac_simplified_summary_prompt_cb`); without it the radios are three
		// options in no group.
		await expect( group.locator( 'legend' ) ).toHaveText( 'Prompt for Simplified Summary' );

		const radios = group.locator( 'input[name="edac_simplified_summary_prompt"]' );
		await expect( radios ).toHaveCount( 3 );
		await expect( radios.nth( 0 ) ).toHaveValue( 'when required' );
		await expect( radios.nth( 1 ) ).toHaveValue( 'always' );
		await expect( radios.nth( 2 ) ).toHaveValue( 'none' );
	} );

	test( 'choosing Always for the prompt persists and stays checked', async ( { page } ) => {
		await withSettings( page, CONTENT_OPTIONS, async () => {
			// Start from the other value so the save has something to change.
			await setOption( page, 'edac_simplified_summary_prompt', 'none' );
			await gotoSettings( page );
			await page.locator( 'input[name="edac_simplified_summary_prompt"][value="always"]' ).check();
			await submitSettings( page );

			expect( await optionValue( page, 'edac_simplified_summary_prompt' ) ).toBe( 'always' );

			await page.reload( { waitUntil: 'load' } );
			await expect(
				page.locator( 'input[name="edac_simplified_summary_prompt"][value="always"]' )
			).toBeChecked();
		} );
	} );

	test( 'choosing Never for the prompt persists', async ( { page } ) => {
		await withSettings( page, CONTENT_OPTIONS, async () => {
			await setOption( page, 'edac_simplified_summary_prompt', 'always' );
			await gotoSettings( page );
			await page.locator( 'input[name="edac_simplified_summary_prompt"][value="none"]' ).check();
			await submitSettings( page );

			expect( await optionValue( page, 'edac_simplified_summary_prompt' ) ).toBe( 'none' );
		} );
	} );

	test( 'the position group offers before, after and manual', async ( { page } ) => {
		await gotoSettings( page );
		const radios = page.locator( 'input[name="edac_simplified_summary_position"]' );
		await expect( radios ).toHaveCount( 3 );
		await expect( radios.nth( 0 ) ).toHaveValue( 'before' );
		await expect( radios.nth( 1 ) ).toHaveValue( 'after' );
		await expect( radios.nth( 2 ) ).toHaveValue( 'none' );
	} );

	test( 'choosing Before the content persists', async ( { page } ) => {
		await withSettings( page, CONTENT_OPTIONS, async () => {
			await gotoSettings( page );
			await page.locator( 'input[name="edac_simplified_summary_position"][value="before"]' ).check();
			await submitSettings( page );

			expect( await optionValue( page, 'edac_simplified_summary_position' ) ).toBe( 'before' );
		} );
	} );

	test( 'the manual insertion snippet is shown with both signatures', async ( { page } ) => {
		// The snippet is hidden unless the position is manual; a fresh install stores
		// "after" (includes/activation.php:28) and src/admin/index.js:60-66 only shows
		// it for "none".
		await withSettings( page, [ 'edac_simplified_summary_position' ], async () => {
			await setOption( page, 'edac_simplified_summary_position', 'none' );
			await gotoSettings( page );
			const snippet = page.locator( '#ac-simplified-summary-option-code' );
			await expect( snippet ).toBeVisible();
			await expect( snippet.locator( 'kbd' ).first() ).toHaveText( 'edac_get_simplified_summary();' );
			await expect( snippet.locator( 'kbd' ).nth( 1 ) ).toHaveText( 'edac_get_simplified_summary($post);' );
		} );
	} );

	test( 'the summary heading field is locked on a free install', async ( { page } ) => {
		test.skip( await isProInstalled( page ), 'Pro is installed, so the heading is editable.' );
		await gotoSettings( page );
		const field = page.locator( '#edacp_simplified_summary_heading' );
		await expect( field ).toBeVisible();
		await expect( field ).toBeDisabled();
	} );

	test( 'an unset heading option renders the default label', async ( { page } ) => {
		await withSettings( page, CONTENT_OPTIONS, async () => {
			// The callback falls back with `?:` (includes/options-page.php:1569), so
			// "not set" has to be the state under test, not whatever the bed carries.
			await setOption( page, 'edacp_simplified_summary_heading', null );
			await gotoSettings( page );
			await expect( page.locator( '#edacp_simplified_summary_heading' ) ).toHaveValue( 'Simplified Summary' );
		} );
	} );
} );

test.describe( 'settings — footer accessibility statement', () => {
	let snapshot;
	let fixture;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		snapshot = await ensureScannablePostTypes( page );
		fixture = await createPost( page, {
			title: `Statement fixture ${ Date.now() }`,
			content: '<h1>Statement fixture</h1><p>Body copy.</p>',
		} );
		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		const page = await browser.newPage();
		await deletePost( page, fixture?.id );
		await restoreOptionSnapshot( page, snapshot );
		await page.close();
	} );

	test( 'the footer section groups all three statement controls', async ( { page } ) => {
		await gotoSettings( page );
		const section = page.locator( 'h2', { hasText: 'Footer Accessibility Statement' } );
		await expect( section ).toBeVisible();

		const form = page.locator( '.edac-settings-general' );
		await expect( form.locator( '#edac_add_footer_accessibility_statement' ) ).toBeVisible();
		await expect( form.locator( '#edac_include_accessibility_statement_link' ) ).toBeVisible();
		await expect( form.locator( '#edac_accessibility_policy_page' ) ).toBeVisible();
	} );

	test( 'the policy link checkbox is disabled until the statement is on', async ( { page } ) => {
		await withSettings( page, CONTENT_OPTIONS, async () => {
			await gotoSettings( page );
			await page.locator( '#edac_add_footer_accessibility_statement' ).uncheck();
			await submitSettings( page );

			await expect( page.locator( '#edac_include_accessibility_statement_link' ) ).toBeDisabled();
		} );
	} );

	test( 'the policy link checkbox becomes available once the statement is on', async ( { page } ) => {
		await withSettings( page, CONTENT_OPTIONS, async () => {
			await gotoSettings( page );
			await page.locator( '#edac_add_footer_accessibility_statement' ).check();
			await submitSettings( page );

			await expect( page.locator( '#edac_include_accessibility_statement_link' ) ).toBeEnabled();
		} );
	} );

	test( 'the policy page field accepts a URL and persists it', async ( { page } ) => {
		await withSettings( page, CONTENT_OPTIONS, async () => {
			await gotoSettings( page );
			await page.locator( '#edac_add_footer_accessibility_statement' ).check();
			await page.locator( '#edac_accessibility_policy_page' ).fill( 'https://example.com/accessibility/' );
			await submitSettings( page );

			expect( await optionValue( page, 'edac_accessibility_policy_page' ) ).toBe(
				'https://example.com/accessibility/'
			);
		} );
	} );

	test( 'the preview is empty while the statement is off', async ( { page } ) => {
		await withSettings( page, CONTENT_OPTIONS, async () => {
			await gotoSettings( page );
			await page.locator( '#edac_add_footer_accessibility_statement' ).uncheck();
			await submitSettings( page );

			// The field key is not a rendered id: locate the row by its heading and
			// read the callback's cell (includes/options-page.php:1437-1440).
			const preview = page
				.locator( 'tr', { has: page.locator( 'th', { hasText: 'Accessibility Statement Preview' } ) } )
				.locator( 'td' );
			await expect( preview ).toHaveText( '' );
		} );
	} );

	test( 'the preview renders the statement once enabled', async ( { page } ) => {
		await withSettings( page, CONTENT_OPTIONS, async () => {
			await gotoSettings( page );
			await page.locator( '#edac_add_footer_accessibility_statement' ).check();
			await submitSettings( page );

			const preview = page
				.locator( 'tr', { has: page.locator( 'th', { hasText: 'Accessibility Statement Preview' } ) } )
				.locator( 'td' );
			await expect( preview ).toContainText( 'uses' );
			await expect( preview ).toContainText( /to monitor our website.s accessibility/ );
		} );
	} );

	test( 'the front end prints the statement when enabled', async ( { page } ) => {
		await withSettings( page, CONTENT_OPTIONS, async () => {
			await gotoSettings( page );
			await page.locator( '#edac_add_footer_accessibility_statement' ).check();
			await submitSettings( page );

			await page.goto( fixture.link, { waitUntil: 'load' } );
			await expect( page.locator( 'p.edac-accessibility-statement' ) ).toContainText(
				/to monitor our website.s accessibility/
			);
		} );
	} );

	test( 'the front end prints nothing while the statement is off', async ( { page } ) => {
		await withSettings( page, CONTENT_OPTIONS, async () => {
			await gotoSettings( page );
			await page.locator( '#edac_add_footer_accessibility_statement' ).uncheck();
			await submitSettings( page );

			await page.goto( fixture.link, { waitUntil: 'load' } );
			await expect( page.locator( 'p.edac-accessibility-statement' ) ).toHaveCount( 0 );
		} );
	} );

	test( 'the front-end statement links to the policy page when configured', async ( { page } ) => {
		await withSettings( page, CONTENT_OPTIONS, async () => {
			await gotoSettings( page );
			await page.locator( '#edac_add_footer_accessibility_statement' ).check();
			await page.locator( '#edac_include_accessibility_statement_link' ).check();
			await page.locator( '#edac_accessibility_policy_page' ).fill( 'https://example.com/accessibility/' );
			await submitSettings( page );

			await page.goto( fixture.link, { waitUntil: 'load' } );
			await expect(
				page.locator( 'p.edac-accessibility-statement a', { hasText: 'Accessibility Policy' } )
			).toHaveAttribute( 'href', 'https://example.com/accessibility/' );
		} );
	} );

	test( 'the front-end statement credits Accessibility Checker in a new window', async ( { page } ) => {
		await withSettings( page, CONTENT_OPTIONS, async () => {
			await gotoSettings( page );
			await page.locator( '#edac_add_footer_accessibility_statement' ).check();
			await submitSettings( page );

			await page.goto( fixture.link, { waitUntil: 'load' } );
			const link = page.locator( 'p.edac-accessibility-statement a', { hasText: 'Accessibility Checker' } );
			await expect( link ).toHaveAttribute( 'target', '_blank' );
			await expect( link ).toHaveAttribute( 'aria-label', /opens in a new window/ );
		} );
	} );

	test( 'the front-end statement is wrapped in small text', async ( { page } ) => {
		await withSettings( page, CONTENT_OPTIONS, async () => {
			await gotoSettings( page );
			await page.locator( '#edac_add_footer_accessibility_statement' ).check();
			await submitSettings( page );

			await page.goto( fixture.link, { waitUntil: 'load' } );
			await expect( page.locator( 'p.edac-accessibility-statement > small' ) ).toBeAttached();
		} );
	} );
} );
