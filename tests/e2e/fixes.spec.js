/**
 * Fixes: the Fixes settings tab, the REST routes behind it and behind the
 * highlighter's fix modal, and what the free fixes actually change on a published page.
 *
 * Fix options are site-wide, so every test snapshots the fix it touches through
 * `GET /fixes` and writes it back in `finally`.
 */
const { test, expect } = require( '@playwright/test' );
const { SETTINGS_PAGE } = require( './helpers' );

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
} );

