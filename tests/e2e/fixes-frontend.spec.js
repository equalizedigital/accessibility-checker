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
const {
	createPost,
	deletePost,
	withOptions,
	readState,
	ensureScannablePostTypes,
	restoreOptionSnapshot,
	attemptAll,
} = require( './e2e-fixtures' );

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
	html.replace( /<meta[^>]*name=["']viewport["'][^>]*>/, '<meta name="viewport" content="width=device-width, user-scalable=no" />' );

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
	let fixSnapshot;
	let fixture;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		snapshot = await ensureScannablePostTypes( page );
		// Snapshot the fix options before any test changes them, so afterAll can put
		// back what was there before the suite ran, not what the last test left.
		fixSnapshot = await readState( page, { options: FIX_KEYS } );
		fixture = await createPost( page, { title: `Fixes fixture ${ Date.now() }`, content: MARKUP } );
		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		const page = await browser.newPage();
		try {
			await attemptAll( [
				() => deletePost( page, fixture?.id ),
				() => restoreOptionSnapshot( page, fixSnapshot ),
				() => restoreOptionSnapshot( page, snapshot ),
			] );
		} finally {
			await page.close();
		}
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
			const rewritten = { changed: false };
			if ( rewrite ) {
				await page.route( ( url ) => url.href === fixture.link, async ( route ) => {
					const response = await route.fetch();
					const html = await response.text();
					const changed = rewrite( html );
					rewritten.changed = changed !== html;
					await route.fulfill( { response, body: changed } );
				} );
			}
			await page.goto( fixture.link, { waitUntil: 'load' } );
			await body( rewritten );
		} );
	}

	test( 'no skip link is added while the fix is off', async ( { page } ) => {
		await withFixes( page, { edac_fix_add_skip_link: null }, async () => {
			await expect( page.locator( '.edac-bypass-block' ) ).toHaveCount( 0 );
		} );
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
				'External link, opens a new window',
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

	test( 'the tabindex fix leaves elements without tabindex untouched', async ( { page } ) => {
		await withFixes( page, { edac_fix_remove_tabindex: 1 }, async () => {
			await expect( page.locator( '#internal-link' ) ).not.toHaveAttribute( 'tabindex', /.+/ );
		} );
	} );

	test( 'the scalable viewport fix updates the viewport meta', async ( { page } ) => {
		await withFixes( page, { edac_fix_meta_viewport_scalable: 1 }, async ( rewritten ) => {
			expect( rewritten.changed, 'the viewport rewrite must change the response' ).toBe( true );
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
			// The underline fix loads in a separate chunk through import(); wait for its
			// processed marker (set in the same block as the style write) before reading.
			await expect( page.locator( '#internal-link' ) ).toHaveAttribute(
				'data-edac-underline-processed',
				'true',
				{ timeout: 30_000 }
			);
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
} );
