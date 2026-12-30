<?php
/**
 * Test cases for the Enqueue_Admin class.
 *
 * @package accessibility-checker
 */

use EDAC\Admin\Enqueue_Admin;
use EDAC\Admin\OptIn\Email_Opt_In;

/**
 * Tests for functionality of the Enqueue_Admin class.
 */
class EnqueueAdminTest extends WP_UnitTestCase {

	/**
	 * Holds the instance of the Enqueue_Admin class.
	 *
	 * @var Enqueue_Admin the instance of the Enqueue_Admin class.
	 */
	private $enqueue_admin;

	/**
	 * Holds the test admin user ID.
	 *
	 * @var int
	 */
	private $test_admin_user_id;

	/**
	 * Setup the option, global wp_scripts and the Enqueue_Admin instance.
	 *
	 * @return void
	 */
	protected function setUp(): void {
		parent::setUp();

		$this->test_admin_user_id = self::factory()->user->create(
			[
				'role' => 'administrator',
			]
		);
		wp_set_current_user( $this->test_admin_user_id );

		update_option( 'edac_post_types', [ 'post', 'page' ] );

		global $wp_scripts, $wp_styles;
		$wp_scripts = new \WP_Scripts();
		$wp_styles  = new \WP_Styles();

		$this->enqueue_admin = new Enqueue_Admin();
	}

	/**
	 * Clean up the option, global wp_scripts and the Enqueue_Admin instance.
	 *
	 * @return void
	 */
	protected function tearDown(): void {
		if ( $this->test_admin_user_id ) {
			delete_user_meta( $this->test_admin_user_id, 'show_sr_text_in_editor' );
		}

		wp_set_current_user( 0 );

		if ( $this->test_admin_user_id ) {
			wp_delete_user( $this->test_admin_user_id );
			$this->test_admin_user_id = 0;
		}

		parent::tearDown();

		delete_option( 'edac_post_types' );

		global $wp_scripts, $wp_styles;
		unset( $wp_scripts, $wp_styles, $GLOBALS['current_screen'] );
		unset( $_GET['page'] );

		unset( $this->enqueue_admin );
	}

	/**
	 * Test that the base script is enqueued in the admin on non-editor pages.
	 *
	 * @return void
	 */
	public function testEnqueueBaseScriptInAdminNonEditorPage() {
		global $wp_scripts;

		$this->enqueue_admin::maybe_enqueue_admin_and_editor_app_scripts();

		$this->assertTrue( wp_script_is( 'edac', 'enqueued' ) );
		$this->assertFalse( wp_script_is( 'edac-editor-app', 'enqueued' ) );
		$this->assertContains( 'wp-a11y', $wp_scripts->registered['edac']->deps );

		$localized_data = $wp_scripts->get_data( 'edac', 'data' );
		$this->assertIsString( $localized_data );
		$this->assertStringContainsString( 'utm_content=__name__', $localized_data );
		$this->assertStringNotContainsString( 'utm-content=__name__', $localized_data );
	}

	/**
	 * Test that the base script loads the accessibility utility on the settings page.
	 *
	 * @return void
	 */
	public function testEnqueueBaseScriptWithWpA11yOnSettingsPage() {

		global $wp_scripts;

		$_GET['page'] = 'accessibility_checker_settings';

		$this->enqueue_admin::maybe_enqueue_admin_and_editor_app_scripts();

		$this->assertTrue( wp_script_is( 'edac', 'enqueued' ) );
		$this->assertContains( 'wp-a11y', $wp_scripts->registered['edac']->deps );
	}

	/**
	 * Test localized pro URL includes the expected underscore UTM content key.
	 *
	 * @return void
	 */
	public function testLocalizedProUrlUsesUnderscoreUtmContentKey() {
		global $wp_scripts;

		$this->enqueue_admin::maybe_enqueue_admin_and_editor_app_scripts();

		$localized_data = (string) $wp_scripts->get_data( 'edac', 'data' );
		$this->assertStringContainsString( 'utm_content=__name__', $localized_data );
		$this->assertStringNotContainsString( 'utm-content=__name__', $localized_data );
	}

	/**
	 * FixesRestUrl is present in the edac_script_vars localized to the admin script.
	 */
	public function testLocalizedAdminDataIncludesFixesRestUrl(): void {
		global $wp_scripts;

		$this->enqueue_admin::maybe_enqueue_admin_and_editor_app_scripts();

		$localized_data = (string) $wp_scripts->get_data( 'edac', 'data' );

		$this->assertNotEmpty( $localized_data );
		$this->assertStringContainsString( 'fixesRestUrl', $localized_data );
	}

