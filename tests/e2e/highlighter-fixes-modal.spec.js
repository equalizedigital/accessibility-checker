/**
 * Front-end highlighter — the fix settings dialog.
 *
 * Fixes are configured from the issue description, but the settings live in a
 * separate modal that is created in JS, moves the fields out of the panel and
 * back again, pauses the panel's focus trap and restores focus on close. Each of
 * those is a place where the dialog can break while the panel keeps working.
 *
 * The save request is intercepted: the point under test is the client contract
 * (payload shape, live-region message, success/error class), not the option write,
 * which `fixes-frontend.spec.js` covers.
 */
const { test, expect } = require( '@playwright/test' );
const {
	createPost,
	deletePost,
	seedIssues,
	getIssues,
	openHighlighter,
	openHighlighterPanel,
	ensureScannablePostTypes,
	restoreOptionSnapshot,
} = require( './e2e-fixtures' );

const PREFIX = 'edac-fixmodal';
const MARKUP = [
	'<h1>Fix modal fixture</h1>',
	`<a id="${ PREFIX }-link" href="https://example.com" target="_blank">External link</a>`,
	`<button id="${ PREFIX }-button"></button>`,
].join( '' );

/**
 * The violation set: one fixable rule (`link_blank`) and one that has no fix.
 *
 * @return {Array} Violations.
 */
function violations() {
	return [
		{
			ruleId: 'link_blank',
			impact: 'warning',
			html: `<a id="${ PREFIX }-link" href="https://example.com" target="_blank">External link</a>`,
			selector: `#${ PREFIX }-link`,
		},
		{
			ruleId: 'empty_button',
			impact: 'error',
			html: `<button id="${ PREFIX }-button"></button>`,
			selector: `#${ PREFIX }-button`,
		},
	];
}

// The panel moves focus to its Close button 100ms after opening or after a marker click.
const waitForPanelFocusTimer = ( page ) => page.evaluate( () => new Promise( ( resolve ) => setTimeout( resolve, 150 ) ) );

const expectFocusInModal = ( page ) =>
	expect
		.poll( () => page.evaluate( () => document.activeElement?.closest( '#edac-fixes-modal' ) !== null ) )
		.toBe( true );

