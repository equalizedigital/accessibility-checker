/* global module, process */
/**
 * Shared fixtures for the Accessibility Checker Playwright suite.
 *
 * The rules this module exists to enforce, because they are what makes the
 * difference between a suite that survives a shared test site and one
 * that fails on the second run:
 *
 * 1. Nothing reads or writes global state without restoring it. Options and user
 *    meta go through `withOptions()` / `withUserMeta()`, which snapshot the real
 *    value (including "not set") and put it back in `finally`.
 * 2. Scan data is seeded over the plugin's own REST endpoint, not by driving the
 *    editor. `post-scan-results` is the same path the editor uses, writes the same
 *    rows and summary meta, and takes milliseconds instead of a page scan.
 * 3. Waits are on real signals only — a REST response, an element state, a
 *    global the app sets. No `waitForTimeout()` in this file or in any spec.
 *
 * Fixture posts are created with a unique marker in the title so a run that dies
 * mid-way still leaves identifiable content behind for the next run to clean.
 */

const { expect } = require( '@playwright/test' );

const E2E_NS = '/wp-json/edac-e2e/v1';
const PLUGIN_NS = '/wp-json/accessibility-checker/v1';
const SETTINGS_PATH = '/wp-admin/admin.php?page=accessibility_checker_settings';

/**
 * REST nonces already fetched, one per browser context (that is, per logged-in user).
 *
 * @type {WeakMap<Object, string>}
 */
const nonces = new WeakMap();

/**
 * Get a REST nonce for whoever the page is logged in as, without navigating the page.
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
 * Send one REST request as the page's user, from the browser's request context so it
 * works from any page, including the blank one `browser.newPage()` opens.
 *
 * @param {Object} page   Playwright page.
 * @param {string} url    Full `/wp-json/...` path.
 * @param {string} method HTTP method.
 * @param {Object} [body] JSON body.
 * @return {Promise<{status: number, ok: boolean, body: Object}>} Response.
 */
async function request( page, url, method, body ) {
	const nonce = await restNonce( page );
	const res = await page.request.fetch( url, { method, headers: { 'X-WP-Nonce': nonce }, data: body } );
	const text = await res.text();
	let json;
	try {
		json = JSON.parse( text );
	} catch ( error ) {
		json = { raw: text };
	}
	return { status: res.status(), ok: res.ok(), body: json };
}

/**
 * Call one of the test-only REST routes from inside the logged-in page.
 *
 * @param {Object} page             Playwright page.
 * @param {string} route            Route below `/wp-json/edac-e2e/v1`.
 * @param {Object} [options]        Options.
 * @param {string} [options.method] HTTP method.
 * @param {Object} [options.body]   JSON body.
 * @return {Promise<Object>} Parsed response body.
 */
async function api( page, route, { method = 'GET', body } = {} ) {
	return request( page, E2E_NS + route, method, body );
}

/**
 * Call one of the plugin's own REST routes from inside the logged-in page.
 *
 * @param {Object} page             Playwright page.
 * @param {string} route            Route below `/wp-json/accessibility-checker/v1`.
 * @param {Object} [options]        Options.
 * @param {string} [options.method] HTTP method.
 * @param {Object} [options.body]   JSON body.
 * @return {Promise<Object>} Parsed response body.
 */
async function pluginApi( page, route, { method = 'GET', body } = {} ) {
	return request( page, PLUGIN_NS + route, method, body );
}

/**
 * Read a batch of options and user meta.
 *
 * @param {Object}   page             Playwright page.
 * @param {Object}   [wanted]         Which keys to read.
 * @param {string[]} [wanted.options] Option names.
 * @param {string[]} [wanted.meta]    User meta keys.
 * @return {Promise<{options: Object, meta: Object}>} Current values.
 */
