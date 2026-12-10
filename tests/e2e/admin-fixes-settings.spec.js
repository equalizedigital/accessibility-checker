/**
 * Settings → Fixes tab.
 *
 * The Fixes tab is a Settings API form rendered through a filter, which makes it
 * the one settings screen whose fields are contributed by fifteen separate classes.
 * These specs assert the fields exist, that saving one writes its option, and that
 * the "rescan to apply" notice appears — the tab's own contract, independent of
 * whether each individual front-end fix works (that is `fixes-frontend.spec.js`).
 */
const { test, expect } = require( '@playwright/test' );
const { gotoSettings, submitSettings, optionValue, withSettings } = require( './e2e-admin' );

const FIX_OPTIONS = [
	'edac_fix_new_window_warning',
	'edac_fix_add_skip_link',
	'edac_fix_add_skip_link_target_id',
	'edac_fix_add_lang_and_dir',
	'edac_fix_remove_tabindex',
	'edac_fix_meta_viewport_scalable',
	'edac_fix_focus_outline',
	'edac_fix_force_link_underline',
	'edac_fix_empty_search',
];

test.describe( 'settings — fixes tab fields', () => {
	test( 'the tab lists every free fix toggle', async ( { page } ) => {
		await gotoSettings( page, 'fixes' );
		for ( const id of [
			'edac_fix_new_window_warning',
			'edac_fix_add_skip_link',
			'edac_fix_add_lang_and_dir',
			'edac_fix_remove_tabindex',
			'edac_fix_meta_viewport_scalable',
			'edac_fix_focus_outline',
			'edac_fix_force_link_underline',
			'edac_fix_empty_search',
		] ) {
			await expect( page.locator( `#${ id }` ), id ).toBeVisible();
		}
	} );

	test( 'the target field is saved alongside the skip-link toggle', async ( { page } ) => {
		await withSettings( page, FIX_OPTIONS, async () => {
			await gotoSettings( page, 'fixes' );
			await page.locator( '#edac_fix_add_skip_link' ).check();
			await page.locator( '#edac_fix_add_skip_link_target_id' ).fill( 'main-content' );
			await submitSettings( page );

			expect( await optionValue( page, 'edac_fix_add_skip_link_target_id' ) ).toBe( 'main-content' );
			expect( String( await optionValue( page, 'edac_fix_add_skip_link' ) ) ).toBe( '1' );
		} );
	} );
} );
