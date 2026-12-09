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
const { expect } = require( '@playwright/test' );
const { BASE_URL, AUTO_LOGIN_OPT_OUT_COOKIE } = require( './helpers' );

const API = '/wp-json/accessibility-checker/v1';

/** Password given to every throwaway user. Never a real credential. */
const TEST_USER_PASSWORD = 'e2e-Pass-7f3K!q';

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
 * asked for it for at least 12 hours, far longer than a run. A context that logged out
 * or switched user would need a fresh one; no spec does either.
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
	const res = await page.request.fetch( url, { method, headers, data } );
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
 * The issues are flushed first because deleting does not remove them: nothing purges
 * on permanent deletion until the orphaned-issues cron runs, so without this every
 * fixture would leave orphaned rows in the site-wide counts.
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

/**
 * Build one violation in the shape `processViolation()` in src/pageScanner sends.
 *
 * The xpath is derived from the selector, so pass an id selector (`#some-id`), as
 * every fixture here does.
 *
 * @param {string} ruleId             Rule slug (the JS rule id).
 * @param {Object} options            Options.
 * @param {string} options.selector   Id selector of the element on the page.
 * @param {string} options.html       Outer HTML of the element.
 * @param {string} [options.impact]   Impact the JS rule reported.
 * @param {string} [options.landmark] Landmark the element is in.
 * @return {Object} Violation.
 */
function violation( ruleId, { selector, html, impact = 'serious', landmark = null } ) {
	return {
		ruleId,
		impact,
		html,
		selector: [ selector ],
		ancestry: [ `html > body ${ selector }` ],
		xpath: [ `//*[@id="${ selector.replace( /^#/, '' ) }"]` ],
		landmark,
		landmarkSelector: null,
	};
}

/**
 * A fixture page with known problems and the violations a scan of it reports.
 *
 * Element ids carry the suffix so that selectors stay unique even when several
 * fixtures are open in one run. The order of the markup is the DOM order the
 * highlighter sorts issues into: heading, button, link, justified paragraph.
 *
 * @param {string} s Unique suffix from uid().
 * @return {{content: string, violations: Array, ids: Object, titles: Object}} Fixture.
 */
function seededFixture( s ) {
	const ids = {
		heading: `e2e-h-${ s }`,
		button: `e2e-btn-${ s }`,
		link: `e2e-link-${ s }`,
		justified: `e2e-just-${ s }`,
	};
	const html = {
		heading: `<h3 id="${ ids.heading }">Subheading out of order</h3>`,
		button: `<button id="${ ids.button }" type="button"></button>`,
		link: `<a id="${ ids.link }" href="/"></a>`,
		justified: `<p id="${ ids.justified }" style="text-align: justify;">Justified copy for the fixture.</p>`,
	};
	const content = [
		html.heading,
		'<p>Plain body copy for the fixture.</p>',
		html.button,
		html.link,
		html.justified,
	].join( '' );

	return {
		content,
		ids,
		titles: {
			heading: 'Incorrect Heading Order',
			button: 'Empty Button',
			link: 'Empty Link',
			justified: 'Text Justified',
		},
		violations: [
			violation( 'incorrect_heading_order', { selector: `#${ ids.heading }`, html: html.heading } ),
			// Deliberately reported with the "wrong" impact: the PHP rule's type must win.
			violation( 'empty_button', { selector: `#${ ids.button }`, html: html.button, impact: 'minor' } ),
			violation( 'empty_link', { selector: `#${ ids.link }`, html: html.link } ),
			violation( 'text_justified', { selector: `#${ ids.justified }`, html: html.justified, impact: 'critical' } ),
		],
	};
}

/**
 * Store scan results for a post through the scanner's own REST route.
 *
 * @param {Object} page       Playwright page.
 * @param {number} postId     Post id.
 * @param {Array}  violations Violations.
 * @param {Object} [extra]    Extra body fields, e.g. `{ isFailure: true }`.
 * @return {Promise<{status: number, body: *}>} Response.
 */
async function seedScan( page, postId, violations, extra = {} ) {
	return rest( page, 'POST', `${ API }/post-scan-results/${ postId }`, {
		violations,
		densityMetrics: { elementCount: 20, contentLength: 400 },
		...extra,
	} );
}

