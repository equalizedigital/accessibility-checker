/**
 * Shared helpers for the wp-admin specs.
 *
 * The settings screen is the one place where a test changes state the *plugin*
 * owns rather than state the test seeded, so every helper here works in pairs:
 * snapshot before, restore after. `withSettings()` is the only sanctioned way to
 * touch an option through the form.
 */

/* global module */
const { expect } = require( '@playwright/test' );
const { readState, restoreOptionSnapshot, SETTINGS_PATH } = require( './e2e-fixtures' );
const { expectNoPhpErrors } = require( './helpers' );

/**
 * Every option the General settings form submits.
 *
 * options.php writes every registered field on a form save, including unchecked
 * boxes and disabled controls (which post nothing), so a snapshot of only the
 * keys a test changes misses options the save also rewrites.
 */
const GENERAL_FORM_OPTIONS = [
	'edac_post_types',
	'edacp_full_site_scan_speed',
	'edacp_enable_archive_scanning',
	'edacp_scan_all_taxonomies',
	'edac_delete_data',
	'edac_show_metabox_in_block_editor',
	'edac_simplified_summary_prompt',
	'edac_simplified_summary_position',
	'edacp_simplified_summary_heading',
	'edac_add_footer_accessibility_statement',
	'edac_include_accessibility_statement_link',
	'edac_accessibility_policy_page',
	'edac_frontend_highlighter_position',
];

/**
 * Open the settings screen on a tab and wait for the form to be there.
 *
 * @param {Object} page  Playwright page.
 * @param {string} [tab] Tab slug.
 * @return {Promise<Object>} The response.
 */
async function gotoSettings( page, tab ) {
	const url = tab ? `${ SETTINGS_PATH }&tab=${ tab }` : SETTINGS_PATH;
	const response = await page.goto( url, { waitUntil: 'load' } );
	await expect( page.locator( 'h1' ).first() ).toContainText( 'Accessibility Checker Settings' );
	return response;
}

/**
 * Submit the settings form and wait for WordPress to redirect back.
 *
 * Waiting on the URL rather than on the notice: the notice is rendered by the
 * redirect target, so `settings-updated=true` is the signal that the write has
 * completed and the next assertion is not racing the request.
 *
 * @param {Object} page Playwright page.
 */
async function submitSettings( page ) {
	await Promise.all( [
		page.waitForURL( /settings-updated=true/, { timeout: 120_000 } ),
		page.locator( '#submit' ).click(),
	] );
	await page.waitForLoadState( 'domcontentloaded' );
}

/**
 * Snapshot the options a spec is about to change.
 *
 * @param {Object}   page Playwright page.
 * @param {string[]} keys Option names.
 * @return {Promise<Object>} Snapshot.
 */
async function snapshotOptions( page, keys ) {
	return readState( page, { options: keys } );
}

/**
 * Put a snapshot back exactly, deleting options that were absent.
 *
 * @param {Object} page     Playwright page.
 * @param {Object} snapshot Snapshot from `snapshotOptions()`.
 */
async function restoreOptions( page, snapshot ) {
	await restoreOptionSnapshot( page, snapshot );
}

/**
 * Run a callback with a settings snapshot restored afterwards.
 *
 * @param {Object}   page     Playwright page.
 * @param {string[]} keys     Options the callback may change.
 * @param {Function} callback Async callback.
 * @return {Promise<*>} Callback result.
 */
async function withSettings( page, keys, callback ) {
	const snapshot = await snapshotOptions( page, Array.from( new Set( [ ...keys, ...GENERAL_FORM_OPTIONS ] ) ) );
	try {
		return await callback( snapshot );
	} finally {
		await restoreOptions( page, snapshot );
	}
}

/**
 * Read one option through the test-only REST route.
 *
 * @param {Object} page Playwright page.
 * @param {string} key  Option name.
 * @return {Promise<*>} Value.
 */
async function optionValue( page, key ) {
	const state = await readState( page, { options: [ key ] } );
	return state.options[ key ]?.value;
}

/**
 * Read one user meta value through the test-only REST route.
 *
 * @param {Object} page Playwright page.
 * @param {string} key  Meta key.
 * @return {Promise<*>} Value.
 */
async function metaValue( page, key ) {
	const state = await readState( page, { meta: [ key ] } );
	return state.meta[ key ]?.value;
}

/**
 * The settings page's success notice.
 *
 * WordPress renders `settings_errors()` as `#setting-error-settings_updated`;
 * the plugin rewrites its message to name the page.
 *
 * @param {Object} page Playwright page.
 * @return {Object} Locator.
 */
function successNotice( page ) {
	return page.locator( '#setting-error-settings_updated' );
}

/**
 * Assert the current admin document carries no PHP diagnostics.
 *
 * @param {Object} page Playwright page.
 */
async function expectCleanAdminPage( page ) {
	expectNoPhpErrors( await page.content() );
}

/**
 * Whether the Pro plugin is present on this bed.
 *
 * Screens that render a Pro upsell only do so when Pro is absent or invalid, so
 * specs that assert the upsell have to skip on a Pro bed rather than fail.
 *
 * @param {Object} page Playwright page.
 * @return {Promise<boolean>} True when the Pro plugin row exists.
 */
async function isProInstalled( page ) {
	await page.goto( '/wp-admin/plugins.php', { waitUntil: 'load' } );
	return (
		( await page
			.locator( 'tr[data-plugin="accessibility-checker-pro/accessibility-checker-pro.php"]' )
			.count() ) > 0
	);
}

module.exports = {
	GENERAL_FORM_OPTIONS,
	gotoSettings,
	submitSettings,
	snapshotOptions,
	restoreOptions,
	withSettings,
	optionValue,
	metaValue,
	successNotice,
	expectCleanAdminPage,
	isProInstalled,
};
