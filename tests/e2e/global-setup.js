/* global process, module, __dirname */
/**
 * Boots WordPress Playground and saves a logged-in storage state.
 *
 * Playground (CLI) runs PHP as WASM inside Node, so the WordPress instance lives
 * in memory for the duration of the run. Reuses an already-running instance on
 * the same port, which is what you want while iterating on specs locally.
 */
const { spawn } = require( 'child_process' );
const fs = require( 'fs' );
const os = require( 'os' );
const path = require( 'path' );
const { chromium } = require( '@playwright/test' );
const { DISPOSABLE_MARKER, BASE_URL, AUTO_LOGIN_OPT_OUT_COOKIE } = require( './helpers' );

const PORT = process.env.E2E_PORT || 9400;
const REPO_ROOT = path.resolve( __dirname, '..', '..' );
const AUTH_DIR = path.resolve( __dirname, '.auth' );
const PID_FILE = path.join( AUTH_DIR, 'playground.pid' );
// REST namespace registered by e2e-helpers.php, installed as a mu-plugin below.
const E2E_REST_NAMESPACE = 'edac-e2e/v1';
// Pinned so the npx install is cacheable in CI; bump deliberately.
const PLAYGROUND_VERSION = process.env.E2E_PLAYGROUND_VERSION || '3.1.62';
// Playground warns below 6 workers (deadlocks on file locks), so default to that.
const PLAYGROUND_WORKERS = process.env.E2E_PLAYGROUND_WORKERS || 6;
const BOOT_TIMEOUT = Number( process.env.E2E_BOOT_TIMEOUT || 300_000 );

/**
 * Blueprint: Elementor plus this working copy, mounted over the plugin directory.
 *
 * @return {Object} Playground blueprint.
 */
function blueprint() {
	return {
		preferredVersions: { php: '8.3', wp: 'latest' },
		steps: [
			{ step: 'login' },
			// Test-only REST routes (see e2e-helpers.php).
			{
				step: 'writeFile',
				path: '/wordpress/wp-content/mu-plugins/e2e-helpers.php',
				data: fs.readFileSync( path.join( __dirname, 'e2e-helpers.php' ), 'utf8' ),
			},
			{
				step: 'installPlugin',
				pluginData: { resource: 'wordpress.org/plugins', slug: 'elementor' },
				options: { activate: true },
			},
			// The working copy is only mounted over wp-content/plugins/accessibility-checker
			// (via --mount below) — mounting a plugin's files does not add it to
			// active_plugins, so it has to be activated explicitly or every one of its
			// own admin pages 403s and none of its hooks ever run.
			{
				step: 'activatePlugin',
				pluginPath: 'accessibility-checker/accessibility-checker.php',
			},
		],
	};
}

/**
 * Is something already serving the base URL?
 *
 * @param {string} url Base URL.
 * @return {Promise<boolean>} Whether it answered.
 */
async function isUp( url ) {
	try {
		const res = await fetch( url, { redirect: 'manual' } );
		return res.status > 0;
	} catch ( error ) {
		return false;
	}
}

/**
 * The test-only routes this checkout's e2e-helpers.php registers, read from the file
 * itself so the list cannot drift from it.
 *
 * @return {string[]} Route paths as the REST index lists them, e.g. `/edac-e2e/v1/environment`.
 */