	/**
	 * The pro flag in edac_script_vars reflects defined( 'EDACP_VERSION' ) && EDAC_KEY_VALID,
	 * so non-editor admin pages (e.g. the Issues Explorer) can gate pro-only UI without
	 * relying on window.edac_editor_app, which is only localized on post.php/post-new.php.
	 */
	public function testLocalizedAdminDataIncludesProFlag(): void {
		global $wp_scripts;

		$this->enqueue_admin::maybe_enqueue_admin_and_editor_app_scripts();

		$localized_data = (string) $wp_scripts->get_data( 'edac', 'data' );
		$expected_pro   = defined( 'EDACP_VERSION' ) && EDAC_KEY_VALID;

		// wp_localize_script() stringifies booleans as "1" / "" (matching the
		// === '1' checks on the JS side), not JSON true/false.
		$this->assertStringContainsString( '"pro"', $localized_data );
		$this->assertMatchesRegularExpression(
			'/"pro"\s*:\s*"' . ( $expected_pro ? '1' : '' ) . '"/',
			$localized_data
		);
	}

	/**
	 * FixesRestUrl uses the accessibility-checker/v1 namespace and matches rest_url().
	 */
	public function testAdminFixesRestUrlUsesAccessibilityCheckerV1Namespace(): void {
		global $wp_scripts;

		$this->enqueue_admin::maybe_enqueue_admin_and_editor_app_scripts();

		$localized_data = (string) $wp_scripts->get_data( 'edac', 'data' );
		$expected       = esc_url_raw( rest_url( 'accessibility-checker/v1' ) );

		$this->assertStringContainsString( '"fixesRestUrl":"' . $expected . '"', str_replace( '\/', '/', $localized_data ) );
	}

	/**
	 * FixesRestUrl must be an absolute URL — a root-relative /wp-json path would break
	 * subdomain multisite installs by resolving to the main site instead of the subsite.
	 */
	public function testAdminFixesRestUrlIsAbsolute(): void {
		global $wp_scripts;

		$this->enqueue_admin::maybe_enqueue_admin_and_editor_app_scripts();

		$localized_data = (string) $wp_scripts->get_data( 'edac', 'data' );

		$this->assertDoesNotMatchRegularExpression( '/"fixesRestUrl"\s*:\s*"\\\\?\/wp-json/', $localized_data );
		$this->assertMatchesRegularExpression( '/"fixesRestUrl"\s*:\s*"https?/', $localized_data );
	}

	/**
	 * FixesRestUrl in edac_script_vars must follow a custom REST base prefix set via
	 * the rest_url_prefix filter. Verifies the URL is built with rest_url() rather than
	 * a hardcoded /wp-json/ string.
	 * Pretty permalinks are required for the prefix filter to be applied.
	 */
	public function testAdminFixesRestUrlRespectsCustomRestPrefix(): void {
		global $wp_scripts;

		update_option( 'permalink_structure', '/%postname%/' );
		flush_rewrite_rules(); // phpcs:ignore WordPressVIPMinimum.Functions.RestrictedFunctions.flush_rewrite_rules_flush_rewrite_rules

		$prefix_callback = static fn() => 'custom-api';
		add_filter( 'rest_url_prefix', $prefix_callback );

		$this->enqueue_admin::maybe_enqueue_admin_and_editor_app_scripts();
		$expected = esc_url_raw( rest_url( 'accessibility-checker/v1' ) );

		remove_filter( 'rest_url_prefix', $prefix_callback );
		delete_option( 'permalink_structure' );

		$localized_data = (string) $wp_scripts->get_data( 'edac', 'data' );

		$this->assertStringContainsString( '"fixesRestUrl":"' . $expected . '"', str_replace( '\/', '/', $localized_data ) );
		$this->assertStringNotContainsString( 'wp-json', $localized_data );
	}

	/**
	 * Test that the base script and editor script is enqueued in the editor for an existing page.
	 *
	 * @return void
	 */
	public function testEnqueueBaseAndEditorScriptsInAdminEditorExisting() {

		global $post;
		$post = $this->factory()->post->create_and_get();

		global $pagenow;
		$pagenow = 'post.php';

		$this->enqueue_admin::maybe_enqueue_admin_and_editor_app_scripts();

		$this->assertTrue( wp_script_is( 'edac', 'enqueued' ) );
		$this->assertTrue( wp_script_is( 'edac-editor-app', 'enqueued' ) );
	}

