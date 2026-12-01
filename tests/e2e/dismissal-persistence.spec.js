/**
 * Dismissals stay with their element across rescans made by the real scanner.
 *
 * Each case publishes a page, scans it, dismisses an issue, changes the page and scans it again.
 * The unit tests cover the matching rules with hand-written scan results; these cover the
 * selectors and markup that axe actually reports.
 *
 * Scans run on the published page, saving the way the highlighter does. That is several times
 * faster than waiting for the block editor, whose own rescan on save is covered by
 * gutenberg.spec.js.
 */
const { test, expect } = require( '@playwright/test' );
const {
	PLUGIN_SLUG,
	createPage,
	deletePage,
	getRestNonce,
} = require( './helpers' );

const html = ( markup ) => `<!-- wp:html -->${ markup }<!-- /wp:html -->`;

// One nonce per tab, so only the first call has to load an admin page to read it.
const nonces = new WeakMap();

/**
 * Call a REST route as the logged-in admin.
 *
 * @param {Object} page   Playwright page.
 * @param {string} route  Route below /wp-json.
 * @param {Object} [body] Body to POST. Omit to GET.
 * @return {Promise<*>} Response data.
 */
async function rest( page, route, body ) {
	if ( ! nonces.has( page ) ) {
		nonces.set( page, await getRestNonce( page ) );
	}

	const result = await page.evaluate( async ( args ) => {
		const res = await fetch( `/wp-json${ args.route }`, {
			method: args.body ? 'POST' : 'GET',
			headers: { 'X-WP-Nonce': args.nonce, 'Content-Type': 'application/json' },
			body: args.body ? JSON.stringify( args.body ) : undefined,
		} );
		return { ok: res.ok, status: res.status, data: await res.json() };
	}, { route, body, nonce: nonces.get( page ) } );

	expect( result.ok, `${ route } returned ${ result.status }` ).toBe( true );
	return result.data;
}

/**
 * Scan a published page, save the results, and return its saved issues for one rule.
 *
 * @param {Object} page    Playwright page.
 * @param {Object} fixture The page from createPage().
 * @param {string} rule    Rule slug.
 * @return {Promise<Array>} Issue rows.
 */
async function scan( page, fixture, rule ) {
	await page.goto( fixture.link, { waitUntil: 'load' } );
	await page.addScriptTag( { url: `/wp-content/plugins/${ PLUGIN_SLUG }/build/pageScanner.bundle.js` } );
	await page.waitForFunction( () => typeof window.runAccessibilityScan === 'function' );

	const status = await page.evaluate( async () => {
		const { violations } = await window.runAccessibilityScan( {} );
		const { restUrl, postID, restNonce } = window.edacFrontendHighlighterApp;
		const res = await fetch( `${ restUrl }/post-scan-results/${ postID }`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': restNonce },
			body: JSON.stringify( { violations, isSkipped: false, isFailure: false } ),
		} );
		return res.status;
	} );
	expect( status ).toBe( 200 );

	const rows = await rest( page, `/edac-e2e/v1/issues/${ fixture.id }` );
	return rows.filter( ( row ) => row.rule === rule );
}

const dismiss = ( page, id ) => rest( page, `/accessibility-checker/v1/dismiss-issue/${ id }`, {
	action: 'dismiss',
	reason: 'false_positive',
	comment: 'e2e reviewed',
} );

const dismissed = ( rows ) => rows.filter( ( row ) => row.ignre === '1' );

