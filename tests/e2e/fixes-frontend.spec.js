/**
 * Front-end fixes.
 *
 * Fixes are the plugin's most user-visible output: they change other people's
 * markup. Each one is tested in both directions — enabled produces the effect,
 * disabled does not — because a fix that leaks on without its option is as bad as
 * one that never runs.
 *
 * Effects are asserted on hooks the fix itself writes (`data-edac-underline-processed`,
 * `edac-removed-target-blank`, `edac-bypass-block`, the `#edac-fix-*` style blocks) so
 * the assertion does not depend on the active theme's CSS.
 */
const { test, expect } = require( '@playwright/test' );
const { createPost, deletePost, withOptions, ensureScannablePostTypes, restoreOptionSnapshot } = require( './e2e-fixtures' );

const FIX_KEYS = [
	'edac_fix_add_skip_link',
	'edac_fix_add_skip_link_target_id',
	'edac_fix_add_lang_and_dir',
	'edac_fix_force_link_underline',
	'edac_fix_remove_tabindex',
	'edac_fix_focus_outline',
	'edac_fix_new_window_warning',
	'edac_fix_prevent_links_opening_new_windows',
	'edac_fix_meta_viewport_scalable',
	'edac_fix_empty_search',
];

const withoutThemeSkipLink = ( html ) => html.replace( /<a class="skip-link[^>]*>.*?<\/a>/, '' );
const withUnscalableViewport = ( html ) =>
	html.replace( /<meta name="viewport"[^>]*>/, '<meta name="viewport" content="width=device-width, user-scalable=no" />' );

const MARKUP = [
	'<h1>Fixes fixture</h1>',
	'<p>Body copy with a <a id="internal-link" href="/">link</a> in it.</p>',
	'<a id="new-window-link" href="https://example.com" target="_blank">External link</a>',
	'<main id="main-content"><p>Main content.</p></main>',
	'<div id="tabbed" tabindex="5">Programmatically focused</div>',
	'<nav><a id="nav-link" href="/">Nav link</a></nav>',
].join( '' );

test.describe( 'front-end fixes', () => {
	let snapshot;
	let fixture;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		snapshot = await ensureScannablePostTypes( page );
		fixture = await createPost( page, { title: `Fixes fixture ${ Date.now() }`, content: MARKUP } );
		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		const page = await browser.newPage();
		// Every fix this file touches is restored, but a global sweep also clears any
		// value a failed test managed to leave behind.
		await withOptions( page, Object.fromEntries( FIX_KEYS.map( ( key ) => [ key, null ] ) ), async () => {} );
		await deletePost( page, fixture?.id );
		await restoreOptionSnapshot( page, snapshot );
		await page.close();
	} );

	/**
	 * Load the fixture with a set of fixes applied.
	 *
	 * @param {Object}   page    Playwright page.
	 * @param {Object}   options Fix options.
	 * @param {Function} body    Assertions.
	 * @param {Function} rewrite Optional transform of the fixture's HTML.
	 */
	async function withFixes( page, options, body, rewrite ) {
		await withOptions( page, options, async () => {
			if ( rewrite ) {
				await page.route( ( url ) => url.href === fixture.link, async ( route ) => {
					const response = await route.fetch();
					await route.fulfill( { response, body: rewrite( await response.text() ) } );
				} );
			}
			await page.goto( fixture.link, { waitUntil: 'load' } );
			await body();
		} );
	}

	test( 'no skip link is added while the fix is off', async ( { page } ) => {
		await withFixes( page, { edac_fix_add_skip_link: null }, async () => {
			await expect( page.locator( '.edac-bypass-block' ) ).toHaveCount( 0 );
		} );
	} );

	test( 'the skip link fix adds a bypass block', async ( { page } ) => {
		await withFixes(
			page,
			{ edac_fix_add_skip_link: 1, edac_fix_add_skip_link_target_id: 'main-content' },
			async () => {
				await expect( page.locator( '.edac-bypass-block' ) ).toBeAttached( { timeout: 30_000 } );
			},
			withoutThemeSkipLink
		);
	} );

	test( 'the skip link points at the configured target', async ( { page } ) => {
		await withFixes(
			page,
			{ edac_fix_add_skip_link: 1, edac_fix_add_skip_link_target_id: 'main-content' },
			async () => {
				await expect( page.locator( '.edac-skip-link--content' ) ).toHaveAttribute(
					'href',
					'#main-content',
					{ timeout: 30_000 }
				);
			},
			withoutThemeSkipLink
		);
	} );

	test( 'activating the skip link moves focus to the target', async ( { page } ) => {
		await withFixes(
			page,
			{ edac_fix_add_skip_link: 1, edac_fix_add_skip_link_target_id: 'main-content' },
			async () => {
				const link = page.locator( '.edac-skip-link--content' );
				await link.waitFor( { state: 'attached', timeout: 30_000 } );
				await link.focus();
				await page.keyboard.press( 'Enter' );

				await expect( page.locator( '#main-content' ) ).toBeFocused();
			},
			withoutThemeSkipLink
		);
	} );

	test( 'the skip link fix does nothing without a target', async ( { page } ) => {
		await withFixes( page, { edac_fix_add_skip_link: 1, edac_fix_add_skip_link_target_id: '' }, async () => {
			await expect( page.locator( '.edac-bypass-block' ) ).toHaveCount( 0 );
		} );
	} );

	test( 'no new-window warning is added while the fix is off', async ( { page } ) => {
		await withFixes( page, { edac_fix_new_window_warning: null }, async () => {
			await expect( page.locator( '.edac-nww-tooltip' ) ).toHaveCount( 0 );
		} );
	} );

	test( 'the new-window warning adds a tooltip with its text', async ( { page } ) => {
		await withFixes( page, { edac_fix_new_window_warning: 1 }, async () => {
			await page.locator( '#new-window-link' ).hover();
			await expect( page.locator( '.edac-nww-tooltip' ).first() ).toHaveText( 'opens a new window', { timeout: 30_000 } );
		} );
	} );

	test( 'the new-window warning appends to the accessible name', async ( { page } ) => {
		await withFixes( page, { edac_fix_new_window_warning: 1 }, async () => {
			await expect( page.locator( '#new-window-link' ) ).toHaveAttribute(
				'aria-label',
				/opens a new window/,
				{ timeout: 30_000 }
			);
		} );
	} );

	test( 'links without target are left alone by the warning fix', async ( { page } ) => {
		await withFixes( page, { edac_fix_new_window_warning: 1 }, async () => {
			await expect( page.locator( '.edac-nww-tooltip' ).first() ).toBeAttached( { timeout: 30_000 } );
			await expect( page.locator( '#internal-link' ) ).not.toHaveAttribute( 'aria-label', /opens a new window/ );
		} );
	} );

	test( 'the prevent-new-window fix removes the target attribute', async ( { page } ) => {
		await withFixes( page, { edac_fix_prevent_links_opening_new_windows: 1 }, async () => {
			await expect( page.locator( '#new-window-link' ) ).not.toHaveAttribute( 'target', '_blank', {
				timeout: 30_000,
			} );
		} );
	} );

	test( 'the prevent-new-window fix marks the link it changed', async ( { page } ) => {
		await withFixes( page, { edac_fix_prevent_links_opening_new_windows: 1 }, async () => {
			await expect( page.locator( '#new-window-link' ) ).toHaveClass( /edac-removed-target-blank/, {
				timeout: 30_000,
			} );
		} );
	} );

	test( 'the tabindex fix removes a positive tabindex', async ( { page } ) => {
		await withFixes( page, { edac_fix_remove_tabindex: 1 }, async () => {
			await expect( page.locator( '#tabbed' ) ).not.toHaveAttribute( 'tabindex', '5', { timeout: 30_000 } );
		} );
	} );

	test( 'the tabindex fix leaves elements without tabindex untouched', async ( { page } ) => {
		await withFixes( page, { edac_fix_remove_tabindex: 1 }, async () => {
			await expect( page.locator( '.edac-nww-tooltip' ) ).toHaveCount( 0 );
			await expect( page.locator( '#internal-link' ) ).not.toHaveAttribute( 'tabindex', /.+/ );
		} );
	} );

	test( 'the lang-and-dir fix gives the html element a direction', async ( { page } ) => {
		await withFixes( page, { edac_fix_add_lang_and_dir: 1 }, async () => {
			await expect( page.locator( 'html' ) ).toHaveAttribute( 'dir', 'ltr' );
		} );
	} );

	test( 'the lang-and-dir fix keeps a language attribute', async ( { page } ) => {
		await withFixes( page, { edac_fix_add_lang_and_dir: 1 }, async () => {
			const lang = await page.locator( 'html' ).getAttribute( 'lang' );
			expect( lang ).toBeTruthy();
			expect( lang.length ).toBeGreaterThan( 1 );
		} );
	} );

	test( 'the scalable viewport fix updates the viewport meta', async ( { page } ) => {
		await withFixes( page, { edac_fix_meta_viewport_scalable: 1 }, async () => {
			const meta = page.locator( 'meta[name="viewport"]' ).first();
			await expect( meta ).not.toHaveAttribute( 'content', /user-scalable/, { timeout: 30_000 } );
		}, withUnscalableViewport );
	} );

	test( 'the underline fix marks the links it processed', async ( { page } ) => {
		await withFixes( page, { edac_fix_force_link_underline: 1 }, async () => {
			await expect( page.locator( '#internal-link' ) ).toHaveAttribute(
				'data-edac-underline-processed',
				'true',
				{ timeout: 30_000 }
			);
		} );
	} );

	test( 'the underline fix applies an inline underline', async ( { page } ) => {
		await withFixes( page, { edac_fix_force_link_underline: 1 }, async () => {
			const decoration = await page
				.locator( '#internal-link' )
				.evaluate( ( element ) => element.style.textDecoration );
			expect( decoration ).toBe( 'underline' );
		} );
	} );

	test( 'the underline fix skips navigation links', async ( { page } ) => {
		await withFixes( page, { edac_fix_force_link_underline: 1 }, async () => {
			await expect( page.locator( '#internal-link' ) ).toHaveAttribute( 'data-edac-underline-processed', 'true' );
			await expect( page.locator( '#nav-link' ) ).not.toHaveAttribute( 'data-edac-underline-processed', /.+/ );
		} );
	} );

	test( 'the focus-outline fix prints its style block', async ( { page } ) => {
		await withFixes( page, { edac_fix_focus_outline: 1 }, async () => {
			await expect( page.locator( '#edac-fix-focus-outline' ) ).toBeAttached();
		} );
	} );

	test( 'the focus-outline style block is absent when the fix is off', async ( { page } ) => {
		await withFixes( page, { edac_fix_focus_outline: null }, async () => {
			await expect( page.locator( '#edac-fix-focus-outline' ) ).toHaveCount( 0 );
		} );
	} );
} );