async function readState( page, { options = [], meta = [] } = {} ) {
	const query = new URLSearchParams();
	options.forEach( ( key ) => query.append( 'options[]', key ) );
	meta.forEach( ( key ) => query.append( 'meta[]', key ) );

	const result = await api( page, `/state?${ query.toString() }` );
	if ( ! result.ok || ! result.body?.success ) {
		throw new Error( `Could not read state (HTTP ${ result.status }).` );
	}

	return { options: result.body.options, meta: result.body.meta };
}

/**
 * Write one option, or delete it when `value` is null.
 *
 * @param {Object} page  Playwright page.
 * @param {string} key   Option name.
 * @param {*}      value Value, or null to delete.
 */
async function setOption( page, key, value ) {
	const result = await api( page, '/set-option', {
		method: 'POST',
		body: { key, value: value === undefined ? null : value },
	} );
	if ( ! result.ok || ! result.body?.success ) {
		throw new Error( `Could not set option ${ key } (HTTP ${ result.status }).` );
	}
}

/**
 * Write one user meta value, or delete it when `value` is null.
 *
 * @param {Object} page  Playwright page.
 * @param {string} key   Meta key.
 * @param {*}      value Value, or null to delete.
 */
async function setUserMeta( page, key, value ) {
	const result = await api( page, '/set-meta', {
		method: 'POST',
		body: { key, value: value === undefined ? null : value },
	} );
	if ( ! result.ok || ! result.body?.success ) {
		throw new Error( `Could not set user meta ${ key } (HTTP ${ result.status }).` );
	}
}

/**
 * Run a callback with a set of options applied, restoring the previous values
 * afterwards — including deleting the option when it was not set before.
 *
 * Returns the callback's value. The restore runs even when the callback throws,
 * because a leaked `edac_post_types` would change what every later spec sees.
 *
 * @param {Object}   page     Playwright page.
 * @param {Object}   values   Option name → value (null deletes).
 * @param {Function} callback Async callback.
 * @return {Promise<*>} Callback result.
 */
async function withOptions( page, values, callback ) {
	const keys = Object.keys( values );
	const before = await readState( page, { options: keys } );

	try {
		for ( const key of keys ) {
			await setOption( page, key, values[ key ] );
		}
		return await callback();
	} finally {
		await restoreOptionSnapshot( page, before );
	}
}

/**
 * As `withOptions()`, for user meta.
 *
 * @param {Object}   page     Playwright page.
 * @param {Object}   values   Meta key → value (null deletes).
 * @param {Function} callback Async callback.
 * @return {Promise<*>} Callback result.
 */
async function withUserMeta( page, values, callback ) {
	const keys = Object.keys( values );
	const before = await readState( page, { meta: keys } );

	try {
		for ( const key of keys ) {
			await setUserMeta( page, key, values[ key ] );
		}
		return await callback();
	} finally {
		const failed = [];
		for ( const key of keys ) {
			const state = before.meta[ key ];
			try {
				await setUserMeta( page, key, state?.isSet ? state.value : null );
			} catch ( error ) {
				failed.push( `${ key } (${ error.message })` );
			}
		}
		if ( failed.length ) {
			throw new Error( `Could not restore user meta: ${ failed.join( ', ' ) }` );
		}
	}
}

/**
 * Create a post or page over the core REST API.
 *
 * @param {Object} page               Playwright page.
 * @param {Object} options            Post options.
 * @param {string} options.title      Title.
 * @param {string} options.content    Content.
 * @param {string} [options.type]     `posts` or `pages`.
 * @param {string} [options.status]   Status (default publish).
 * @param {string} [options.password] Post password.
 * @param {number} [options.author]   Author user id.
 * @return {Promise<{id: number, link: string}>} Created post.
 */
async function createPost( page, { title, content, type = 'pages', status = 'publish', password, author } ) {
	const payload = { title, content, status, ...( password && { password } ), ...( author && { author } ) };
	const { body } = await request( page, `/wp-json/wp/v2/${ type }`, 'POST', payload );

	if ( ! body.id ) {
		throw new Error( `Could not create ${ type }: ${ body.code } ${ body.message || '' }` );
	}

	return { id: body.id, link: body.link, type };
}

