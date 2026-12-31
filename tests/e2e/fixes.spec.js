/**
 * Fixes: the Fixes settings tab, the REST routes behind it and behind the
 * highlighter's fix modal, and what the free fixes actually change on a published page.
 *
 * Fix options are site-wide, so every test snapshots the fix it touches through
 * `GET /fixes` and writes it back in `finally`.
 */
const { test, expect } = require( '@playwright/test' );
const { SETTINGS_PAGE } = require( './helpers' );
const {
	API,
	uid,
	rest,
	createPost,
	deletePost,
	getFixes,
	updateFix,
	restoreFix,
} = require( './e2e-fixtures' );

const FIXES_PAGE = `${ SETTINGS_PAGE }&tab=fixes`;

/**
 * Change one fix, run a check, and always put the fix back.
 *
 * @param {Object}   page     Playwright page.
 * @param {string}   fixSlug  Fix slug.
 * @param {Object}   settings Options to set.
 * @param {Function} check    Runs with the fix changed.
 */
async function withFix( page, fixSlug, settings, check ) {
	const snapshot = await getFixes( page );
	try {
		const res = await updateFix( page, fixSlug, settings );
		expect( res.status ).toBe( 200 );
		await check();
	} finally {
		await restoreFix( page, snapshot, fixSlug );
	}
}

/**
 * Put every fix back the way a getFixes() snapshot found it.
 *
 * Needed after a save from the Fixes tab: options.php writes every field on the tab,
 * not just the one the test changed (see "turning the skip link off and on again" below).
 *
 * @param {Object} page     Playwright page.
 * @param {Object} snapshot Result of getFixes().
 */
async function restoreAllFixes( page, snapshot ) {
	const failed = [];
	for ( const fixSlug of Object.keys( snapshot || {} ) ) {
		try {
			await restoreFix( page, snapshot, fixSlug );
		} catch ( error ) {
			failed.push( `${ fixSlug } (${ error?.message || String( error ) })` );
		}
	}
	if ( failed.length ) {
		throw new Error( `Could not restore fixes: ${ failed.join( ', ' ) }` );
	}
}

/**
 * Serve one URL's HTML with a change applied, so a fix can be tried against markup the
 * active theme does not produce. Only the document request is touched.
 *
 * Returns a record of whether the change matched, which the test must check: a pattern
 * that stopped matching the theme's markup would otherwise leave the page as it was and
 * could let the test pass for the wrong reason.
 *
 * @param {Object}   page   Playwright page.
 * @param {string}   url    Exact URL of the document.
 * @param {Function} change Receives the HTML, returns the HTML to serve.
 * @return {Promise<{changed: boolean}>} Filled in once the document has been served.
 */
async function serveChanged( page, url, change ) {
	const served = { changed: false };
	await page.route( ( requested ) => requested.href === url, async ( route ) => {
		if ( 'document' !== route.request().resourceType() ) {
			return route.continue();
		}
		const response = await route.fetch();
		const html = await response.text();
		const body = change( html );
		served.changed = body !== html;
		return route.fulfill( { response, body } );
	} );
	return served;
}

/**
 * Load a page and return the data the plugin passed to its front-end fixes script.
 *
 * @param {Object} page Playwright page.
 * @param {string} url  URL.
 * @return {Promise<Object>} `window.edac_frontend_fixes`.
 */
async function frontendFixesData( page, url ) {
	await page.goto( url, { waitUntil: 'load' } );
	return page.evaluate( () => window.edac_frontend_fixes ?? null );
}