const CASES = [
	{
		name: 'a second identical icon changes the original selector',
		rule: 'aria_hidden',
		before: '<div class="alpha"><i class="fa fa-check" aria-hidden="true"></i></div><div class="beta"><i class="fa fa-star" aria-hidden="true"></i></div>',
		pick: 'fa-star',
		after: '<div class="alpha"><i class="fa fa-check" aria-hidden="true"></i></div><div class="beta"><i class="fa fa-star" aria-hidden="true"></i></div><div class="gamma"><i class="fa fa-star" aria-hidden="true"></i></div>',
		keptOn: /beta/,
	},
	{
		name: 'an identical icon is added after the only one',
		rule: 'aria_hidden',
		before: '<div class="beta"><i class="fa fa-star" aria-hidden="true"></i></div>',
		pick: 'fa-star',
		after: '<div class="beta"><i class="fa fa-star" aria-hidden="true"></i></div><div class="gamma"><i class="fa fa-star" aria-hidden="true"></i></div>',
		keptOn: /beta/,
	},
	{
		// The same markup in the same place: the dismissal moves to the copy that comes first, and is not lost.
		name: 'an identical icon is added before the only one',
		rule: 'aria_hidden',
		before: '<div class="beta"><i class="fa fa-star" aria-hidden="true"></i></div>',
		pick: 'fa-star',
		after: '<div class="gamma"><i class="fa fa-star" aria-hidden="true"></i></div><div class="beta"><i class="fa fa-star" aria-hidden="true"></i></div>',
		keptOn: /gamma/,
	},
	{
		name: 'content is removed above a PDF link (PRO-1437)',
		rule: 'link_pdf',
		before: '<h3></h3><p></p><p>Intro</p><p><a href="https://example.com/files/open-house-map.pdf">event map (PDF)</a></p><p><a href="https://example.com/other.pdf">other (PDF)</a></p>',
		pick: 'open-house-map',
		after: '<p>Intro</p><p><a href="https://example.com/files/open-house-map.pdf">event map (PDF)</a></p><p><a href="https://example.com/other.pdf">other (PDF)</a></p>',
		keptOn: /open-house-map/,
	},
	{
		name: 'the selector holds percent encoded characters',
		rule: 'link_pdf',
		before: '<p><a href="/my%20file.pdf">mine</a></p><p><a href="/other.pdf">other</a></p>',
		pick: 'mine',
		after: '<p><a href="/my%20file.pdf">mine</a></p><p><a href="/other.pdf">other</a></p><p>More</p>',
		keptOn: /my%20file/,
	},
	{
		name: 'a different element takes the dismissed element place',
		rule: 'aria_hidden',
		before: '<div class="slot"><i class="fa fa-star" aria-hidden="true"></i></div>',
		pick: 'fa-star',
		after: '<div class="slot"><i class="fa fa-trash" aria-hidden="true"></i></div>',
		keptOn: null,
	},
	{
		name: 'the element is inside shadow DOM',
		rule: 'aria_hidden',
		before: '<div><template shadowrootmode="open"><div><i class="one" aria-hidden="true"></i></div><div><i class="two" aria-hidden="true"></i></div></template></div>',
		pick: 'two',
		after: '<div><template shadowrootmode="open"><div><i class="one" aria-hidden="true"></i></div><div><i class="two" aria-hidden="true"></i></div></template></div><p>More</p>',
		keptOn: />>>.*two/,
	},
];

test.describe( 'dismissals across rescans', () => {
	for ( const scenario of CASES ) {
		test( scenario.name, async ( { page } ) => {
			const fixture = await createPage( page, { title: scenario.name, content: html( scenario.before ) } );

			try {
				const first = await scan( page, fixture, scenario.rule );
				const target = first.find( ( row ) => row.object.includes( scenario.pick ) );
				expect( target, JSON.stringify( first ) ).toBeTruthy();
				await dismiss( page, target.id );

				// Control: nothing changed, so the same row stays dismissed.
				const unchanged = await scan( page, fixture, scenario.rule );
				expect( dismissed( unchanged ).map( ( row ) => row.id ) ).toEqual( [ target.id ] );

				await rest( page, `/wp/v2/pages/${ fixture.id }`, { content: html( scenario.after ) } );
				const rows = await scan( page, fixture, scenario.rule );

				if ( scenario.keptOn ) {
					expect( dismissed( rows ), JSON.stringify( rows ) ).toHaveLength( 1 );
					expect( dismissed( rows )[ 0 ].id ).toBe( target.id );
					expect( `${ dismissed( rows )[ 0 ].selector } ${ dismissed( rows )[ 0 ].object }` ).toMatch( scenario.keptOn );
					expect( dismissed( rows )[ 0 ].ignre_comment ).toBe( 'e2e reviewed' );
				} else {
					expect( dismissed( rows ), JSON.stringify( rows ) ).toHaveLength( 0 );
					expect( rows ).toHaveLength( 1 );
				}
			} finally {
				await deletePage( page, fixture.id );
			}
		} );
	}
} );

