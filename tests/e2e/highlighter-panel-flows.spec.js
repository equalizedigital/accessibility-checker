/**
 * The front-end highlighter as an administrator uses it on a published page:
 * opening the panel, stepping through issues, deep links, dismissing and reopening,
 * the More options menu, Disable Styles, docking and Clear Issues.
 *
 * The page's issues are seeded (see e2e-fixtures.js), so the panel loads stored
 * results and never starts its own scan. Its DOM order is heading, button, link,
 * justified paragraph, which is the order the panel lists the issues in.
 *
 * Avoided on purpose: "Rescan This Page" (a real scan, so timing-dependent) and opening
 * the panel after Clear Issues (that also triggers a rescan).
 */
const { test, expect } = require( '@playwright/test' );
const {
	uid,
	createPost,
	deletePost,
	seededFixture,
	seedScan,
	sidebarData,
	issueRows,
	rowFor,
	postDismiss,
} = require( './e2e-fixtures' );

const sel = {
	panel: '#edac-highlight-panel',
	toggle: '#edac-highlight-panel-toggle',
	controls: '#edac-highlight-panel-controls',
	close: '#edac-highlight-panel-controls-close',
	summary: '.edac-highlight-panel-controls-summary',
	pagination: '#edac-highlight-pagination',
	title: '#edac-highlight-panel-description-title',
	next: '#edac-highlight-next',
	previous: '#edac-highlight-previous',
	menuButton: '#edac-highlight-menu-button',
	menu: '#edac-highlight-menu',
	announcer: '#edac-highlight-announcer',
	dismissContainer: '#edac-highlight-panel-description-dismiss-container',
	markers: '.edac-highlight-btn',
};

