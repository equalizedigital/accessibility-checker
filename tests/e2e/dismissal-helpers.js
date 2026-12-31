/**
 * Helpers shared by the specs that follow dismissals across real scans.
 */
const { expect } = require( '@playwright/test' );
const { PLUGIN_SLUG, getRestNonce } = require( './helpers' );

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
 * @param {string} [rule]  Rule slug, or null for every rule.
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
	// Anything the theme renders outside the post content (header, footer, widgets) is not
	// what these specs are about, so only keep issues inside the page's main region.
	const inContent = rows.filter( ( row ) => /\bmain\b/.test( row.ancestry || '' ) );
	return rule ? inContent.filter( ( row ) => row.rule === rule ) : inContent;
}

const dismiss = ( page, id ) => rest( page, `/accessibility-checker/v1/dismiss-issue/${ id }`, {
	action: 'dismiss',
	reason: 'false_positive',
	comment: 'e2e reviewed',
} );

const dismissed = ( rows ) => rows.filter( ( row ) => row.ignre === '1' );

/* global module */
module.exports = { html, rest, scan, dismiss, dismissed };
