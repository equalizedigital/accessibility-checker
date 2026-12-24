<?php
/**
 * Class file for enqueueing frontend styles and scripts.
 *
 * @package Accessibility_Checker
 */

namespace EDAC\Inc;

use EDAC\Admin\Settings;
use EqualizeDigital\AccessibilityChecker\Admin\IgnoreUI;

/**
 * Class that initializes and handles enqueueing styles and scripts for the frontend.
 */
class Enqueue_Frontend {

	/**
	 * The header sent on scan requests from a cross-origin isolated editor.
	 *
	 * Matches the policy WordPress core sends on block editor screens.
	 *
	 * @since 1.51.1
	 *
	 * @var string
	 */
	public const SCAN_ISOLATION_HEADER = 'Document-Isolation-Policy: isolate-and-credentialless';

	/**
	 * Constructor
	 */
	public function __construct() {
	}


	/**
	 * Enqueue the scripts and styles.
	 */
	public static function enqueue() {
		self::maybe_enqueue_frontend_highlighter();
		self::maybe_enqueue_scan_context();
		self::enqueue_sr_only_styles();
	}

	/**
	 * Tell the page scanner which page it has been given.
	 *
	 * Only on a request made by a page scan (edac_pageScanner=1). The page scan runs in a frame in the admin and has
	 * to know whether the page that came back is the one it asked for: a redirect to another post, a 404 and an
	 * archive page can all look right from the URL alone. WordPress prints data localized to a handle that has no
	 * script of its own, so this adds no markup a visitor would see, and nothing here runs or is scanned.
	 *
	 * The object is `edacScanContext`: `postId` is the post shown (0 when it is not a single post), `is404` whether
	 * WordPress answered with its not-found page, and `virtualItemId` the ID that stands in for pages with no post of
	 * their own (set by Pro through `edac_filter_frontend_highlight_post_id`), 0 when there is none and on WooCommerce's
	 * Shop page.
	 *
	 * @since x.x.x
	 *
	 * @return void
	 */
	public static function maybe_enqueue_scan_context() {
		if (
			is_admin() ||
			! isset( $_GET['edac_pageScanner'] ) || // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			'1' !== $_GET['edac_pageScanner'] // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		) {
			return;
		}

		global $post;

		$default_post_id = ( is_home() && is_front_page() )
			? null
			: ( is_object( $post ) ? $post->ID : null );

		// This is the filter the frontend highlighter uses to swap in an archive page's ID.
		$swapped = apply_filters( 'edac_filter_frontend_highlight_post_id', $default_post_id );

		// A single post, or the page chosen to show the latest posts, is a page of its own. On a latest-posts
		// homepage and on archives there is no post of their own to name.
		$shows_a_page = is_singular() || ( is_home() && ! is_front_page() );

		// WooCommerce's Shop page is also the product archive, and a full site scan queues it as both. The request looks
		// the same for each, so name neither and leave the scanner to compare addresses.
		$is_shop = function_exists( 'is_shop' ) && is_shop();

		$context = [
			'version'       => 1,
			'postId'        => $shows_a_page ? (int) get_queried_object_id() : 0,
			'is404'         => is_404(),
			// Only when the filter swapped something in: the ID otherwise is just the first post of a list.
			'virtualItemId' => ( ! $shows_a_page && ! $is_shop && null !== $swapped && $swapped !== $default_post_id ) ? (int) $swapped : 0,
		];

		$handle = 'edac-scan-context';

		// No file: the handle only carries the data, which WordPress prints for a script with no source too.
		wp_register_script( $handle, false, [], EDAC_VERSION, false ); // phpcs:ignore WordPress.WP.EnqueuedResourceParameters.NotInFooter -- Needed before the page finishes loading.
		wp_enqueue_script( $handle );
		wp_localize_script( $handle, 'edacScanContext', $context );
	}

	/**
	 * Get the primary color for the current user's admin color scheme.
	 *
	 * $_wp_admin_css_colors is only populated in the admin, so we use a
	 * hardcoded map of the default WordPress color schemes instead.
	 *
	 * @return string Hex color value.
	 */
	public static function get_admin_theme_color(): string {
		$scheme = get_user_option( 'admin_color' );
		$scheme = $scheme ? $scheme : 'fresh';

		$scheme_colors = [
			'fresh'     => '#0073aa',
			'light'     => '#04a4cc',
			'modern'    => '#3858e9',
			'blue'      => '#096484',
			'coffee'    => '#46403c',
			'ectoplasm' => '#523f6d',
			'midnight'  => '#e14d43',
			'ocean'     => '#627c83',
			'sunrise'   => '#cf4944',
		];

		return $scheme_colors[ $scheme ] ?? '#3858e9';
	}

