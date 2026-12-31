<?php
/**
 * MyDot Connector Class
 *
 * Provides connection and product information for MyDot license management integration.
 *
 * @package Accessibility_Checker
 * @since 1.40.0
 */

namespace EqualizeDigital\AccessibilityChecker\MyDot;

use EqualizeDigital\AccessibilityChecker\Admin\AdminPage\ConnectedServicesPage;
use EqualizeDigital\AccessibilityChecker\SystemInfo\SystemInfo;

/**
 * Class Connector
 *
 * Handles MyDot product and license integration constants and utilities.
 *
 * @since 1.40.0
 */
class Connector {

	/**
	 * The product name used in MyDot licensing system.
	 *
	 * @since 1.40.0
	 *
	 * @var string
	 */
	const PRODUCT_NAME = 'Accessibility Checker Free';

	/**
	 * The default MyDot API endpoint for license validation.
	 *
	 * @since 1.40.0
	 *
	 * @var string
	 */
	const API_ENDPOINT = 'https://my.equalizedigital.com';

	/**
	 * The product ID used in MyDot licensing system.
	 *
	 * @since 1.40.0
	 *
	 * @var int
	 */
	const PRODUCT_ID = 1666;

	/**
	 * TTL for transient-based admin notices (seconds).
	 */
	private const NOTICE_TRANSIENT_TTL = 60;

	/**
	 * License metadata option: stores inferred license state from EDD responses.
	 *
	 * This is not raw response data; it's processed/inferred state that combines:
	 * - License type inference (free vs pro) based on product_id, item_name, or source context
	 * - License level inference (single-site, multi-site, unlimited, lifetime) from license_limit
	 * - Plan inference (professional, small-business, agency, ...) from the EDD item_id and price_id
	 * - Formatted/sanitized response fields (expires, site_count, activations_left, etc.)
	 *
	 * Single option (not scattered across multiple wp_options for better atomicity).
	 *
	 * @var string
	 */
	private const LICENSE_METADATA_OPTION = 'edac_license_metadata';

	/**
	 * Option holding the last paid plan seen, kept when the metadata option is cleared.
	 *
	 * @var string
	 */
	private const LAST_LICENSE_PLAN_OPTION = 'edac_license_last_plan';

	/**
	 * License status constants.
	 */
	private const LICENSE_STATUS_VALID   = 'valid';
	private const LICENSE_STATUS_EXPIRED = 'expired';
	private const LICENSE_STATUS_UNKNOWN = 'unknown';

	/**
	 * Option set when email reports were turned off only because the Pro license was deactivated.
	 *
	 * It lets the next Pro license activation turn reports back on, without needing an admin to
	 * reconnect by hand. A manual disconnect never sets it.
	 */
	private const RESUME_REPORTS_OPTION = 'edac_reports_resume_on_license';

	/**
	 * License type constants.
	 */
	private const LICENSE_TYPE_FREE    = 'free';
	private const LICENSE_TYPE_PRO     = 'pro';
	private const LICENSE_TYPE_UNKNOWN = 'unknown';

	/**
	 * License level constants.
	 */
	private const LICENSE_LEVEL_SINGLE_SITE = 'single-site';
	private const LICENSE_LEVEL_MULTI_SITE  = 'multi-site';
	private const LICENSE_LEVEL_UNLIMITED   = 'unlimited';
	private const LICENSE_LEVEL_LIFETIME    = 'lifetime';
	private const LICENSE_LEVEL_UNKNOWN     = 'unknown';

	/**
	 * License plan constants.
	 */
	private const LICENSE_PLAN_FREE           = 'free';
	private const LICENSE_PLAN_PROFESSIONAL   = 'professional';
	private const LICENSE_PLAN_SMALL_BIZ      = 'small-business';
	private const LICENSE_PLAN_SMALL_BIZ_PLUS = 'small-business-plus';
	private const LICENSE_PLAN_AGENCY         = 'agency';
	private const LICENSE_PLAN_ENTERPRISE     = 'enterprise';
	private const LICENSE_PLAN_UNKNOWN        = 'unknown';

	/**
	 * EDD download ID of the main, variable-priced Accessibility Checker product.
	 *
	 * Professional, Small Business, Agency and the lifetime and custom enterprise licenses
	 * are all price options of this one download, so its plan comes from the price_id.
	 */
	private const MAIN_PRODUCT_ID = 24;

	/**
	 * Map of price option IDs of the main product to plan slugs.
	 */
	private const LICENSE_PLAN_BY_MAIN_PRICE_ID = [
		1 => self::LICENSE_PLAN_PROFESSIONAL, // 1 site, billed yearly.
		2 => self::LICENSE_PLAN_SMALL_BIZ,    // 5 sites, billed yearly.
		3 => self::LICENSE_PLAN_AGENCY,       // 25 sites, billed yearly.
		5 => self::LICENSE_PLAN_PROFESSIONAL, // Single site lifetime.
		6 => self::LICENSE_PLAN_PROFESSIONAL, // 1 site, billed monthly.
		7 => self::LICENSE_PLAN_SMALL_BIZ,    // 5 sites, billed monthly.
		8 => self::LICENSE_PLAN_AGENCY,       // 25 sites, billed monthly.
		9 => self::LICENSE_PLAN_ENTERPRISE,   // Custom enterprise plan.
	];

	/**
	 * Map of the other EDD download IDs to plan slugs.
	 *
	 * Plans sold or upgraded to as their own download have one plan per item, so item_id is enough.
	 */
	private const LICENSE_PLAN_BY_ITEM_ID = [
		self::PRODUCT_ID => self::LICENSE_PLAN_FREE,
		11974            => self::LICENSE_PLAN_SMALL_BIZ,      // Small Business, yearly.
		11980            => self::LICENSE_PLAN_SMALL_BIZ,      // Small Business, monthly.
		19485            => self::LICENSE_PLAN_SMALL_BIZ_PLUS, // Small Business Plus (10 sites), yearly.
		19487            => self::LICENSE_PLAN_SMALL_BIZ_PLUS, // Small Business Plus (10 sites), monthly.
		11976            => self::LICENSE_PLAN_AGENCY,         // Agency, yearly.
		11981            => self::LICENSE_PLAN_AGENCY,         // Agency, monthly.
		14716            => self::LICENSE_PLAN_ENTERPRISE,     // Enterprise, priced by site count.
		19589            => self::LICENSE_PLAN_ENTERPRISE,     // Enterprise, monthly.
	];

	/**
	 * Determine whether enrollment should use the filtered product ID.
	 *
	 * We only use Pro product context when Pro is active and licensed.
	 *
	 * @return bool
	 */
	private static function should_use_filtered_product_id_for_enrollment(): bool {
		return defined( 'EDACP_VERSION' ) && 'valid' === get_option( 'edacp_license_status' );
	}

	/**
	 * Determine whether Pro should be the sole authority for license checks.
	 *
	 * Pro is authoritative whenever the Pro plugin is loaded and a non-empty
	 * license key is present. Free license checks are fully suppressed in this
	 * state so that both plugins cannot write conflicting status values to the
	 * database simultaneously. Pro's own cron handles all revalidation; Free
	 * never needs to re-run alongside it.
	 *
	 * @return bool
	 */
	private static function is_pro_license_check_active(): bool {
		if ( ! defined( 'EDACP_VERSION' ) ) {
			return false;
		}

		return '' !== trim( (string) get_option( 'edacp_license_key', '' ) );
	}

