/* global process, module, __dirname */
/**
 * Starts the wp-env "tests" site and saves a logged-in storage state.
 *
 * wp-env (Docker) is configured by `.wp-env.json` at the repo root: this working copy and
 * Elementor are installed and active, and `e2e-helpers.php` is mapped in as a mu-plugin.
 * A site already answering on the base URL is reused, and it is left running afterwards.
 */
const { execFileSync } = require( 'child_process' );
const fs = require( 'fs' );
const path = require( 'path' );
const { chromium } = require( '@playwright/test' );
const { DISPOSABLE_MARKER, BASE_URL, E2E_PORT } = require( './helpers' );

const REPO_ROOT = path.resolve( __dirname, '..', '..' );
const AUTH_DIR = path.resolve( __dirname, '.auth' );
// REST namespace registered by e2e-helpers.php, mapped in as a mu-plugin by .wp-env.json.
const E2E_REST_NAMESPACE = 'edac-e2e/v1';
// Pinned so the npx install is cacheable in CI; bump deliberately.
const WP_ENV_VERSION = process.env.E2E_WP_ENV_VERSION || '10.39.0';
const BOOT_TIMEOUT = Number( process.env.E2E_BOOT_TIMEOUT || 600_000 );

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
 * A site that is not this checkout's wp-env site has no `edac-e2e/v1` routes, or has an
 * older set, and a spec using a missing one would fail mid-test, so setup stops with a
 * message instead.
 *
 * @param {string} url Base URL.
 * @return {Promise<boolean>} Whether every route is registered.
 */
async function hasE2eRoutes( url ) {
	try {
		const res = await fetch( `${ url }/wp-json/` );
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
 * Run a wp-env command, echoing its output so a slow first start can be watched.
 *
 * @param {...string} args Command and arguments.
 */
function wpEnv( ...args ) {
	execFileSync( 'npx', [ '--yes', `@wordpress/env@${ WP_ENV_VERSION }`, ...args ], {
		cwd: REPO_ROOT,
		stdio: 'inherit',
		timeout: BOOT_TIMEOUT,
		env: { ...process.env, WP_ENV_TESTS_PORT: String( E2E_PORT ) },
	} );
}

/**
 * Run a wp-env command, retrying while the database is still coming up after a start.
 *
 * @param {...string} args Command and arguments.
 */
async function wpEnvWhenReady( ...args ) {
	for ( let attempt = 1; ; attempt++ ) {
		try {
			wpEnv( ...args );
			return;
		} catch ( error ) {
			if ( attempt >= 10 ) {
				throw error;
			}
			await new Promise( ( resolve ) => setTimeout( resolve, 5_000 ) );
		}
	}
}

module.exports = async () => {
	fs.mkdirSync( AUTH_DIR, { recursive: true } );

	// Marks a site this run started, which is what lets specs be destructive.
	fs.rmSync( DISPOSABLE_MARKER, { force: true } );

	if ( ! ( await isUp( BASE_URL ) ) ) {
		wpEnv( 'start' );
		// The specs call /wp-json, which needs pretty permalinks.
		await wpEnvWhenReady( 'run', 'tests-cli', 'wp', 'rewrite', 'structure', '/%postname%/', '--hard' );
		await wpEnvWhenReady( 'run', 'tests-cli', 'wp', 'plugin', 'activate', 'accessibility-checker' );
		if ( ! ( await hasE2eRoutes( BASE_URL ) ) ) {
			throw new Error( `The site on ${ BASE_URL } is missing ${ E2E_REST_NAMESPACE } REST routes. Is the e2e-helpers.php mu-plugin mapping present in .wp-env.json?` );
		}
		fs.writeFileSync( DISPOSABLE_MARKER, '' );
	} else if ( ! ( await hasE2eRoutes( BASE_URL ) ) ) {
		throw new Error( `The site on ${ BASE_URL } is missing ${ E2E_REST_NAMESPACE } REST routes. Is it this checkout's wp-env site, started from this checkout?` );
	}

	const browser = await chromium.launch( { channel: 'chrome' } );
	const page = await browser.newPage();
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
