/**
 * Front-end highlighter — interactions that only exist at runtime.
 *
 * Stacked markers on one element, dragging the panel, docking, and rescanning a
 * page whose content changed are all behaviours the DOM-level specs cannot see.
 * They are also the ones users report: "the panel moved and I can't get it back",
 * "two issues on one button and I can only click one".
 */
const { test, expect } = require( '@playwright/test' );
const {
	createPost,
	deletePost,
	seedIssues,
	getIssues,
	dismissIssue,
	openHighlighter,
	openHighlighterPanel,
	tooltips,
	ensureScannablePostTypes,
	restoreOptionSnapshot,
} = require( './e2e-fixtures' );

const PREFIX = 'edac-int';

/**
 * Update a post's content over the core REST API.
 *
 * @param {Object} page    Playwright page.
 * @param {number} postId  Post id.
 * @param {string} content New content.
 */
async function updateContent( page, postId, content ) {
	const nonce = await page.evaluate( () => window.wpApiSettings?.nonce );
	const result = await page.evaluate(
		async ( args ) => {
			const res = await fetch( `/wp-json/wp/v2/pages/${ args.postId }`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': args.nonce },
				body: JSON.stringify( { content: args.content } ),
			} );
			return { ok: res.ok, body: await res.json() };
		},
		{ postId, content, nonce }
	);

	if ( ! result.ok ) {
		throw new Error( `Could not update content: ${ JSON.stringify( result.body ) }` );
	}
}