	/**
	 * Expose the free product ID via a filter so other plugins (e.g. Pro) can
	 * read it when inferring license type from API response product IDs.
	 *
	 * @return int
	 */
	public static function get_free_product_id(): int {
		return self::PRODUCT_ID;
	}

	/**
	 * Sets up the license page and handlers.
	 *
	 * @since 1.40.0
	 */
	public function init() {
		$connected_services = new ConnectedServicesPage( 'manage_options' );
		$connected_services->add_page();

		// Expose the free product ID so the Pro plugin can infer license type from API response product IDs.
		add_filter( 'edac_free_product_id', [ __CLASS__, 'get_free_product_id' ] );

		// Pro clears the metadata when a license expires, so remember the plan as it is stored.
		add_filter( 'pre_update_option_' . self::LICENSE_METADATA_OPTION, [ __CLASS__, 'remember_license_plan' ] );

		// Ensure the license options group is registered so options.php allows saves.
		add_action( 'admin_init', [ $this, 'register_license_settings' ] );

		// Admin-post handler for license activate/deactivate.
		add_action( 'admin_post_edac_license', [ $this, 'handle_license_post' ] );

		// Schedule periodic license checks.
		add_action( 'init', [ $this, 'check_license_cron' ] );
		add_action( 'edac_check_license_hook', [ $this, 'periodic_check_license' ] );

		// The admin-post handlers for register/unregister buttons.
		add_action( 'admin_post_edac_jwt_register', [ $this, 'handle_jwt_register_post' ] );
		add_action( 'admin_post_edac_jwt_unregister', [ $this, 'handle_jwt_unregister_post' ] );

		// When the pro license is deactivated, unregister the site to avoid orphaned registrations.
		add_action( 'edacp_license_deactivated', [ $this, 'handle_site_unregistration' ], 10, 3 );

		// When a Pro license is activated on an already-connected site, refresh registration
		// so enrollment context is updated for Pro.
		add_action( 'edacp_license_activated', [ $this, 'handle_pro_license_activation' ], 10, 3 );

		add_action(
			'in_admin_header',
			function () {
				// Display transient-backed admin notices after redirects.
				add_action( 'admin_notices', [ $this, 'display_admin_notices' ] );
			},
			1000
		);
	}

	/**
	 * Register license settings so the edac_license group is allowed by options.php.
	 *
	 * @since 1.40.0
	 *
	 * @return void
	 */
	public function register_license_settings() {
		register_setting(
			'edac_license',
			'edacp_license_key',
			[
				'type'              => 'string',
				'sanitize_callback' => 'sanitize_text_field',
			]
		);

		register_setting(
			'edac_license',
			'edac_license_status',
			[
				'type'              => 'string',
				'sanitize_callback' => 'sanitize_text_field',
			]
		);

		register_setting(
			'edac_license',
			'edac_license_error',
			[
				'type'              => 'string',
				'sanitize_callback' => 'sanitize_text_field',
			]
		);
	}

	/**
	 * Handle license activate/deactivate from admin-post.
	 *
	 * @since 1.40.0
	 *
	 * @return void
	 */
	public function handle_license_post() {
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( esc_html__( 'You do not have permission to manage this license.', 'accessibility-checker' ) );
		}

		check_admin_referer( 'edac_license_nonce', 'edac_license_nonce' );

		// Normalize license key from the form.
		if ( isset( $_POST['edacp_license_key'] ) ) {
			$license = sanitize_text_field( wp_unslash( $_POST['edacp_license_key'] ) );
			update_option( 'edacp_license_key', $license );
		}

		if ( isset( $_POST['edac_license_activate'] ) ) {
			$this->activate_license();
		} elseif ( isset( $_POST['edac_license_deactivate'] ) ) {
			$this->deactivate_license();
		}

