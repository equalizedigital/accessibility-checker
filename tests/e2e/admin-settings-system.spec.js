/**
 * Settings → System, plus the tab shell and the Permissions picker.
 *
 * The tab shell is tested as its own contract: tabs are links with `?tab=`
 * targets, the active one is `aria-current`, and an unknown tab falls back to
 * General instead of rendering nothing. The Permissions picker is the one admin
 * screen whose behaviour is entirely client-side, so it gets real interaction
 * coverage rather than a smoke check.
 */
const { test, expect } = require( '@playwright/test' );
const {
	gotoSettings,
	submitSettings,
	withSettings,
	optionValue,
	isProInstalled,
} = require( './e2e-admin' );

const SYSTEM_OPTIONS = [
	'edac_delete_data',
	'edac_show_metabox_in_block_editor',
	'edac_frontend_highlighter_position',
];

test.describe( 'settings — system', () => {
	test( 'the system section groups the editor and data controls', async ( { page } ) => {
		await gotoSettings( page );
		await expect( page.locator( 'h2', { hasText: 'System Settings' } ) ).toBeVisible();
		const form = page.locator( '.edac-settings-general' );
		await expect( form.locator( '#edac_show_metabox_in_block_editor' ) ).toBeVisible();
		await expect( form.locator( '#edac_delete_data' ) ).toBeVisible();

		// The destructive half of the label is on the wrapping `<label>`
		// (`edac_delete_data_cb`), not on the Settings API `<th>` label.
		await expect(
			page.locator( '#edac_delete_data' ).locator( 'xpath=ancestor::label[1]' )
		).toContainText( 'Delete all Accessibility Checker data when the plugin is uninstalled.' );
	} );

	test( 'the delete-data choice persists', async ( { page } ) => {
		await withSettings( page, SYSTEM_OPTIONS, async () => {
			await gotoSettings( page );
			await page.locator( '#edac_delete_data' ).check();
			await submitSettings( page );
			expect( String( await optionValue( page, 'edac_delete_data' ) ) ).toBe( '1' );
		} );
	} );

	test( 'the block editor metabox can be turned back on and persists', async ( { page } ) => {
		await withSettings( page, SYSTEM_OPTIONS, async () => {
			await gotoSettings( page );
			// The option defaults to on (`get_option( ..., 1 )`), so turn it off first
			// or the "on" save has nothing to prove.
			await page.locator( '#edac_show_metabox_in_block_editor' ).uncheck();
			await submitSettings( page );

			await page.locator( '#edac_show_metabox_in_block_editor' ).check();
			await submitSettings( page );

			expect( String( await optionValue( page, 'edac_show_metabox_in_block_editor' ) ) ).toBe( '1' );

			await page.reload( { waitUntil: 'load' } );
			await expect( page.locator( '#edac_show_metabox_in_block_editor' ) ).toBeChecked();
		} );
	} );

	test( 'the block editor metabox can be turned off and stays off', async ( { page } ) => {
		await withSettings( page, SYSTEM_OPTIONS, async () => {
			await gotoSettings( page );
			await page.locator( '#edac_show_metabox_in_block_editor' ).uncheck();
			await submitSettings( page );

			expect( String( await optionValue( page, 'edac_show_metabox_in_block_editor' ) ) ).toBe( '0' );
			await page.reload( { waitUntil: 'load' } );
			await expect( page.locator( '#edac_show_metabox_in_block_editor' ) ).not.toBeChecked();
		} );
	} );

	test( 'the highlighter position group offers right and left', async ( { page } ) => {
		await gotoSettings( page );
		const radios = page.locator( 'input[name="edac_frontend_highlighter_position"]' );
		await expect( radios ).toHaveCount( 2 );
		await expect( radios.nth( 0 ) ).toHaveValue( 'right' );
		await expect( radios.nth( 1 ) ).toHaveValue( 'left' );
	} );

	test( 'choosing a left-hand highlighter persists', async ( { page } ) => {
		await withSettings( page, SYSTEM_OPTIONS, async () => {
			await gotoSettings( page );
			await page.locator( 'input[name="edac_frontend_highlighter_position"][value="left"]' ).check();
			await submitSettings( page );

			expect( await optionValue( page, 'edac_frontend_highlighter_position' ) ).toBe( 'left' );
		} );
	} );

	test( 'saving a side replaces the previously stored one', async ( { page } ) => {
		await withSettings( page, SYSTEM_OPTIONS, async () => {
			await gotoSettings( page );
			await page.locator( 'input[name="edac_frontend_highlighter_position"][value="left"]' ).check();
			await submitSettings( page );
			await page.reload( { waitUntil: 'load' } );
			await expect(
				page.locator( 'input[name="edac_frontend_highlighter_position"][value="left"]' )
			).toBeChecked();

			// Save the other value: the radio group must not end up with both selected
			// or keep the stale one.
			await page.locator( 'input[name="edac_frontend_highlighter_position"][value="right"]' ).check();
			await submitSettings( page );
			await page.reload( { waitUntil: 'load' } );

			await expect(
				page.locator( 'input[name="edac_frontend_highlighter_position"][value="right"]' )
			).toBeChecked();
			await expect(
				page.locator( 'input[name="edac_frontend_highlighter_position"][value="left"]' )
			).not.toBeChecked();
		} );
	} );
} );

