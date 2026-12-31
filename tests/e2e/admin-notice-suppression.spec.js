/**
 * The plugin suppresses every other admin notice on its own screens.
 *
 * That behaviour is invisible unless something else has registered a notice, so
 * `e2e-helpers.php` prints a stand-in notice when `?edac_e2e_notice=1` is present.
 * The specs assert it survives on the dashboard (the control) and is removed on
 * each plugin screen — including the tabs, which are separate screens for this
 * purpose.
 */
const { test, expect } = require( '@playwright/test' );
const { withOptions } = require( './e2e-fixtures' );

const NOTICE = '.edac-e2e-notice';

/**
 * Build a URL with the stand-in notice flag.
 *
 * @param {string} url Base URL.
 * @return {string} URL with the flag.
 */
function withNotice( url ) {
	return `${ url }${ url.includes( '?' ) ? '&' : '?' }edac_e2e_notice=1`;
}

test.describe( 'admin notice suppression', () => {
	test( 'the stand-in notice renders on the dashboard', async ( { page } ) => {
		await page.goto( withNotice( '/wp-admin/index.php' ), { waitUntil: 'load' } );
		await expect( page.locator( NOTICE ) ).toBeVisible();
	} );

	test( 'the notice is removed on the welcome screen', async ( { page } ) => {
		await page.goto( withNotice( '/wp-admin/admin.php?page=accessibility_checker' ), { waitUntil: 'load' } );
		await expect( page.locator( NOTICE ) ).toHaveCount( 0 );
	} );

	test( 'the notice is removed on the settings screen', async ( { page } ) => {
		await page.goto(
			withNotice( '/wp-admin/admin.php?page=accessibility_checker_settings' ),
			{ waitUntil: 'load' }
		);
		await expect( page.locator( NOTICE ) ).toHaveCount( 0 );
	} );

	test( 'the notice is removed on the fixes tab', async ( { page } ) => {
		await page.goto(
			withNotice( '/wp-admin/admin.php?page=accessibility_checker_settings&tab=fixes' ),
			{ waitUntil: 'load' }
		);
		await expect( page.locator( NOTICE ) ).toHaveCount( 0 );
	} );

	test( 'the notice is removed on the permissions tab', async ( { page } ) => {
		await page.goto(
			withNotice( '/wp-admin/admin.php?page=accessibility_checker_settings&tab=permissions' ),
			{ waitUntil: 'load' }
		);
		await expect( page.locator( NOTICE ) ).toHaveCount( 0 );
	} );

	test( 'the plugin’s own notices still render on its screens', async ( { page } ) => {
		// `remove_all_actions()` runs before the plugin re-registers its own notices,
		// so the review notice has to survive the same sweep that removed the stand-in.
		await withOptions( page, { edac_review_notice: 'play' }, async () => {
			await page.goto(
				withNotice( '/wp-admin/admin.php?page=accessibility_checker_settings' ),
				{ waitUntil: 'load' }
			);
			await expect( page.locator( NOTICE ) ).toHaveCount( 0 );
			await expect( page.locator( '.edac-review-notice' ) ).toBeVisible();
		} );
	} );
} );