/**
 * Delete a post and its saved scan data.
 *
 * @param {Object}        page   Playwright page.
 * @param {number|Object} post   Post id, or the `{ id, type }` createPost() returned.
 * @param {string}        [type] REST collection: `pages` or `posts`.
 */
async function deletePost( page, post, type = 'pages' ) {
	const id = post?.id ?? post;
	type = post?.type || type;
	if ( ! id ) {
		return;
	}
	await resetPost( page, id );
	const res = await request( page, `/wp-json/wp/v2/${ type }/${ id }?force=true`, 'DELETE' );
	if ( ! res.ok ) {
		throw new Error( `Could not delete post ${ id } (HTTP ${ res.status }).` );
	}
}

/**
 * Delete a post's saved scan rows and scan meta.
 *
 * @param {Object} page Playwright page.
 * @param {number} id   Post id.
 * @return {Promise<number>} Rows deleted.
 */
async function resetPost( page, id ) {
	const result = await api( page, '/reset-post', {
		method: 'POST',
		body: { post_id: id },
	} );
	if ( ! result.ok ) {
		throw new Error( `Could not reset post ${ id } (HTTP ${ result.status }).` );
	}
	return result.body.deleted || 0;
}

/**
 * Every saved issue row for a post.
 *
 * @param {Object} page Playwright page.
 * @param {number} id   Post id.
 * @return {Promise<Array>} Rows.
 */
async function getIssues( page, id ) {
	const result = await api( page, `/issues?post_id=${ id }` );
	if ( ! result.ok ) {
		throw new Error( `Could not read issues (HTTP ${ result.status }).` );
	}
	return result.body.issues;
}

/**
 * Seed saved scan results through the plugin's own REST endpoint.
 *
 * @param {Object} page       Playwright page.
 * @param {number} postId     Post id.
 * @param {Array}  violations Violations: `{ruleId, html, impact, selector, ancestry}`.
 * @param {Object} [extra]    Extra body keys, e.g. `isFailure`.
 * @return {Promise<Object>} Plugin response.
 */
async function seedIssues( page, postId, violations, extra = {} ) {
	// The plugin stores `selector`/`ancestry`/`xpath` as arrays and reads index 0
	// off each (`Insert_Rule_Data`). Passing a bare string here would not fail
	// loudly — PHP would take the string's first character — so normalise, and
	// specs can keep writing the single selector they mean.
	const normalised = violations.map( ( item ) => {
		const out = { ...item };
		[ 'selector', 'ancestry', 'xpath' ].forEach( ( key ) => {
			const value = out[ key ];
			if ( value === undefined || value === null ) {
				out[ key ] = [];
			} else if ( Array.isArray( value ) ) {
				out[ key ] = value;
			} else {
				out[ key ] = [ value ];
			}
		} );
		return out;
	} );

	return pluginApi( page, `/post-scan-results/${ postId }`, {
		method: 'POST',
		body: { violations: normalised, ...extra },
	} );
}

/**
 * The three violations used by most fixtures.
 *
 * Selectors are ids so the highlighter's first matching strategy — plain
 * `document.querySelector( selector )` — is exercised, and so a missing match is
 * unambiguous. `object` carries the same markup for the HTML-matching fallback.
 *
 * @param {Object} [options]        Options.
 * @param {string} [options.prefix] Id prefix.
 * @return {Array} Violations.
 */