test.describe( 'highlighter runtime interactions', () => {
	let snapshot;
	let duplicateFixture;
	let dismissedFixture;
	let rescanFixture;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		snapshot = await ensureScannablePostTypes( page );

		duplicateFixture = await createPost( page, {
			title: `Stacked issues ${ Date.now() }`,
			content: `<h1>Stacked</h1><div id="${ PREFIX }-dup">Duplicate target</div>`,
		} );
		await seedIssues( page, duplicateFixture.id, [
			{
				ruleId: 'empty_button',
				impact: 'error',
				html: `<div id="${ PREFIX }-dup">Duplicate target</div>`,
				selector: `#${ PREFIX }-dup`,
			},
			{
				ruleId: 'empty_link',
				impact: 'error',
				html: `<div id="${ PREFIX }-dup">Duplicate target</div>`,
				selector: `#${ PREFIX }-dup`,
			},
		] );

		dismissedFixture = await createPost( page, {
			title: `Dismissed by URL ${ Date.now() }`,
			content: `<h1>Dismissed</h1><button id="${ PREFIX }-dismissed"></button>`,
		} );
		await seedIssues( page, dismissedFixture.id, [
			{
				ruleId: 'empty_button',
				impact: 'error',
				html: `<button id="${ PREFIX }-dismissed"></button>`,
				selector: `#${ PREFIX }-dismissed`,
			},
		] );
		const dismissedRows = await getIssues( page, dismissedFixture.id );
		await dismissIssue( page, Number( dismissedRows[ 0 ].id ), {
			reason: 'accessible',
			comment: 'Confirmed with a screen reader.',
		} );

		rescanFixture = await createPost( page, {
			title: `Rescan fixture ${ Date.now() }`,
			content: `<h1>Rescan</h1><button id="${ PREFIX }-rescan"></button>`,
		} );

		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		const page = await browser.newPage();
		await deletePost( page, duplicateFixture?.id );
		await deletePost( page, dismissedFixture?.id );
		await deletePost( page, rescanFixture?.id );
		await restoreOptionSnapshot( page, snapshot );
		await page.close();
	} );

	test( 'two issues on one element produce two markers', async ( { page } ) => {
		await openHighlighter( page, duplicateFixture.link );
		await openHighlighterPanel( page );
		await expect( tooltips( page ) ).toHaveCount( 2, { timeout: 120_000 } );
	} );

	test( 'stacked markers point at the same element', async ( { page } ) => {
		await openHighlighter( page, duplicateFixture.link );
		await openHighlighterPanel( page );
		await expect( tooltips( page ) ).toHaveCount( 2, { timeout: 120_000 } );

		const first = await tooltips( page ).nth( 0 ).getAttribute( 'data-target-element' );
		const second = await tooltips( page ).nth( 1 ).getAttribute( 'data-target-element' );
		expect( first ).toBeTruthy();
		expect( second ).toBe( first );
	} );

	test( 'stacked markers carry distinct sort indexes', async ( { page } ) => {
		await openHighlighter( page, duplicateFixture.link );
		await openHighlighterPanel( page );
		await expect( tooltips( page ) ).toHaveCount( 2, { timeout: 120_000 } );

		const indexes = await tooltips( page ).evaluateAll( ( nodes ) =>
			nodes.map( ( node ) => node.getAttribute( 'data-sorted-index' ) )
		);
		expect( new Set( indexes ).size ).toBe( 2 );
	} );

	test( 'clicking the second stacked marker selects its own issue', async ( { page } ) => {
		await openHighlighter( page, duplicateFixture.link );
		await openHighlighterPanel( page );
		await expect( tooltips( page ) ).toHaveCount( 2, { timeout: 120_000 } );

		const secondId = await tooltips( page ).nth( 1 ).getAttribute( 'data-id' );
		await tooltips( page ).nth( 1 ).click();

		await expect( page ).toHaveURL( new RegExp( `edac=${ secondId }` ) );
		await expect( tooltips( page ).nth( 1 ) ).toHaveClass( /edac-highlight-btn-selected/ );
	} );

	test( 'dragging the header repositions the panel', async ( { page } ) => {
		await openHighlighter( page, duplicateFixture.link );
		await openHighlighterPanel( page );

		const header = page.locator( '.edac-highlight-panel-controls-header' );
		const box = await header.boundingBox();
		expect( box ).not.toBeNull();

		await page.mouse.move( box.x + ( box.width / 2 ), box.y + ( box.height / 2 ) );
		await page.mouse.down();
		await page.mouse.move( box.x + ( box.width / 2 ) - 140, box.y + ( box.height / 2 ) + 60, { steps: 8 } );
		await page.mouse.up();

		const left = await page
			.locator( '#edac-highlight-panel-controls' )
			.evaluate( ( element ) => element.style.left );
		expect( left ).not.toBe( '' );
	} );

	test( 'after a drag the move action offers a reset', async ( { page } ) => {
		await openHighlighter( page, duplicateFixture.link );
		await openHighlighterPanel( page );

		const header = page.locator( '.edac-highlight-panel-controls-header' );
		const box = await header.boundingBox();
		await page.mouse.move( box.x + ( box.width / 2 ), box.y + ( box.height / 2 ) );
		await page.mouse.down();
		await page.mouse.move( box.x + ( box.width / 2 ) - 120, box.y + ( box.height / 2 ) + 40, { steps: 6 } );
		await page.mouse.up();

		await page.locator( '#edac-highlight-menu-button' ).click();
		await expect( page.locator( '#edac-highlight-move' ) ).toContainText( 'Reset Position' );
	} );

	test( 'reset position returns the panel to its configured side', async ( { page } ) => {
		await openHighlighter( page, duplicateFixture.link );
		await openHighlighterPanel( page );

		const header = page.locator( '.edac-highlight-panel-controls-header' );
		const box = await header.boundingBox();
		await page.mouse.move( box.x + ( box.width / 2 ), box.y + ( box.height / 2 ) );
		await page.mouse.down();
		await page.mouse.move( box.x + ( box.width / 2 ) - 120, box.y + ( box.height / 2 ) + 40, { steps: 6 } );
		await page.mouse.up();

		await page.locator( '#edac-highlight-menu-button' ).click();
		await page.locator( '#edac-highlight-move' ).click();

		await expect( page.locator( '#edac-highlight-panel' ) ).toHaveClass( /edac-highlight-panel--right/ );
		await page.locator( '#edac-highlight-menu-button' ).click();
		await expect( page.locator( '#edac-highlight-move' ) ).toContainText( 'Move to Left' );
	} );

	test( 'docking pushes the page content aside', async ( { page } ) => {
		await openHighlighter( page, duplicateFixture.link );
		await openHighlighterPanel( page );
		await page.locator( '#edac-highlight-menu-button' ).click();
		await page.locator( '#edac-highlight-dock' ).click();

		await expect
			.poll( () => page.evaluate( () => document.body.style.marginRight ), { timeout: 30_000 } )
			.toMatch( /px$/ );
	} );

	test( 'moving a docked panel swaps the body margin side', async ( { page } ) => {
		await openHighlighter( page, duplicateFixture.link );
		await openHighlighterPanel( page );
		await page.locator( '#edac-highlight-menu-button' ).click();
		await page.locator( '#edac-highlight-dock' ).click();
		await expect
			.poll( () => page.evaluate( () => document.body.style.marginRight ), { timeout: 30_000 } )
			.toMatch( /px$/ );

		await page.locator( '#edac-highlight-menu-button' ).click();
		await page.locator( '#edac-highlight-move' ).click();

		await expect
			.poll( () => page.evaluate( () => document.body.style.marginLeft ), { timeout: 30_000 } )
			.toMatch( /px$/ );
		expect( await page.evaluate( () => document.body.style.marginRight ) ).toBe( '' );
	} );

	test( 'opening a dismissed issue from the URL shows its dismissed state', async ( { page } ) => {
		const rows = await ( async () => {
			const admin = await page.context().newPage();
			await admin.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
			const nonce = await admin.evaluate( () => window.wpApiSettings?.nonce );
			const result = await admin.evaluate(
				async ( args ) => {
					const res = await fetch( `/wp-json/edac-e2e/v1/issues?post_id=${ args.id }`, {
						headers: { 'X-WP-Nonce': args.nonce },
					} );
					return res.json();
				},
				{ id: dismissedFixture.id, nonce }
			);
			await admin.close();
			return result.issues;
		} )();

		const issueId = rows[ 0 ].id;
		await openHighlighter(
			page,
			`${ dismissedFixture.link }${ dismissedFixture.link.includes( '?' ) ? '&' : '?' }edac=${ issueId }`
		);
		await page.waitForSelector( '#edac-highlight-panel-controls', { state: 'visible', timeout: 120_000 } );

		await expect( page.locator( '.edac-highlight-dismissed-heading' ) ).toContainText( 'Issue Dismissed' );
	} );

	test( 'opening a dismissed issue from the URL offers a reopen control', async ( { page } ) => {
		const admin = await page.context().newPage();
		await admin.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
		const nonce = await admin.evaluate( () => window.wpApiSettings?.nonce );
		const result = await admin.evaluate(
			async ( args ) => {
				const res = await fetch( `/wp-json/edac-e2e/v1/issues?post_id=${ args.id }`, {
					headers: { 'X-WP-Nonce': args.nonce },
				} );
				return res.json();
			},
			{ id: dismissedFixture.id, nonce }
		);
		await admin.close();

		const issueId = result.issues[ 0 ].id;
		await openHighlighter(
			page,
			`${ dismissedFixture.link }${ dismissedFixture.link.includes( '?' ) ? '&' : '?' }edac=${ issueId }`
		);
		await page.waitForSelector( '#edac-highlight-panel-controls', { state: 'visible', timeout: 120_000 } );

		await expect( page.locator( '.edac-highlight-dismiss-reopen' ) ).toHaveText( 'Reopen Issue' );
	} );

	test( 'rescanning picks up markup added after the first scan', async ( { page } ) => {
		await openHighlighter( page, rescanFixture.link );
		await openHighlighterPanel( page );
		await page.locator( '#edac-highlight-menu-button' ).click();
		await page.locator( '#edac-highlight-rescan' ).click();
		await expect( page.locator( '.edac-highlight-panel-controls-summary' ) ).toContainText( 'issue', {
			timeout: 240_000,
		} );

		const before = await page.evaluate( () => window.edacFrontendHighlighterApp.postID );
		expect( before ).toBe( Number( rescanFixture.id ) );

		await updateContent(
			page,
			rescanFixture.id,
			`<h1>Rescan</h1><button id="${ PREFIX }-rescan"></button><img id="${ PREFIX }-new-img" src="/wp-content/plugins/accessibility-checker/assets/images/logo.svg">`
		);

		await page.reload( { waitUntil: 'domcontentloaded' } );
		await openHighlighterPanel( page );
		await page.locator( '#edac-highlight-menu-button' ).click();
		await page.locator( '#edac-highlight-rescan' ).click();

		await expect( page.locator( '.edac-highlight-panel-controls-summary' ) ).toContainText( 'issues found', {
			timeout: 240_000,
		} );
	} );
} );