	/**
	 * Test that the base script and editor script is enqueued in the editor for a new page.
	 *
	 * @return void
	 */
	public function testEnqueueBaseAndEditorScriptsInAdminEditorNew() {
		global $post;
		$post = $this->factory()->post->create_and_get();

		global $pagenow;
		$pagenow = 'post-new.php';

		$this->enqueue_admin::maybe_enqueue_admin_and_editor_app_scripts();

		$this->assertTrue( wp_script_is( 'edac', 'enqueued' ) );
		$this->assertTrue( wp_script_is( 'edac-editor-app', 'enqueued' ) );
	}
	/**
	 * Test that scanUrl uses permalink for frontpage.
	 *
	 * @return void
	 */
	public function testScanUrlUsesPermalinkForFrontpage() {
		global $post, $pagenow, $wp_scripts;

		// Create a post and set it as the frontpage.
		$post = $this->factory()->post->create_and_get( [ 'post_type' => 'page' ] );
		update_option( 'page_on_front', $post->ID );
		$pagenow = 'post.php';

		$this->enqueue_admin::maybe_enqueue_admin_and_editor_app_scripts();

		$localized_data = $wp_scripts->get_data( 'edac-editor-app', 'data' );
		$this->assertStringContainsString( 'edac_pageScanner', $localized_data );
		// In WP 6.9 there were changes to the flags passed to wp_json_encode() that made slashes no longer get escaped by default.
		// We should check for both possibilities here to ensure compatibility across versions.
		// See: https://github.com/WordPress/wordpress-develop/pull/9557 for more details.
		if ( version_compare( get_bloginfo( 'version' ), '6.9', '>=' ) ) {
			$this->assertStringContainsString( esc_url_raw( get_permalink( $post->ID ) ), $localized_data );
		} else {
			$this->assertStringContainsString( str_replace( '/', '\\/', esc_url_raw( get_permalink( $post->ID ) ) ), $localized_data );
		}
		$this->assertStringNotContainsString( 'preview=true', $localized_data );

		// Cleanup.
		delete_option( 'page_on_front' );
	}

	/**
	 * Test that scanUrl uses permalink for posts page.
	 *
	 * @return void
	 */
	public function testScanUrlUsesPermalinkForPostsPage() {

		global $post, $pagenow, $wp_scripts;

		// Create a post and set it as the posts page.
		$post = $this->factory()->post->create_and_get( [ 'post_type' => 'page' ] );
		update_option( 'page_for_posts', $post->ID );
		$pagenow = 'post.php';

		$this->enqueue_admin::maybe_enqueue_admin_and_editor_app_scripts();

		$localized_data = $wp_scripts->get_data( 'edac-editor-app', 'data' );
		$this->assertStringContainsString( 'edac_pageScanner', $localized_data );
		// In WP 6.9 there were changes to the flags passed to wp_json_encode() that made slashes no longer get escaped by default.
		// We should check for both possibilities here to ensure compatibility across versions.
		// See: https://github.com/WordPress/wordpress-develop/pull/9557 for more details.
		if ( version_compare( get_bloginfo( 'version' ), '6.9', '>=' ) ) {
			$this->assertStringContainsString( esc_url_raw( get_permalink( $post->ID ) ), $localized_data );
		} else {
			$this->assertStringContainsString( str_replace( '/', '\\/', esc_url_raw( get_permalink( $post->ID ) ) ), $localized_data );
		}
		$this->assertStringNotContainsString( 'preview=true', $localized_data );

		// Cleanup.
		delete_option( 'page_for_posts' );
	}

	/**
	 * Test that scanUrl uses preview link for regular posts.
	 *
	 * @return void
	 */
	public function testScanUrlUsesPreviewLinkForRegularPost() {
		global $post, $pagenow, $wp_scripts;

		// Create a regular post (not frontpage or posts page).
		$post    = $this->factory()->post->create_and_get();
		$pagenow = 'post.php';

		$this->enqueue_admin::maybe_enqueue_admin_and_editor_app_scripts();

		$localized_data = $wp_scripts->get_data( 'edac-editor-app', 'data' );
		$this->assertStringContainsString( 'edac_pageScanner', $localized_data );
		$this->assertStringContainsString( 'preview=true', $localized_data );
	}

	/**
	 * Test that scanUrl is empty for a post type that has no preview link.
	 *
	 * A scan URL made of only the query string is resolved against the editor URL, so the
	 * scan would load an admin page instead of the post.
	 *
	 * @return void
	 */
	public function testScanUrlIsEmptyWhenPostHasNoPreviewLink() {
		$this->assertSame( '', $this->get_scan_url_for_non_queryable_post() );
	}

	/**
	 * Test that a filtered URL is still scanned when the post itself has no preview link.
	 *
	 * @return void
	 */
	public function testScanUrlUsesFilteredUrlWhenPostHasNoPreviewLink() {
		$filter_callback = static function () {
			return 'https://example.com/archive/';
		};
		add_filter( 'edac_get_origin_url_for_virtual_page', $filter_callback );

		$scan_url = $this->get_scan_url_for_non_queryable_post();

		remove_filter( 'edac_get_origin_url_for_virtual_page', $filter_callback );

		$this->assertSame( 'https://example.com/archive/?edac_pageScanner=1', $scan_url );
	}

