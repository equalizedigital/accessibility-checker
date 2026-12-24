/**
 * Front-end highlighter — panel chrome, summary, description and navigation.
 *
 * Every test here reads a *stored* issue list. The three violations are written
 * through the plugin's own `post-scan-results` endpoint, so the panel never has to
 * run a scan to have something to show. That is what keeps these tests fast and
 * non-flaky: a scan would make the test depend on axe-core, the page's CSS and
 * TIMING rather than on the panel behaviour being asserted.
 *
 * Panel open/close, focus and ARIA assertions are deliberately in this file, not a
 * separate a11y file: they are part of the panel contract, and splitting them out
 * is how a panel change ships with passing "a11y" tests that never open a panel.
 */
const { test, expect } = require( '@playwright/test' );
const {
	createPost,
	deletePost,
	seedIssues,
	getIssues,
	standardViolations,
	standardMarkup,
	dismissIssue,
	openHighlighter,
	openHighlighterPanel,
	tooltips,
	selectIssue,
	withOptions,
	ensureScannablePostTypes,
	restoreOptionSnapshot,
} = require( './e2e-fixtures' );

test.describe( 'highlighter panel', () => {
	let snapshot;
	let fixture;
	let emptyFixture;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		snapshot = await ensureScannablePostTypes( page );

		fixture = await createPost( page, {
			title: `Highlighter panel fixture ${ Date.now() }`,
			content: standardMarkup(),
		} );
		const seeded = await seedIssues( page, fixture.id, standardViolations() );
		if ( ! seeded.body?.success ) {
			throw new Error( `Could not seed issues: ${ JSON.stringify( seeded.body ) }` );
		}

		emptyFixture = await createPost( page, {
			title: `Highlighter empty fixture ${ Date.now() }`,
			content: standardMarkup( { prefix: 'edac-empty' } ),
		} );
		await seedIssues( page, emptyFixture.id, standardViolations( { prefix: 'edac-empty' } ) );

		// Dismissed issues are filtered out of the panel unless the URL names one, so
		// dismissing every row is how this fixture reaches the "no issues" state
		// without the panel starting a scan of its own.
		const emptyRows = await getIssues( page, emptyFixture.id );
		expect( emptyRows.length ).toBe( 3 );
		for ( const row of emptyRows ) {
			const result = await dismissIssue( page, Number( row.id ), { reason: 'false_positive' } );
			expect( result.ok ).toBe( true );
		}

		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		const page = await browser.newPage();
		await deletePost( page, fixture?.id );
		await deletePost( page, emptyFixture?.id );
		await restoreOptionSnapshot( page, snapshot );
		await page.close();
	} );

	test( 'renders the panel on a scannable singular page', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await expect( page.locator( '#edac-highlight-panel' ) ).toBeAttached();
		await expect( page.locator( '#edac-highlight-panel-toggle' ) ).toBeVisible();
	} );

	test( 'does not render the panel on an admin screen', async ( { page } ) => {
		await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
		await expect( page.locator( '#edac-highlight-panel' ) ).toHaveCount( 0 );
	} );

	test( 'defaults to the right-hand side of the page', async ( { page } ) => {
		// A reused instance may already be set to left; pin the documented default.
		await withOptions( page, { edac_frontend_highlighter_position: 'right' }, async () => {
			await openHighlighter( page, fixture.link );
			await expect( page.locator( '#edac-highlight-panel' ) ).toHaveClass( /edac-highlight-panel--right/ );
		} );
	} );

	test( 'honours the configured left-hand position', async ( { page } ) => {
		await withOptions( page, { edac_frontend_highlighter_position: 'left' }, async () => {
			await openHighlighter( page, fixture.link );
			await expect( page.locator( '#edac-highlight-panel' ) ).toHaveClass( /edac-highlight-panel--left/ );
			await expect( page.locator( '#edac-highlight-panel' ) ).not.toHaveClass( /edac-highlight-panel--right/ );
		} );
	} );

	test( 'the toggle is a dialog opener with an accessible name', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		const toggle = page.locator( '#edac-highlight-panel-toggle' );
		await expect( toggle ).toHaveAttribute( 'aria-haspopup', 'dialog' );
		await expect( toggle ).toHaveAttribute( 'aria-label', 'Accessibility Checker Tools' );
	} );

	test( 'opening the panel marks it visible', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await expect( page.locator( '#edac-highlight-panel' ) ).toHaveClass( /edac-highlight-panel-visible/ );
	} );

	test( 'the controls element is a dialog', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await expect( page.locator( '#edac-highlight-panel-controls' ) ).toHaveAttribute( 'role', 'dialog' );
	} );

	test( 'the dialog is labelled by its visible title', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		const dialog = await openHighlighterPanel( page );
		await expect( dialog ).toHaveAttribute( 'aria-labelledby', 'edac-highlight-panel-controls-title' );
		const title = page.locator( '#edac-highlight-panel-controls-title' );
		await expect( title ).toHaveText( /Accessibility Checker/ );
	} );

	test( 'the panel title exposes a level 2 heading', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		const title = page.locator( '#edac-highlight-panel-controls-title' );
		await expect( title ).toHaveAttribute( 'role', 'heading' );
		await expect( title ).toHaveAttribute( 'aria-level', '2' );
	} );

	test( 'opening the dialog moves focus to the close control', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await expect( page.locator( '#edac-highlight-panel-controls-close' ) ).toBeFocused( { timeout: 30_000 } );
	} );

	test( 'the close button hides the panel', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await page.locator( '#edac-highlight-panel-controls-close' ).click();
		await expect( page.locator( '#edac-highlight-panel' ) ).not.toHaveClass( /edac-highlight-panel-visible/ );
	} );

	test( 'closing returns focus to the panel toggle', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await page.locator( '#edac-highlight-panel-controls-close' ).click();
		await expect( page.locator( '#edac-highlight-panel-toggle' ) ).toBeFocused();
	} );

	test( 'Escape closes the panel', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await page.keyboard.press( 'Escape' );
		await expect( page.locator( '#edac-highlight-panel' ) ).not.toHaveClass( /edac-highlight-panel-visible/ );
	} );

	test( 'the summary reports the total number of stored issues', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		const summary = page.locator( '.edac-highlight-panel-controls-summary' );
		await expect( summary ).toContainText( '3 issues found' );
	} );

	test( 'the summary breakdown counts problems separately', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		const breakdown = page.locator( '.edac-highlight-summary-breakdown' );
		await expect( breakdown ).toContainText( '3 Problems' );
	} );

	test( 'the summary total is announced as a level 3 heading', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		const total = page.locator( '.edac-highlight-summary-total' );
		await expect( total ).toHaveAttribute( 'role', 'heading' );
		await expect( total ).toHaveAttribute( 'aria-level', '3' );
	} );

	test( 'pagination shows the issue selected on load', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		// refreshIssues() selects the first issue as soon as the list arrives
		// (index.js:1023-1033), so the pagination is never left blank.
		await expect( page.locator( '#edac-highlight-pagination' ) ).toContainText( '1 of 3', {
			timeout: 120_000,
		} );
	} );

	test( 'next and previous are enabled once issues load', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await expect( page.locator( '#edac-highlight-next' ) ).toBeEnabled();
		await expect( page.locator( '#edac-highlight-previous' ) ).toBeEnabled();
	} );

	test( 'selecting the first issue shows its position', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await tooltips( page ).first().waitFor( { state: 'attached', timeout: 120_000 } );
		await selectIssue( page, 0 );
		await expect( page.locator( '#edac-highlight-pagination' ) ).toContainText( '1 of 3' );
	} );

	test( 'the pagination position has a screen-reader announcement with the title', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await tooltips( page ).first().waitFor( { state: 'attached', timeout: 120_000 } );
		await selectIssue( page, 0 );
		const srText = page.locator( '#edac-highlight-pagination .edac-sr-only' );
		await expect( srText ).toContainText( 'Issue 1 of 3' );
	} );

	test( 'selecting an issue puts its id in the URL', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await tooltips( page ).first().waitFor( { state: 'attached', timeout: 120_000 } );
		await selectIssue( page, 0 );
		await expect( page ).toHaveURL( /[?&]edac=\d+/ );
	} );

	test( 'loading a URL with an issue id opens that issue', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await tooltips( page ).first().waitFor( { state: 'attached', timeout: 120_000 } );
		const firstId = await tooltips( page ).first().getAttribute( 'data-id' );
		expect( firstId ).toBeTruthy();

		await page.goto( `${ fixture.link }${ fixture.link.includes( '?' ) ? '&' : '?' }edac=${ firstId }`, {
			waitUntil: 'domcontentloaded',
		} );
		await page.waitForSelector( '#edac-highlight-panel-controls', { state: 'visible', timeout: 120_000 } );
		await expect( page.locator( '.edac-highlight-panel-description-title-text' ) ).not.toBeEmpty();
		await expect( page ).toHaveURL( new RegExp( `edac=${ firstId }` ) );
	} );

	test( 'the description title carries a Problem badge for error rules', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await tooltips( page ).first().waitFor( { state: 'attached', timeout: 120_000 } );
		await selectIssue( page, 0 );
		await expect( page.locator( '.edac-highlight-panel-description-title .edac-badge--error' ) ).toBeAttached();
	} );

	test( 'the description links to a WCAG reference', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await tooltips( page ).first().waitFor( { state: 'attached', timeout: 120_000 } );
		await selectIssue( page, 0 );
		const reference = page.locator( 'a.edac-highlight-panel-description-reference' ).first();
		await expect( reference ).toHaveAttribute( 'href', /^https?:\/\// );
		await expect( reference ).toHaveAttribute( 'target', '_blank' );
	} );

	test( 'the affected-code panel contains the element markup', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await tooltips( page ).first().waitFor( { state: 'attached', timeout: 120_000 } );
		await selectIssue( page, 0 );
		await expect( page.locator( '#edac-highlight-panel-description-code code' ) ).toContainText( '<' );
	} );

	test( 'the code toggle expands the code block and updates aria-expanded', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await tooltips( page ).first().waitFor( { state: 'attached', timeout: 120_000 } );
		await selectIssue( page, 0 );

		const button = page.locator( '.edac-highlight-panel-description-code-button' );
		await expect( button ).toHaveAttribute( 'aria-expanded', 'false' );
		await expect( page.locator( '#edac-highlight-panel-description-code' ) ).toBeHidden();

		await button.click();
		await expect( button ).toHaveAttribute( 'aria-expanded', 'true' );
		await expect( page.locator( '#edac-highlight-panel-description-code' ) ).toBeVisible();
	} );

	test( 'free installs get a How to Fix reference instead of the Pro explanation', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await tooltips( page ).first().waitFor( { state: 'attached', timeout: 120_000 } );
		await selectIssue( page, 0 );

		await expect( page.locator( '.edac-highlight-panel-description-explanation-toggle' ) ).toHaveCount( 0 );
		await expect(
			page.locator( '.edac-highlight-panel-description-content a.edac-highlight-panel-description-reference' ).last()
		).toContainText( 'How to Fix' );
	} );

	test( 'an issues list with every issue dismissed renders the empty state', async ( { page } ) => {
		await openHighlighter( page, emptyFixture.link );
		await openHighlighterPanel( page );
		await expect( page.locator( '.edac-highlight-panel-controls-content-empty' ) ).toBeVisible();
	} );

	test( 'the empty state keeps its explanatory copy', async ( { page } ) => {
		await openHighlighter( page, emptyFixture.link );
		await openHighlighterPanel( page );
		await expect( page.locator( '.edac-highlight-panel-controls-content-empty' ) ).toHaveText(
			/No issues found on this page/
		);
	} );

	test( 'the summary reads No issues detected when nothing is listed', async ( { page } ) => {
		await openHighlighter( page, emptyFixture.link );
		await openHighlighterPanel( page );
		await expect( page.locator( '.edac-highlight-panel-controls-summary' ) ).toContainText( 'No issues detected' );
	} );

	test( 'the announcer is a polite live region', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		const announcer = page.locator( '#edac-highlight-announcer' );
		await expect( announcer ).toHaveAttribute( 'role', 'status' );
		await expect( announcer ).toHaveAttribute( 'aria-live', 'polite' );
		await expect( announcer ).toHaveAttribute( 'aria-atomic', 'true' );
	} );

	test( 'the wait state is applied to the body while issues load', async ( { page } ) => {
		await page.route( '**/admin-ajax.php?action=edac_frontend_highlight_ajax*', async ( route ) => {
			await new Promise( ( resolve ) => setTimeout( resolve, 400 ) );
			await route.continue();
		} );

		await openHighlighter( page, fixture.link );

		// The class is toggled and removed inside the same request, so an assertion
		// that merely polls for it can miss it. A mutation observer installed before
		// the click records that it was applied at all.
		await page.evaluate( () => {
			window.__edacWaitSeen = false;
			const observer = new MutationObserver( () => {
				if ( document.body.classList.contains( 'edac-app-wait' ) ) {
					window.__edacWaitSeen = true;
					observer.disconnect();
				}
			} );
			observer.observe( document.body, { attributes: true, attributeFilter: [ 'class' ] } );
		} );

		await page.locator( '#edac-highlight-panel-toggle' ).click();
		await page.waitForFunction( () => window.__edacWaitSeen === true, null, { timeout: 30_000 } );
		await expect( page.locator( 'body' ) ).not.toHaveClass( /edac-app-wait/, { timeout: 120_000 } );
	} );
} );
