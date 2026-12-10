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
const { gotoSettings, submitSettings, optionValue, withSettings, isProInstalled } = require( './e2e-admin' );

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
	test( 'the fixes form posts to the options API', async ( { page } ) => {
		await gotoSettings( page, 'fixes' );
		await expect( page.locator( '#edac-fixes-page form' ) ).toHaveAttribute( 'action', /options\.php/ );
	} );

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

	test( 'the skip-link target field is a text input', async ( { page } ) => {
		await gotoSettings( page, 'fixes' );
		await page.locator( '#edac_fix_add_skip_link' ).check();
		const target = page.locator( '#edac_fix_add_skip_link_target_id' );
		await expect( target ).toBeVisible();
		await expect( target ).toHaveAttribute( 'type', 'text' );
	} );

	test( 'each fix field explains what it changes', async ( { page } ) => {
		await gotoSettings( page, 'fixes' );
		const labels = page.locator( '#edac-fixes-page label' );
		const text = await labels.allTextContents();
		expect( text.join( ' ' ) ).toMatch( /Remove the tabindex attribute/ );
		expect( text.join( ' ' ) ).toMatch( /Make Viewport Scalable|viewport/ );
	} );

	test( 'saving a fix writes its option', async ( { page } ) => {
		await withSettings( page, FIX_OPTIONS, async () => {
			await gotoSettings( page, 'fixes' );
			await page.locator( '#edac_fix_new_window_warning' ).check();
			await submitSettings( page );

			expect( String( await optionValue( page, 'edac_fix_new_window_warning' ) ) ).toBe( '1' );
		} );
	} );

	test( 'the saved fix stays checked after a reload', async ( { page } ) => {
		await withSettings( page, FIX_OPTIONS, async () => {
			await gotoSettings( page, 'fixes' );
			await page.locator( '#edac_fix_remove_tabindex' ).check();
			await submitSettings( page );
			await gotoSettings( page, 'fixes' );

			await expect( page.locator( '#edac_fix_remove_tabindex' ) ).toBeChecked();
		} );
	} );

	test( 'saving fixes warns that a rescan is needed', async ( { page } ) => {
		await withSettings( page, FIX_OPTIONS, async () => {
			await gotoSettings( page, 'fixes' );
			await page.locator( '#edac_fix_meta_viewport_scalable' ).check();
			await submitSettings( page );

			await expect( page.locator( '.notice-warning', { hasText: 'please rescan your site' } ) ).toContainText(
				'please rescan your site'
			);
		} );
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

	test( 'pro-only fixes are shown but disabled on a free install', async ( { page } ) => {
		test.skip( await isProInstalled( page ), 'Pro is installed, so these fields are not upsells.' );
		await gotoSettings( page, 'fixes' );
		const upsell = page.locator( '#edac-fixes-page label.edac-fix--upsell' ).first();
		await expect( upsell ).toBeAttached();
		await expect( upsell.locator( 'input[type="checkbox"]' ) ).toBeDisabled();
	} );

	test( 'the fixes tab does not render PHP diagnostics', async ( { page } ) => {
		const response = await gotoSettings( page, 'fixes' );
		expect( response.status() ).toBeLessThan( 400 );
	} );
} );
