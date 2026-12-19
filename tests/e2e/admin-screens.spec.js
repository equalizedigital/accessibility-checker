/**
 * Every Accessibility Checker admin screen, loaded cold.
 *
 * The existing `admin.spec.js` covers the dashboard, settings and plugins screen.
 * This extends the same cheap check to the tabs and the screens the plugin adds
 * hooks to, because a fatal on the Permissions or Reports tab is exactly the kind
 * of regression that ships between releases.
 */
const { test, expect } = require( '@playwright/test' );
const { expectNoPhpErrors } = require( './helpers' );

const SCREENS = [
	[ 'welcome', '/wp-admin/admin.php?page=accessibility_checker' ],
	[ 'settings', '/wp-admin/admin.php?page=accessibility_checker_settings' ],
	[ 'fixes tab', '/wp-admin/admin.php?page=accessibility_checker_settings&tab=fixes' ],
	[ 'permissions tab', '/wp-admin/admin.php?page=accessibility_checker_settings&tab=permissions' ],
	[ 'reports tab', '/wp-admin/admin.php?page=accessibility_checker_settings&tab=accessibility-reports' ],
	[ 'site health', '/wp-admin/site-health.php' ],
	[ 'site health debug', '/wp-admin/site-health.php?tab=debug' ],
	[ 'profile', '/wp-admin/profile.php' ],
	[ 'plugins', '/wp-admin/plugins.php' ],
];

test.describe( 'admin screens load clean', () => {
	for ( const [ name, url ] of SCREENS ) {
		test( `the ${ name } screen loads without PHP diagnostics`, async ( { page } ) => {
			const response = await page.goto( url, { waitUntil: 'domcontentloaded' } );
			expect( response.status() ).toBeLessThan( 400 );
			expectNoPhpErrors( await page.content() );
		} );
	}

	test( 'the admin screens keep the WordPress admin body class', async ( { page } ) => {
		await page.goto( '/wp-admin/admin.php?page=accessibility_checker_settings', {
			waitUntil: 'domcontentloaded',
		} );
		await expect( page.locator( 'body' ) ).toHaveClass( /wp-admin/ );
	} );
} );