test.describe( 'front-end highlighter panel', () => {
	test.use( { viewport: { width: 1440, height: 1000 } } );

	let post;
	let fixture;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		fixture = seededFixture( uid() );
		post = await createPost( page, { title: `Highlighter panel ${ uid() }`, content: fixture.content } );
		await seedScan( page, post.id, fixture.violations );
		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		const page = await browser.newPage();
		await deletePost( page, post );
		await page.close();
	} );

	/**
	 * Load the fixture page and open the panel: from its toggle, as a user would, or
	 * through a deep link to one issue when an id is given.
	 *
	 * The link is built with URL so it works whether the site uses pretty or plain
	 * permalinks (`?page_id=12` already has a query string).
	 *
	 * @param {Object} page      Playwright page.
	 * @param {string} [issueId] Issue id to deep-link to.
	 */
	async function openPanel( page, issueId ) {
		const url = new URL( post.link );
		if ( undefined !== issueId ) {
			url.searchParams.set( 'edac', String( issueId ) );
		}
		await page.goto( url.toString(), { waitUntil: 'load' } );
		if ( undefined === issueId ) {
			await page.locator( sel.toggle ).click();
		}
		await expect( page.locator( sel.controls ) ).toBeVisible();
		await expect( page.locator( sel.summary ) ).not.toHaveText( /Loading/ );
		// The panel moves focus to Close 100ms after opening; acting before that races it.
		await page.evaluate( () => new Promise( ( resolve ) => setTimeout( resolve, 150 ) ) );
	}

	test( 'opening the panel lists issues, renders markers, steps through them and selects by marker', async ( { page } ) => {
		await openPanel( page );

		await test.step( 'opening the panel lists the stored issues and selects the first in page order', async () => {
			await expect( page.locator( sel.summary ) ).toContainText( '4 issues found' );
			await expect( page.locator( sel.summary ) ).toContainText( '3 Problems · 1 Needs Review' );
			await expect( page.locator( sel.pagination ) ).toContainText( '1 of 4' );
			await expect( page.locator( sel.pagination ) ).toContainText( `Issue 1 of 4: ${ fixture.titles.heading }` );
			await expect( page.locator( sel.title ) ).toContainText( fixture.titles.heading );
			await expect( page.locator( sel.next ) ).toBeEnabled();
			await expect( page.locator( sel.previous ) ).toBeEnabled();

			// The selected issue is written to the URL so it can be shared.
			const heading = await rowFor( page, post.id, 'incorrect_heading_order' );
			expect( new URL( page.url() ).searchParams.get( 'edac' ) ).toBe( String( heading.id ) );
		} );

		await test.step( 'every issue gets a labelled marker button on its element', async () => {
			const markers = page.locator( sel.markers );
			await expect( markers ).toHaveCount( 4 );
			await expect( page.locator( '.edac-highlight-btn-error' ) ).toHaveCount( 3 );
			await expect( page.locator( '.edac-highlight-btn-warning' ) ).toHaveCount( 1 );
			await expect( page.getByRole( 'button', { name: `Open details for ${ fixture.titles.button }, 2 of 4` } ) ).toBeAttached();

			// The selected issue's element and marker are both marked as selected.
			await expect( page.locator( `#${ fixture.ids.heading }` ) ).toHaveClass( /edac-highlight-element-selected/ );
			await expect( page.locator( '.edac-highlight-btn-selected' ) ).toHaveCount( 1 );
		} );

		await test.step( 'Next and Previous step through the issues and wrap at both ends', async () => {
			const pagination = page.locator( sel.pagination );
			const title = page.locator( sel.title );

			await page.locator( sel.next ).click();
			await expect( pagination ).toContainText( '2 of 4' );
			await expect( title ).toContainText( fixture.titles.button );

			await page.locator( sel.next ).click();
			await page.locator( sel.next ).click();
			await expect( pagination ).toContainText( '4 of 4' );
			await expect( title ).toContainText( fixture.titles.justified );

			await page.locator( sel.next ).click();
			await expect( pagination ).toContainText( '1 of 4' );

			await page.locator( sel.previous ).click();
			await expect( pagination ).toContainText( '4 of 4' );
			await expect( title ).toContainText( fixture.titles.justified );
		} );

		await test.step( 'clicking a marker selects its issue', async () => {
			// A pointer click: while the panel is open its focus trap keeps keyboard focus
			// inside it (Next and Previous are the keyboard route), and a click outside
			// releases the trap.
			await page.getByRole( 'button', { name: `Open details for ${ fixture.titles.link }, 3 of 4` } ).click();
			await expect( page.locator( sel.pagination ) ).toContainText( '3 of 4' );
			await expect( page.locator( sel.title ) ).toContainText( fixture.titles.link );
			await expect( page.locator( `#${ fixture.ids.link }` ) ).toHaveClass( /edac-highlight-element-selected/ );
		} );
	} );

	test( 'a deep link opens the panel on that issue', async ( { page } ) => {
		const button = await rowFor( page, post.id, 'empty_button' );
		await openPanel( page, button.id );

		await expect( page.locator( sel.pagination ) ).toContainText( '2 of 4' );
		await expect( page.locator( sel.title ) ).toContainText( fixture.titles.button );
		await expect( page.locator( `.edac-highlight-btn-selected[data-id="${ button.id }"]` ) ).toHaveCount( 1 );
	} );

	test( 'a deep link to an issue that is not on this page still opens the panel, with nothing selected', async ( { page } ) => {
		await openPanel( page, 987654321 );

		await expect( page.locator( sel.summary ) ).toContainText( '4 issues found' );
		await expect( page.locator( '.edac-highlight-btn-selected' ) ).toHaveCount( 0 );
		await expect( page.locator( sel.pagination ) ).toHaveText( '' );
	} );

	test( 'the free plugin links to the fix guidance, and the affected code expands and collapses', async ( { page } ) => {
		await openPanel( page );

		// The expandable explanation is Pro-only; free shows a plain link that says it opens a new window.
		await expect( page.locator( '.edac-highlight-panel-description-explanation-toggle' ) ).toHaveCount( 0 );
		const howToFix = page.locator( '.edac-highlight-panel-description-content a.edac-highlight-panel-description-reference', { hasText: 'How to Fix' } );
		await expect( howToFix ).toHaveAttribute( 'target', '_blank' );
		await expect( howToFix ).toHaveAttribute( 'rel', /noopener/ );
		await expect( howToFix.locator( '.edac-sr-only' ) ).toHaveText( ', opens a new window' );

		const code = page.locator( '.edac-highlight-panel-description-code-button' );
		await expect( code ).toHaveAttribute( 'aria-expanded', 'false' );
		await code.click();
		await expect( code ).toHaveAttribute( 'aria-expanded', 'true' );
		await expect( page.locator( '#edac-highlight-panel-description-code code' ) ).toContainText( fixture.ids.heading );

		// Expanded state carries over to the next issue, with that issue's markup.
		await page.locator( sel.next ).click();
		await expect( page.locator( '.edac-highlight-panel-description-code-button' ) ).toHaveAttribute( 'aria-expanded', 'true' );
		await expect( page.locator( '#edac-highlight-panel-description-code code' ) ).toContainText( fixture.ids.button );

		await page.locator( '.edac-highlight-panel-description-code-button' ).click();
		await expect( page.locator( '.edac-highlight-panel-description-code-button' ) ).toHaveAttribute( 'aria-expanded', 'false' );
	} );

	test( 'Escape and the close button close the panel and return focus to the toggle', async ( { page } ) => {
		await openPanel( page );
		await expect( page.locator( sel.markers ) ).toHaveCount( 4 );

		await test.step( 'Escape closes the panel, removes the markers and returns focus to the toggle', async () => {
			await page.keyboard.press( 'Escape' );

			await expect( page.locator( sel.controls ) ).toBeHidden();
			await expect( page.locator( sel.markers ) ).toHaveCount( 0 );
			await expect( page.locator( sel.toggle ) ).toBeFocused();
			await expect( page.locator( '.edac-highlight-element-selected' ) ).toHaveCount( 0 );
		} );

		await openPanel( page );

		await test.step( 'the close button closes the panel and returns focus to the toggle', async () => {
			await page.locator( sel.close ).click();
			await expect( page.locator( sel.controls ) ).toBeHidden();
			await expect( page.locator( sel.toggle ) ).toBeFocused();
		} );
	} );

	test( 'the More options menu and styles toggle behave and closing restores styles', async ( { page } ) => {
		await openPanel( page );
		const menuButton = page.locator( sel.menuButton );
		const items = page.locator( `${ sel.menu } [role="menuitem"]` );
		const justified = page.locator( `#${ fixture.ids.justified }` );
		const stylesheets = page.locator( 'link[rel="stylesheet"]:not(#edac-app-css):not(#dashicons-css)' );
		const before = await stylesheets.count();

		await test.step( 'the More options menu opens, moves with the arrow keys and wraps', async () => {
			// Keyboard open: a mouse press re-activates the focus trap, which can move focus back to Close.
			await menuButton.focus();
			await page.keyboard.press( 'Enter' );
			await expect( menuButton ).toHaveAttribute( 'aria-expanded', 'true' );
			await expect( page.locator( sel.menu ) ).toBeVisible();
			await expect( items.first() ).toBeFocused();

			await page.keyboard.press( 'ArrowDown' );
			await expect( items.nth( 1 ) ).toBeFocused();

			await page.keyboard.press( 'ArrowUp' );
			await page.keyboard.press( 'ArrowUp' );
			await expect( items.last() ).toBeFocused();

			// Clicking the menu button again closes the menu.
			await menuButton.click();
			await expect( page.locator( sel.menu ) ).toBeHidden();
			await expect( menuButton ).toHaveAttribute( 'aria-expanded', 'false' );
			await expect( page.locator( sel.controls ) ).toBeVisible();
		} );

		await test.step( 'Disable Styles strips the page styles and Enable Styles puts them back', async () => {
			expect( before ).toBeGreaterThan( 0 );

			await menuButton.click();
			await page.getByRole( 'menuitem', { name: 'Disable Page Styles' } ).click();

			await expect( page.locator( 'body' ) ).toHaveClass( /edac-app-disable-styles/ );
			await expect( justified ).not.toHaveAttribute( 'style' );
			await expect( stylesheets ).toHaveCount( 0 );
			// The panel keeps its own styles.
			await expect( page.locator( '#edac-app-css' ) ).toHaveCount( 1 );
			await expect( page.locator( sel.announcer ) ).toHaveText( 'Page styles disabled.' );

			await menuButton.click();
			await page.getByRole( 'menuitem', { name: 'Enable Page Styles' } ).click();

			await expect( page.locator( 'body' ) ).not.toHaveClass( /edac-app-disable-styles/ );
			await expect( justified ).toHaveAttribute( 'style', /text-align:\s*justify/ );
			await expect( stylesheets ).toHaveCount( before );
		} );

		await test.step( 'closing the panel with styles disabled puts the styles back', async () => {
			await menuButton.click();
			await page.getByRole( 'menuitem', { name: 'Disable Page Styles' } ).click();
			await expect( page.locator( 'body' ) ).toHaveClass( /edac-app-disable-styles/ );

			await page.locator( sel.close ).click();
			await expect( page.locator( 'body' ) ).not.toHaveClass( /edac-app-disable-styles/ );
			await expect( justified ).toHaveAttribute( 'style', /text-align:\s*justify/ );
		} );
	} );

	test( 'Escape in the More options menu closes only the menu', async ( { page } ) => {
		await openPanel( page );
		const menuButton = page.locator( sel.menuButton );

		await menuButton.focus();
		await page.keyboard.press( 'Enter' );
		await expect( page.locator( `${ sel.menu } [role="menuitem"]` ).first() ).toBeFocused();

		// Probable bug. Opening the panel from its toggle activates a focus trap whose
		// escapeDeactivates callback closes the panel. focus-trap listens for keydown on the
		// document in the capture phase, so it sees an Escape pressed inside the More options
		// menu before the menu's own handler does, and the whole panel closes (markers and
		// all) instead of just the menu. The ARIA menu pattern expects Escape to close the
		// menu and return focus to its button.
		test.fail( true, 'Probable bug: Escape in the menu closes the whole panel' );
		await page.keyboard.press( 'Escape' );
		await expect( page.locator( sel.menu ) ).toBeHidden();
		await expect( page.locator( sel.controls ) ).toBeVisible();
		await expect( menuButton ).toBeFocused();
	} );

	test( 'docking pushes the page aside, survives a reload, and undocking restores it', async ( { page } ) => {
		await openPanel( page );
		const panel = page.locator( sel.panel );

		await page.locator( sel.menuButton ).click();
		await page.getByRole( 'menuitem', { name: 'Dock Panel' } ).click();
		await expect( panel ).toHaveClass( /edac-highlight-panel--docked/ );
		await expect.poll( () => page.evaluate( () => document.body.style.marginRight ) ).not.toBe( '' );

		await page.reload( { waitUntil: 'load' } );
		await expect( panel ).toHaveClass( /edac-highlight-panel--docked/ );
		await expect( page.locator( sel.controls ) ).toBeVisible();

		await page.locator( sel.menuButton ).click();
		await page.getByRole( 'menuitem', { name: 'Undock Panel' } ).click();
		await expect( panel ).not.toHaveClass( /edac-highlight-panel--docked/ );
		expect( await page.evaluate( () => document.body.style.marginRight ) ).toBe( '' );
		expect( await page.evaluate( () => localStorage.getItem( 'edac-panel-docked' ) ) ).toBeNull();
	} );

	test( 'dismissing from the panel keeps the issue on screen as dismissed, and reopening restores it', async ( { page } ) => {
		const link = await rowFor( page, post.id, 'empty_link' );
		try {
			await dismissAndReopenFromPanel( page, link );
		} finally {
			// Every later test counts on all four issues being open.
			await postDismiss( page, link.id, { action: 'undismiss' } );
		}
	} );

	/**
	 * The panel half of the dismiss / reopen test, kept apart so the test can always
	 * reopen the issue over REST afterwards, however far this got.
	 *
	 * @param {Object} page Playwright page.
	 * @param {Object} link Stored row for the fixture's empty link.
	 */
	async function dismissAndReopenFromPanel( page, link ) {
		await openPanel( page, link.id );
		const container = page.locator( sel.dismissContainer );

		const toggle = container.locator( '.edac-highlight-panel-description-dismiss-toggle' );
		await toggle.click();
		await expect( toggle ).toHaveAttribute( 'aria-expanded', 'true' );
		await container.getByLabel( 'False positive' ).check();
		// The ampersand checks the comment is decoded once: the server stores it as &amp;.
		await container.locator( '#edac-highlight-dismiss-comment' ).fill( 'Decorative link & icon, removed next sprint.' );

		const dismissed = page.waitForResponse( ( res ) => res.url().includes( `/dismiss-issue/${ link.id }` ) );
		await container.locator( '.edac-highlight-dismiss-submit[data-scope="single"]' ).click();
		expect( ( await dismissed ).status() ).toBe( 200 );

		await expect( container.locator( '.edac-highlight-dismissed-heading' ) ).toHaveText( 'Issue Dismissed — False positive' );
		await expect( container.locator( '.edac-highlight-dismissed-comment-body' ) ).toHaveText( 'Decorative link & icon, removed next sprint.' );
		await expect( container.locator( '.edac-highlight-dismiss-reopen' ) ).toBeFocused();
		await expect( page.locator( sel.summary ) ).toContainText( '1 Dismissed' );
		await expect( page.locator( sel.announcer ) ).toHaveText( 'Issue dismissed successfully.' );
		await expect( page.locator( `.edac-highlight-btn-ignored[data-id="${ link.id }"]` ) ).toHaveCount( 1 );

		const reopened = page.waitForResponse( ( res ) => res.url().includes( `/dismiss-issue/${ link.id }` ) );
		await container.locator( '.edac-highlight-dismiss-reopen' ).click();
		expect( ( await reopened ).status() ).toBe( 200 );

		await expect( container.locator( '.edac-highlight-panel-description-dismiss-toggle' ) ).toBeFocused();
		await expect( page.locator( sel.summary ) ).not.toContainText( 'Dismissed' );
		expect( String( ( await rowFor( page, post.id, 'empty_link' ) ).ignre ) ).toBe( '0' );
	}

	test( 'a dismissed issue is left out of the list, but a deep link to it still opens it', async ( { page } ) => {
		const button = await rowFor( page, post.id, 'empty_button' );
		// Stored as entities (dismiss-issue escapes comments); the panel must show it decoded
		// once and as text, never as markup.
		const comment = 'Has an aria-label & <em>role</em> in production.';
		const dismissed = await postDismiss( page, button.id, { action: 'dismiss', reason: 'accessible', comment } );

		try {
			expect( dismissed.status ).toBe( 200 );
			await openPanel( page );
			await expect( page.locator( sel.summary ) ).toContainText( '3 issues found' );
			await expect( page.locator( sel.markers ) ).toHaveCount( 3 );
			await expect( page.locator( `${ sel.markers }[data-id="${ button.id }"]` ) ).toHaveCount( 0 );

			await openPanel( page, button.id );
			await expect( page.locator( sel.summary ) ).toContainText( '1 Dismissed' );
			await expect( page.locator( sel.title ) ).toContainText( fixture.titles.button );
			const container = page.locator( sel.dismissContainer );
			await expect( container.locator( '.edac-highlight-dismissed-heading' ) ).toHaveText( 'Issue Dismissed — Confirmed accessible' );
			await expect( container.locator( '.edac-highlight-dismissed-comment-body' ) ).toHaveText( comment );
			await expect( container.locator( '.edac-highlight-dismissed-comment-body em' ) ).toHaveCount( 0 );
		} finally {
			await postDismiss( page, button.id, { action: 'undismiss' } );
		}
	} );

	test( 'cancelling Clear Issues keeps every stored issue', async ( { page } ) => {
		await openPanel( page );
		page.once( 'dialog', ( dialog ) => dialog.dismiss() );

		await page.locator( sel.menuButton ).click();
		await page.getByRole( 'menuitem', { name: 'Clear Issues' } ).click();

		await expect( page.locator( sel.markers ) ).toHaveCount( 4 );
		expect( issueRows( ( await sidebarData( page, post.id ) ).body.data ) ).toHaveLength( 4 );
	} );
} );