test.describe( 'the Fixes tab', () => {
	test( 'lists the free fixes as usable and the Pro fixes as locked', async ( { page } ) => {
		await page.goto( FIXES_PAGE, { waitUntil: 'load' } );
		await expect( page.locator( '#edac-fixes-page' ) ).toBeVisible();

		for ( const id of [
			'edac_fix_add_skip_link',
			'edac_fix_add_lang_and_dir',
			'edac_fix_remove_tabindex',
			'edac_fix_focus_outline',
			'edac_fix_force_link_underline',
			'edac_fix_meta_viewport_scalable',
			'edac_fix_new_window_warning',
		] ) {
			await expect( page.locator( `#${ id }` ), id ).toBeEnabled();
		}

		for ( const id of [
			'edac_fix_add_label_to_unlabelled_form_fields',
			'edac_fix_add_file_size_and_type_to_linked_files',
			'edac_fix_block_pdf_uploads',
		] ) {
			await expect( page.locator( `#${ id }` ), id ).toBeDisabled();
		}
	} );

	test( 'the skip-link targets are hidden until the skip link is on, and the main target becomes required', async ( { page } ) => {
		const snapshot = await getFixes( page );
		try {
			expect( ( await updateFix( page, 'skip_link', { edac_fix_add_skip_link: 0 } ) ).status ).toBe( 200 );
			await page.goto( FIXES_PAGE, { waitUntil: 'load' } );
			const toggle = page.locator( '#edac_fix_add_skip_link' );
			const target = page.locator( '#edac_fix_add_skip_link_target_id' );
			const nav = page.locator( '#edac_fix_add_skip_link_nav_target_id' );

			await expect( target ).toBeDisabled();
			await expect( page.locator( 'tr', { has: target } ) ).toHaveClass( /edac-fix--hidden/ );

			await toggle.check();
			await expect( target ).toBeEnabled();
			await expect( nav ).toBeEnabled();
			await expect( target ).toHaveJSProperty( 'required', true );
			await expect( nav ).toHaveJSProperty( 'required', false );

			await toggle.uncheck();
			await expect( target ).toBeDisabled();
			await expect( target ).toHaveJSProperty( 'required', false );
		} finally {
			await restoreFix( page, snapshot, 'skip_link' );
		}
	} );

	test( 'the form will not submit with the skip link on and no target', async ( { page } ) => {
		const snapshot = await getFixes( page );
		try {
			expect( ( await updateFix( page, 'skip_link', { edac_fix_add_skip_link: 0, edac_fix_add_skip_link_target_id: '' } ) ).status ).toBe( 200 );
			await page.goto( FIXES_PAGE, { waitUntil: 'load' } );
			const target = page.locator( '#edac_fix_add_skip_link_target_id' );
			await page.locator( '#edac_fix_add_skip_link' ).check();
			await target.fill( '' );

			// The browser fires "invalid" on the field when its own validation stops a
			// submit. Checking the URL instead would race a submit that is still in flight.
			await target.evaluate( ( el ) => {
				window.edacE2eInvalid = false;
				el.addEventListener( 'invalid', () => {
					window.edacE2eInvalid = true;
				}, { once: true } );
			} );
			await page.locator( '#edac-fixes-page #submit' ).click();

			// Still the same document (a navigation would have dropped the flag), and the
			// field is the one reported missing.
			await expect.poll( () => page.evaluate( () => window.edacE2eInvalid ) ).toBe( true );
			expect( await target.evaluate( ( el ) => el.validity.valueMissing ) ).toBe( true );
			// Nothing was saved: the skip link is still off, as this test set it.
			expect( Number( ( await getFixes( page ) ).skip_link.fields.edac_fix_add_skip_link ) ).toBe( 0 );
		} finally {
			await restoreFix( page, snapshot, 'skip_link' );
		}
	} );

	test( 'saving a fix from the tab persists it and reminds you to rescan', async ( { page } ) => {
		const snapshot = await getFixes( page );
		try {
			expect( ( await updateFix( page, 'focus_outline', { edac_fix_focus_outline: 0 } ) ).status ).toBe( 200 );
			await page.goto( FIXES_PAGE, { waitUntil: 'load' } );
			await page.locator( '#edac_fix_focus_outline' ).check();
			await Promise.all( [
				page.waitForURL( /settings-updated=true/ ),
				page.locator( '#edac-fixes-page #submit' ).click(),
			] );

			// WordPress's common.js moves notices up under the page heading, outside the
			// tab's own wrapper, so find it by its text rather than by its container.
			const rescanNotice = page.locator( '.notice-warning', { hasText: 'please rescan your site' } );
			await expect( rescanNotice ).toHaveCount( 1 );
			await expect( page.locator( '#edac_fix_focus_outline' ) ).toBeChecked();
			expect( Number( ( await getFixes( page ) ).focus_outline.fields.edac_fix_focus_outline ) ).toBe( 1 );

			// The notice is shown once, not on every visit.
			await page.reload( { waitUntil: 'load' } );
			await expect( rescanNotice ).toHaveCount( 0 );
		} finally {
			await restoreAllFixes( page, snapshot );
		}
	} );

	test( 'saving the tab with the skip link turned off keeps its configured target', async ( { page } ) => {
		const snapshot = await getFixes( page );
		let savedTarget;
		try {
			expect( ( await updateFix( page, 'skip_link', { edac_fix_add_skip_link: 1, edac_fix_add_skip_link_target_id: 'main' } ) ).status ).toBe( 200 );
			await page.goto( FIXES_PAGE, { waitUntil: 'load' } );
			await page.locator( '#edac_fix_add_skip_link' ).uncheck();
			await Promise.all( [ page.waitForURL( /settings-updated=true/ ), page.locator( '#edac-fixes-page #submit' ).click() ] );
			const saved = await getFixes( page );
			expect( Number( saved.skip_link.fields.edac_fix_add_skip_link ) ).toBe( 0 );
			savedTarget = saved.skip_link.fields.edac_fix_add_skip_link_target_id;
		} finally {
			// Runs before test.fail(): a cleanup failure must fail the test normally, not
			// be absorbed as the expected result.
			await restoreAllFixes( page, snapshot );
		}

		// Probable bug. Unchecking the skip link disables its target fields
		// (src/admin/fixes-page/conditional-disable-settings.js), disabled fields are not
		// submitted, and options.php saves an option it registered but did not receive
		// as null, so the target ID the site owner typed in is wiped. Turning the skip
		// link back on later means rediscovering the theme's main-content ID.
		test.fail( true, 'Probable bug: saving with the skip link off wipes its target' );
		expect( savedTarget ).toBe( 'main' );
	} );
} );

