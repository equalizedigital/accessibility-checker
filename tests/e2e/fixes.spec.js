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
	getFixes,
	updateFix,
	restoreFix,
} = require( './scenario-helpers' );

const FIXES_PAGE = `${ SETTINGS_PAGE }&tab=fixes`;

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
			await page.locator( '#edac_fix_add_skip_link' ).check();
			await page.locator( '#edac_fix_add_skip_link_target_id' ).fill( '' );
			await page.locator( '#edac-fixes-page #submit' ).click();

			// Native validation stops the submit: still on the tab, field reported missing.
			await expect( page ).not.toHaveURL( /settings-updated/ );
			expect( await page.locator( '#edac_fix_add_skip_link_target_id' ).evaluate( ( el ) => el.validity.valueMissing ) ).toBe( true );
			expect( ( await getFixes( page ) ).skip_link.fields.edac_fix_add_skip_link ).toBe( snapshot.skip_link.fields.edac_fix_add_skip_link );
		} finally {
			await restoreFix( page, snapshot, 'skip_link' );
		}
	} );
} );

