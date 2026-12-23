const { test, expect } = require( '@playwright/test' );

test( 'Site Editor Options exposes the screen reader text preference', async ( { page } ) => {
	await page.goto( '/wp-admin/site-editor.php?canvas=edit', { waitUntil: 'domcontentloaded' } );

	// A fresh Playground can show the Site Editor guide over the editor.
	const guide = page.getByRole( 'dialog', { name: 'Welcome to the site editor', exact: true } );
	await page.addLocatorHandler( guide, async () => {
		await guide.getByRole( 'button', { name: 'Get started', exact: true } ).click();
	} );

	const topBar = page.getByRole( 'region', { name: 'Editor top bar', exact: true } );
	await topBar.getByRole( 'button', { name: 'Options', exact: true } ).click();

	// Decide from WordPress's admin body class so a missing Panels submenu fails on 7.2+.
	const bodyClass = await page.locator( 'body' ).getAttribute( 'class' );
	const version = bodyClass.match( /\bversion-(\d+)-(\d+)\b/ );
	expect( version, 'WordPress version in the admin body class' ).not.toBeNull();
	const [ major, minor ] = version.slice( 1 ).map( Number );
	// Earlier WordPress versions include a trailing Dashicon in the accessible name.
	const preference = page.getByRole( 'menuitem', { name: /^Always show screen reader text\b/ } );

	if ( major > 7 || ( major === 7 && minor >= 2 ) ) {
		await expect( preference ).toBeHidden();
		await page.getByRole( 'menuitem', { name: 'Panels', exact: true } ).click();
	}

	await expect( preference ).toBeVisible();
	await expect( preference ).toBeEnabled();
} );