test.describe( 'the fixes REST routes', () => {
	test( 'GET /fixes reports every fix with its fields and Pro flag', async ( { page } ) => {
		const fixes = await getFixes( page );

		expect( Object.keys( fixes ) ).toEqual( expect.arrayContaining( [ 'skip_link', 'lang_and_dir', 'remove_tabindex', 'focus_outline' ] ) );
		expect( Object.keys( fixes.skip_link.fields ) ).toEqual( expect.arrayContaining( [
			'edac_fix_add_skip_link',
			'edac_fix_add_skip_link_target_id',
			'edac_fix_add_skip_link_nav_target_id',
		] ) );
		// "is_pro" is false for every fix in the free plugin, upsells included.
		expect( Object.values( fixes ).every( ( fix ) => false === fix.is_pro ) ).toBe( true );
	} );

	test( 'checkbox values are normalised to 0 or 1', async ( { page } ) => {
		await withFix( page, 'focus_outline', { edac_fix_focus_outline: 'true' }, async () => {
			expect( Number( ( await getFixes( page ) ).focus_outline.fields.edac_fix_focus_outline ) ).toBe( 1 );
			await updateFix( page, 'focus_outline', { edac_fix_focus_outline: 'yes please' } );
			expect( Number( ( await getFixes( page ) ).focus_outline.fields.edac_fix_focus_outline ) ).toBe( 0 );
		} );
	} );

	test( 'text values are sanitized', async ( { page } ) => {
		await withFix( page, 'skip_link', { edac_fix_add_skip_link_target_id: '<b>main</b>\n' }, async () => {
			expect( ( await getFixes( page ) ).skip_link.fields.edac_fix_add_skip_link_target_id ).toBe( 'main' );
		} );
	} );

	test( 'an unknown fix is a 404 and changes nothing', async ( { page } ) => {
		await withFix( page, 'skip_link', { edac_fix_add_skip_link: 0 }, async () => {
			const res = await updateFix( page, 'not_a_fix', { edac_fix_add_skip_link: 1 } );
			expect( res.status ).toBe( 404 );
			expect( res.body.code ).toBe( 'edac_fix_not_found' );
			// The rejected request must leave the option at the value the test set it to.
			expect( Number( ( await getFixes( page ) ).skip_link.fields.edac_fix_add_skip_link ) ).toBe( 0 );
		} );
	} );

	test( 'a setting that does not belong to the fix is ignored, so no other option can be written', async ( { page } ) => {
		const before = await rest( page, 'GET', '/wp/v2/settings' );
		expect( before.status ).toBe( 200 );
		expect( before.body.description ).toEqual( expect.any( String ) );
		const originalDescription = before.body.description;
		try {
			const res = await updateFix( page, 'skip_link', { blogdescription: 'pwned by e2e' } );
			expect( res.status ).toBe( 200 );
			expect( res.body?.success ).toBe( true );

			const after = await rest( page, 'GET', '/wp/v2/settings' );
			expect( after.status ).toBe( 200 );
			expect( after.body.description ).toEqual( expect.any( String ) );
			expect( after.body.description ).toBe( originalDescription );
		} finally {
			// Only matters if the assertion above failed: put the tagline back.
			const restored = await rest( page, 'POST', '/wp/v2/settings', { description: originalDescription } );
			expect( restored.status ).toBe( 200 );
		}
	} );

	test( 'fix-fields describes a fix for the fix modal', async ( { page } ) => {
		const res = await rest( page, 'GET', `${ API }/fix-fields/focus_outline` );
		expect( res.status ).toBe( 200 );
		expect( res.body.fix_slug ).toBe( 'focus_outline' );
		expect( res.body.fix_name ).not.toBe( '' );
		expect( res.body.fields.edac_fix_focus_outline.type ).toBe( 'checkbox' );
	} );

	test( 'fix-fields for an unknown fix is a 404', async ( { page } ) => {
		const res = await rest( page, 'GET', `${ API }/fix-fields/not_a_fix` );
		expect( res.status ).toBe( 404 );
	} );

	test( 'fix-fields reports a fix whose option is named after it as enabled', async ( { page } ) => {
		await withFix( page, 'focus_outline', { edac_fix_focus_outline: 1 }, async () => {
			const res = await rest( page, 'GET', `${ API }/fix-fields/focus_outline` );
			expect( res.body.enabled ).toBe( true );
		} );
	} );

	test( 'fix-fields reports the skip link as enabled once it is turned on', async ( { page } ) => {
		let enabled;
		await withFix( page, 'skip_link', { edac_fix_add_skip_link: 1, edac_fix_add_skip_link_target_id: 'main' }, async () => {
			const res = await rest( page, 'GET', `${ API }/fix-fields/skip_link` );
			expect( res.status ).toBe( 200 );
			enabled = res.body.enabled;
		} );

		// Probable bug. get_fix_fields() decides "enabled" from the option
		// `edac_fix_<slug>`, but several fixes store their toggle under another name:
		// skip_link uses edac_fix_add_skip_link, lang_and_dir uses
		// edac_fix_add_lang_and_dir and link_underline uses edac_fix_force_link_underline.
		// Those always read as off. withFix() restores the fix before the marker below,
		// so a cleanup failure fails the test normally rather than as the expected result.
		test.fail( true, 'Probable bug: fix-fields reads the wrong option for skip_link' );
		expect( enabled ).toBe( true );
	} );
} );

