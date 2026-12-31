<?php
/**
 * Plugin Name: E2E helpers
 * Description: Test-only REST routes for the Playwright suite. Mapped into the test site by .wp-env.json; never ships with the plugin.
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
 * Options the fixtures may read and write.
 *
 * An allowlist rather than a prefix match: `update_option()` on an arbitrary key
 * from a test route would be a remote option-write primitive. Every key here is
 * one the plugin itself reads, and every spec that writes one restores the
 * previous value in `finally` — the test site is shared between tests
 * and, while iterating, between runs.
 *
 * @return string[]
 */
function edac_e2e_option_keys() {
	return [
		'edac_post_types',
		'edac_delete_data',
		'edac_show_metabox_in_block_editor',
		'edac_simplified_summary_prompt',
		'edac_simplified_summary_position',
		'edac_add_footer_accessibility_statement',
		'edac_include_accessibility_statement_link',
		'edac_accessibility_policy_page',
		'edac_frontend_highlighter_position',
		'edacp_full_site_scan_speed',
		'edacp_enable_archive_scanning',
		'edacp_scan_all_taxonomies',
		'edacp_simplified_summary_heading',
		'edac_review_notice',
		'edac_black_friday_2026_notice_dismiss',
		'edac_gaad_presale_notice_dismiss_2026',
		'edac_gaad_sale_notice_dismiss_2026',
		'edac_license_status',
		'edac_license_error',
		'edac_site_id',
		'edac_fallback_active',
		'edacp_license_key',
		'edacp_license_status',
		'edac_capability_role_map',
		'edacp_fullscan_completed_at',
		'edac_connector_token',
		// Fixes. Written by the Fixes tab; the front-end bundle reads them.
		'edac_fix_add_skip_link',
		'edac_fix_add_skip_link_target_id',
		'edac_fix_add_lang_and_dir',
		'edac_fix_force_link_underline',
		'edac_fix_remove_tabindex',
		'edac_fix_focus_outline',
		'edac_fix_new_window_warning',
		'edac_fix_prevent_links_opening_new_windows',
		'edac_fix_meta_viewport_scalable',
		'edac_fix_remove_title_if_preferred_accessible_name',
		'edac_fix_empty_search',
		'edac_fix_comment_label',
		'edac_fix_search_label',
	];
}

/**
 * User meta the fixtures may read and write.
 *
 * @return string[]
 */
function edac_e2e_user_meta_keys() {
	return [
		'edac_welcome_cta_dismissed',
		'edac_dashboard_cta_dismissed',
		'edac_admin_toolbar_display',
		'edac_email_optin_seen_modal',
		'edac_email_optin',
	];
}

/**
 * Post meta the fixtures may read and write.
 *
 * @return string[]
 */
function edac_e2e_post_meta_keys() {
	return [
		'_edac_summary',
		'_edac_simplified_summary',
		'_edac_post_checked_js',
		'_edac_issue_density',
		'_edac_density_data',
	];
}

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

/**
 * The accessibility_checker table name, or '' when it cannot be resolved.
 *
 * Wrapping this keeps the direct queries in this file from running against a
 * half-installed plugin, where the table does not exist yet.
 *
 * @return string
 */
function edac_e2e_issues_table() {
	global $wpdb;

	if ( function_exists( 'edac_get_valid_table_name' ) ) {
		return (string) edac_get_valid_table_name( $wpdb->prefix . 'accessibility_checker' );
	}

	return '';
}

/*
 * A stand-in third-party admin notice.
 *
 * The plugin removes every other notice on its own screens
 * (`remove_all_actions( 'admin_notices' )`), which is only observable if something
 * else has registered one. Gated behind a query argument so it never appears in a
 * normal admin page load.
 */
add_action(
	'admin_notices',
	function () {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only display toggle for the test suite.
		if ( isset( $_GET['edac_e2e_notice'] ) && '1' === $_GET['edac_e2e_notice'] ) {
			echo '<div class="notice notice-info edac-e2e-notice"><p>E2E third-party notice.</p></div>';
		}
	}
);