	/**
	 * Whether the current request is a scan iframe loaded from a cross-origin isolated editor.
	 *
	 * The editor adds 'edac_isolated=1' to the scan URL only when `window.crossOriginIsolated`
	 * is true, so the scan iframe can be given a matching isolation policy. See
	 * `getScanIframeUrl()` in `src/editorApp/checkPage.js`.
	 *
	 * @since 1.51.1
	 *
	 * @return bool
	 */
	public static function is_isolated_scan_request(): bool {
		// phpcs:disable WordPress.Security.NonceVerification.Recommended
		return isset( $_GET['edac_pageScanner'], $_GET['edac_isolated'] )
			&& '1' === $_GET['edac_pageScanner']
			&& '1' === $_GET['edac_isolated'];
		// phpcs:enable WordPress.Security.NonceVerification.Recommended
	}

	/**
	 * Send a Document-Isolation-Policy header on scan requests from an isolated editor.
	 *
	 * Since WordPress 7.1, block editor screens are served with
	 * `Document-Isolation-Policy: isolate-and-credentialless` in Chromium 137+. A
	 * same-origin iframe without the same policy is placed in a different agent
	 * cluster, so the editor can't access its document or location and the scan can't
	 * run. Sending the same policy on the scan request puts the iframe in the same
	 * agent cluster as the editor.
	 *
	 * Only sent when the editor reports it is isolated, so normal page views, the full
	 * site scan, and non-isolated editors are unaffected.
	 *
	 * @since 1.51.1
	 *
	 * @return void
	 */
	public static function maybe_send_scan_isolation_header(): void {
		if ( ! self::is_isolated_scan_request() ) {
			return;
		}

		static::send_header( self::SCAN_ISOLATION_HEADER );
	}

	/**
	 * Send a response header.
	 *
	 * Kept separate from the callers so tests can capture the header that would be sent.
	 *
	 * @since 1.51.1
	 *
	 * @param string $header The full header line, such as 'Name: value'.
	 *
	 * @return void
	 */
	protected static function send_header( string $header ): void {
		header( $header );
	}

	/**
	 * Enqueue the screen reader only format styles on the frontend.
	 *
	 * Loaded on all frontend pages so that text wrapped in .text-format-sr-only
	 * is visually hidden for sighted users while remaining accessible to screen readers.
	 *
	 * @return void
	 */
	public static function enqueue_sr_only_styles(): void {
		if ( is_admin() ) {
			return;
		}

		wp_enqueue_style(
			'edac-sr-only-format',
			EDAC_PLUGIN_URL . 'build/css/srOnlyFormat.css',
			[],
			EDAC_VERSION,
			'all'
		);
	}

