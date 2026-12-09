<?php
/**
 * Plugin Name: E2E helpers
 * Description: Test-only REST routes for the Playwright suite. Installed into the Playground instance by global-setup.js; never ships with the plugin.
 *
 * @package accessibility-checker
 */

/**
 * The user meta the opt-in modal reads.
 *
 * `edac_email_optin_seen_modal` records that the admin has closed the modal, and
 * `edac_email_optin` records their subscription choice. Both are written as `true`
 * (see `EDAC\Admin\Email_Opt_In`), which is why the state below is booleans.
 */
const EDAC_E2E_OPT_IN_META = [
	'edac_email_optin_seen_modal',
	'edac_email_optin',
];

/**
 * The current state of the opt-in user meta.
 *
 * `true` for a key that is set (to anything) and `false` for one that is not: an
 * absent `edac_email_optin_seen_modal` is what makes the modal show, so "not set"
 * has to survive the round trip for a restore to be exact.
 *
 * @return array<string, bool> Keyed by meta key.
 */
function edac_e2e_opt_in_state() {
	$user_id = get_current_user_id();
	$state   = [];

	foreach ( EDAC_E2E_OPT_IN_META as $key ) {
		$state[ $key ] = metadata_exists( 'user', $user_id, $key );
	}

	return $state;
}

/**
 * Option that turns on the fixture post type below.
 */
const EDAC_E2E_FIXTURE_POST_TYPE_OPTION = 'edac_e2e_fixture_post_type';

/**
 * A public custom post type, registered only while a spec has asked for it.
 *
 * A clean install has no custom post types, so without this the settings page has
 * nothing to show that the free plugin locks.
 */
add_action(
	'init',
	function () {
		if ( ! get_option( EDAC_E2E_FIXTURE_POST_TYPE_OPTION ) ) {
			return;
		}

		register_post_type(
			'edac_e2e_book',
			[
				'label'        => 'E2E Books',
				'public'       => true,
				'show_in_rest' => true,
			]
		);
	}
);

add_action(
	'rest_api_init',
	function () {
		register_rest_route(
			'edac-e2e/v1',
			'/fixture-post-type',
			[
				'methods'             => 'POST',
				'permission_callback' => function () {
					return current_user_can( 'manage_options' );
				},
				'args'                => [
					'registered' => [
						'required' => true,
						'type'     => 'boolean',
					],
				],
				// Takes effect from the next request, which is when `init` runs again.
				'callback'            => function ( \WP_REST_Request $request ) {
					if ( $request->get_param( 'registered' ) ) {
						update_option( EDAC_E2E_FIXTURE_POST_TYPE_OPTION, 1, false );
					} else {
						delete_option( EDAC_E2E_FIXTURE_POST_TYPE_OPTION );
					}

					return [ 'success' => true ];
				},
			]
		);

		register_rest_route(
			'edac-e2e/v1',
			'/environment',
			[
				'methods'             => 'GET',
				'permission_callback' => function () {
					return current_user_can( 'manage_options' );
				},
				// Which database the site runs on, so specs can skip what a test database
				// cannot do. Playground's SQLite integration defines DB_ENGINE as 'sqlite';
				// a regular install (wp-env included) leaves it undefined and uses MySQL.
				'callback'            => function () {
					return [
						'db_engine' => defined( 'DB_ENGINE' ) ? (string) DB_ENGINE : 'mysql',
					];
				},
			]
		);

		register_rest_route(
			'edac-e2e/v1',
			'/reset-opt-in',
			[
				'methods'             => 'POST',
				'permission_callback' => function () {
					return current_user_can( 'manage_options' );
				},
				'callback'            => function () {
					$user_id  = get_current_user_id();
					$previous = edac_e2e_opt_in_state();

					foreach ( EDAC_E2E_OPT_IN_META as $key ) {
						delete_user_meta( $user_id, $key );
					}

					// Hand the previous state back so the caller can put it back.
					return [
						'success'  => true,
						'previous' => $previous,
					];
				},
			]
		);

		register_rest_route(
			'edac-e2e/v1',
			'/restore-opt-in',
			[
				'methods'             => 'POST',
				'permission_callback' => function () {
					return current_user_can( 'manage_options' );
				},
				'args'                => [
					'previous' => [
						'required'          => true,
						'type'              => 'object',
						'validate_callback' => function ( $value ) {
							// Only the two known keys, so a caller cannot write arbitrary meta.
							return is_array( $value ) && ! array_diff( array_keys( $value ), EDAC_E2E_OPT_IN_META );
						},
					],
				],
				'callback'            => function ( \WP_REST_Request $request ) {
					$user_id  = get_current_user_id();
					$previous = (array) $request->get_param( 'previous' );

					foreach ( EDAC_E2E_OPT_IN_META as $key ) {
						if ( empty( $previous[ $key ] ) ) {
							delete_user_meta( $user_id, $key );
							continue;
						}

						update_user_meta( $user_id, $key, true );
					}

					return [ 'success' => true ];
				},
			]
		);
	}
);
