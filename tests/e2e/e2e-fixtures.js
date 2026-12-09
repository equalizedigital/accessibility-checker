/* global module */
/**
 * Shared fixtures for the Accessibility Checker Playwright suite.
 *
 * The rules this module exists to enforce, because they are what makes the
 * difference between a suite that survives a shared Playground instance and one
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

const E2E_NS = '/wp-json/edac-e2e/v1';
const PLUGIN_NS = '/wp-json/accessibility-checker/v1';
const SETTINGS_PATH = '/wp-admin/admin.php?page=accessibility_checker_settings';

/**
 * A REST nonce that does not navigate the page under test.
 *
 * `helpers.getRestNonce()` loads `/wp-admin/index.php`, which replaces the document
 * a spec is asserting on. This reuses a nonce already exposed by the page (the
 * front-end highlighter localises one), and otherwise borrows one from a sibling
 * page in the same context. The result is cached per page.
 *
 * @param {Object} page Playwright page.
 * @return {Promise<string>} Nonce.
 */
async function restNonce( page ) {
	if ( page.__edacRestNonce ) {
		return page.__edacRestNonce;
	}

	const existing = await page.evaluate(
		() => window.edacFrontendHighlighterApp?.restNonce || window.wpApiSettings?.nonce || null
	);
	if ( existing ) {
		page.__edacRestNonce = existing;
		return existing;
	}

	const sibling = await page.context().newPage();
	await sibling.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
	const nonce = await sibling.evaluate( () => window.wpApiSettings?.nonce );
	await sibling.close();

	if ( ! nonce ) {
		throw new Error( 'Could not obtain a REST nonce.' );
	}

	page.__edacRestNonce = nonce;
	return nonce;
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
	const nonce = await restNonce( page );

	return page.evaluate(
		async ( args ) => {
			const init = {
				method: args.method,
				headers: { 'X-WP-Nonce': args.nonce },
				credentials: 'same-origin',
			};
			if ( args.body !== undefined ) {
				init.headers[ 'Content-Type' ] = 'application/json';
				init.body = JSON.stringify( args.body );
			}

			const res = await fetch( args.url, init );
			const text = await res.text();
			let json = null;
			try {
				json = JSON.parse( text );
			} catch ( error ) {
				json = { raw: text };
			}
			return { status: res.status, ok: res.ok, body: json };
		},
		{ url: E2E_NS + route, method, body, nonce }
	);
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
	const nonce = await restNonce( page );

	return page.evaluate(
		async ( args ) => {
			const init = {
				method: args.method,
				headers: { 'X-WP-Nonce': args.nonce },
				credentials: 'same-origin',
			};
			if ( args.body !== undefined ) {
				init.headers[ 'Content-Type' ] = 'application/json';
				init.body = JSON.stringify( args.body );
			}

			const res = await fetch( args.url, init );
			const text = await res.text();
			let json = null;
			try {
				json = JSON.parse( text );
			} catch ( error ) {
				json = { raw: text };
			}
			return { status: res.status, ok: res.ok, body: json };
		},
		{ url: PLUGIN_NS + route, method, body, nonce }
	);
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
		for ( const key of keys ) {
			const state = before.options[ key ];
			await setOption( page, key, state?.isSet ? state.value : null );
		}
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
		for ( const key of keys ) {
			const state = before.meta[ key ];
			await setUserMeta( page, key, state?.isSet ? state.value : null );
		}
	}
}

/**
 * Create a post or page over the core REST API.
 *
 * @param {Object} page             Playwright page.
 * @param {Object} options          Post options.
 * @param {string} options.title    Title.
 * @param {string} options.content  Content.
 * @param {string} [options.type]   `posts` or `pages`.
 * @param {string} [options.status] Status (default publish).
 * @return {Promise<{id: number, link: string}>} Created post.
 */
async function createPost( page, { title, content, type = 'pages', status = 'publish' } ) {
	const nonce = await restNonce( page );

	const created = await page.evaluate(
		async ( args ) => {
			const res = await fetch( `/wp-json/wp/v2/${ args.type }`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': args.nonce },
				body: JSON.stringify( { title: args.title, content: args.content, status: args.status } ),
			} );
			const json = await res.json();
			return { id: json.id, link: json.link, code: json.code || null, message: json.message || null };
		},
		{ type, title, content, status, nonce }
	);

	if ( ! created.id ) {
		throw new Error( `Could not create ${ type }: ${ created.code } ${ created.message || '' }` );
	}

	return created;
}

/**
 * Delete a post and its saved scan data.
 *
 * @param {Object} page   Playwright page.
 * @param {number} id     Post id.
 * @param {string} [type] REST collection: `pages` or `posts`.
 */
async function deletePost( page, id, type = 'pages' ) {
	if ( ! id ) {
		return;
	}
	await resetPost( page, id );

	const nonce = await restNonce( page );
	await page.evaluate(
		async ( args ) => {
			await fetch( `/wp-json/wp/v2/${ args.type }/${ args.id }?force=true`, {
				method: 'DELETE',
				headers: { 'X-WP-Nonce': args.nonce },
			} );
		},
		{ id, type, nonce }
	);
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
	const normalised = violations.map( ( violation ) => {
		const out = { ...violation };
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
	// index by the app's own sorted index rather than node order.
	await page.locator( `.edac-highlight-btn[data-sorted-index="${ index }"]` ).click();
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
 * A fresh Playground install has no `edac_post_types` saved, which means the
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
	for ( const [ key, state ] of Object.entries( snapshot.options || {} ) ) {
		await setOption( page, key, state?.isSet ? state.value : null );
	}
}

module.exports = {
	E2E_NS,
	PLUGIN_NS,
	SETTINGS_PATH,
	api,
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
};