	/**
	 * Test that the sidebar assets enqueue only in the block editor for scannable post types.
	 */
	public function testSidebarScriptEnqueuesInBlockEditorForScannablePost() {
		global $post, $pagenow, $wp_scripts;
		$post    = $this->factory()->post->create_and_get();
		$pagenow = 'post.php';

		$this->set_mock_screen( true );

		Enqueue_Admin::maybe_enqueue_sidebar_script();

		$this->assertTrue( wp_script_is( 'edac-sidebar', 'enqueued' ) );
		$this->assertTrue( wp_style_is( 'edac-sidebar', 'enqueued' ) );

		// The JSX in the bundle is compiled to the `react/jsx-runtime` import,
		// which is externalized, so the handle has to be declared here.
		$this->assertContains( 'react-jsx-runtime', wp_scripts()->registered['edac-sidebar']->deps );
		$this->assertContains( 'wp-a11y', $wp_scripts->registered['edac-sidebar']->deps );
	}

	/**
	 * Test that the sidebar assets do not enqueue when not in the block editor.
	 */
	public function testSidebarScriptDoesNotEnqueueInClassicEditor() {
		global $post, $pagenow;
		$post    = $this->factory()->post->create_and_get();
		$pagenow = 'post.php';

		$this->set_mock_screen( false );

		Enqueue_Admin::maybe_enqueue_sidebar_script();

		$this->assertFalse( wp_script_is( 'edac-sidebar', 'enqueued' ) );
		$this->assertFalse( wp_style_is( 'edac-sidebar', 'enqueued' ) );
	}

	/**
	 * Test that the sidebar assets do not enqueue for non-scannable post types.
	 */
	public function testSidebarScriptDoesNotEnqueueForNonScannablePostType() {
		update_option( 'edac_post_types', [ 'page' ] );

		global $post, $pagenow;
		$post    = $this->factory()->post->create_and_get( [ 'post_type' => 'post' ] );
		$pagenow = 'post.php';

		$this->set_mock_screen( true );

		Enqueue_Admin::maybe_enqueue_sidebar_script();

		$this->assertFalse( wp_script_is( 'edac-sidebar', 'enqueued' ) );
		$this->assertFalse( wp_style_is( 'edac-sidebar', 'enqueued' ) );
	}

	/**
	 * Test that the sr-only format script enqueues on post.php for a scannable post type.
	 */
	public function testSrOnlyFormatEnqueuesOnPostEditor() {
		global $post, $pagenow;
		$post    = $this->factory()->post->create_and_get();
		$pagenow = 'post.php';

		$this->set_mock_screen( true );

		Enqueue_Admin::maybe_enqueue_sr_only_format();

		$this->assertTrue( wp_script_is( 'edac-sr-only-format', 'enqueued' ) );
	}

	/**
	 * Test that the sr-only format script enqueues on post-new.php for a scannable post type.
	 */
	public function testSrOnlyFormatEnqueuesOnPostNewEditor() {
		global $post, $pagenow;
		$post    = $this->factory()->post->create_and_get();
		$pagenow = 'post-new.php';

		$this->set_mock_screen( true );

		Enqueue_Admin::maybe_enqueue_sr_only_format();

		$this->assertTrue( wp_script_is( 'edac-sr-only-format', 'enqueued' ) );
	}

	/**
	 * Test that the sr-only format script does not enqueue on post.php for a non-scannable post type.
	 */
	public function testSrOnlyFormatDoesNotEnqueueForNonScannablePostType() {
		update_option( 'edac_post_types', [ 'page' ] );

		global $post, $pagenow;
		$post    = $this->factory()->post->create_and_get( [ 'post_type' => 'post' ] );
		$pagenow = 'post.php';

		$this->set_mock_screen( true );

		Enqueue_Admin::maybe_enqueue_sr_only_format();

		$this->assertFalse( wp_script_is( 'edac-sr-only-format', 'enqueued' ) );
	}

	/**
	 * Test that the sr-only format script enqueues on the Full Site Editor.
	 */
	public function testSrOnlyFormatEnqueuesInFullSiteEditor() {
		global $pagenow;
		$pagenow = 'site-editor.php';

		$this->set_mock_screen( true );

		Enqueue_Admin::maybe_enqueue_sr_only_format();

		$this->assertTrue( wp_script_is( 'edac-sr-only-format', 'enqueued' ) );
	}