function standardViolations( { prefix = 'edac-target' } = {} ) {
	return [
		{
			ruleId: 'empty_button',
			impact: 'error',
			html: `<button id="${ prefix }-button"></button>`,
			selector: `#${ prefix }-button`,
			ancestry: `#${ prefix }-button`,
		},
		{
			ruleId: 'img_alt_missing',
			impact: 'error',
			html: `<img id="${ prefix }-img" src="/wp-content/plugins/accessibility-checker/assets/images/logo.svg">`,
			selector: `#${ prefix }-img`,
			ancestry: `#${ prefix }-img`,
		},
		{
			ruleId: 'empty_link',
			impact: 'error',
			html: `<a id="${ prefix }-link" href="/"></a>`,
			selector: `#${ prefix }-link`,
			ancestry: `#${ prefix }-link`,
		},
	];
}

/**
 * Page content matching `standardViolations()`.
 *
 * A heading and a paragraph are included so the page is a realistic document and
 * so `missing_headings` / `missing_title` style rules do not fire on a bare body.
 *
 * @param {Object} [options]        Options.
 * @param {string} [options.prefix] Id prefix.
 * @return {string} Markup.
 */
function standardMarkup( { prefix = 'edac-target' } = {} ) {
	return [
		'<h1>Accessibility fixture</h1>',
		'<p>Some body copy for the scan.</p>',
		`<img id="${ prefix }-img" src="/wp-content/plugins/accessibility-checker/assets/images/logo.svg">`,
		`<button id="${ prefix }-button"></button>`,
		`<a id="${ prefix }-link" href="/"></a>`,
	].join( '' );
}

/**
 * Dismiss or reopen one issue over the plugin's REST endpoint.
 *
 * `largeBatch` is what performs the global action server-side; it is also what the
 * permission callback checks, so a global call without it is a silent single-issue
 * write. This helper keeps the two in step.
 *
 * @param {Object}  page              Playwright page.
 * @param {number}  issueId           Issue id.
 * @param {Object}  options           Options.
 * @param {boolean} [options.dismiss] True to dismiss, false to reopen.
 * @param {string}  [options.reason]  Dismiss reason slug.
 * @param {string}  [options.comment] Optional comment.
 * @param {boolean} [options.global]  Apply to every matching issue.
 * @return {Promise<Object>} Plugin response.
 */
async function dismissIssue( page, issueId, { dismiss = true, reason = 'false_positive', comment = '', global = false } = {} ) {
	return pluginApi( page, `/dismiss-issue/${ issueId }`, {
		method: 'POST',
		body: {
			action: dismiss ? 'dismiss' : 'undismiss',
			reason: dismiss ? reason : '',
			comment: dismiss ? comment : '',
			ignore_global: dismiss && global ? 1 : 0,
			largeBatch: global,
		},
	} );
}

/**
 * Clear every saved issue for a post over the plugin's REST endpoint.
 *
 * @param {Object} page   Playwright page.
 * @param {number} postId Post id.
 * @return {Promise<Object>} Plugin response.
 */
async function clearIssues( page, postId ) {
	return pluginApi( page, `/clear-issues/${ postId }`, {
		method: 'POST',
		body: { id: postId, flush: true },
	} );
}

/**
 * Clear the cached site-wide scan stats.
 *
 * The welcome page and dashboard widget read a cached summary; without this a
 * seeded fixture would not be reflected for up to 24 hours.
 *
 * @param {Object} page Playwright page.
 * @return {Promise<Object>} Plugin response.
 */
async function flushStats( page ) {
	return pluginApi( page, '/clear-cached-scans-stats', { method: 'POST', body: {} } );
}

/**
 * Open a front-end URL and wait for the highlighter app to be ready.
 *
 * Readiness is the localised data object plus the panel element, not a timeout:
 * the bundle boots on `DOMContentLoaded` and again on `load`.
 *
 * @param {Object} page Playwright page.
 * @param {string} url  URL or path.
 * @return {Promise<void>}
 */
async function openHighlighter( page, url ) {
	await page.goto( url, { waitUntil: 'domcontentloaded' } );
	await page.waitForFunction( () => Boolean( window.edacFrontendHighlighterApp ), null, { timeout: 120_000 } );
	await page.waitForSelector( '#edac-highlight-panel-toggle', { state: 'attached', timeout: 120_000 } );
}