	/**
	 * Enqueue the frontend highlighter.
	 *
	 * @return void
	 */
	public static function maybe_enqueue_frontend_highlighter() {

		// This loads on all pages, so bail as early as possible. Do checks that don't require DB calls first.


		// Don't load on admin pages or in an iframe that is running a pageScan.
		if (
			is_admin() ||
			(
				isset( $_GET['edac_pageScanner'] ) && // phpcs:ignore WordPress.Security.NonceVerification.Recommended
				'1' === $_GET['edac_pageScanner'] // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			)
		) {
			return;
		}

		// Don't load on the frontend if we don't have a post to work with.
		global $post;

		// On a latest-posts homepage the global $post is the first blog post, so using its ID
		// would misattribute results; pass null and let the filter supply an ID (Pro) or bail.
		$default_post_id = ( is_home() && is_front_page() )
			? null
			: ( is_object( $post ) ? $post->ID : null );

		$post_id = apply_filters( 'edac_filter_frontend_highlight_post_id', $default_post_id );

		if ( null === $post_id ) {
			return;
		}

		// Don't load in a customizer preview or if the user lacks the frontend
		// highlighter capability. A filter can override this to allow anyone to
		// see it. Deliberately does NOT fall back to current_user_can( 'edit_post' ):
		// Editors and self-editing Authors satisfy that on virtually any post, which
		// would let the historical fallback silently override a role's Permissions
		// tab setting for edac_view_frontend_highlighter (PRO-1290).
		if (
			is_customize_preview() ||
			(
				/**
				 * Filter the visibility of the frontend highlighter.
				 *
				 * 'edac_filter_frontend_highlighter_visibility' is a filter that can be used
				 * to allow users without edit permissions on the post to see the frontend
				 * highlighter. You can use the filter to perform additional permission checks
				 * on who can see it.
				 *
				 * Not a deprecation candidate against edac_view_frontend_highlighter - see
				 * the fuller note at admin/class-frontend-highlight.php::init_hooks().
				 *
				 * @since 1.14.0
				 *
				 * @param bool $visibility The visibility of the frontend highlighter. Default is false, return true to show the frontend highlighter.
				 */
				! apply_filters( 'edac_filter_frontend_highlighter_visibility', false ) &&
				! (
					function_exists( 'edac_user_can_use_frontend_highlighter' ) &&
					edac_user_can_use_frontend_highlighter() &&
					current_user_can( 'read_post', $post_id ) &&
					! post_password_required( $post_id )
				)
			)
		) {
			return;
		}


		// Don't load if this pagetype is not setup to be scanned.
		$post_types        = Settings::get_scannable_post_types();
		$current_post_type = get_post_type( $post_id );
		$active            = ( is_array( $post_types ) && in_array( $current_post_type, $post_types, true ) );


		if ( $active ) {


			wp_enqueue_style( 'edac-frontend-highlighter-app', EDAC_PLUGIN_URL . 'build/css/frontendHighlighterApp.css', false, EDAC_VERSION, 'all' );
			wp_enqueue_script( 'edac-frontend-highlighter-app', EDAC_PLUGIN_URL . 'build/frontendHighlighterApp.bundle.js', false, EDAC_VERSION, false );

			// Mirrors the dismiss-issue REST permission check: "any post" dismissers can always
			// dismiss, "own issues" dismissers only where they can edit this post.
			$can_dismiss = is_user_logged_in() && (
				edac_user_can_dismiss_issues() ||
				( edac_user_can_dismiss_own_issues() && current_user_can( 'edit_post', $post_id ) )
			);

			// Global dismissal is its own capability and doesn't imply per-post dismissal,
			// so a global-only user gets the form with just the global action.
			$can_dismiss_global = is_user_logged_in() && edac_is_pro() && edac_user_can_dismiss_issues_globally();

			wp_localize_script(
				'edac-frontend-highlighter-app',
				'edacFrontendHighlighterApp',
				[
					'postID'           => $post_id,
					'nonce'            => wp_create_nonce( 'frontend-highlighter' ),
					'restNonce'        => is_user_logged_in() ? wp_create_nonce( 'wp_rest' ) : '',
					'userCanFix'       => current_user_can( apply_filters( 'edac_filter_settings_capability', 'manage_options' ) ),
					'isPro'            => edac_is_pro(),
					'userCanEdit'      => current_user_can( 'edit_post', $post_id ),
					'edacUrl'          => esc_url_raw( get_site_url() ),
					'restUrl'          => esc_url_raw( rest_url( 'accessibility-checker/v1' ) ),
					'fixesRestUrl'     => esc_url_raw( rest_url( 'accessibility-checker/v1' ) ),
					'ajaxurl'          => admin_url( 'admin-ajax.php' ),
					'loggedIn'         => is_user_logged_in(),
					'appCssUrl'        => EDAC_PLUGIN_URL . 'build/css/frontendHighlighterApp.css?ver=' . EDAC_VERSION,
					'widgetPosition'   => get_option( 'edac_frontend_highlighter_position', 'right' ),
					'editorLink'       => get_edit_post_link( $post_id ),
					'scannerBundleUrl' => esc_url_raw( add_query_arg( 'ver', EDAC_VERSION, EDAC_PLUGIN_URL . 'build/pageScanner.bundle.js' ) ),
					'adminThemeColor'  => self::get_admin_theme_color(),
					'landmarkTypes'    => edac_get_landmark_types(),
					'canDismiss'       => $can_dismiss,
					'canDismissGlobal' => $can_dismiss_global,
					'dismissReasons'   => ( $can_dismiss || $can_dismiss_global ) ? IgnoreUI::get_reasons() : [],
				]
			);

			wp_set_script_translations( 'edac-frontend-highlighter-app', 'accessibility-checker', EDAC_PLUGIN_DIR . 'languages' );

		}
	}
}