	/**
	 * Test that the sr-only format script does not enqueue on site-editor.php when not in block editor.
	 */
	public function testSrOnlyFormatDoesNotEnqueueInFseWhenNotBlockEditor() {
		global $pagenow;
		$pagenow = 'site-editor.php';

		$this->set_mock_screen( false );

		Enqueue_Admin::maybe_enqueue_sr_only_format();

		$this->assertFalse( wp_script_is( 'edac-sr-only-format', 'enqueued' ) );
	}

	/**
	 * Test that the sr-only format script does not enqueue on unrelated admin pages.
	 */
	public function testSrOnlyFormatDoesNotEnqueueOnOtherAdminPages() {
		global $pagenow;
		$pagenow = 'edit.php';

		$this->set_mock_screen( true );

		Enqueue_Admin::maybe_enqueue_sr_only_format();

		$this->assertFalse( wp_script_is( 'edac-sr-only-format', 'enqueued' ) );
	}


	/**
	 * Test that edac_filter_admin_post_id overrides the post ID localized into edac_script_vars.
	 *
	 * @return void
	 */
	public function testAdminPostIdFilterOverridesLocalizedPostId() {
		global $post, $pagenow, $wp_scripts;

		$original_post  = $this->factory()->post->create_and_get();
		$alternate_post = $this->factory()->post->create_and_get();
		$post           = $original_post;
		$pagenow        = 'post.php';

		$filter_callback = static function () use ( $alternate_post ) {
			return $alternate_post->ID;
		};
		add_filter( 'edac_filter_admin_post_id', $filter_callback );

		$this->enqueue_admin::maybe_enqueue_admin_and_editor_app_scripts();

		remove_filter( 'edac_filter_admin_post_id', $filter_callback );

		$localized_data = $wp_scripts->get_data( 'edac', 'data' );
		$this->assertStringContainsString( (string) $alternate_post->ID, $localized_data );
	}

	/**
	 * When the filter flags a latest-posts homepage (show_on_front=posts), the scan URL
	 * uses get_home_url() rather than an invalid preview link.
	 *
	 * @return void
	 */
	public function testScanUrlUsesHomeUrlWhenLatestPostsHomeFilterReturnsTrue() {
		global $post, $pagenow, $wp_scripts;

		$post    = $this->factory()->post->create_and_get( [ 'post_type' => 'page' ] );
		$pagenow = 'post.php';

		update_option( 'show_on_front', 'posts' );
		update_option( 'page_for_posts', 0 );

		$filter_callback = static function () {
			return true;
		};
		add_filter( 'edac_filter_post_is_latest_posts_home', $filter_callback );

		$this->enqueue_admin::maybe_enqueue_admin_and_editor_app_scripts();

		remove_filter( 'edac_filter_post_is_latest_posts_home', $filter_callback );
		delete_option( 'show_on_front' );
		delete_option( 'page_for_posts' );

		$localized_data = $wp_scripts->get_data( 'edac-editor-app', 'data' );
		$this->assertStringContainsString( 'edac_pageScanner', $localized_data );
		$this->assertStringNotContainsString( 'preview=true', $localized_data );
		// The scan URL should be based on the home URL, not a preview link.
		// In WP 6.9 forward slashes are no longer escaped in json_encode output; handle both forms.
		// See: https://github.com/WordPress/wordpress-develop/pull/9557.
		$expected_home = esc_url_raw( trailingslashit( get_home_url() ) );
		if ( version_compare( get_bloginfo( 'version' ), '6.9', '<' ) ) {
			$expected_home = str_replace( '/', '\\/', $expected_home );
		}
		$this->assertStringContainsString( $expected_home, $localized_data );
	}

	/**
	 * Fallback case: show_on_front=page with no static front page configured also
	 * counts as a latest-posts homepage, so the scan URL still uses get_home_url().
	 *
	 * @return void
	 */
	public function testScanUrlUsesHomeUrlWhenShowOnFrontIsPageWithNoFrontPageConfigured() {
		global $post, $pagenow, $wp_scripts;

		$post    = $this->factory()->post->create_and_get( [ 'post_type' => 'page' ] );
		$pagenow = 'post.php';

		update_option( 'show_on_front', 'page' );
		delete_option( 'page_on_front' ); // No static front page configured — WP falls back to latest posts.

		$filter_callback = static function () {
			return true;
		};
		add_filter( 'edac_filter_post_is_latest_posts_home', $filter_callback );

		$this->enqueue_admin::maybe_enqueue_admin_and_editor_app_scripts();

		remove_filter( 'edac_filter_post_is_latest_posts_home', $filter_callback );
		delete_option( 'show_on_front' );

		$localized_data = $wp_scripts->get_data( 'edac-editor-app', 'data' );
		$this->assertStringContainsString( 'edac_pageScanner', $localized_data );
		$this->assertStringNotContainsString( 'preview=true', $localized_data );
		// The scan URL should be based on the home URL, not a preview link.
		// In WP 6.9 forward slashes are no longer escaped in json_encode output; handle both forms.
		// See: https://github.com/WordPress/wordpress-develop/pull/9557.
		$expected_home = esc_url_raw( trailingslashit( get_home_url() ) );
		if ( version_compare( get_bloginfo( 'version' ), '6.9', '<' ) ) {
			$expected_home = str_replace( '/', '\\/', $expected_home );
		}
		$this->assertStringContainsString( $expected_home, $localized_data );
	}