/**
 * Read everything the editor sidebar shows for a post.
 *
 * @param {Object} page   Playwright page.
 * @param {number} postId Post id.
 * @return {Promise<{status: number, body: *}>} Response.
 */
async function sidebarData( page, postId ) {
	return rest( page, 'GET', `${ API }/sidebar-data/${ postId }` );
}

/**
 * Flatten the stored issue rows out of a sidebar-data response.
 *
 * @param {Object} data `body.data` from sidebarData().
 * @return {Array<Object>} Rows, each with `rule`, `id`, `ignre`, `selector`, ...
 */
function issueRows( data ) {
	const groups = [ ...( data?.details?.errors || [] ), ...( data?.details?.warnings || [] ) ];
	return groups.flatMap( ( rule ) => ( rule.details || [] ).map( ( row ) => ( { ...row, rule: rule.slug } ) ) );
}

/**
 * The stored row for one rule, which the specs seed once per rule.
 *
 * @param {Object} page   Playwright page.
 * @param {number} postId Post id.
 * @param {string} rule   Rule slug.
 * @return {Promise<Object>} Row.
 */
async function rowFor( page, postId, rule ) {
	const { body } = await sidebarData( page, postId );
	const row = issueRows( body.data ).find( ( item ) => item.rule === rule );
	if ( ! row ) {
		throw new Error( `No stored ${ rule } issue for post ${ postId }.` );
	}
	return row;
}

/**
 * Dismiss or reopen an issue through the REST route the meta box and highlighter use.
 *
 * @param {Object} page    Playwright page.
 * @param {number} issueId Issue row id.
 * @param {Object} body    `{ action, reason, comment, largeBatch }`.
 * @return {Promise<{status: number, body: *}>} Response.
 */
async function dismissIssue( page, issueId, body ) {
	return rest( page, 'POST', `${ API }/dismiss-issue/${ issueId }`, body );
}

/**
 * Get the `ajax-nonce` the meta box's admin-ajax calls send.
 *
 * `edac_script_vars` is printed on every admin screen except the site editor, so the
 * dashboard is enough, for any role that can reach it. Note that this navigates the
 * page to the dashboard.
 *
 * @param {Object} page Playwright page.
 * @return {Promise<string>} Nonce.
 */
async function ajaxNonce( page ) {
	await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
	const nonce = await page.evaluate( () => window.edac_script_vars?.nonce ?? null );
	if ( ! nonce ) {
		throw new Error( 'edac_script_vars.nonce is not printed on the dashboard for this user.' );
	}
	return nonce;
}

/**
 * Call one of the meta box's admin-ajax actions and decode its double-encoded payload.
 *
 * These handlers `wp_send_json_success( wp_json_encode( $html ) )`, so `data` is a JSON
 * string holding either the HTML or `{ content }`.
 *
 * @param {Object} page   Playwright page.
 * @param {string} action Action name.
 * @param {number} postId Post id.
 * @param {string} nonce  Nonce from ajaxNonce().
 * @return {Promise<{success: boolean, html: string, raw: *}>} Decoded response.
 */
async function metaBoxAjax( page, action, postId, nonce ) {
	const res = await page.request.get(
		`/wp-admin/admin-ajax.php?action=${ action }&post_id=${ postId }&nonce=${ nonce }`
	);
	const raw = await res.json();
	if ( ! raw.success ) {
		return { success: false, html: '', raw };
	}
	const decoded = JSON.parse( raw.data );
	return { success: true, html: 'string' === typeof decoded ? decoded : decoded.content, raw };
}

/**
 * Create a user with a role over core REST.
 *
 * @param {Object} page Playwright page logged in as an administrator.
 * @param {string} role Role slug.
 * @return {Promise<{id: number, username: string, password: string, role: string}>} User.
 */
async function createUser( page, role ) {
	const username = `e2e_${ role }_${ uid() }`;
	const { status, body } = await rest( page, 'POST', '/wp/v2/users', {
		username,
		email: `${ username }@example.com`,
		password: TEST_USER_PASSWORD,
		roles: [ role ],
	} );
	if ( 201 !== status ) {
		throw new Error( `Could not create a ${ role } (HTTP ${ status }): ${ body?.code || '' }` );
	}
	return { id: body.id, username, password: TEST_USER_PASSWORD, role };
}

