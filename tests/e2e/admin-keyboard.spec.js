/**
 * wp-admin keyboard paths.
 *
 * Same rule as the highlighter keyboard file: no `.click()` on the control under
 * test. These are the admin screens where a pointer-only suite would never notice
 * that a control cannot be reached or activated.
 */
const { test, expect } = require( '@playwright/test' );
const { withOptions, withUserMeta } = require( './e2e-fixtures' );
const { gotoSettings, withSettings, metaValue } = require( './e2e-admin' );

const DASHBOARD = '/wp-admin/index.php';

/**
 * Press Tab until the selector is the active element.
 *
 * @param {Object} page     Playwright page.
 * @param {string} selector Target selector.
 * @param {number} [max]    Maximum presses.
 * @return {Promise<number>} Presses used.
 */
async function tabUntil( page, selector, max = 100 ) {
	for ( let i = 0; i < max; i++ ) {
		const isTarget = await page.evaluate(
			( args ) => document.activeElement === document.querySelector( args.selector ),
			{ selector }
		);
		if ( isTarget ) {
			return i;
		}
		await page.keyboard.press( 'Tab' );
	}

	const last = await page.evaluate( () => document.activeElement?.outerHTML?.slice( 0, 160 ) || 'nothing' );
	throw new Error( `Could not reach ${ selector } with Tab. Last focused: ${ last }` );
}