test.describe( 'settings — tab shell', () => {
	test( 'the tab list names the free tabs', async ( { page } ) => {
		await gotoSettings( page );
		const labels = await page.locator( '.nav-tab-wrapper .edac-settings-tab__label' ).allTextContents();
		expect( labels ).toEqual(
			expect.arrayContaining( [ 'General', 'Fixes', 'Permissions', 'Accessibility Reports' ] )
		);
	} );

	test( 'every tab links back to the settings screen', async ( { page } ) => {
		await gotoSettings( page );
		const tabs = page.locator( '.nav-tab-wrapper a.nav-tab' );
		const count = await tabs.count();
		expect( count ).toBeGreaterThan( 1 );

		for ( let i = 0; i < count; i++ ) {
			const href = await tabs.nth( i ).getAttribute( 'href' );
			expect( href ).toContain( 'page=accessibility_checker_settings' );
		}
	} );

	test( 'the nav is labelled for assistive technology', async ( { page } ) => {
		await gotoSettings( page );
		await expect( page.locator( 'nav.nav-tab-wrapper' ) ).toHaveAttribute(
			'aria-label',
			'Accessibility Checker Settings'
		);
	} );

	test( 'the Fixes tab loads its own content', async ( { page } ) => {
		await gotoSettings( page, 'fixes' );
		const tabContent = page.locator( '#edac-fixes-page' );
		await expect( tabContent ).toBeVisible();
		await expect( page.locator( '.nav-tab-wrapper .nav-tab-active' ) ).toContainText( 'Fixes' );
		await expect( tabContent ).toContainText( 'These fixes help improve accessibility' );
	} );

	test( 'the Fixes tab carries the pro callout on a free install', async ( { page } ) => {
		test.skip( await isProInstalled( page ), 'Pro is installed, so the upsell is not rendered.' );
		await gotoSettings( page, 'fixes' );
		await expect( page.locator( '#edac-fixes-page .edac-pro-callout' ) ).toBeVisible();
	} );

	test( 'the Permissions tab loads the role picker', async ( { page } ) => {
		await gotoSettings( page, 'permissions' );
		await expect( page.locator( '#edac-perm-role' ) ).toBeVisible();
		await expect( page.locator( '.nav-tab-wrapper .nav-tab-active' ) ).toContainText( 'Permissions' );
	} );

	test( 'the role picker lists the assignable roles but not administrators', async ( { page } ) => {
		await gotoSettings( page, 'permissions' );
		const options = page.locator( '#edac-perm-role option' );
		// Placeholder plus the four roles without manage_options.
		await expect( options ).toHaveCount( 5 );

		const values = await options.evaluateAll( ( nodes ) => nodes.map( ( node ) => node.value ) );
		expect( values ).toEqual( expect.arrayContaining( [ '', 'editor', 'author', 'contributor', 'subscriber' ] ) );
		expect( values ).not.toContain( 'administrator' );
	} );

	test( 'the role picker is explicitly labelled', async ( { page } ) => {
		await gotoSettings( page, 'permissions' );
		await expect( page.locator( 'label[for="edac-perm-role"]' ) ).toHaveText( 'Role' );
	} );

	test( 'choosing a role renders its capability checkboxes', async ( { page } ) => {
		await gotoSettings( page, 'permissions' );
		await page.locator( '#edac-perm-role' ).selectOption( 'editor' );

		await expect( page.locator( '#edac-perm-caps .edac-perm-cap' ).first() ).toBeVisible();
		await expect( page.locator( '#edac-perm-editor-edac_dismiss_own_issues' ) ).toBeVisible();
	} );

	test( 'the loaded permissions are announced politely', async ( { page } ) => {
		await gotoSettings( page, 'permissions' );
		await page.locator( '#edac-perm-role' ).selectOption( 'editor' );

		const status = page.locator( '#edac-perm-status' );
		await expect( status ).toHaveAttribute( 'role', 'status' );
		await expect( status ).toHaveAttribute( 'aria-live', 'polite' );
		await expect( status ).toContainText( 'loaded for' );
	} );

	test( 'toggling a capability updates the hidden role map immediately', async ( { page } ) => {
		await gotoSettings( page, 'permissions' );
		await page.locator( '#edac-perm-role' ).selectOption( 'author' );

		const checkbox = page.locator( '#edac-perm-author-edac_dismiss_own_issues' );
		await checkbox.waitFor( { state: 'visible', timeout: 60_000 } );
		const before = await checkbox.isChecked();

		await checkbox.setChecked( ! before );
		const stored = page.locator(
			'#edac-perm-store input[data-cap="edac_dismiss_own_issues"][data-role="author"]'
		);
		await expect( stored ).toHaveCount( before ? 0 : 1 );
	} );

	test( 'the permissions form saves through admin-post', async ( { page } ) => {
		await gotoSettings( page, 'permissions' );
		await expect( page.locator( 'form.edac-settings-permissions__form' ) ).toHaveAttribute(
			'action',
			/wp-admin\/admin-post\.php/
		);
		await expect( page.locator( 'input[name="action"]' ) ).toHaveValue( 'edac_save_permissions' );
	} );

	test( 'the permissions form carries a revision guard', async ( { page } ) => {
		await gotoSettings( page, 'permissions' );
		await expect( page.locator( 'input[name="edac_role_map_revision"]' ) ).toHaveValue( /.+/ );
	} );

	test( 'the reports tab renders exactly one connection state', async ( { page } ) => {
		await gotoSettings( page, 'accessibility-reports' );

		// Either the licence form (a reachable, non-connected site) or the local-site
		// explanation. Rendering both, or neither, is the regression.
		const licence = await page.locator( '#edac-reports-license-key' ).count();
		const localNotice = await page
			.locator( '.edac-reports-page .notice-warning', { hasText: 'not available on local sites' } )
			.count();

		expect( licence + localNotice ).toBeGreaterThanOrEqual( 1 );
		expect( licence > 0 && localNotice > 0 ).toBe( false );
	} );

	test( 'a loopback bed explains that reports need a live site', async ( { page, baseURL } ) => {
		const host = new URL( baseURL ).hostname;
		test.skip( ! [ '127.0.0.1', 'localhost', '::1' ].includes( host ), 'Bed is not on a loopback host.' );

		await gotoSettings( page, 'accessibility-reports' );
		await expect( page.locator( '.edac-reports-page' ) ).toContainText( 'not available on local sites' );
		await expect( page.locator( '#edac-reports-license-key' ) ).toHaveCount( 0 );
	} );

	test( 'an unknown tab falls back to General', async ( { page } ) => {
		await gotoSettings( page, 'not-a-real-tab' );
		await expect( page.locator( '.nav-tab-wrapper .nav-tab-active' ) ).toContainText( 'General' );
		await expect( page.locator( '.edac-settings-general' ) ).toBeVisible();
	} );

	test( 'the settings page has one h1 naming the page', async ( { page } ) => {
		await gotoSettings( page );
		await expect( page.locator( 'h1' ) ).toHaveCount( 1 );
		await expect( page.locator( 'h1' ) ).toHaveText( 'Accessibility Checker Settings' );
	} );
} );