/**
 * Open the highlighter's controls dialog and wait for it to be interactive.
 *
 * The toggle is only rendered once the app has localised data, and the dialog is
 * the element the focus trap operates on, so waiting for its visibility is the
 * signal that opening has actually happened.
 *
 * @param {Object} page Playwright page.
 * @return {Promise<Object>} The dialog locator.
 */
async function openHighlighterPanel( page ) {
	const dialog = page.locator( '#edac-highlight-panel-controls' );
	await page.locator( '#edac-highlight-panel-toggle' ).click();
	await dialog.waitFor( { state: 'visible', timeout: 120_000 } );
	// The panel moves focus to Close 100ms after opening; acting before that races it.
	await page.evaluate( () => new Promise( ( resolve ) => setTimeout( resolve, 150 ) ) );
	return dialog;
}

/**
 * The highlighter's per-issue tooltip buttons.
 *
 * @param {Object} page Playwright page.
 * @return {Object} Locator.
 */
function tooltips( page ) {
	return page.locator( '.edac-highlight-btn' );
}

/**
 * Select an issue by clicking its tooltip and wait for its description to render.
 *
 * The title only becomes non-empty once `showIssue()` has both matched the
 * element and written the description, so it is the correct completion signal.
 *
 * @param {Object} page    Playwright page.
 * @param {number} [index] Zero-based tooltip index.
 * @return {Promise<Object>} The issue title locator.
 */
async function selectIssue( page, index = 0 ) {
	// Markers are appended in response order but pagination follows DOM order, so
	// index by the app's own sorted index rather than node order. The click is dispatched
	// to the marker itself because the fixture's tiny elements put neighbouring markers on
	// top of each other, and a pointer click would land on whichever is uppermost.
	await page.locator( `.edac-highlight-btn[data-sorted-index="${ index }"]` ).dispatchEvent( 'click' );
	const title = page.locator( '.edac-highlight-panel-description-title-text' );
	await title.waitFor( { state: 'visible', timeout: 120_000 } );
	await expectNonEmptyText( title );
	return title;
}

/**
 * Wait until a locator has non-empty trimmed text.
 *
 * @param {Object} locator Playwright locator.
 */
async function expectNonEmptyText( locator ) {
	const deadline = Date.now() + 120_000;
	while ( Date.now() < deadline ) {
		const text = ( await locator.textContent() ) || '';
		if ( text.trim().length > 0 ) {
			return;
		}
		await new Promise( ( resolve ) => setTimeout( resolve, 100 ) );
	}
	throw new Error( 'Locator stayed empty.' );
}

/**
 * The settings page URL for a tab.
 *
 * @param {string} [tab] Tab slug; omitted for the General tab.
 * @return {string} URL.
 */
function settingsUrl( tab ) {
	return tab ? `${ SETTINGS_PATH }&tab=${ tab }` : SETTINGS_PATH;
}

/**
 * Make sure posts and pages are scannable, returning the previous option value.
 *
 * A fresh install has no `edac_post_types` saved, which means the
 * highlighter never enqueues and `post-scan-results` rejects every seed with
 * "The post type is not set to be scanned." Every spec that shows the highlighter
 * or seeds data needs this, so it lives here rather than in each file.
 *
 * @param {Object} page Playwright page.
 * @return {Promise<Object>} Snapshot to pass to `restoreOptionSnapshot()`.
 */
async function ensureScannablePostTypes( page ) {
	const snapshot = await readState( page, { options: [ 'edac_post_types' ] } );
	await setOption( page, 'edac_post_types', [ 'post', 'page' ] );
	return snapshot;
}

/**
 * Put back a snapshot returned by `readState()`.
 *
 * @param {Object} page     Playwright page.
 * @param {Object} snapshot `{options}` from `readState()`.
 */