test.describe( 'admin keyboard', () => {
	test( 'the settings tabs are reachable with Tab', async ( { page } ) => {
		await gotoSettings( page );
		await tabUntil( page, '.nav-tab-wrapper a.nav-tab' );
		await expect( page.locator( '.nav-tab-wrapper a.nav-tab' ).first() ).toBeFocused();
	} );

	test( 'the Fixes tab can be activated with Enter', async ( { page } ) => {
		await gotoSettings( page );
		await tabUntil( page, '.nav-tab-wrapper a[href*="tab=fixes"]' );
		await page.keyboard.press( 'Enter' );

		await page.waitForURL( /tab=fixes/, { timeout: 120_000 } );
		await expect( page.locator( '#edac-fixes-page' ) ).toBeVisible();
	} );

	test( 'a settings checkbox toggles with Space', async ( { page } ) => {
		await withSettings( page, [ 'edac_delete_data' ], async () => {
			await gotoSettings( page );
			const checkbox = page.locator( '#edac_delete_data' );
			const before = await checkbox.isChecked();

			await checkbox.focus();
			await page.keyboard.press( ' ' );

			expect( await checkbox.isChecked() ).toBe( ! before );
		} );
	} );

	test( 'a settings radio group moves with the arrow keys', async ( { page } ) => {
		await withSettings( page, [ 'edac_frontend_highlighter_position' ], async () => {
			await gotoSettings( page );
			const right = page.locator( 'input[name="edac_frontend_highlighter_position"][value="right"]' );
			await right.check();
			await right.focus();

			await page.keyboard.press( 'ArrowDown' );
			await expect(
				page.locator( 'input[name="edac_frontend_highlighter_position"][value="left"]' )
			).toBeChecked();
		} );
	} );

	test( 'the settings save button is reachable and activates with Enter', async ( { page } ) => {
		await withSettings( page, [ 'edac_delete_data' ], async () => {
			await gotoSettings( page );
			await tabUntil( page, '#submit' );
			await expect( page.locator( '#submit' ) ).toBeFocused();

			await Promise.all( [
				page.waitForURL( /settings-updated=true/, { timeout: 120_000 } ),
				page.keyboard.press( 'Enter' ),
			] );
			await expect( page.locator( '#setting-error-settings_updated' ) ).toBeVisible();
		} );
	} );

	test( 'the review notice actions are reachable with Tab', async ( { page } ) => {
		await withOptions( page, { edac_review_notice: 'play' }, async () => {
			await page.goto( DASHBOARD, { waitUntil: 'load' } );
			await tabUntil( page, '.edac-review-notice-review' );
			await expect( page.locator( '.edac-review-notice-review' ) ).toBeFocused();
		} );
	} );

	test( 'the review notice can be dismissed with Enter', async ( { page } ) => {
		await withOptions( page, { edac_review_notice: 'play' }, async () => {
			await page.goto( DASHBOARD, { waitUntil: 'load' } );
			await page.locator( '.edac-review-notice-dismiss' ).focus();

			const request = page.waitForResponse(
				( response ) =>
					response.url().includes( 'action=edac_review_notice_ajax' ) && response.status() === 200,
				{ timeout: 60_000 }
			);
			await page.keyboard.press( 'Enter' );
			await request;

			await expect( page.locator( '.edac-review-notice' ) ).toBeHidden( { timeout: 60_000 } );
		} );
	} );

	test( 'the welcome banner is dismissible from the keyboard', async ( { page } ) => {
		await withUserMeta( page, { edac_welcome_cta_dismissed: null }, async () => {
			await page.goto( '/wp-admin/admin.php?page=accessibility_checker', { waitUntil: 'load' } );
			const button = page.locator( '#dismiss_welcome_cta' );
			await button.focus();
			await expect( button ).toBeFocused();

			const request = page.waitForResponse(
				( response ) => response.url().includes( 'admin-ajax.php' ) && response.status() === 200,
				{ timeout: 60_000 }
			);
			await page.keyboard.press( 'Enter' );
			await request;

			await expect( page.locator( '#edac_welcome_page_summary' ) ).toBeHidden();
		} );
	} );

	test( 'the dashboard upgrade modal closes from the keyboard', async ( { page } ) => {
		await withUserMeta( page, { edac_dashboard_cta_dismissed: null }, async () => {
			await page.goto( DASHBOARD, { waitUntil: 'load' } );
			const close = page.locator( '.edac-widget-modal-content-close' );
			await expect( close ).toBeVisible( { timeout: 120_000 } );
			await close.focus();
			await expect( close ).toBeFocused();

			await page.keyboard.press( 'Enter' );
			await expect( page.locator( '#edac_dashboard_scan_summary .edac-modal' ) ).toHaveCount( 0 );
			// The modal is removed before the request that stores the dismissal finishes;
			// wait for the stored value so withUserMeta() does not race the late write.
			await expect.poll( () => metaValue( page, 'edac_dashboard_cta_dismissed' ), { timeout: 30_000 } ).toBeTruthy();
		} );
	} );

	test( 'the permissions role picker changes with the keyboard', async ( { page } ) => {
		await gotoSettings( page, 'permissions' );
		const select = page.locator( '#edac-perm-role' );
		await select.focus();

		await page.keyboard.press( 'ArrowDown' );
		const value = await select.inputValue();
		expect( value ).not.toBe( '' );
	} );

	test( 'the permissions capability list is reachable once a role is chosen', async ( { page } ) => {
		await gotoSettings( page, 'permissions' );
		await page.locator( '#edac-perm-role' ).selectOption( 'editor' );
		await page.locator( '#edac-perm-editor-edac_dismiss_own_issues' ).waitFor( {
			state: 'visible',
			timeout: 60_000,
		} );

		await page.locator( '#edac-perm-editor-edac_dismiss_own_issues' ).focus();
		await expect( page.locator( '#edac-perm-editor-edac_dismiss_own_issues' ) ).toBeFocused();
	} );

	test( 'the site health accordion opens from the keyboard', async ( { page } ) => {
		await page.goto( '/wp-admin/site-health.php', { waitUntil: 'load' } );
		const trigger = page.locator(
			'button[aria-controls="health-check-accordion-block-edac_issues"]'
		);
		// Site Health renders and binds its direct tests asynchronously, so an early Enter is lost, and a passing check sits in the collapsed Passed tests list.
		await expect( async () => {
			const passed = page.locator( 'button.site-health-view-passed' );
			if ( ! ( await trigger.isVisible() ) && await passed.count() ) {
				await passed.click();
			}
			await trigger.focus();
			await page.keyboard.press( 'Enter' );
			await expect( trigger ).toHaveAttribute( 'aria-expanded', 'true', { timeout: 2_000 } );
		} ).toPass( { timeout: 30_000 } );
	} );

	test( 'the plugins screen Settings link is keyboard reachable', async ( { page } ) => {
		await page.goto( '/wp-admin/plugins.php', { waitUntil: 'load' } );
		const selector =
			'tr[data-plugin="accessibility-checker/accessibility-checker.php"] a[href*="accessibility_checker_settings"]';
		await tabUntil( page, selector );
		await expect( page.locator( selector ) ).toBeFocused();
	} );

	test( 'every settings field has an accessible name', async ( { page } ) => {
		await gotoSettings( page );
		const unnamed = await page.evaluate( () => {
			const fields = Array.from(
				document.querySelectorAll( '.edac-settings input:not([type="hidden"]), .edac-settings select, .edac-settings textarea' )
			);
			return fields
				.filter( ( field ) => {
					if ( field.getAttribute( 'aria-label' ) || field.getAttribute( 'aria-labelledby' ) ) {
						return false;
					}
					// Native buttons take their name from value (WordPress's #submit).
					if (
						field.tagName === 'INPUT' &&
						[ 'submit', 'reset', 'button' ].includes( field.type ) &&
						field.value
					) {
						return false;
					}
					if ( field.id && document.querySelector( `label[for="${ CSS.escape( field.id ) }"]` ) ) {
						return false;
					}
					// Radios and checkboxes are commonly wrapped by their label.
					return ! field.closest( 'label' );
				} )
				.map( ( field ) => field.id || field.name || field.outerHTML.slice( 0, 80 ) );
		} );

		expect( unnamed ).toEqual( [] );
	} );
} );