/**
 * Delete a user, giving their content to user 1. Never throws: this runs in cleanup.
 *
 * @param {Object} page Playwright page logged in as an administrator.
 * @param {Object} user User from createUser().
 */
async function deleteUser( page, user ) {
	if ( ! user?.id ) {
		return;
	}
	await rest( page, 'DELETE', `/wp/v2/users/${ user.id }?force=true&reassign=1` ).catch( () => null );
}

/**
 * The login name of whoever the page is logged in as.
 *
 * Dismissals record `user_login` (dismiss_issue()), so tests compare against this
 * rather than a hard-coded admin name.
 *
 * @param {Object} page Playwright page.
 * @return {Promise<string>} Username.
 */
async function currentUsername( page ) {
	const { status, body } = await rest( page, 'GET', '/wp/v2/users/me?context=edit' );
	if ( 200 !== status || ! body?.username ) {
		throw new Error( `Could not read the current user (HTTP ${ status }).` );
	}
	return body.username;
}

/**
 * Open a browser context with no session at all.
 *
 * The empty storageState drops the admin session the config gives every context, and
 * the opt-out cookie stops Playground's `--login` from signing the context straight
 * back in (see AUTO_LOGIN_OPT_OUT_COOKIE in helpers.js).
 *
 * @param {Object} browser Playwright browser.
 * @return {Promise<Object>} Context.
 */
async function loggedOutContext( browser ) {
	const context = await browser.newContext( { storageState: { cookies: [], origins: [] } } );
	await context.addCookies( [ { name: AUTO_LOGIN_OPT_OUT_COOKIE, value: '1', url: BASE_URL } ] );
	return context;
}

/**
 * Open a fresh browser context logged in as a user, through the real login form.
 *
 * @param {Object} browser Playwright browser.
 * @param {Object} user    User from createUser().
 * @return {Promise<{context: Object, page: Object}>} Logged-in context and page.
 */
async function loginAs( browser, user ) {
	const context = await loggedOutContext( browser );
	const page = await context.newPage();
	await page.goto( '/wp-login.php', { waitUntil: 'domcontentloaded' } );
	await page.fill( '#user_login', user.username );
	await page.fill( '#user_pass', user.password );
	await Promise.all( [
		page.waitForURL( /wp-admin/, { waitUntil: 'domcontentloaded' } ),
		page.click( '#wp-submit' ),
	] );
	return { context, page };
}

/**
 * Read the current value of every field the fixes REST route knows about.
 *
 * @param {Object} page Playwright page logged in as an administrator.
 * @return {Promise<Object>} `{ [fixSlug]: { fields: { [option]: value } } }`.
 */
async function getFixes( page ) {
	const { status, body } = await rest( page, 'GET', `${ API }/fixes` );
	expect( status ).toBe( 200 );
	return body;
}

/**
 * Set fix options through the route the highlighter's fix modal uses.
 *
 * @param {Object} page     Playwright page logged in as an administrator.
 * @param {string} fixSlug  Fix slug.
 * @param {Object} settings `{ [option]: value }`.
 * @return {Promise<{status: number, body: *}>} Response.
 */
async function updateFix( page, fixSlug, settings ) {
	return rest( page, 'POST', `${ API }/fixes/update`, { [ fixSlug ]: settings } );
}

/**
 * Put fix options back the way getFixes() found them.
 *
 * @param {Object} page     Playwright page.
 * @param {Object} snapshot Result of getFixes().
 * @param {string} fixSlug  Fix slug.
 */
async function restoreFix( page, snapshot, fixSlug ) {
	const fields = snapshot?.[ fixSlug ]?.fields;
	if ( ! fields ) {
		return;
	}
	await updateFix( page, fixSlug, fields );
}

module.exports = {
	API,
	TEST_USER_PASSWORD,
	uid,
	restNonce,
	rest,
	createPost,
	deletePost,
	violation,
	seededFixture,
	seedScan,
	sidebarData,
	issueRows,
	rowFor,
	dismissIssue,
	ajaxNonce,
	metaBoxAjax,
	createUser,
	deleteUser,
	currentUsername,
	loggedOutContext,
	loginAs,
	getFixes,
	updateFix,
	restoreFix,
};