		$redirect = wp_get_referer();
		if ( ! $redirect ) {
			$redirect = admin_url();
		}
		// Lets the admin script announce the result once, only after this submit.
		wp_safe_redirect( add_query_arg( 'edac_license_submitted', '1', $redirect ) );
		exit;
	}

	/**
	 * Activate the license via API and store status/error.
	 *
	 * @since 1.40.0
	 *
	 * @return void
	 */
	private function activate_license() {
		// Pro is authoritative whenever its license check flow is active.
		if ( self::is_pro_license_check_active() ) {
			update_option( 'edac_license_error', __( 'Pro license management is active. Please manage your license from Accessibility Checker Pro.', 'accessibility-checker' ) );
			return;
		}

		$license = trim( get_option( 'edacp_license_key' ) );
		if ( empty( $license ) ) {
			update_option( 'edac_license_error', 'missing' );
			return;
		}

		// A local site can never connect, so do not use up a license activation on it.
		if ( $this->refuse_local_site() ) {
			return;
		}

		$api_params = [
			'edd_action' => 'activate_license',
			'license'    => $license,
			'item_id'    => self::PRODUCT_ID,
			'url'        => home_url(),
		];

		$api_params = array_merge( $api_params, SystemInfo::get_license_request_context() );

		$response = wp_remote_post(
			self::get_api_endpoint(),
			[
				'timeout'   => 15,  // phpcs:ignore WordPressVIPMinimum.Performance.RemoteRequestTimeout.timeout_timeout -- accommodation for slow hosting environments.
				'sslverify' => self::verify_ssl(),
				'body'      => $api_params,
			]
		);

		if ( is_wp_error( $response ) || 200 !== wp_remote_retrieve_response_code( $response ) ) {
			$message = is_wp_error( $response ) ? $response->get_error_message() : esc_html__( 'An error occurred, please try again.', 'accessibility-checker' );
			update_option( 'edac_license_error', $message );
			return;
		}

		$license_data = json_decode( wp_remote_retrieve_body( $response ) );
		self::store_license_metadata_from_response( $license_data, 'free' );

		if ( isset( $license_data->error ) ) {
			update_option( 'edac_license_error', $license_data->error );
			update_option( 'edac_license_status', $license_data->license ?? '' );
			return;
		}

		delete_option( 'edac_license_error' );
		update_option( 'edac_license_status', $license_data->license ?? '' );

		// Automatically register the site after successful license activation.
		if ( 'valid' === ( $license_data->license ?? '' ) ) {
			$this->handle_site_registration();
			// Always clear fallback marker when license recovers to valid state,
			// regardless of whether registration succeeded. License validity and
			// registration status are independent concerns (license = key validity,
			// registration = reports feature). The registration can be retried separately.
			delete_option( 'edac_fallback_active' );
		}
	}

	/**
	 * Clear all license and enrollment state.
	 *
	 * Called when deactivating or removing a license to ensure a clean slate.
	 *
	 * @return void
	 */
	private static function clear_all_license_state(): void {
		delete_option( 'edacp_license_key' );
		delete_option( 'edacp_license_status' );
		delete_option( 'edacp_license_error' );
		delete_option( 'edac_license_status' );
		delete_option( 'edac_license_error' );
		self::clear_stored_license_metadata();
		self::clear_report_connection_state();
		delete_option( 'edac_fallback_active' );
	}

	/**
	 * Clear report-connection specific state only.
	 *
	 * @return void
	 */
	private static function clear_report_connection_state(): void {
		delete_option( 'edac_jwt_public_key' );
		delete_option( 'edac_site_id' );
		delete_option( 'edac_collection_interval_days' );
		delete_option( 'edac_next_collection' );
		delete_option( self::RESUME_REPORTS_OPTION );
		ConnectionStatus::clear();
	}

	/**
	 * Clear free-authority license state while preserving active Pro status.
	 *
	 * @return void
	 */
	private static function clear_free_disconnect_license_state(): void {
		delete_option( 'edacp_license_key' );
		delete_option( 'edac_license_status' );
		delete_option( 'edac_license_error' );
		self::clear_stored_license_metadata();
		delete_option( 'edac_fallback_active' );
	}

	/**
	 * Determine whether an unregister action should preserve current license state.
	 *
	 * Active Pro licenses should remain active when only disabling reports.
	 *
	 * @return bool
	 */
	private static function should_preserve_license_on_unregistration(): bool {
		return defined( 'EDACP_VERSION' ) && self::LICENSE_STATUS_VALID === get_option( 'edacp_license_status' );
	}

	/**
	 * Deactivate the license via API and always clear local stored values.
	 *
	 * @since 1.40.0
	 *
	 * @return void
	 */
	private function deactivate_license() {
		$license = trim( get_option( 'edacp_license_key' ) );
		if ( empty( $license ) ) {
			self::clear_all_license_state();
			return;
		}

		// Best effort unregister: do not block local disconnect on remote failures.
		$site_id = (string) get_option( 'edac_site_id' );
		if ( '' !== $site_id ) {
			self::unregister_site( $site_id, get_site_url(), $license );
		}

		$api_params = [
			'edd_action' => 'deactivate_license',
			'license'    => $license,
			'item_name'  => rawurlencode( self::PRODUCT_NAME ),
			'url'        => home_url(),
		];

		wp_remote_post(
			self::get_api_endpoint(),
			[
				'timeout'   => 15, // phpcs:ignore WordPressVIPMinimum.Performance.RemoteRequestTimeout.timeout_timeout -- accommodation for slow hosting environments.
				'sslverify' => self::verify_ssl(),
				'body'      => $api_params,
			]
		);

		// Remote deactivation is a best effort. Intentionally clear local
		// state regardless of API response so users can always disconnect.
		self::clear_all_license_state();
	}

	/**
	 * License check
	 *
	 * Also includes proactive JWT public key verification as part of key rotation strategy.
	 *
	 * Bails early if the pro plugin (EDACP) is enabled to let it handle license checking.
	 *
	 * @return void
	 */
	public function periodic_check_license() {
		// Pro is authoritative whenever its own license check flow is active.
		if ( self::is_pro_license_check_active() ) {
			return;
		}

		$license = trim( get_option( 'edacp_license_key' ) );
		if ( ! $license ) {
			return;
		}

		$api_params = [
			'edd_action'   => 'check_license',
			'license'      => $license,
			'item_id'      => self::PRODUCT_ID,
			'item_name'    => rawurlencode( self::PRODUCT_NAME ),
			'url'          => home_url(),
			'edac_version' => defined( 'EDAC_VERSION' ) ? EDAC_VERSION : '0.0.0',
		];

		$api_params = array_merge( $api_params, SystemInfo::get_license_request_context() );

		// Call the custom API.
		$response = wp_remote_post(
			self::get_api_endpoint(),
			[
				'timeout'   => 15, // phpcs:ignore WordPressVIPMinimum.Performance.RemoteRequestTimeout.timeout_timeout -- 15 seconds is needed for now.
				'sslverify' => self::verify_ssl(),
				'body'      => $api_params,
			]
		);
		if ( is_wp_error( $response ) ) {
			// this is a silent failure, we should log this or flag it somehow.
			return;
		}

		if ( 200 !== wp_remote_retrieve_response_code( $response ) ) {
			// this is a silent failure, we should log this or flag it somehow.
			return;
		}

		$license_data = json_decode( wp_remote_retrieve_body( $response ) );
		self::store_license_metadata_from_response( $license_data, 'free' );

		if ( isset( $license_data->license ) ) {
			update_option( 'edac_license_status', $license_data->license );
			if ( 'valid' === $license_data->license ) {
				// License has recovered to valid, so clear error notices and fallback marker.
				delete_option( 'edac_license_error' );
				delete_option( 'edacp_license_error' );
				// Free revalidated successfully after fallback; remove the temporary
				// fallback marker so UI can reflect connected state again.
				delete_option( 'edac_fallback_active' );
			} elseif ( 'expired' === $license_data->license ) {
				// License expired: set the error option so admin notices fire on the next page load.
				update_option( 'edac_license_error', 'expired' );
			}
		}

		// Verify and update JWT public key daily before validation fails.
		// This ensures the site always has the latest key from the issuer without any downtime.
		self::verify_and_update_public_key();
	}

	/**
	 * License check cron schedule
	 *
	 * @return void
	 */
	public function check_license_cron() {
		if ( self::is_pro_license_check_active() ) {
			wp_clear_scheduled_hook( 'edac_check_license_hook' );
			return;
		}

		if ( ! wp_next_scheduled( 'edac_check_license_hook' ) ) {
			wp_schedule_event( time(), 'daily', 'edac_check_license_hook' );
		}
	}

	/**
	 * Determines whether to verify SSL for licensing requests.
	 *
	 * Can be disabled by returning `false` to the `edac_verify_ssl_for_licensing` filter.
	 *
	 * @since 1.40.0
	 *
	 * @return bool Whether to verify SSL. Defaults to `true`.
	 */
	public static function verify_ssl() {
		return (bool) apply_filters( 'edac_verify_ssl_for_licensing', true );
	}

	/**
	 * Get the MyDot API endpoint.
	 *
	 * Can be overridden by filtering the value with the `edac_mydot_api_endpoint` filter.
	 *
	 * @since 1.40.0
	 *
	 * @return string The API endpoint URL (with protocol). Defaults to `https://my.equalizedigital.com`.
	 */
	public static function get_api_endpoint() {
		/**
		 * Filters the MyDot API endpoint URL.
		 *
		 * @since 1.40.0
		 *
		 * @param string $default The default or environment-overridden API endpoint URL.
		 */
		return apply_filters( 'edac_mydot_api_endpoint', self::API_ENDPOINT );
	}

	/**
	 * Get the MyDot product ID.
	 *
	 * Can be overridden by filtering the value with the `edac_mydot_product_id` filter.
	 *
	 * @since 1.40.0
	 *
	 * @return int The product ID. Defaults to 1666.
	 */
	public static function get_product_id(): int {
		/**
		 * Filters the MyDot product ID.
		 *
		 * @since 1.40.0
		 *
		 * @param int $default The default product ID.
		 */
		return (int) apply_filters( 'edac_mydot_product_id', self::PRODUCT_ID );
	}

	/**
	 * Get the active license key.
	 *
	 * Both free and pro plugins store their license key in the same option 'edacp_license_key'.
	 * The actual product type (free vs pro) is determined by the EDD response item_id at activation
	 * time and stored in the metadata. This function simply retrieves the key itself.
	 *
	 * @return string The license key or empty string if none stored.
	 *
	 * @since 1.40.0
	 */
	public static function get_license_key(): string {
		return (string) get_option( 'edacp_license_key', '' );
	}

	/**
	 * Handle admin-post for site registration (button on License page).
	 *
	 * @since 1.40.0
	 *
	 * @return void
	 */
	public function handle_jwt_register_post() {
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( esc_html__( 'You do not have permission to register this site.', 'accessibility-checker' ) );
		}
		check_admin_referer( 'edac_jwt_register', 'edac_jwt_register_nonce' );
		$this->handle_site_registration();
		$redirect = wp_get_referer();
		if ( ! $redirect ) {
			$redirect = admin_url();
		}
		wp_safe_redirect( $redirect );
		exit;
	}

	/**
	 * Handle admin-post for site unregistration (button on License page).
	 *
	 * @since 1.40.0
	 *
	 * @return void
	 */
	public function handle_jwt_unregister_post() {
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( esc_html__( 'You do not have permission to unregister this site.', 'accessibility-checker' ) );
		}
		check_admin_referer( 'edac_jwt_unregister', 'edac_jwt_unregister_nonce' );
		$this->handle_site_unregistration();
		$redirect = wp_get_referer();
		if ( ! $redirect ) {
			$redirect = admin_url();
		}
		wp_safe_redirect( $redirect );
		exit;
	}

	/**
	 * Show a notice and report true when this site is local.
	 *
	 * @since 1.53.0
	 *
	 * @return bool True when the site is local and must not connect.
	 */
	private function refuse_local_site(): bool {
		if ( ! ConnectionStatus::is_local_site() ) {
			return false;
		}

		set_transient(
			$this->get_notice_transient_key(),
			[
				'type'    => 'warning',
				'message' => __( 'Email reports cannot be enabled on a local site because our service cannot reach it to collect report data.', 'accessibility-checker' ),
			],
			self::NOTICE_TRANSIENT_TTL
		);

		return true;
	}

	/**
	 * Handle the site registration process including UI feedback.
	 *
	 * @since 1.40.0
	 *
	 * @return bool True when registration succeeded and state was saved.
	 */
	private function handle_site_registration(): bool {
		if ( $this->refuse_local_site() ) {
			return false;
		}

		$license_key = self::get_license_key();
		if ( empty( $license_key ) ) {
			set_transient(
				$this->get_notice_transient_key(),
				[
					'type'    => 'error',
					'message' => __( 'No license key found. Please activate a license before registering your site.', 'accessibility-checker' ),
				],
				self::NOTICE_TRANSIENT_TTL
			);
			return false;
		}
		$site_url  = site_url();
		$site_name = get_bloginfo( 'name' );

		$response_data = self::register_site( $license_key, $site_url, $site_name, true, true );
		if ( empty( $response_data['success'] ) ) {
			$error_msg = ! empty( $response_data['message'] ) ? $response_data['message'] : __( 'Email reports could not be turned on. Please try again, and contact support if the problem continues.', 'accessibility-checker' );
			set_transient(
				$this->get_notice_transient_key(),
				[
					'type'    => 'error',
					'message' => $error_msg,
				],
				self::NOTICE_TRANSIENT_TTL
			);
			return false;
		}
		if ( isset( $response_data['data'] ) ) {
			$data = $response_data['data'];
			if ( ! empty( $data['jwt_public_key'] ) ) {
				update_option( 'edac_jwt_public_key', $data['jwt_public_key'] );
			}
			if ( ! empty( $data['site_id'] ) ) {
				update_option( 'edac_site_id', $data['site_id'] );
			}
			if ( ! empty( $data['collection_interval_days'] ) ) {
				update_option( 'edac_collection_interval_days', $data['collection_interval_days'] );
			}
			if ( ! empty( $data['next_collection'] ) ) {
				update_option( 'edac_next_collection', $data['next_collection'] );
			}

			// The site is connected now, so this starts the missed pull clock.
			ConnectionStatus::record_activity();

			// Reports are on again, so there is nothing left to resume.
			delete_option( self::RESUME_REPORTS_OPTION );

			set_transient(
				$this->get_notice_transient_key(),
				[
					'type'    => 'success',
					'message' => __( 'Site registered successfully. Your site is now configured to use additional accessibility services.', 'accessibility-checker' ),
				],
				self::NOTICE_TRANSIENT_TTL
			);
			return true;
		} else {
			set_transient(
				$this->get_notice_transient_key(),
				[
					'type'    => 'warning',
					'message' => __( 'Site registration completed, but the response data was not in the expected format. Some features may not work correctly.', 'accessibility-checker' ),
				],
				self::NOTICE_TRANSIENT_TTL
			);
			return false;
		}
	}

	/**
	 * Refresh enrollment after Pro activation when the site is already connected.
	 *
	 * This keeps backend enrollment context aligned on free->pro upgrades without
	 * requiring users to manually disconnect/reconnect reports.
	 *
	 * @param string      $license      Activated license key.
	 * @param string      $url          Site URL from activation hook.
	 * @param object|null $license_data Activation response payload.
	 * @return void
	 */
	public function handle_pro_license_activation( $license = '', $url = '', $license_data = null ) { // phpcs:ignore Generic.CodeAnalysis.UnusedFunctionParameter.FoundAfterLastUsed,VariableAnalysis.CodeAnalysis.VariableAnalysis.UnusedVariable -- Hook signature intentionally accepts action args for compatibility.
		$site_id = (string) get_option( 'edac_site_id', '' );

		// Reports that were turned off only by a license deactivation come back with the license.
		$resuming = (bool) get_option( self::RESUME_REPORTS_OPTION, false );

		if ( ConnectionStatus::is_local_site() || ( '' === $site_id && ! $resuming ) ) {
			return;
		}

		$license_key = self::get_license_key();
		if ( '' === $license_key ) {
			return;
		}

		$response_data = self::register_site( $license_key, site_url(), get_bloginfo( 'name' ), true, true );
		if ( empty( $response_data['success'] ) || empty( $response_data['data'] ) ) {
			if ( $resuming ) {
				// Keep the resume marker so the next activation can try again.
				set_transient(
					$this->get_notice_transient_key(),
					[
						'type'    => 'warning',
						'message' => __( 'Your license is active again, but email reports could not be turned back on automatically. You can turn them on again from the Connected Services page.', 'accessibility-checker' ),
					],
					self::NOTICE_TRANSIENT_TTL
				);
			}
			return;
		}

		$data = $response_data['data'];
		if ( ! empty( $data['jwt_public_key'] ) ) {
			update_option( 'edac_jwt_public_key', $data['jwt_public_key'] );
		}
		if ( ! empty( $data['site_id'] ) ) {
			update_option( 'edac_site_id', $data['site_id'] );
		}
		if ( ! empty( $data['collection_interval_days'] ) ) {
			update_option( 'edac_collection_interval_days', $data['collection_interval_days'] );
		}
		if ( ! empty( $data['next_collection'] ) ) {
			update_option( 'edac_next_collection', $data['next_collection'] );
		}

		if ( $resuming ) {
			delete_option( self::RESUME_REPORTS_OPTION );

			// The site is connected again, so this restarts the missed pull clock.
			ConnectionStatus::record_activity();

			set_transient(
				$this->get_notice_transient_key(),
				[
					'type'    => 'success',
					'message' => __( 'Email reports have been turned back on for this site.', 'accessibility-checker' ),
				],
				self::NOTICE_TRANSIENT_TTL
			);
		}
	}

	/**
	 * Handle the site unregistration process including UI feedback.
	 *
	 * @since 1.40.0
	 *
	 * @param string      $license      Optional license key passed from deactivation hooks.
	 * @param string      $url          Optional site URL from deactivation hooks.
	 * @param object|null $license_data Optional license payload from deactivation hooks.
	 *
	 * @return void
	 */
	public function handle_site_unregistration( $license = '', $url = '', $license_data = null ) { // phpcs:ignore Generic.CodeAnalysis.UnusedFunctionParameter.FoundAfterLastUsed,VariableAnalysis.CodeAnalysis.VariableAnalysis.UnusedVariable -- Hook signature intentionally accepts action args for compatibility.
		$preserve_license = self::should_preserve_license_on_unregistration();
		$site_id          = get_option( 'edac_site_id' );
		$license_key      = '' !== (string) $license ? (string) $license : self::get_license_key();
		if ( empty( $site_id ) || empty( $license_key ) ) {
			// Clear local report connection state even when required data is missing.
			self::clear_report_connection_state();
			if ( ! $preserve_license ) {
				// Free disconnect keeps the historical behavior of clearing the key.
				self::clear_free_disconnect_license_state();
			}
			set_transient(
				$this->get_notice_transient_key(),
				[
					'type'    => 'error',
					'message' => __( 'Unable to unregister site. Required registration data is missing.', 'accessibility-checker' ),
				],
				self::NOTICE_TRANSIENT_TTL
			);
			return;
		}
		$response_data = self::unregister_site( $site_id, get_site_url(), $license_key );

		// Always clear local report state so reports are disabled immediately.
		self::clear_report_connection_state();

		// A license deactivation passes the license key to this handler, the manual disconnect button
		// does not. Only the first case is remembered, so reports can come back with the license.
		if ( '' !== (string) $license ) {
			update_option( self::RESUME_REPORTS_OPTION, 1, false );
		}
		if ( ! $preserve_license ) {
			// Free disconnect keeps the historical behavior of clearing the key,
			// even when the API response is an error.
			self::clear_free_disconnect_license_state();
		}

		if ( empty( $response_data['success'] ) ) {
			$error_msg = ! empty( $response_data['message'] ) ? $response_data['message'] : __( 'Email reports are turned off on this site, but we could not confirm this with our service. Please contact support if you keep receiving report emails.', 'accessibility-checker' );
			set_transient(
				$this->get_notice_transient_key(),
				[
					'type'    => 'error',
					'message' => $error_msg,
				],
				self::NOTICE_TRANSIENT_TTL
			);
			return;
		}
		set_transient(
			$this->get_notice_transient_key(),
			[
				'type'    => 'success',
				'message' => __( 'Site unregistered successfully. Your site will no longer receive email reports.', 'accessibility-checker' ),
			],
			self::NOTICE_TRANSIENT_TTL
		);
	}

	/**
	 * Register a site with the MyDot API.
	 *
	 * @since 1.40.0
	 *
	 * @param string $license_key     The license key to register the site with.
	 * @param string $site_url        The URL of the site to register.
	 * @param string $site_name       The name of the site to register.
	 * @param bool   $weekly_reports  Whether to enable weekly reports.
	 * @param bool   $monthly_reports Whether to enable monthly reports.
	 *
	 * @return array The response data from the API.
	 */
	public static function register_site( $license_key, $site_url, $site_name, $weekly_reports = true, $monthly_reports = true ) {
		if ( empty( $license_key ) ) {
			return [
				'success' => false,
				'message' => __( 'No license key provided.', 'accessibility-checker' ),
			];
		}
		$request_data = [
			'site_url'        => $site_url,
			'site_name'       => $site_name,
			'license_key'     => $license_key,
			'weekly_reports'  => $weekly_reports,
			'monthly_reports' => $monthly_reports,
		];

		if ( self::should_use_filtered_product_id_for_enrollment() ) {
			$request_data['product_id'] = self::get_product_id();
		}
		$response = wp_remote_post(
			self::get_api_endpoint() . '/wp-json/myed-email-reports/v1/register-site',
			[
				'headers'     => [ 'Content-Type' => 'application/json' ],
				'body'        => wp_json_encode( $request_data ),
				'method'      => 'POST',
				'data_format' => 'body',
				'timeout'     => 15, // phpcs:ignore WordPressVIPMinimum.Performance.RemoteRequestTimeout.timeout_timeout -- accommodation for slow hosting environments.
				'sslverify'   => self::verify_ssl(),
			]
		);
		if ( is_wp_error( $response ) ) {
			return [
				'success' => false,
				'message' => $response->get_error_message(),
			];
		}
		$response_code = wp_remote_retrieve_response_code( $response );
		$response_body = wp_remote_retrieve_body( $response );
		$response_data = json_decode( $response_body, true );
		if ( 200 !== $response_code || empty( $response_body ) ) {
			return [
				'success' => false,
				'message' => ( ! empty( $response_data['message'] ) ? $response_data['message'] : __( 'Email reports could not be turned on. Please try again, and contact support if the problem continues.', 'accessibility-checker' ) ),
			];
		}
		return $response_data;
	}

	/**
	 * Unregister a site from the MyDot API.
	 *
	 * @since 1.40.0
	 *
	 * @param string $site_id     The site ID for the registered site.
	 * @param string $site_url    The URL of the site to unregister.
	 * @param string $license_key The license key associated with the site.
	 *
	 * @return array The response data from the API.
	 */
	public static function unregister_site( $site_id, $site_url, $license_key ) {
		if ( empty( $site_id ) || empty( $site_url ) || empty( $license_key ) ) {
			return [
				'success' => false,
				'message' => __( 'Missing required parameters for unregistration.', 'accessibility-checker' ),
			];
		}
		$request_data = [
			'site_id'     => $site_id,
			'site_url'    => $site_url,
			'license_key' => $license_key,
		];

		if ( self::should_use_filtered_product_id_for_enrollment() ) {
			$request_data['product_id'] = self::get_product_id();
		}
		$response = wp_remote_post(
			self::get_api_endpoint() . '/wp-json/myed-email-reports/v1/unregister-site',
			[
				'headers'     => [
					'Content-Type' => 'application/json',
				],
				'body'        => wp_json_encode( $request_data ),
				'method'      => 'POST',
				'data_format' => 'body',
				'timeout'     => 15, // phpcs:ignore WordPressVIPMinimum.Performance.RemoteRequestTimeout.timeout_timeout -- accommodation for slow hosting environments.
				'sslverify'   => self::verify_ssl(),
			]
		);
		if ( is_wp_error( $response ) ) {
			return [
				'success' => false,
				'message' => $response->get_error_message(),
			];
		}
		$response_code = wp_remote_retrieve_response_code( $response );
		$response_body = wp_remote_retrieve_body( $response );
		$response_data = json_decode( $response_body, true );
		if ( 200 !== $response_code || empty( $response_body ) ) {
			return [
				'success' => false,
				'message' => ( ! empty( $response_data['message'] ) ? $response_data['message'] : __( 'Email reports are turned off on this site, but we could not confirm this with our service. Please contact support if you keep receiving report emails.', 'accessibility-checker' ) ),
			];
		}
		return $response_data;
	}

	/**
	 * Get the expected issuer for JWT validation (RFC 8725).
	 *
	 * @since 1.40.0
	 *
	 * @return string The issuer URL/identifier.
	 */
	public static function get_jwt_issuer() {
		// strip the protocol for issuer comparison.
		return apply_filters( 'edac_jwt_issuer', preg_replace( '#^https?://#', '', self::get_api_endpoint() ) );
	}

	/**
	 * Get the expected audience for JWT validation (RFC 8725).
	 *
	 * @since 1.40.0
	 *
	 * @return string The audience identifier (site URL or API endpoint identifier).
	 */
	public static function get_jwt_audience() {
		// strip the protocol for audience comparison.
		return apply_filters( 'edac_jwt_audience', preg_replace( '#^https?://#', '', home_url() ) );
	}

	/**
	 * Validate a JWT token using the stored public key (RFC 8725 compliant).
	 *
	 * Validates:
	 * - Token structure (3 parts separated by dots)
	 * - Header algorithm (RS256)
	 * - Signature using stored public key
	 * - Token expiration (exp claim)
	 * - Issuer (iss claim) per RFC 8725 to prevent token substitution attacks
	 * - Audience (aud claim) per RFC 8725 to ensure token is for this recipient
	 * - Not Before (nbf claim) if present
	 *
	 * @since 1.40.0
	 *
	 * @param string $token The JWT token to validate.
	 * @return bool True if the token is valid, false otherwise.
	 */
	public static function validate_jwt_token( $token ) {
		if ( empty( $token ) ) {
			return false;
		}
		$public_key = get_option( 'edac_jwt_public_key' );
		if ( empty( $public_key ) ) {
			return false;
		}
		$parts = explode( '.', $token );
		if ( count( $parts ) !== 3 ) {
			return false;
		}
		list( $header_b64, $payload_b64, $signature_b64 ) = $parts;

		$header_json  = self::base64url_decode_strict( $header_b64 );
		$payload_json = self::base64url_decode_strict( $payload_b64 );
		if ( false === $header_json || false === $payload_json ) {
			return false;
		}

		$header  = json_decode( $header_json, true );
		$payload = json_decode( $payload_json, true );
		if ( ! $header || ! $payload ) {
			return false;
		}

		// Require that aud, iss and exp all exist.
		if ( ! isset( $payload['aud'], $payload['iss'], $payload['exp'] ) ) {
			return false;
		}
		// The exp should be numeric and an int.
		if ( ! is_numeric( $payload['exp'] ) ) {
			return false;
		}
		$exp = (int) $payload['exp'];

		$message           = $header_b64 . '.' . $payload_b64;
		$signature_decoded = self::base64url_decode_strict( $signature_b64 );
		if ( false === $signature_decoded ) {
			return false;
		}

		$algo = $header['alg'] ?? 'RS256';
		if ( 'RS256' !== $algo ) {
			return false;
		}

		$public_key_resource = openssl_pkey_get_public( $public_key );
		if ( ! $public_key_resource ) {
			return false;
		}

		$verify_result = openssl_verify( $message, $signature_decoded, $public_key_resource, OPENSSL_ALGO_SHA256 );
		if ( 1 !== $verify_result ) {
			return false;
		}

		$current_time = time();
		// Validate expiration (exp claim) - required by RFC 8725.
		if ( $exp < $current_time ) {
			return false;
		}

		// RFC 8725: Validate issuer claim to prevent token substitution attacks.
		$expected_iss = self::get_jwt_issuer();
		if ( $payload['iss'] !== $expected_iss ) {
			return false;
		}

		// RFC 8725: Validate audience claim - if issuer issues JWTs for multiple recipients,
		// the JWT must contain an "aud" claim and must be validated.
		$expected_aud = self::get_jwt_audience();
		$token_aud    = $payload['aud'];
		// aud can be a string or an array of strings per RFC 7519.
		$aud_list = is_array( $token_aud ) ? $token_aud : [ $token_aud ];
		if ( ! in_array( $expected_aud, $aud_list, true ) ) {
			return false;
		}

		// RFC 8725: Validate not-before claim (nbf) if present.
		if ( isset( $payload['nbf'] ) ) {
			if ( ! is_numeric( $payload['nbf'] ) ) {
				return false;
			}
			if ( (int) $payload['nbf'] > $current_time ) {
				return false;
			}
		}

		return true;
	}

	/**
	 * Validate JWT token with reactive fallback.
	 *
	 * If validation fails, attempt to refresh the public key from the issuer and retry.
	 * This handles cases where the issuer rotated keys but the site's cron hasn't run yet.
	 *
	 * @since 1.40.0
	 *
	 * @param string $token The JWT token to validate.
	 * @return bool True if valid (either on first try or after key refresh), false otherwise.
	 */
	public static function validate_jwt_token_with_fallback( $token ) {
		// Try initial validation.
		if ( self::validate_jwt_token( $token ) ) {
			return true;
		}

		// Validation failed. Try to refresh the public key from the issuer.
		if ( self::refresh_public_key_from_issuer() ) {
			// Key was refreshed, retry validation with the new key.
			return self::validate_jwt_token( $token );
		}

		// Still invalid after refresh attempt.
		return false;
	}

	/**
	 * Permission helper for validating JWT token in REST request with fallback (Option 2 + 3).
	 *
	 * @since 1.40.0
	 *
	 * @param \WP_REST_Request $request The REST request object.
	 * @return bool True if valid JWT token is present, false otherwise.
	 */
	public static function validate_jwt_token_in_request_with_fallback( $request ) {
		if ( ! $request instanceof \WP_REST_Request ) {
			return false;
		}

		// Extract the JWT token from the Authorization header.
		$auth_header = $request->get_header( 'Authorization' );
		$parts       = null !== $auth_header ? explode( ' ', $auth_header ) : [];
		if ( ! empty( $auth_header ) ) {
			if ( count( $parts ) === 2 && 'Bearer' === $parts[0] ) {
				// Check if the site is registered currently before attempting validation.
				$site_id = (string) get_option( 'edac_site_id', '' );
				if ( '' === $site_id ) {
					return false;
				}

				// Use the fallback validator which will refresh key if needed.
				return self::validate_jwt_token_with_fallback( $parts[1] );
			}
		}

		// No valid Bearer token found.
		return false;
	}

	/**
	 * Check if stored JWT public key needs to be updated from a fresh registration.
	 *
	 * Called after successful site registration to verify the stored key is current.
	 * If the stored key doesn't match what the issuer sent, it's already been rotated.
	 *
	 * Uses a simple GET request since public keys don't require authentication.
	 *
	 * @since 1.40.0
	 *
	 * @return bool True if public key was updated or is current, false on error.
	 */
	public static function verify_and_update_public_key() {
		$stored_key = get_option( 'edac_jwt_public_key' );

		if ( empty( $stored_key ) ) {
			return false;
		}

		// Make a lightweight GET request for the current public key.
		$response = self::safe_remote_get( self::get_api_endpoint() . '/wp-json/myed-email-reports/v1/public-key' );

		if ( is_wp_error( $response ) || 200 !== wp_remote_retrieve_response_code( $response ) ) {
			return false;
		}

		$data = json_decode( wp_remote_retrieve_body( $response ), true );

		// If issuer returned a new public key, store it immediately.
		if ( ! empty( $data['jwt_public_key'] ) && $data['jwt_public_key'] !== $stored_key ) {
			update_option( 'edac_jwt_public_key', $data['jwt_public_key'] );
			return true; // Key was updated.
		}

		return true; // Key is current.
	}

	/**
	 * Attempt to update the public key from API on failed JWT validation.
	 *
	 * If JWT validation fails, this optional step re-requests the public key
	 * from the issuer. Useful if the issuer rotated keys but the site hasn't
	 * refreshed them yet.
	 *
	 * This is called AFTER a JWT fails validation, so only use as a fallback
	 * to avoid constant API calls.
	 *
	 * Uses a simple GET request since public keys don't require authentication.
	 *
	 * @since 1.40.0
	 *
	 * @return bool True if key was retrieved and stored, false otherwise.
	 */
	public static function refresh_public_key_from_issuer() {
		$response = self::safe_remote_get( self::get_api_endpoint() . '/wp-json/myed-email-reports/v1/get-public-key' );

		if ( is_wp_error( $response ) || 200 !== wp_remote_retrieve_response_code( $response ) ) {
			return false;
		}

		$data = json_decode( wp_remote_retrieve_body( $response ), true );
		if ( ! empty( $data['public_key'] ) ) {
			update_option( 'edac_jwt_public_key', $data['public_key'] );
			return true;
		}

		return false;
	}

	/**
	 * Perform a safe GET request compatible with VIP and non-VIP environments.
	 *
	 * Uses vip_safe_wp_remote_get() if available, otherwise falls back to wp_remote_get().
	 *
	 * @param string $url  The URL to request.
	 * @param array  $args Optional request args.
	 * @return array|\WP_Error Response array or WP_Error on failure.
	 */
	private static function safe_remote_get( string $url, array $args = [] ) {
		$defaults = [
			'timeout'   => 15, // phpcs:ignore WordPressVIPMinimum.Performance.RemoteRequestTimeout.timeout_timeout -- accommodation for slow hosting environments.
			'sslverify' => self::verify_ssl(),
		];
		$args     = wp_parse_args( $args, $defaults );

		if ( function_exists( 'vip_safe_wp_remote_get' ) ) {
			$timeout     = isset( $args['timeout'] ) ? max( 1, min( 5, (int) $args['timeout'] ) ) : 5;
			$retry_count = isset( $args['retry'] ) ? (int) $args['retry'] : 10;
			return vip_safe_wp_remote_get( $url, '', 3, $timeout, $retry_count, $args );
		}

		return wp_remote_get( $url, $args ); // phpcs:ignore WordPressVIPMinimum.Functions.RestrictedFunctions.wp_remote_get_wp_remote_get -- fallback for non-VIP environments.
	}

	/**
	 * Display transient-based admin notices for the current user.
	 */
	public function display_admin_notices() {
		$key    = $this->get_notice_transient_key();
		$notice = get_transient( $key );

		if ( empty( $notice['type'] ) || empty( $notice['message'] ) ) {
			return;
		}
		delete_transient( $key );

		$allowed_types = [ 'success', 'error', 'warning', 'info' ];
		$type          = in_array( $notice['type'], $allowed_types, true ) ? $notice['type'] : 'info';
		$message       = is_string( $notice['message'] ) ? $notice['message'] : '';
		if ( '' === $message ) {
			return;
		}

		printf(
			'<div id="edac-connector-notice" class="notice notice-%1$s is-dismissible"><p>%2$s</p></div>',
			esc_attr( $type ),
			esc_html( $message )
		);
	}

	/**
	 * Build the transient key for connector notices.
	 *
	 * @param int|null $user_id Optional user ID; defaults to current user.
	 *
	 * @return string
	 */
	private function get_notice_transient_key( $user_id = null ) {
		$user_id = null === $user_id ? get_current_user_id() : (int) $user_id;

		return 'edac_connector_notice_' . absint( $user_id );
	}

	/**
	 * Strict Base64URL decode that returns false on invalid input.
	 *
	 * @since 1.40.0
	 *
	 * @param string $b64url The Base64URL encoded string.
	 * @return string|false The decoded string, or false on failure.
	 */
	private static function base64url_decode_strict( string $b64url ) {
		$b64 = strtr( $b64url, '-_', '+/' );
		$pad = strlen( $b64 ) % 4;
		if ( $pad ) {
			$b64 .= str_repeat( '=', 4 - $pad );
		}
		return base64_decode( $b64, true );
	}

	/**
	 * Infer license metadata from an EDD response.
	 *
	 * Determines the license type (free/pro), level (single-site/multi-site/unlimited/lifetime),
	 * and formats response fields for storage.
	 *
	 * Primary inference uses product ID (most reliable when free/pro have distinct IDs).
	 * Secondary fallback uses item_name string matching.
	 * Tertiary fallback uses the source context (e.g., 'free', 'pro').
	 *
	 * @param object|array $license_data EDD response payload.
	 * @param string       $source       Activation/check source context ('free' or 'pro').
	 * @return array Inferred metadata with keys: type, level, plan, item_id, price_id, item_name, expires, license_limit, site_count, activations_left, last_response_at.
	 *
	 * @since 1.40.0
	 */
	public static function infer_license_metadata_from_response( $license_data, string $source ): array {
		if ( ! is_object( $license_data ) && ! is_array( $license_data ) ) {
			return [
				'type'             => self::LICENSE_TYPE_UNKNOWN,
				'level'            => self::LICENSE_LEVEL_UNKNOWN,
				'plan'             => self::LICENSE_PLAN_UNKNOWN,
				'item_id'          => 0,
				'price_id'         => 0,
				'item_name'        => '',
				'expires'          => '',
				'license_limit'    => '',
				'site_count'       => '',
				'activations_left' => '',
				'last_response_at' => time(),
			];
		}

		$data = is_object( $license_data ) ? get_object_vars( $license_data ) : $license_data;

		// Validate response has at least basic structure (item_id or item_name).
		if ( empty( $data['item_id'] ) && empty( $data['item_name'] ) ) {
			// Incomplete response; use source as last resort.
			return [
				'type'             => in_array( $source, [ self::LICENSE_TYPE_FREE, self::LICENSE_TYPE_PRO ], true ) ? $source : self::LICENSE_TYPE_UNKNOWN,
				'level'            => self::LICENSE_LEVEL_UNKNOWN,
				'plan'             => self::LICENSE_PLAN_UNKNOWN,
				'item_id'          => 0,
				'price_id'         => 0,
				'item_name'        => '',
				'expires'          => '',
				'license_limit'    => '',
				'site_count'       => '',
				'activations_left' => '',
				'last_response_at' => time(),
			];
		}

		$item_name = sanitize_text_field( (string) ( $data['item_name'] ?? '' ) );
		$item_id   = absint( $data['item_id'] ?? 0 );
		$price_id  = absint( $data['price_id'] ?? 0 );
		$limit_raw = $data['license_limit'] ?? '';

		// Primary: infer from product ID in response — most reliable when free/pro have distinct IDs.
		$type           = self::LICENSE_TYPE_UNKNOWN;
		$pro_product_id = (int) apply_filters( 'edac_pro_product_id', 0 );
		if ( $item_id > 0 ) {
			if ( self::PRODUCT_ID === $item_id ) {
				$type = self::LICENSE_TYPE_FREE;
			} elseif ( $pro_product_id > 0 && $pro_product_id === $item_id ) {
				// Inferred as Pro because Pro's product ID filter matched.
				$type = self::LICENSE_TYPE_PRO;
			}
		}

		// Secondary: infer from item_name string match.
		if ( self::LICENSE_TYPE_UNKNOWN === $type && '' !== $item_name ) {
			$item_name_normalized = strtolower( $item_name );
			if ( false !== strpos( $item_name_normalized, 'pro' ) ) {
				$type = self::LICENSE_TYPE_PRO;
			} elseif ( false !== strpos( $item_name_normalized, 'free' ) ) {
				$type = self::LICENSE_TYPE_FREE;
			}
		}

		// Fallback: use source context.
		if ( self::LICENSE_TYPE_UNKNOWN === $type ) {
			$type = in_array( $source, [ self::LICENSE_TYPE_FREE, self::LICENSE_TYPE_PRO ], true ) ? $source : self::LICENSE_TYPE_UNKNOWN;
		}

		$level = self::LICENSE_LEVEL_UNKNOWN;
		if ( is_numeric( $limit_raw ) ) {
			$limit = (int) $limit_raw;
			if ( 0 === $limit ) {
				$level = self::LICENSE_LEVEL_UNLIMITED; // EDD uses 0 to mean no activation limit.
			} elseif ( 1 === $limit ) {
				$level = self::LICENSE_LEVEL_SINGLE_SITE;
			} elseif ( $limit > 1 ) {
				$level = self::LICENSE_LEVEL_MULTI_SITE;
			}
		} elseif ( is_string( $limit_raw ) ) {
			$limit_normalized = strtolower( trim( $limit_raw ) );
			if ( in_array( $limit_normalized, [ self::LICENSE_LEVEL_LIFETIME, self::LICENSE_LEVEL_UNLIMITED ], true ) ) {
				$level = $limit_normalized;
			}
		}

		return [
			'type'             => $type,
			'level'            => $level,
			'plan'             => self::infer_plan( $item_id, $price_id ),
			'item_id'          => $item_id,
			'price_id'         => $price_id,
			'item_name'        => $item_name,
			'expires'          => sanitize_text_field( (string) ( $data['expires'] ?? '' ) ),
			'license_limit'    => sanitize_text_field( (string) $limit_raw ),
			'site_count'       => sanitize_text_field( (string) ( $data['site_count'] ?? '' ) ),
			'activations_left' => sanitize_text_field( (string) ( $data['activations_left'] ?? '' ) ),
			'last_response_at' => time(),
		];
	}

	/**
	 * Work out the plan slug for an EDD item and price option.
	 *
	 * Most plans are their own EDD download, so item_id decides. The main product is one download
	 * with a price option per plan, so for that item the price_id decides.
	 *
	 * @param int $item_id  EDD download ID from the license response.
	 * @param int $price_id EDD variable price option ID from the license response, 0 when absent.
	 * @return string Plan slug, or 'unknown' when the product isn't recognised.
	 */
	private static function infer_plan( int $item_id, int $price_id ): string {
		/**
		 * Filters the map of EDD item IDs to plan slugs, for plans sold as their own download.
		 *
		 * The main product (item 24) isn't looked up here because its plan comes from the price_id.
		 * Use `edac_license_plan_from_response` to change the plan for that product.
		 *
		 * @since 1.52.0
		 *
		 * @param array<int,string> $map Plan slugs keyed by EDD item ID.
		 */
		if ( self::MAIN_PRODUCT_ID === $item_id ) {
			$plan = self::LICENSE_PLAN_BY_MAIN_PRICE_ID[ $price_id ] ?? self::LICENSE_PLAN_UNKNOWN;
		} else {
			$map  = (array) apply_filters( 'edac_license_plan_map', self::LICENSE_PLAN_BY_ITEM_ID );
			$plan = isset( $map[ $item_id ] ) ? (string) $map[ $item_id ] : self::LICENSE_PLAN_UNKNOWN;
		}

		/**
		 * Filters the plan slug inferred from a license response.
		 *
		 * Use this to add or correct plans, for example a new price option of the main product.
		 *
		 * @since 1.52.0
		 *
		 * @param string $plan     Plan slug inferred from the item ID.
		 * @param int    $item_id  EDD download ID.
		 * @param int    $price_id EDD variable price option ID, 0 when absent.
		 */
		return (string) apply_filters( 'edac_license_plan_from_response', $plan, $item_id, $price_id );
	}

	/**
	 * Get the stored license metadata.
	 *
	 * Written on activation and on every license check, so a site that hasn't run a
	 * check since updating may be missing newer keys such as plan and price_id.
	 *
	 * @since 1.52.0
	 *
	 * @return array Stored metadata, or an empty array when no license has been checked.
	 */
	public static function get_license_metadata(): array {
		$metadata = get_option( self::LICENSE_METADATA_OPTION, [] );
		return is_array( $metadata ) ? $metadata : [];
	}

	/**
	 * Get the plan slug for the current license, e.g. 'professional' or 'agency'.
	 *
	 * @since 1.52.0
	 *
	 * @return string Plan slug, or 'unknown' when there is no license data.
	 */
	public static function get_license_plan(): string {
		$metadata = self::get_license_metadata();
		$plan     = isset( $metadata['plan'] ) && is_string( $metadata['plan'] ) && '' !== $metadata['plan']
			? $metadata['plan']
			: self::LICENSE_PLAN_UNKNOWN;

		/**
		 * Filters the plan slug of the current license.
		 *
		 * @since 1.52.0
		 *
		 * @param string $plan     Plan slug.
		 * @param array  $metadata Stored license metadata.
		 */
		return (string) apply_filters( 'edac_license_plan', $plan, $metadata );
	}

	/**
	 * Remember the plan of license metadata that is about to be stored.
	 *
	 * @since 1.52.0
	 *
	 * @param mixed $metadata License metadata being saved.
	 * @return mixed The metadata, unchanged.
	 */
	public static function remember_license_plan( $metadata ) {
		$plan = is_array( $metadata ) && isset( $metadata['plan'] ) ? $metadata['plan'] : '';

		if ( in_array( $plan, [ self::LICENSE_PLAN_PROFESSIONAL, self::LICENSE_PLAN_SMALL_BIZ, self::LICENSE_PLAN_SMALL_BIZ_PLUS, self::LICENSE_PLAN_AGENCY, self::LICENSE_PLAN_ENTERPRISE ], true ) ) {
			update_option( self::LAST_LICENSE_PLAN_OPTION, $plan );
		}

		return $metadata;
	}

	/**
	 * Get the plan of the current license, falling back to the last paid plan seen.
	 *
	 * @since 1.52.0
	 *
	 * @return string Plan slug, or 'unknown'.
	 */
	public static function get_license_plan_or_last_known(): string {
		$plan = self::get_license_plan();

		if ( self::LICENSE_PLAN_UNKNOWN !== $plan ) {
			return $plan;
		}

		$last = get_option( self::LAST_LICENSE_PLAN_OPTION, '' );

		return is_string( $last ) && '' !== $last ? $last : self::LICENSE_PLAN_UNKNOWN;
	}

	/**
	 * Whether the current license is active (not expired, revoked or unactivated).
	 *
	 * Pro is authoritative when it holds a license key, otherwise the free license status is used.
	 *
	 * @since 1.52.0
	 *
	 * @return bool
	 */
	public static function is_license_active(): bool {
		$status_option = self::is_pro_license_check_active() ? 'edacp_license_status' : 'edac_license_status';
		$is_active     = self::LICENSE_STATUS_VALID === get_option( $status_option );

		/**
		 * Filters whether the current license is active.
		 *
		 * @since 1.52.0
		 *
		 * @param bool $is_active Whether the license status is valid.
		 */
		return (bool) apply_filters( 'edac_license_is_active', $is_active );
	}

	/**
	 * Get the expiry of the current license.
	 *
	 * @since 1.52.0
	 *
	 * @return string The EDD expiry date, 'lifetime', or an empty string when unknown.
	 */
	public static function get_license_expires(): string {
		$metadata = self::get_license_metadata();
		$expires  = isset( $metadata['expires'] ) ? (string) $metadata['expires'] : '';

		/**
		 * Filters the expiry of the current license.
		 *
		 * @since 1.52.0
		 *
		 * @param string $expires  EDD expiry date, 'lifetime', or an empty string.
		 * @param array  $metadata Stored license metadata.
		 */
		return (string) apply_filters( 'edac_license_expires', $expires, $metadata );
	}

	/**
	 * Persist inferred license metadata from an EDD response.
	 *
	 * @param object|array|null $license_data EDD response payload.
	 * @param string            $source       Activation/check source context.
	 * @return void
	 */
	private static function store_license_metadata_from_response( $license_data, string $source ): void {
		$metadata = self::infer_license_metadata_from_response( $license_data, $source );
		update_option( self::LICENSE_METADATA_OPTION, $metadata );
	}

	/**
	 * Clear stored inferred license metadata.
	 *
	 * @return void
	 */
	private static function clear_stored_license_metadata(): void {
		delete_option( self::LICENSE_METADATA_OPTION );
	}
}