test.describe( 'highlighter fix settings modal', () => {
	let snapshot;
	let fixture;
	let rows;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		snapshot = await ensureScannablePostTypes( page );
		fixture = await createPost( page, {
			title: `Fix modal fixture ${ Date.now() }`,
			content: MARKUP,
		} );
		const seeded = await seedIssues( page, fixture.id, violations() );
		expect( seeded.body?.success ).toBe( true );
		rows = await getIssues( page, fixture.id );
		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		const page = await browser.newPage();
		await deletePost( page, fixture?.id );
		await restoreOptionSnapshot( page, snapshot );
		await page.close();
	} );

	/**
	 * Open the panel and select the issue for a selector.
	 *
	 * @param {Object} page     Playwright page.
	 * @param {string} selector Seeded selector.
	 */
	async function selectIssue( page, selector ) {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );

		const row = rows.find( ( item ) => item.selector === selector );
		expect( row, `stored row for ${ selector }` ).toBeTruthy();

		const tooltip = page.locator( `.edac-highlight-btn[data-id="${ row.id }"]` );
		await tooltip.waitFor( { state: 'attached', timeout: 120_000 } );
		await tooltip.dispatchEvent( 'click' );
		await expect( page.locator( '.edac-highlight-panel-description-title-text' ) ).not.toBeEmpty();
		await waitForPanelFocusTimer( page );
	}

	test( 'a fixable issue offers a Fix Issue action', async ( { page } ) => {
		await selectIssue( page, `#${ PREFIX }-link` );
		await expect( page.locator( '.edac-fix-settings--button--open' ) ).toBeVisible();
	} );

	test( 'an issue without a fix does not offer the action', async ( { page } ) => {
		await selectIssue( page, `#${ PREFIX }-button` );
		await expect( page.locator( '.edac-fix-settings--button--open' ) ).toHaveCount( 0 );
	} );

	test( 'the Fix Issue action announces that it opens a dialog', async ( { page } ) => {
		await selectIssue( page, `#${ PREFIX }-link` );
		const button = page.locator( '.edac-fix-settings--button--open' );
		await expect( button ).toHaveAttribute( 'aria-haspopup', 'true' );
		await expect( button ).toHaveAttribute( 'aria-controls', 'edac-highlight-panel-description-fix' );
		await expect( button ).toHaveAttribute( 'aria-label', /^Fix issue: / );
	} );

	test( 'opening the fix action shows a modal dialog', async ( { page } ) => {
		await selectIssue( page, `#${ PREFIX }-link` );
		await page.locator( '.edac-fix-settings--button--open' ).click();

		const modal = page.locator( '#edac-fixes-modal' );
		await expect( modal ).toHaveClass( /edac-fixes-modal--open/ );
		await expect( modal ).toHaveAttribute( 'role', 'dialog' );
		await expect( modal ).toHaveAttribute( 'aria-modal', 'true' );
		await expect( modal ).toHaveAttribute( 'aria-hidden', 'false' );
	} );

	test( 'the modal is labelled by its title', async ( { page } ) => {
		await selectIssue( page, `#${ PREFIX }-link` );
		await page.locator( '.edac-fix-settings--button--open' ).click();

		const modal = page.locator( '#edac-fixes-modal' );
		await expect( modal ).toHaveAttribute( 'aria-labelledby', 'edac-fixes-modal-title' );
		await expect( page.locator( '#edac-fixes-modal-title' ) ).not.toHaveText( '' );
	} );

	test( 'the modal lists the fix settings fields', async ( { page } ) => {
		await selectIssue( page, `#${ PREFIX }-link` );
		await page.locator( '.edac-fix-settings--button--open' ).click();

		await expect( page.locator( '#edac-fixes-modal input[data-fix-slug]' ).first() ).toBeAttached( {
			timeout: 30_000,
		} );
	} );

	test( 'the modal explains that its settings are site-wide', async ( { page } ) => {
		await selectIssue( page, `#${ PREFIX }-link` );
		await page.locator( '.edac-fix-settings--button--open' ).click();

		await expect( page.locator( '#edac-fixes-modal .modal-opening-message' ) ).toContainText( 'entire site' );
	} );

	test( 'background content is hidden from assistive technology while open', async ( { page } ) => {
		await selectIssue( page, `#${ PREFIX }-link` );
		await page.locator( '.edac-fix-settings--button--open' ).click();

		await expect( page.locator( '#edac-highlight-panel' ) ).toHaveAttribute( 'aria-hidden', 'true' );
		await expect( page.locator( '#edac-highlight-panel' ) ).toHaveAttribute( 'data-hidden-by-modal', 'true' );
	} );

	test( 'focus moves into the modal when it opens', async ( { page } ) => {
		await selectIssue( page, `#${ PREFIX }-link` );
		await page.locator( '.edac-fix-settings--button--open' ).click();

		await expectFocusInModal( page );
	} );

	test( 'Tab keeps focus inside the modal', async ( { page } ) => {
		await selectIssue( page, `#${ PREFIX }-link` );
		await page.locator( '.edac-fix-settings--button--open' ).click();
		await expectFocusInModal( page );

		for ( let i = 0; i < 12; i++ ) {
			await page.keyboard.press( 'Tab' );
			const inside = await page.evaluate(
				() => document.activeElement?.closest( '#edac-fixes-modal' ) !== null
			);
			expect( inside, `focus left the modal after ${ i + 1 } Tab presses` ).toBe( true );
		}
	} );

	test( 'the close control closes the modal and restores the background', async ( { page } ) => {
		await selectIssue( page, `#${ PREFIX }-link` );
		await page.locator( '.edac-fix-settings--button--open' ).click();
		await page.locator( '.edac-fixes-modal__close' ).click();

		await expect( page.locator( '#edac-fixes-modal' ) ).not.toHaveClass( /edac-fixes-modal--open/ );
		await expect( page.locator( '#edac-highlight-panel' ) ).not.toHaveAttribute( 'aria-hidden', 'true' );
	} );

	test( 'closing returns focus to the Fix Issue action', async ( { page } ) => {
		await selectIssue( page, `#${ PREFIX }-link` );
		const opener = page.locator( '.edac-fix-settings--button--open' );
		await opener.click();
		await expectFocusInModal( page );
		await page.locator( '.edac-fixes-modal__close' ).click();

		await expect( opener ).toBeFocused( { timeout: 30_000 } );
	} );

	test( 'Escape closes the modal while focus is inside it', async ( { page } ) => {
		await selectIssue( page, `#${ PREFIX }-link` );
		await page.locator( '.edac-fix-settings--button--open' ).click();
		await expectFocusInModal( page );

		await page.keyboard.press( 'Escape' );
		await expect( page.locator( '#edac-fixes-modal' ) ).not.toHaveClass( /edac-fixes-modal--open/ );
	} );

	test( 'saving sends the fix slug with its field values', async ( { page } ) => {
		let payload = null;
		await page.route( '**/fixes/update/**', async ( route ) => {
			payload = route.request().postDataJSON();
			await route.fulfill( { status: 200, contentType: 'application/json', body: '{}' } );
		} );

		await selectIssue( page, `#${ PREFIX }-link` );
		await page.locator( '.edac-fix-settings--button--open' ).click();
		await page.locator( '#edac-fixes-modal .edac-fix-settings--button--save' ).click();

		await expect( page.locator( '#edac-fixes-modal .edac-fix-settings--saved--success' ).first() ).toBeAttached();

		expect( payload ).toBeTruthy();
		expect( Object.keys( payload ) ).toContain( 'new_window_warning' );
	} );

	test( 'a successful save is announced in the live region', async ( { page } ) => {
		await page.route( '**/fixes/update/**', ( route ) =>
			route.fulfill( { status: 200, contentType: 'application/json', body: '{}' } )
		);

		await selectIssue( page, `#${ PREFIX }-link` );
		await page.locator( '.edac-fix-settings--button--open' ).click();
		await page.locator( '#edac-fixes-modal .edac-fix-settings--button--save' ).click();

		await expect( page.locator( '#edac-fixes-modal .edac-fix-settings--notice-slot' ) ).toContainText(
			'Settings saved successfully',
			{ timeout: 30_000 }
		);
	} );

	test( 'a failed save is reported as an error', async ( { page } ) => {
		await page.route( '**/fixes/update/**', ( route ) =>
			route.fulfill( { status: 500, contentType: 'application/json', body: '{"message":"nope"}' } )
		);

		await selectIssue( page, `#${ PREFIX }-link` );
		await page.locator( '.edac-fix-settings--button--open' ).click();
		await page.locator( '#edac-fixes-modal .edac-fix-settings--button--save' ).click();

		await expect( page.locator( '#edac-fixes-modal .edac-fix-settings--saved--error' ).first() ).toBeAttached( {
			timeout: 30_000,
		} );
	} );
} );