	/**
	 * The 'active' flag must reflect the filtered post ID's type: when the filter returns a
	 * non-scannable post type, $active is false so the scanner doesn't run.
	 *
	 * @return void
	 */
	public function testActiveReflectsFilteredPostIdPostType() {
		global $post, $pagenow, $wp_scripts;

		// Global $post is a 'post' type (scannable under current option).
		$scannable_post = $this->factory()->post->create_and_get( [ 'post_type' => 'post' ] );
		// The filter will return a 'page' ID; make 'page' non-scannable for this test.
		$non_scannable_post = $this->factory()->post->create_and_get( [ 'post_type' => 'page' ] );
		$post               = $scannable_post;
		$pagenow            = 'post.php';

		// Restrict scannable types to 'post' only so 'page' becomes non-scannable.
		update_option( 'edac_post_types', [ 'post' ] );

		$filter_callback = static function () use ( $non_scannable_post ) {
			return $non_scannable_post->ID;
		};
		add_filter( 'edac_filter_admin_post_id', $filter_callback );

		$this->enqueue_admin::maybe_enqueue_admin_and_editor_app_scripts();

		remove_filter( 'edac_filter_admin_post_id', $filter_callback );
		// Restore original scannable post types.
		update_option( 'edac_post_types', [ 'post', 'page' ] );

		$localized_data = $wp_scripts->get_data( 'edac-editor-app', 'data' );
		$this->assertNotEmpty( $localized_data );
		// $active must be false because the filtered post type ('page') is not scannable.
		// wp_localize_script serializes PHP false as "" (empty string) in older WP versions
		// and may serialize it as JSON false in newer ones — accept both forms.
		$this->assertMatchesRegularExpression( '/"active"\s*:\s*(false|"")/', $localized_data );
	}

	/**
	 * Test that the base admin stylesheet is enqueued from the built asset path.
	 *
	 * @covers \EDAC\Admin\Enqueue_Admin::enqueue_styles
	 */
	public function testEnqueueStylesEnqueuesTheBuiltAdminStylesheet() {
		global $wp_styles;

		Enqueue_Admin::enqueue_styles();

		$this->assertTrue( wp_style_is( 'edac', 'enqueued' ) );
		$this->assertSame( EDAC_PLUGIN_URL . 'build/css/admin.css', $wp_styles->registered['edac']->src );
		$this->assertSame( EDAC_VERSION, $wp_styles->registered['edac']->ver );
	}

	/**
	 * Test that the issue modal assets do not enqueue outside the post editor.
	 *
	 * @covers \EDAC\Admin\Enqueue_Admin::maybe_enqueue_issue_modal_script
	 */
	public function testIssueModalDoesNotEnqueueOutsideThePostEditor() {
		global $post, $pagenow;
		$post    = $this->factory()->post->create_and_get();
		$pagenow = 'edit.php';

		$this->set_mock_screen( true );

		Enqueue_Admin::maybe_enqueue_issue_modal_script();

		$this->assertFalse( wp_script_is( 'edac-issue-modal', 'enqueued' ) );
		$this->assertFalse( wp_style_is( 'edac-issue-modal', 'enqueued' ) );
	}

	/**
	 * Test that the issue modal assets do not enqueue for a non-scannable post type.
	 *
	 * @covers \EDAC\Admin\Enqueue_Admin::maybe_enqueue_issue_modal_script
	 */
	public function testIssueModalDoesNotEnqueueForANonScannablePostType() {
		update_option( 'edac_post_types', [ 'page' ] );

		global $post, $pagenow;
		$post    = $this->factory()->post->create_and_get( [ 'post_type' => 'post' ] );
		$pagenow = 'post.php';

		$this->set_mock_screen( true );

		Enqueue_Admin::maybe_enqueue_issue_modal_script();

		$this->assertFalse( wp_script_is( 'edac-issue-modal', 'enqueued' ) );
		$this->assertFalse( wp_style_is( 'edac-issue-modal', 'enqueued' ) );
	}

