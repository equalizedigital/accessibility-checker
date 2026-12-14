/* global process, module, __dirname */
/**
 * Draft Playwright config for end-to-end checks against a wp-env (Docker) site.
 *
 * Timeouts are generous and tunable through the environment, so a slow machine or a
 * cold Docker start does not turn into false failures.
 */
const path = require( 'path' );
const { defineConfig, devices } = require( '@playwright/test' );
const { BASE_URL } = require( './helpers' );

const SLOW = Number( process.env.E2E_SLOW || 1 );
const scale = ( ms ) => Math.round( ms * SLOW );

module.exports = defineConfig( {
	testDir: __dirname,
	globalSetup: require.resolve( './global-setup.js' ),
	// One worker: the specs share one WordPress site and some change its options.
	workers: 1,
	fullyParallel: false,
	// No retries: a retry re-pays the boot cost and hides real flakiness.
	retries: 0,
	timeout: scale( 300_000 ),
	expect: { timeout: scale( 30_000 ) },
	reporter: process.env.CI ? [ [ 'github' ] ] : [ [ 'list' ] ],
	use: {
		baseURL: BASE_URL,
		storageState: path.resolve( __dirname, '.auth', 'admin.json' ),
		trace: 'retain-on-failure',
		screenshot: 'only-on-failure',
		navigationTimeout: scale( 120_000 ),
		actionTimeout: scale( 60_000 ),
	},
	projects: [
		{ name: 'chromium', use: { ...devices[ 'Desktop Chrome' ], channel: 'chrome' } },
	],
} );