test( 'the highlighter selects and deselects an element inside shadow DOM', async ( { page } ) => {
	const fixture = await createPage( page, {
		title: 'Shadow highlighter',
		content: html( '<div id="host"><template shadowrootmode="open"><div><i class="two" aria-hidden="true"></i></div></template></div><div><i class="light" aria-hidden="true"></i></div>' ),
	} );

	try {
		const rows = await scan( page, fixture, 'aria_hidden' );
		const shadow = rows.find( ( row ) => row.selector.includes( ' >>> ' ) );
		const light = rows.find( ( row ) => row.object.includes( 'light' ) );
		expect( shadow && light, JSON.stringify( rows ) ).toBeTruthy();

		await page.goto( fixture.link, { waitUntil: 'load' } );
		await page.locator( '#edac-highlight-panel-toggle' ).click();

		// Playwright's CSS locators reach into open shadow roots.
		const inShadow = page.locator( '#host i.two' );
		const marker = ( row ) => page.locator( `.edac-highlight-btn[data-id="${ row.id }"]` );

		// The markers are small and can sit under the panel, so click them from script.
		await marker( shadow ).dispatchEvent( 'click' );
		await expect( inShadow ).toHaveClass( /edac-highlight-element-selected/ );

		await marker( light ).dispatchEvent( 'click' );
		await expect( page.locator( 'i.light' ) ).toHaveClass( /edac-highlight-element-selected/ );
		await expect( inShadow ).not.toHaveClass( /edac-highlight-element-selected/ );

		// A rescan that no longer reports the selected shadow element must still unstyle it.
		await marker( shadow ).dispatchEvent( 'click' );
		await expect( inShadow ).toHaveClass( /edac-highlight-element-selected/ );
		await page.route( '**/admin-ajax.php*', async ( route ) => {
			const response = await route.fetch();
			const body = await response.json().catch( () => null );
			const data = body?.success && JSON.parse( body.data );

			if ( ! data?.issues ) {
				return route.fulfill( { response } );
			}

			data.issues = data.issues.filter( ( issue ) => String( issue.id ) !== String( shadow.id ) );
			await route.fulfill( { response, json: { ...body, data: JSON.stringify( data ) } } );
		} );
		await page.locator( '#edac-highlight-menu-button' ).click();
		await page.locator( '#edac-highlight-rescan' ).click();

		await expect( marker( shadow ) ).toHaveCount( 0, { timeout: 60_000 } );
		await expect( inShadow ).not.toHaveClass( /edac-highlight-element-selected/ );
	} finally {
		await deletePage( page, fixture.id );
	}
} );

test( 'rescanning with an issue selected does not save the highlighter styling', async ( { page } ) => {
	const fixture = await createPage( page, {
		title: 'Rescan while selected',
		content: html( '<div><i class="light" aria-hidden="true"></i></div>' ),
	} );

	try {
		const [ row ] = await scan( page, fixture, 'aria_hidden' );
		await page.goto( fixture.link, { waitUntil: 'load' } );
		await page.locator( '#edac-highlight-panel-toggle' ).click();
		await page.locator( `.edac-highlight-btn[data-id="${ row.id }"]` ).dispatchEvent( 'click' );
		await expect( page.locator( 'i.light' ) ).toHaveClass( /edac-highlight-element-selected/ );

		// Dismiss it while it stays selected. rest() navigates, so it gets its own tab.
		const other = await page.context().newPage();
		await dismiss( other, row.id );
		await other.close();

		const saved = page.waitForResponse( ( res ) => res.url().includes( 'post-scan-results' ) );
		await page.locator( '#edac-highlight-menu-button' ).click();
		await page.locator( '#edac-highlight-rescan' ).click();
		expect( ( await saved ).status() ).toBe( 200 );

		const rows = ( await rest( page, `/edac-e2e/v1/issues/${ fixture.id }` ) ).filter( ( item ) => item.rule === 'aria_hidden' );
		expect( JSON.stringify( rows ) ).not.toContain( 'edac-highlight' );
		expect( dismissed( rows ).map( ( item ) => item.id ) ).toEqual( [ row.id ] );
	} finally {
		await deletePage( page, fixture.id );
	}
} );

test( 'an element removed during the scan does not cost the page its results', async ( { page } ) => {
	const fixture = await createPage( page, {
		title: 'Vanishing element',
		content: html( '<div><i class="stays" aria-hidden="true"></i></div><div><i class="goes" aria-hidden="true"></i></div>' ),
	} );

	try {
		await page.goto( fixture.link, { waitUntil: 'load' } );
		await page.addScriptTag( { url: '/wp-content/plugins/accessibility-checker/build/pageScanner.bundle.js' } );
		await page.waitForFunction( () => typeof window.runAccessibilityScan === 'function' );

		const violations = await page.evaluate( async () => {
			// Remove the element after axe has checked it and before the scanner reads it again.
			const run = window.axe.run.bind( window.axe );
			window.axe.run = ( ...args ) => run( ...args ).then( ( results ) => {
				document.querySelector( 'i.goes' ).remove();
				return results;
			} );

			const result = await window.runAccessibilityScan( {} );
			return result.violations
				.filter( ( item ) => item.ruleId === 'aria_hidden_validation' )
				.map( ( { html: markup, htmlIsFallback } ) => ( { markup, htmlIsFallback } ) );
		} );

		expect( violations ).toHaveLength( 2 );
		expect( violations.find( ( item ) => item.markup.includes( 'stays' ) ).htmlIsFallback ).toBe( false );
		expect( violations.find( ( item ) => item.markup.includes( 'goes' ) ).htmlIsFallback ).toBe( true );
	} finally {
		await deletePage( page, fixture.id );
	}
} );