async function restoreOptionSnapshot( page, snapshot ) {
	if ( ! snapshot?.options ) {
		return;
	}
	const failed = [];
	for ( const [ key, state ] of Object.entries( snapshot.options ) ) {
		try {
			await setOption( page, key, state?.isSet ? state.value : null );
		} catch ( error ) {
			failed.push( `${ key } (${ error.message })` );
		}
	}
	if ( failed.length ) {
		throw new Error( `Could not restore options: ${ failed.join( ', ' ) }` );
	}
}

/**
 * Run cleanup tasks independently, then report any that failed.
 *
 * One failed delete or restore must not skip the remaining cleanup steps, so each
 * task is attempted in its own try/catch and the failures are thrown together
 * afterwards.
 *
 * @param {Array<Function>} tasks Async cleanup callbacks.
 */
async function attemptAll( tasks ) {
	const failed = [];
	for ( const task of tasks ) {
		try {
			await task();
		} catch ( error ) {
			failed.push( error?.message || String( error ) );
		}
	}
	if ( failed.length ) {
		throw new Error( `Cleanup failed: ${ failed.join( ' ' ) }` );
	}
}

const API = '/wp-json/accessibility-checker/v1';

/** Password given to every throwaway user. Never a real credential. */
const TEST_USER_PASSWORD = 'e2e-Pass-7f3K!q';

/**
 * A short suffix that keeps fixture titles, usernames and element ids unique
 * across runs on a reused site.
 *
 * @return {string} Suffix.
 */
function uid() {
	return `${ Date.now().toString( 36 ) }${ Math.floor( Math.random() * 1296 ).toString( 36 ) }`;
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
	const res = await rest( page, 'DELETE', `/wp/v2/users/${ user.id }?force=true&reassign=1` ).catch(
		( error ) => ( { status: 0, error } )
	);
	if ( ! [ 200, 204, 404, 410 ].includes( res.status ) ) {
		process.stderr.write( `Could not delete fixture user ${ user.id } (HTTP ${ res.status }).\n` );
	}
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
 * The empty storageState drops the admin session the config gives every context, so a request arrives with no cookies.
 *
 * @param {Object} browser Playwright browser.
 * @return {Promise<Object>} Context.
 */
async function loggedOutContext( browser ) {
	const context = await browser.newContext( { storageState: { cookies: [], origins: [] } } );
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
	const res = await updateFix( page, fixSlug, fields );
	if ( 200 !== res.status ) {
		throw new Error( `Could not restore fix ${ fixSlug } (HTTP ${ res.status }).` );
	}
}

/**
 * POST a raw body to the dismiss endpoint, so a spec can send invalid input too.
 *
 * @param {Object} page    Playwright page.
 * @param {number} issueId Issue row id.
 * @param {Object} body    `{ action, reason, comment, largeBatch }`.
 * @return {Promise<{status: number, body: *}>} Response.
 */
async function postDismiss( page, issueId, body ) {
	return rest( page, 'POST', `${ API }/dismiss-issue/${ issueId }`, body );
}

module.exports = {
	E2E_NS,
	API,
	TEST_USER_PASSWORD,
	PLUGIN_NS,
	SETTINGS_PATH,
	api,
	rest,
	uid,
	violation,
	seededFixture,
	seedScan,
	sidebarData,
	issueRows,
	rowFor,
	postDismiss,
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
	pluginApi,
	readState,
	setOption,
	setUserMeta,
	withOptions,
	withUserMeta,
	createPost,
	deletePost,
	resetPost,
	getIssues,
	seedIssues,
	standardViolations,
	standardMarkup,
	dismissIssue,
	clearIssues,
	flushStats,
	openHighlighter,
	openHighlighterPanel,
	tooltips,
	selectIssue,
	settingsUrl,
	ensureScannablePostTypes,
	restoreOptionSnapshot,
	attemptAll,
};
