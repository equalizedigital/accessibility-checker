/* global module */
/**
 * Helpers for the scenario specs: deterministic fixtures, seeded scan results,
 * role-specific users, and thin REST / admin-ajax wrappers.
 *
 * Why seed scan results instead of scanning: the block editor and the front-end
 * highlighter both scan in a hidden iframe, and how long that takes on WordPress
 * Playground swings by tens of seconds. The scenario specs post their results through
 * the same REST route the scanner itself uses
 * (`accessibility-checker/v1/post-scan-results/<id>`), so everything after that
 * point (storage, summary counts, the details panel, the highlighter, dismissals) runs
 * the real plugin code against known inputs, without depending on scan timing.
 *
 * Two rules keep the seeded data from being overwritten:
 *
 * - Never open a seeded post in the block editor. The editor rescans on load and
 *   replaces the seeded rows with whatever the real scan finds.
 * - Never open the highlighter on a post with no rows. With nothing stored it starts
 *   its own scan (`kickoffScan()`), which is the slow path these specs avoid.
 *
 * All REST calls go through `page.request`, which shares the page's cookies, with a
 * nonce from core's `admin-ajax.php?action=rest-nonce`. That endpoint works for every
 * logged-in role, unlike `wpApiSettings`, which only some admin screens print.
 *
 * Nothing here depends on Playground: the same calls work against wp-env or any other
 * WordPress the suite is pointed at.
 */

const API = '/wp-json/accessibility-checker/v1';

/**
 * A short suffix that keeps fixture titles, usernames and element ids unique
 * across runs on a reused Playground instance.
 *
 * @return {string} Suffix.
 */
function uid() {
	return `${ Date.now().toString( 36 ) }${ Math.floor( Math.random() * 1296 ).toString( 36 ) }`;
}

/**
 * REST nonces already fetched, one per browser context (that is, per logged-in user).
 *
 * @type {WeakMap<Object, string>}
 */
const nonces = new WeakMap();

/**
 * Get a REST nonce for whoever the page is logged in as.
 *
 * Fetched once per browser context and reused: a nonce is valid for the session that
 * asked for it for at least 12 hours, far longer than a run.
 *
 * @param {Object} page Playwright page.
 * @return {Promise<string>} Nonce.
 */
async function restNonce( page ) {
	const context = page.context();
	if ( nonces.has( context ) ) {
		return nonces.get( context );
	}
	const res = await page.request.get( '/wp-admin/admin-ajax.php?action=rest-nonce' );
	const nonce = ( await res.text() ).trim();
	if ( ! res.ok() || ! /^[a-f0-9]{10}$/.test( nonce ) ) {
		throw new Error( `Could not get a REST nonce (HTTP ${ res.status() }): ${ nonce.slice( 0, 80 ) }` );
	}
	nonces.set( context, nonce );
	return nonce;
}

/**
 * Call the REST API as the page's user.
 *
 * @param {Object} page            Playwright page.
 * @param {string} method          HTTP method.
 * @param {string} path            Path under /wp-json, or a full /wp-json path.
 * @param {Object} [data]          JSON body.
 * @param {Object} [options]       Options.
 * @param {string} [options.nonce] Nonce to send; fetched when omitted. Pass '' to send none.
 * @return {Promise<{status: number, body: *, text: string}>} Status, parsed body (null when not JSON) and raw text.
 */
async function rest( page, method, path, data, { nonce } = {} ) {
	const sendNonce = undefined === nonce ? await restNonce( page ) : nonce;
	const url = path.startsWith( '/wp-json' ) ? path : `/wp-json${ path }`;
	const headers = sendNonce ? { 'X-WP-Nonce': sendNonce } : {};
	const res = await page.request.fetch( url, {
		method,
		headers,
		data: undefined === data ? undefined : data,
	} );
	const text = await res.text();
	let body = null;
	try {
		body = JSON.parse( text );
	} catch ( error ) {
		body = null;
	}
	return { status: res.status(), body, text };
}

/**
 * Create a post or page over core REST.
 *
 * @param {Object} page               Playwright page.
 * @param {Object} options            Options.
 * @param {string} options.title      Title.
 * @param {string} options.content    Content (raw HTML is fine for administrators).
 * @param {string} [options.type]     REST base: 'pages' or 'posts'.
 * @param {string} [options.status]   Post status.
 * @param {string} [options.password] Post password.
 * @param {number} [options.author]   Author user id.
 * @return {Promise<{id: number, link: string, type: string}>} Created post.
 */
async function createPost( page, { title, content, type = 'pages', status = 'publish', password, author } ) {
	const payload = { title, content, status };
	if ( password ) {
		payload.password = password;
	}
	if ( author ) {
		payload.author = author;
	}
	const { status: code, body } = await rest( page, 'POST', `/wp/v2/${ type }`, payload );
	if ( 201 !== code || ! body?.id ) {
		throw new Error( `Could not create ${ type } fixture (HTTP ${ code }): ${ body?.code || '' }` );
	}
	return { id: body.id, link: body.link, type };
}

/**
 * Permanently delete a post or page and its stored issues. Never throws: this runs in
 * cleanup.
 *
 * The issues are flushed first because deleting over REST does not remove them: the
 * plugin's purge is only hooked in wp-admin (see the REST-trash test in
 * scan-results-api.spec.js), so without this every fixture would leave orphaned rows
 * in the site-wide counts.
 *
 * @param {Object} page Playwright page.
 * @param {Object} post `{ id, type }` as returned by createPost().
 */
async function deletePost( page, post ) {
	if ( ! post?.id ) {
		return;
	}
	await rest( page, 'POST', `${ API }/clear-issues/${ post.id }`, { flush: true } ).catch( () => null );
	await rest( page, 'DELETE', `/wp/v2/${ post.type || 'pages' }/${ post.id }?force=true` ).catch( () => null );
}

module.exports = {
	API,
	uid,
	restNonce,
	rest,
	createPost,
	deletePost,
};