add_action(
	'rest_api_init',
	function () {
		$admin_only = function () {
			return current_user_can( 'manage_options' );
		};

		/*
		 * Read a batch of options and user meta in one request.
		 *
		 * `metadata_exists()` is returned alongside the value so a caller can tell
		 * "never set" from "set to false" — `get_option( $key, null )` alone cannot,
		 * because both an absent option and a stored `false` come back falsy.
		 */
		register_rest_route(
			'edac-e2e/v1',
			'/state',
			[
				'methods'             => 'GET',
				'permission_callback' => $admin_only,
				'args'                => [
					'options' => [
						'required' => false,
						'type'     => 'array',
					],
					'meta'    => [
						'required' => false,
						'type'     => 'array',
					],
					'post_id' => [
						'required' => false,
						'type'     => 'integer',
					],
				],
				'callback'            => function ( \WP_REST_Request $request ) {
					$user_id = get_current_user_id();
					$options = [];
					$meta    = [];
					$allowed = edac_e2e_option_keys();

					foreach ( (array) $request->get_param( 'options' ) as $key ) {
						if ( ! in_array( $key, $allowed, true ) ) {
							continue;
						}
						$options[ $key ] = [
							'value' => get_option( $key, null ),
							'isSet' => null !== get_option( $key, null ),
						];
					}

					foreach ( (array) $request->get_param( 'meta' ) as $key ) {
						if ( ! in_array( $key, edac_e2e_user_meta_keys(), true ) ) {
							continue;
						}
						$meta[ $key ] = [
							'value' => metadata_exists( 'user', $user_id, $key ) ? get_user_meta( $user_id, $key, true ) : null,
							'isSet' => metadata_exists( 'user', $user_id, $key ),
						];
					}

					return [
						'success' => true,
						'options' => $options,
						'meta'    => $meta,
					];
				},
			]
		);

		/*
		 * Write or delete one option.
		 *
		 * A `null` value deletes, which is what a restore needs when the option did
		 * not exist before the test: writing a default would leave the site in a
		 * state no fresh install ever has.
		 */
		register_rest_route(
			'edac-e2e/v1',
			'/set-option',
			[
				'methods'             => 'POST',
				'permission_callback' => $admin_only,
				'args'                => [
					'key'   => [
						'required' => true,
						'type'     => 'string',
					],
					'value' => [ 'required' => false ],
				],
				'callback'            => function ( \WP_REST_Request $request ) {
					$key = (string) $request->get_param( 'key' );

					if ( ! in_array( $key, edac_e2e_option_keys(), true ) ) {
						return new \WP_REST_Response(
							[
								'success' => false,
								'message' => 'Option not allowed.',
							],
							403
						);
					}

					$value = $request->get_param( 'value' );

					if ( null === $value ) {
						delete_option( $key );
					} else {
						update_option( $key, $value );
					}

					return [
						'success' => true,
						'value'   => get_option( $key, null ),
					];
				},
			]
		);

		/*
		 * Write or delete one user meta value for the current user.
		 */
		register_rest_route(
			'edac-e2e/v1',
			'/set-meta',
			[
				'methods'             => 'POST',
				'permission_callback' => $admin_only,
				'args'                => [
					'key'   => [
						'required' => true,
						'type'     => 'string',
					],
					'value' => [ 'required' => false ],
				],
				'callback'            => function ( \WP_REST_Request $request ) {
					$key = (string) $request->get_param( 'key' );

					if ( ! in_array( $key, edac_e2e_user_meta_keys(), true ) ) {
						return new \WP_REST_Response(
							[
								'success' => false,
								'message' => 'Meta not allowed.',
							],
							403
						);
					}

					$user_id = get_current_user_id();
					$value   = $request->get_param( 'value' );

					if ( null === $value ) {
						delete_user_meta( $user_id, $key );
					} else {
						update_user_meta( $user_id, $key, wp_slash( $value ) );
					}

					return [ 'success' => true ];
				},
			]
		);

		/*
		 * Every saved issue row for a post, newest first.
		 *
		 * The highlighter and the details panel both read these rows, so a spec can
		 * assert on storage without opening either UI.
		 */
		register_rest_route(
			'edac-e2e/v1',
			'/issues',
			[
				'methods'             => 'GET',
				'permission_callback' => $admin_only,
				'args'                => [
					'post_id' => [
						'required' => true,
						'type'     => 'integer',
					],
				],
				'callback'            => function ( \WP_REST_Request $request ) {
					global $wpdb;

					$table = edac_e2e_issues_table();
					$id    = (int) $request->get_param( 'post_id' );

					if ( '' === $table ) {
						return new \WP_REST_Response(
							[
								'success' => false,
								'message' => 'Issues table not found.',
							],
							500
						);
					}

					// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- Test route, table name resolved above.
					$rows = $wpdb->get_results( $wpdb->prepare( "SELECT * FROM {$table} WHERE postid = %d ORDER BY id ASC", $id ), ARRAY_A );

					if ( $wpdb->last_error ) {
						return new \WP_REST_Response(
							[
								'success' => false,
								'message' => 'Could not read issues.',
							],
							500
						);
					}

					return [
						'success' => true,
						'issues'  => $rows ? $rows : [],
					];
				},
			]
		);

		/*
		 * Every saved issue row for a post, addressed by the post id in the path.
		 *
		 * The dismissal specs read this form; `/issues` above takes `post_id` as
		 * a query parameter instead.
		 */
		register_rest_route(
			'edac-e2e/v1',
			'/issues/(?P<id>\d+)',
			[
				'methods'             => 'GET',
				'permission_callback' => $admin_only,
				'callback'            => function ( $request ) {
					global $wpdb;
					// phpcs:ignore WordPress.DB.DirectDatabaseQuery -- Test-only read of the plugin's table.
					return $wpdb->get_results( $wpdb->prepare( 'SELECT * FROM %i WHERE postid = %d ORDER BY id', $wpdb->prefix . 'accessibility_checker', $request['id'] ), ARRAY_A );
				},
			]
		);

		/*
		 * Delete a post's saved scan data and scan meta.
		 *
		 * Only the keys the plugin itself writes are touched, so a fixture post
		 * keeps its content and status. Used in `afterAll`, and before a spec that
		 * needs a post to look unscanned.
		 */
		register_rest_route(
			'edac-e2e/v1',
			'/reset-post',
			[
				'methods'             => 'POST',
				'permission_callback' => $admin_only,
				'args'                => [
					'post_id' => [
						'required' => true,
						'type'     => 'integer',
					],
				],
				'callback'            => function ( \WP_REST_Request $request ) {
					global $wpdb;

					$table = edac_e2e_issues_table();
					$id    = (int) $request->get_param( 'post_id' );

					if ( '' === $table ) {
						return new \WP_REST_Response(
							[
								'success' => false,
								'message' => 'Issues table not found.',
							],
							500
						);
					}

					// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- Test route, table name resolved above.
					$deleted = $wpdb->query( $wpdb->prepare( "DELETE FROM {$table} WHERE postid = %d", $id ) );

					if ( false === $deleted ) {
						return new \WP_REST_Response(
							[
								'success' => false,
								'message' => 'Could not delete issue rows.',
							],
							500
						);
					}

					foreach ( [ '_edac_summary', '_edac_post_checked_js', '_edac_issue_density', '_edac_density_data' ] as $meta_key ) {
						delete_post_meta( $id, $meta_key );
					}

					return [
						'success' => true,
						'deleted' => (int) $deleted,
					];
				},
			]
		);

		/*
		 * Read a batch of plugin post meta values for one post.
		 */
		register_rest_route(
			'edac-e2e/v1',
			'/post-meta',
			[
				'methods'             => 'GET',
				'permission_callback' => $admin_only,
				'args'                => [
					'post_id' => [
						'required' => true,
						'type'     => 'integer',
					],
					'keys'    => [
						'required' => true,
						'type'     => 'array',
					],
				],
				'callback'            => function ( \WP_REST_Request $request ) {
					$post_id = (int) $request->get_param( 'post_id' );
					$values  = [];

					foreach ( (array) $request->get_param( 'keys' ) as $key ) {
						if ( ! in_array( $key, edac_e2e_post_meta_keys(), true ) ) {
							continue;
						}
						$values[ $key ] = [
							'value' => get_post_meta( $post_id, $key, true ),
							'isSet' => metadata_exists( 'post', $post_id, $key ),
						];
					}

					return [
						'success' => true,
						'meta'    => $values,
					];
				},
			]
		);

		/*
		 * Write or delete one allowed post meta value.
		 */
		register_rest_route(
			'edac-e2e/v1',
			'/set-post-meta',
			[
				'methods'             => 'POST',
				'permission_callback' => $admin_only,
				'args'                => [
					'post_id' => [
						'required' => true,
						'type'     => 'integer',
					],
					'key'     => [
						'required' => true,
						'type'     => 'string',
					],
					'value'   => [ 'required' => false ],
				],
				'callback'            => function ( \WP_REST_Request $request ) {
					$post_id = (int) $request->get_param( 'post_id' );
					$key     = (string) $request->get_param( 'key' );

					if ( ! in_array( $key, edac_e2e_post_meta_keys(), true ) ) {
						return new \WP_REST_Response(
							[
								'success' => false,
								'message' => 'Meta not allowed.',
							],
							403
						);
					}

					$value = $request->get_param( 'value' );

					if ( null === $value ) {
						delete_post_meta( $post_id, $key );
					} else {
						update_post_meta( $post_id, $key, wp_slash( $value ) );
					}

					return [ 'success' => true ];
				},
			]
		);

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
				// cannot do. the SQLite integration defines DB_ENGINE as 'sqlite';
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
				'permission_callback' => $admin_only,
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
				'permission_callback' => $admin_only,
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