	/**
	 * Test that the issue modal script and styles enqueue on a scannable post editor.
	 *
	 * The modal bundle is shared by the sidebar and other admin areas, so its declared
	 * script dependencies and its built asset paths are a contract other code relies on.
	 *
	 * @covers \EDAC\Admin\Enqueue_Admin::maybe_enqueue_issue_modal_script
	 */
	public function testIssueModalEnqueuesScriptAndStylesForAScannablePost() {
		global $post, $pagenow, $wp_scripts, $wp_styles;
		$post    = $this->factory()->post->create_and_get();
		$pagenow = 'post.php';

		$this->set_mock_screen( true );

		Enqueue_Admin::maybe_enqueue_issue_modal_script();

		$this->assertTrue( wp_script_is( 'edac-issue-modal', 'enqueued' ) );
		$this->assertTrue( wp_style_is( 'edac-issue-modal', 'enqueued' ) );
		$this->assertSame(
			[
				'wp-element',
				'wp-components',
				'wp-i18n',
				'wp-api-fetch',
				'wp-html-entities',
				'wp-a11y',
				'wp-hooks',
				'wp-data',
				'react-jsx-runtime',
			],
			$wp_scripts->registered['edac-issue-modal']->deps
		);
		$this->assertSame( EDAC_PLUGIN_URL . 'build/issueModal.bundle.js', $wp_scripts->registered['edac-issue-modal']->src );
		$this->assertSame( [ 'wp-components' ], $wp_styles->registered['edac-issue-modal']->deps );
		$this->assertSame( EDAC_PLUGIN_URL . 'build/css/issueModal.css', $wp_styles->registered['edac-issue-modal']->src );
	}

	/**
	 * In the Classic editor there is no sidebar, so the modal is given the settings it reads
	 * (edac_sidebar_app) itself; in the block editor it leaves them to the sidebar, which has
	 * them too.
	 *
	 * @covers \EDAC\Admin\Enqueue_Admin::maybe_enqueue_issue_modal_script
	 * @covers \EDAC\Admin\Enqueue_Admin::maybe_enqueue_sidebar_script
	 * @covers \EDAC\Admin\Enqueue_Admin::get_issue_modal_settings
	 */
	public function testIssueModalHasItsSettingsInEitherEditor() {
		global $post, $pagenow, $wp_scripts;
		$post    = $this->factory()->post->create_and_get();
		$pagenow = 'post.php';
		$keys    = [ 'highlightNonce', 'canManageSettings', 'canDismiss', 'canDismissGlobally', 'dismissReasons' ];

		$this->set_mock_screen( false );
		Enqueue_Admin::maybe_enqueue_issue_modal_script();
		$classic = (string) $wp_scripts->get_data( 'edac-issue-modal', 'data' );
		$this->assertStringContainsString( 'var edac_sidebar_app = ', $classic );
		foreach ( $keys as $key ) {
			$this->assertStringContainsString( '"' . $key . '"', $classic );
		}

		wp_dequeue_script( 'edac-issue-modal' );
		wp_deregister_script( 'edac-issue-modal' );
		$this->set_mock_screen( true );
		Enqueue_Admin::maybe_enqueue_issue_modal_script();
		Enqueue_Admin::maybe_enqueue_sidebar_script();
		$this->assertStringNotContainsString( 'edac_sidebar_app', (string) $wp_scripts->get_data( 'edac-issue-modal', 'data' ) );
		$sidebar = (string) $wp_scripts->get_data( 'edac-sidebar', 'data' );
		foreach ( array_merge( $keys, [ 'gutenbergEnabled', 'simplifiedSummaryPrompt' ] ) as $key ) {
			$this->assertStringContainsString( '"' . $key . '"', $sidebar );
		}
	}

