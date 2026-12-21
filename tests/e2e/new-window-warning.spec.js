/* global __dirname */
const path = require( 'path' );
const { test, expect } = require( '@playwright/test' );

test( 'opening a hidden menu preserves link destinations and announces one warning', async ( { page } ) => {
	await page.setContent( `
		<style>
			.closed, .decorative { visibility: hidden; }
			#report, #report span { transition: visibility 0.2s; }
		</style>
		<button type="button" onclick="document.querySelector('nav').classList.remove('closed')">Open menu</button>
		<nav class="closed">
			<a id="report" href="/report" target="_blank"><span>Annual report</span><span class="decorative">opens in a new tab</span></a>
			<a id="minutes" href="/minutes" target="_blank"><span>Minutes (opens in a new tab)</span></a>
		</nav>
	` );
	await page.evaluate( () => {
		window.wp = { i18n: { __: ( text ) => text } };
		window.edac_frontend_fixes = { new_window_warning: { enabled: true } };
	} );
	await page.addScriptTag( { path: path.resolve( __dirname, '../../build/frontendFixes.bundle.js' ) } );

	await expect( page.locator( '#minutes' ) ).toHaveAttribute( 'data-nww-processed', 'true' );
	await expect( page.locator( '#report' ) ).toBeHidden();
	await expect( page.locator( 'nav a[style]' ) ).toHaveCount( 0 );
	await page.getByRole( 'button', { name: 'Open menu' } ).click();

	const checkLinks = async () => {
		await expect( page.locator( '#report' ) ).toHaveAccessibleName( 'Annual report, opens a new window' );
		await expect( page.locator( '#minutes' ) ).toHaveAccessibleName( 'Minutes (opens in a new tab)' );
		await expect( page.locator( '.decorative' ) ).toBeHidden();
		await expect( page.locator( '#report .edac-nww-external-link-icon' ) ).toHaveCount( 1 );
		await expect( page.locator( '#minutes .edac-nww-external-link-icon' ) ).toHaveCount( 1 );
	};
	await checkLinks();
	await page.evaluate( () => document.dispatchEvent( new CustomEvent( 'edac-fixes-rerun' ) ) );
	await checkLinks();
} );