function expectedE2eRoutes() {
	const source = fs.readFileSync( path.join( __dirname, 'e2e-helpers.php' ), 'utf8' );
	const pattern = /register_rest_route\(\s*'([^']+)',\s*'([^']+)'/g;
	return Array.from( source.matchAll( pattern ), ( [ , namespace, route ] ) => `/${ namespace }${ route }` );
}

/**
 * Does the running instance register every test-only REST route this checkout expects?
 *
 * The blueprint's `writeFile` step only runs when this process boots the instance,
 * so an instance started by an earlier run (or a different branch) has no
 * `edac-e2e/v1` routes, or an older set, and a spec using a missing one would fail
 * mid-test instead. There is no way to install the mu-plugin into an instance that is
 * already up, so the only answer is to say so and stop.
 *
 * @param {string} url Base URL.
 * @return {Promise<boolean>} Whether every route is registered.
 */
async function hasE2eRoutes( url ) {
	try {
		// Without this cookie, an instance started with --login answers a cookieless
		// request with an auto-login redirect instead of the REST index, and a reused
		// instance would always look like it is missing the e2e routes.
		const res = await fetch( `${ url }/wp-json/`, {
			headers: { Cookie: `${ AUTO_LOGIN_OPT_OUT_COOKIE }=1` },
		} );
		const index = await res.json();
		const routes = index.routes || {};
		return Array.isArray( index.namespaces ) &&
			index.namespaces.includes( E2E_REST_NAMESPACE ) &&
			expectedE2eRoutes().every( ( route ) => route in routes );
	} catch ( error ) {
		return false;
	}
}

/**
 * Wait for a line matching the pattern on a child process's output.
 *
 * The child's own output is echoed to this process's stderr as it arrives (not
 * just buffered for a failure message) so a slow boot can be watched live, and
 * the last portion of it is attached to a timeout/early-exit error — without
 * this, either failure mode was previously just "Timed out waiting for
 * /Ready!.../" or "exited early with code 1" with no way to tell why (e.g. npx
 * failing to resolve the CLI package, or a WASM/JSPI incompatibility on a very
 * new Node version).
 *
 * @param {Object} child   Child process.
 * @param {RegExp} pattern Pattern to wait for.
 * @param {number} timeout Milliseconds to wait.
 * @return {Promise<void>} Resolves when matched.
 */
function waitForLog( child, pattern, timeout ) {
	return new Promise( ( resolve, reject ) => {
		let recent = '';
		const remember = ( chunk ) => {
			recent = ( recent + String( chunk ) ).slice( -4000 );
		};

		const timer = setTimeout( () => {
			reject( new Error( `Timed out waiting for ${ pattern }. Last output:\n${ recent }` ) );
		}, timeout );
		const scan = ( chunk ) => {
			const text = String( chunk );
			process.stderr.write( `[playground] ${ text }` );
			remember( text );
			if ( pattern.test( text ) ) {
				clearTimeout( timer );
				resolve();
			}
		};
		child.stdout.on( 'data', scan );
		child.stderr.on( 'data', scan );
		child.on( 'exit', ( code ) => {
			clearTimeout( timer );
			reject( new Error( `Playground exited early with code ${ code }. Last output:\n${ recent }` ) );
		} );
	} );
}

module.exports = async () => {
	fs.mkdirSync( AUTH_DIR, { recursive: true } );

	// Only the instance this run boots itself is throwaway: global-teardown.js stops
	// that one and leaves a pre-existing one running, so the marker says which specs
	// may be destructive. Written/removed per run — the pid file can outlive an
	// interrupted run, so it cannot be used for this.
	fs.rmSync( DISPOSABLE_MARKER, { force: true } );

	if ( ! ( await isUp( BASE_URL ) ) ) {
		const dir = fs.mkdtempSync( path.join( os.tmpdir(), 'edac-playground-' ) );
		const blueprintPath = path.join( dir, 'blueprint.json' );
		fs.writeFileSync( blueprintPath, JSON.stringify( blueprint(), null, 2 ) );

		const child = spawn(
			'npx',
			[
				'--yes',
				`@wp-playground/cli@${ PLAYGROUND_VERSION }`,
				'server',
				`--blueprint=${ blueprintPath }`,
				`--port=${ PORT }`,
				'--login',
				`--workers=${ PLAYGROUND_WORKERS }`,
				// mount-before-install (not the post-install --mount): the blueprint's
				// activatePlugin step below needs the plugin's files on disk already, and
				// --mount only attaches after the site + blueprint steps have run.
				`--mount-before-install=${ REPO_ROOT }:/wordpress/wp-content/plugins/accessibility-checker`,
			],
			{ stdio: [ 'ignore', 'pipe', 'pipe' ], detached: true }
		);
		fs.writeFileSync( PID_FILE, String( child.pid ) );
		await waitForLog( child, /Ready! WordPress is running/, BOOT_TIMEOUT );
		fs.writeFileSync( DISPOSABLE_MARKER, '' );
	} else if ( ! ( await hasE2eRoutes( BASE_URL ) ) ) {
		throw new Error(
			`The Playground instance on ${ BASE_URL } is missing ${ E2E_REST_NAMESPACE } REST routes — ` +
				`it was booted with an older tests/e2e/e2e-helpers.php (or none), and the blueprint ` +
				`that installs it only runs for an instance this process starts. Stop it and run again.`
		);
	}

	const browser = await chromium.launch( { channel: 'chrome' } );
	const page = await browser.newPage();
	// Opt out of Playground's --login auto-login before reaching the form. Otherwise the
	// browser arrives already signed in, wp-login.php's wp_attempt_focus() script clears
	// the password field 200ms after load, and a fill that lands inside that window is
	// wiped: the form then refuses to submit ("Please fill out this field") and the wait
	// below times out. Intermittent, because it depends on when the fill happens.
	await page.context().addCookies( [ {
		name: AUTO_LOGIN_OPT_OUT_COOKIE,
		value: '1',
		url: BASE_URL,
	} ] );
	await page.goto( `${ BASE_URL }/wp-login.php`, { waitUntil: 'domcontentloaded' } );
	await page.fill( '#user_login', process.env.E2E_ADMIN_USER || 'admin' );
	await page.fill( '#user_pass', process.env.E2E_ADMIN_PASS || 'password' );
	await Promise.all( [
		// Not 'load': the dashboard pulls fonts and avatars from third parties, and one
		// slow response from those leaves the load event pending long after the login has
		// landed. The session cookie is all this needs.
		page.waitForURL( /wp-admin/, { timeout: 120_000, waitUntil: 'domcontentloaded' } ),
		page.click( '#wp-submit' ),
	] );
	await page.context().storageState( { path: path.join( AUTH_DIR, 'admin.json' ) } );
	await browser.close();
};