	/**
	 * Test that every admin bundle gets a filesystem path for its translations.
	 *
	 * The path is handed to load_script_textdomain(), so a URL in its place
	 * loads no translations at all. The path itself is asserted rather than the
	 * constant it comes from, because the forbidden-function rule allows
	 * EDAC_PLUGIN_URL and cannot catch that mistake.
	 *
	 * @covers \EDAC\Admin\Enqueue_Admin::maybe_enqueue_admin_and_editor_app_scripts
	 * @covers \EDAC\Admin\Enqueue_Admin::maybe_enqueue_sidebar_script
	 * @covers \EDAC\Admin\Enqueue_Admin::maybe_enqueue_sr_only_format
	 * @covers \EDAC\Admin\Enqueue_Admin::maybe_enqueue_issue_modal_script
	 */
	public function testAdminBundlesGetFilesystemTranslationsPaths() {
		global $post, $pagenow, $wp_scripts;
		$post    = $this->factory()->post->create_and_get();
		$pagenow = 'post.php';

		$this->set_mock_screen( true );

		Enqueue_Admin::maybe_enqueue_admin_and_editor_app_scripts();
		Enqueue_Admin::maybe_enqueue_sidebar_script();
		Enqueue_Admin::maybe_enqueue_sr_only_format();
		Enqueue_Admin::maybe_enqueue_issue_modal_script();

		$handles = [ 'edac', 'edac-editor-app', 'edac-sidebar', 'edac-sr-only-format', 'edac-issue-modal' ];

		foreach ( $handles as $handle ) {
			if ( ! isset( $wp_scripts->registered[ $handle ] ) ) {
				$this->fail( "The {$handle} script was not registered." );
			}

			$this->assertSame( EDAC_PLUGIN_DIR . 'languages', $wp_scripts->registered[ $handle ]->translations_path, "The {$handle} script needs a filesystem translations path." );
			$this->assertSame( 'accessibility-checker', $wp_scripts->registered[ $handle ]->textdomain, "The {$handle} script needs its text domain set." );
		}
	}

	/**
	 * Test that the email opt-in assets do not enqueue outside the welcome page.
	 *
	 * @covers \EDAC\Admin\Enqueue_Admin::maybe_enqueue_email_opt_in_script
	 */
	public function testEmailOptInDoesNotEnqueueOutsideTheWelcomePage() {
		global $pagenow;
		$pagenow = 'index.php';

		Enqueue_Admin::maybe_enqueue_email_opt_in_script();

		$this->assertFalse( wp_script_is( 'email-opt-in-form', 'enqueued' ) );
	}

	/**
	 * Test that the email opt-in assets are skipped for a user who already opted in.
	 *
	 * @covers \EDAC\Admin\Enqueue_Admin::maybe_enqueue_email_opt_in_script
	 */
	public function testEmailOptInDoesNotEnqueueForAUserWhoAlreadyOptedIn() {
		$_GET['page'] = 'accessibility_checker';
		update_user_meta( $this->test_admin_user_id, Email_Opt_In::EDAC_USER_OPTIN_META_KEY, 1 );

		Enqueue_Admin::maybe_enqueue_email_opt_in_script();

		$this->assertFalse( wp_script_is( 'email-opt-in-form', 'enqueued' ) );
	}

	/**
	 * Test that the email opt-in assets enqueue on the welcome page before a user opts in.
	 *
	 * @covers \EDAC\Admin\Enqueue_Admin::maybe_enqueue_email_opt_in_script
	 * @covers \EDAC\Admin\Enqueue_Admin::get_current_page_slug
	 */
	public function testEmailOptInEnqueuesOnTheWelcomePage() {
		$_GET['page'] = 'accessibility_checker';

		Enqueue_Admin::maybe_enqueue_email_opt_in_script();

		$this->assertTrue( wp_script_is( 'email-opt-in-form', 'enqueued' ) );
		$this->assertTrue( wp_style_is( 'email-opt-in-form', 'enqueued' ) );
	}

	/**
	 * Helper to get the scanUrl localized for a post whose type is public but not publicly queryable.
	 *
	 * @return string
	 */
	private function get_scan_url_for_non_queryable_post(): string {
		global $post, $pagenow, $wp_scripts;

		register_post_type(
			'edac_not_queryable',
			[
				'public'             => true,
				'publicly_queryable' => false,
			]
		);

		$post    = $this->factory()->post->create_and_get( [ 'post_type' => 'edac_not_queryable' ] );
		$pagenow = 'post.php';

		$this->enqueue_admin::maybe_enqueue_admin_and_editor_app_scripts();

		unregister_post_type( 'edac_not_queryable' );

		$localized_data = $wp_scripts->get_data( 'edac-editor-app', 'data' );
		$this->assertSame( 1, preg_match( '/"scanUrl":("(?:[^"\\\\]|\\\\.)*")/', $localized_data, $matches ) );

		return json_decode( $matches[1] );
	}

	/**
	 * Helper to set a mock current screen with block editor context.
	 *
	 * @param bool $is_block_editor Whether the screen should behave as block editor.
	 */
	private function set_mock_screen( bool $is_block_editor ): void {
		// As of WP 7.0, get_current_screen() requires an actual WP_Screen
		// instance. Use WP_Screen::get() to obtain one without the side effects
		// of set_current_screen() (e.g. setting $hook_suffix, $typenow, firing
		// the current_screen action).
		$GLOBALS['current_screen']                  = WP_Screen::get( 'post' );
		$GLOBALS['current_screen']->is_block_editor = $is_block_editor;
	}
}