test.describe( 'front-end highlighter: clearing issues', () => {
	let post;
	let fixture;

	test.beforeEach( async ( { page } ) => {
		fixture = seededFixture( uid() );
		post = await createPost( page, { title: `Highlighter clear ${ uid() }`, content: fixture.content } );
		await seedScan( page, post.id, fixture.violations );
	} );

	test.afterEach( async ( { page } ) => {
		await deletePost( page, post );
	} );

	test( 'confirming Clear Issues deletes the stored issues and empties the panel', async ( { page } ) => {
		await page.goto( post.link, { waitUntil: 'load' } );
		await page.locator( sel.toggle ).click();
		await expect( page.locator( sel.summary ) ).toContainText( '4 issues found' );

		page.once( 'dialog', ( dialog ) => dialog.accept() );
		await page.locator( sel.menuButton ).click();
		const cleared = page.waitForResponse( ( res ) => res.url().includes( `/clear-issues/${ post.id }` ) );
		await page.getByRole( 'menuitem', { name: 'Clear Issues' } ).click();
		expect( ( await cleared ).status() ).toBe( 200 );

		await expect( page.locator( sel.summary ) ).toHaveText( 'Issues cleared successfully.' );
		await expect( page.locator( sel.markers ) ).toHaveCount( 0 );
		await expect( page.locator( sel.pagination ) ).toHaveText( '' );
		await expect( page.locator( sel.next ) ).toBeDisabled();
		expect( new URL( page.url() ).searchParams.has( 'edac' ) ).toBe( false );
		expect( issueRows( ( await sidebarData( page, post.id ) ).body.data ) ).toHaveLength( 0 );
	} );
} );