test.describe( 'fixes on the front end', () => {
	let post;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		post = await createPost( page, {
			title: `Fixes ${ uid() }`,
			content: [
				'<p><a id="fx-positive" href="/" tabindex="3">Positive tabindex</a></p>',
				'<div id="fx-div-button" role="button">Div button</div>',
				'<p><span id="fx-negative" tabindex="-1">Programmatic focus only</span></p>',
				'<p><a id="fx-anchor-button" role="button">Anchor button</a></p>',
				'<img id="fx-img" src="/wp-content/plugins/accessibility-checker/assets/images/logo.svg" alt="" title="Company logo">',
				'<p><a id="fx-icon-link" href="/" title="Home"></a></p>',
				'<p><a id="fx-text-link" href="/" title="Duplicate">Visible text</a></p>',
				'<p><button id="fx-labelled" type="button" aria-label="Close dialog" title="Close"></button></p>',
				'<main id="fx-main"><p>Main content.</p></main>',
			].join( '' ),
		} );
		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		const page = await browser.newPage();
		await deletePost( page, post );
		await page.close();
	} );

	test( 'with a fix off, the page gets none of its data', async ( { page } ) => {
		await withFix( page, 'remove_tabindex', { edac_fix_remove_tabindex: 0 }, async () => {
			const data = await frontendFixesData( page, post.link );
			expect( data?.tabindex ).toBeUndefined();
			await expect( page.locator( '#fx-positive' ) ).toHaveAttribute( 'tabindex', '3' );
		} );
	} );

	test( 'the tabindex fix flattens positive tabindex and makes role=button elements focusable', async ( { page } ) => {
		await withFix( page, 'remove_tabindex', { edac_fix_remove_tabindex: 1 }, async () => {
			const data = await frontendFixesData( page, post.link );
			expect( data.tabindex.enabled ).toBe( true );

			await expect( page.locator( '#fx-positive' ) ).toHaveAttribute( 'tabindex', '0' );
			await expect( page.locator( '#fx-positive' ) ).toHaveClass( /edac-focusable-modified/ );
			await expect( page.locator( '#fx-div-button' ) ).toHaveAttribute( 'tabindex', '0' );
			await expect( page.locator( '#fx-div-button' ) ).toHaveClass( /edac-focusable/ );
			await expect( page.locator( '#fx-anchor-button' ) ).toHaveAttribute( 'tabindex', '0' );
			// -1 means "focusable from script only" and must be left alone.
			await expect( page.locator( '#fx-negative' ) ).toHaveAttribute( 'tabindex', '-1' );
		} );
	} );

	test( 'the title fix moves titles into accessible names and drops redundant ones', async ( { page } ) => {
		const fix = 'remove_title_if_preferred_accessible_name';
		await withFix( page, fix, { [ `edac_fix_${ fix }` ]: 1 }, async () => {
			await frontendFixesData( page, post.link );

			// Image with an empty alt: the title becomes the alt.
			await expect( page.locator( '#fx-img' ) ).toHaveAttribute( 'alt', 'Company logo' );
			await expect( page.locator( '#fx-img' ) ).not.toHaveAttribute( 'title' );
			// Link with no text: the title becomes its aria-label.
			await expect( page.locator( '#fx-icon-link' ) ).toHaveAttribute( 'aria-label', 'Home' );
			await expect( page.locator( '#fx-icon-link' ) ).not.toHaveAttribute( 'title' );
			// Link with text: the title is just dropped.
			await expect( page.locator( '#fx-text-link' ) ).not.toHaveAttribute( 'title' );
			await expect( page.locator( '#fx-text-link' ) ).not.toHaveAttribute( 'aria-label' );
			// Already labelled: the existing label wins.
			await expect( page.locator( '#fx-labelled' ) ).toHaveAttribute( 'aria-label', 'Close dialog' );
			await expect( page.locator( '#fx-labelled' ) ).toHaveClass( /edac-removed-title/ );
		} );
	} );

	test( 'the focus outline fix prints its style only when on', async ( { page } ) => {
		await withFix( page, 'focus_outline', { edac_fix_focus_outline: 1 }, async () => {
			await page.goto( post.link, { waitUntil: 'domcontentloaded' } );
			await expect( page.locator( 'style#edac-fix-focus-outline' ) ).toHaveCount( 1 );
		} );
		await withFix( page, 'focus_outline', { edac_fix_focus_outline: 0 }, async () => {
			await page.goto( post.link, { waitUntil: 'domcontentloaded' } );
			await expect( page.locator( 'style#edac-fix-focus-outline' ) ).toHaveCount( 0 );
		} );
	} );

	test( 'the lang and dir fix corrects a page whose html element has the wrong language and direction', async ( { page } ) => {
		await withFix( page, 'lang_and_dir', { edac_fix_add_lang_and_dir: 1 }, async () => {
			// The theme already prints the right lang, so serve the page with a wrong one
			// and a wrong direction for the fix to correct.
			const served = await serveChanged( page, post.link, ( html ) => html.replace( /<html\b[^>]*>/, '<html lang="xx" dir="rtl">' ) );
			const data = await frontendFixesData( page, post.link );
			expect( served.changed ).toBe( true );
			const siteLanguage = ( await rest( page, 'GET', '/wp/v2/settings' ) ).body.language || 'en_US';

			expect( data.lang_and_dir.enabled ).toBe( true );
			expect( data.lang_and_dir.lang ).toBe( siteLanguage.replace( /_/g, '-' ) );
			expect( data.lang_and_dir.dir ).toBe( 'ltr' );
			await expect( page.locator( 'html' ) ).toHaveAttribute( 'lang', data.lang_and_dir.lang );
			await expect( page.locator( 'html' ) ).toHaveAttribute( 'dir', 'ltr' );
		} );
	} );

	test( 'with the lang and dir fix off, a wrong language and direction are left alone', async ( { page } ) => {
		await withFix( page, 'lang_and_dir', { edac_fix_add_lang_and_dir: 0 }, async () => {
			const served = await serveChanged( page, post.link, ( html ) => html.replace( /<html\b[^>]*>/, '<html lang="xx" dir="rtl">' ) );
			const data = await frontendFixesData( page, post.link );
			expect( served.changed ).toBe( true );
			// The proof: the fix's script only runs when its data is printed, and it is not.
			expect( data?.lang_and_dir ).toBeUndefined();
			await expect( page.locator( 'html' ) ).toHaveAttribute( 'lang', 'xx' );
			await expect( page.locator( 'html' ) ).toHaveAttribute( 'dir', 'rtl' );
		} );
	} );

	test( 'the skip link normalises its target list: trims, adds one "#", drops empty entries', async ( { page } ) => {
		await withFix( page, 'skip_link', {
			edac_fix_add_skip_link: 1,
			edac_fix_add_skip_link_target_id: ' #fx-main , , content,#',
			edac_fix_add_skip_link_nav_target_id: '#site-nav',
		}, async () => {
			const data = await frontendFixesData( page, post.link );
			expect( data.skip_link.enabled ).toBe( true );
			expect( data.skip_link.targets ).toEqual( [ '#fx-main', '#content' ] );

			const template = page.locator( 'template#skip-link-template' );
			await expect( template ).toHaveCount( 1 );
			const links = await template.evaluate( ( el ) => Array.from( el.content.querySelectorAll( 'a' ) ).map( ( a ) => ( {
				className: a.className,
				href: a.getAttribute( 'href' ),
				text: a.textContent.trim(),
			} ) ) );
			expect( links ).toEqual( [
				{ className: 'edac-skip-link--content edac-bypass-block', href: '', text: 'Skip to content' },
				{ className: 'edac-skip-link--navigation edac-bypass-block', href: '#site-nav', text: 'Skip to navigation' },
			] );
		} );
	} );

	/*
	 * What a visitor gets. The fix adds its link only when the page's first link (outside
	 * the admin bar) is not already a working skip link. Block themes print one of their
	 * own, so each test puts a known first link straight after <body> to decide which case
	 * it is, whatever the theme.
	 */
	const firstLink = ( markup ) => ( html ) => html.replace( /<body\b[^>]*>/, ( tag ) => `${ tag }${ markup }` );

	test( 'a page with no skip link gets one, pointing at the first target that exists', async ( { page } ) => {
		await withFix( page, 'skip_link', {
			edac_fix_add_skip_link: 1,
			edac_fix_add_skip_link_target_id: '#not-on-this-page, #fx-main',
			edac_fix_add_skip_link_nav_target_id: '#site-nav',
		}, async () => {
			const served = await serveChanged( page, post.link, firstLink( '<a id="e2e-first-link" href="/">Home</a>' ) );
			await frontendFixesData( page, post.link );
			expect( served.changed ).toBe( true );

			const skip = page.locator( 'a.edac-skip-link--content' );
			await expect( skip ).toHaveCount( 1 );
			await expect( skip ).toHaveAttribute( 'href', '#fx-main' );
			await expect( skip ).toHaveText( 'Skip to content' );
			await expect( page.locator( 'a.edac-skip-link--navigation' ) ).toHaveAttribute( 'href', '#site-nav' );
			// Prepended to <body>, so it comes before every other link on the page,
			// the admin bar's included.
			expect( await page.evaluate( () => document.querySelector( 'body a' )?.className ) ).toContain( 'edac-skip-link--content' );
		} );
	} );

	test( 'a page whose first link already skips to the content gets no second skip link', async ( { page } ) => {
		await withFix( page, 'skip_link', {
			edac_fix_add_skip_link: 1,
			edac_fix_add_skip_link_target_id: '#fx-main',
		}, async () => {
			const served = await serveChanged( page, post.link, firstLink( '<a id="e2e-first-link" href="#fx-main">Skip to main</a>' ) );
			// The skip-link module is loaded lazily, so "no link yet" proves nothing on its
			// own. Flag the moment it looks for an existing skip link: it decides and, if it
			// is going to, adds its link synchronously after that call.
			await page.addInitScript( () => {
				const querySelectorAll = Document.prototype.querySelectorAll;
				Document.prototype.querySelectorAll = function( selector ) {
					if ( 'body a:not(.ab-item)' === selector ) {
						window.edacE2eSkipLinkChecked = true;
					}
					return querySelectorAll.call( this, selector );
				};
			} );
			const data = await frontendFixesData( page, post.link );
			expect( served.changed ).toBe( true );
			expect( data.skip_link.enabled ).toBe( true );
			await expect( page.locator( 'template#skip-link-template' ) ).toHaveCount( 1 );

			await expect.poll(
				() => page.evaluate( () => true === window.edacE2eSkipLinkChecked ),
				{ message: 'The skip-link fix never looked for an existing skip link. If tryDetectSkipLink() now queries something other than "body a:not(.ab-item)", update the selector above.' }
			).toBe( true );
			await expect( page.locator( 'a.edac-skip-link--content' ) ).toHaveCount( 0 );
		} );
	} );

	test( 'the skip link prints nothing when it has no targets at all', async ( { page } ) => {
		await withFix( page, 'skip_link', {
			edac_fix_add_skip_link: 1,
			edac_fix_add_skip_link_target_id: '',
			edac_fix_add_skip_link_nav_target_id: '',
		}, async () => {
			const data = await frontendFixesData( page, post.link );
			expect( data?.skip_link ).toBeUndefined();
			await expect( page.locator( 'template#skip-link-template' ) ).toHaveCount( 0 );
		} );
	} );
} );
