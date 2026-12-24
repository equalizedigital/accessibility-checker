<?php
/**
 * PHPUnit tests for the context printed on page scan requests.
 *
 * @package Accessibility_Checker\Tests
 */

use EDAC\Admin\Update_Database;
use EDAC\Inc\Enqueue_Frontend;

require_once __DIR__ . '/TestHelpers/is-shop-stub.php';

/**
 * Class ScanContextTest
 */
class ScanContextTest extends WP_UnitTestCase {

	/**
	 * Create the issues table, which saving scan results writes to.
	 */
	public function set_up() {
		parent::set_up();
		( new Update_Database() )->edac_update_database();
	}

	/**
	 * Leave no scan flag or enqueued handle behind.
	 */
	public function tear_down() {
		unset( $_GET['edac_pageScanner'], $GLOBALS['edac_test_is_shop'] );
		wp_dequeue_script( 'edac-scan-context' );
		wp_deregister_script( 'edac-scan-context' );
		parent::tear_down();
	}

	/**
	 * The localized data printed for the handle.
	 *
	 * @return string
	 */
	private function printed_data(): string {
		return (string) wp_scripts()->get_data( 'edac-scan-context', 'data' );
	}

	/**
	 * A page scan request of a post gets that post's ID.
	 */
	public function test_a_scan_request_names_the_post_shown(): void {
		$post_id = self::factory()->post->create();
		$this->go_to( get_permalink( $post_id ) );
		$_GET['edac_pageScanner'] = '1';

		Enqueue_Frontend::maybe_enqueue_scan_context();

		$this->assertTrue( wp_script_is( 'edac-scan-context', 'enqueued' ) );
		$this->assertStringContainsString( '"postId":"' . $post_id . '"', $this->printed_data() );
		$this->assertStringContainsString( '"is404":""', $this->printed_data() );
	}

	/**
	 * A page scan request that lands on WordPress's not-found page says so.
	 */
	public function test_a_scan_request_for_a_missing_page_says_it_is_a_404(): void {
		// A post ID that does not exist is a 404 whatever the permalink structure is.
		$this->go_to( home_url( '/?p=999999999' ) );
		$_GET['edac_pageScanner'] = '1';

		Enqueue_Frontend::maybe_enqueue_scan_context();

		$this->assertStringContainsString( '"is404":"1"', $this->printed_data() );
		$this->assertStringContainsString( '"postId":"0"', $this->printed_data() );
	}

	/**
	 * The page that shows the latest posts names itself, not the first post of the list.
	 */
	public function test_the_posts_page_names_itself(): void {
		$posts_page = self::factory()->post->create( [ 'post_type' => 'page' ] );
		self::factory()->post->create();
		update_option( 'show_on_front', 'page' );
		update_option( 'page_for_posts', $posts_page );
		$this->go_to( get_permalink( $posts_page ) );
		$_GET['edac_pageScanner'] = '1';

		Enqueue_Frontend::maybe_enqueue_scan_context();

		$this->assertStringContainsString( '"postId":"' . $posts_page . '"', $this->printed_data() );
		$this->assertStringContainsString( '"virtualItemId":"0"', $this->printed_data() );

		delete_option( 'page_for_posts' );
		update_option( 'show_on_front', 'posts' );
	}

	/**
	 * An archive with no stand-in page names nothing, not the first post of its list.
	 */
	public function test_an_archive_without_a_stand_in_names_no_post(): void {
		global $post;

		$category = self::factory()->category->create();
		$listed   = self::factory()->post->create( [ 'post_category' => [ $category ] ] );
		$this->go_to( get_category_link( $category ) );
		$_GET['edac_pageScanner'] = '1';

		// WordPress points the global post at the first of the list, which the context must not pick up.
		$this->assertSame( $listed, $post->ID );

		Enqueue_Frontend::maybe_enqueue_scan_context();

		$this->assertStringContainsString( '"postId":"0"', $this->printed_data() );
		$this->assertStringContainsString( '"virtualItemId":"0"', $this->printed_data() );
	}

	/**
	 * WooCommerce's Shop page is also the product archive, and is queued as both. It must not name the archive's
	 * stand-in ID, or the scan of the page itself is taken for a redirect.
	 */
	public function test_the_shop_page_names_no_stand_in(): void {
		$category = self::factory()->category->create();
		self::factory()->post->create( [ 'post_category' => [ $category ] ] );
		$this->go_to( get_category_link( $category ) );
		$_GET['edac_pageScanner'] = '1';
		add_filter(
			'edac_filter_frontend_highlight_post_id',
			static function () {
				return 123456;
			}
		);

		// An ordinary archive names its stand-in.
		Enqueue_Frontend::maybe_enqueue_scan_context();
		$this->assertStringContainsString( '"virtualItemId":"123456"', $this->printed_data() );

		wp_deregister_script( 'edac-scan-context' );
		$GLOBALS['edac_test_is_shop'] = true;

		Enqueue_Frontend::maybe_enqueue_scan_context();

		$this->assertStringContainsString( '"postId":"0"', $this->printed_data() );
		$this->assertStringContainsString( '"virtualItemId":"0"', $this->printed_data() );
	}

	/**
	 * Nothing is added for a visitor.
	 */
	public function test_an_ordinary_request_gets_no_scan_context(): void {
		$post_id = self::factory()->post->create();
		$this->go_to( get_permalink( $post_id ) );

		Enqueue_Frontend::maybe_enqueue_scan_context();

		$this->assertFalse( wp_script_is( 'edac-scan-context', 'enqueued' ) );
	}

	/**
	 * Saving scan results for a post whose status is no longer scanned is refused when the request is from a full site scan.
	 */
	public function test_a_full_site_scan_save_for_an_unscanned_status_is_refused(): void {
		// Posts are one of the scanned post types, so only the status can make the save be refused.
		update_option( 'edac_post_types', [ 'post' ] );
		$post_id = self::factory()->post->create( [ 'post_status' => 'trash' ] );
		wp_set_current_user( self::factory()->user->create( [ 'role' => 'administrator' ] ) );

		$request = new WP_REST_Request( 'POST', '/accessibility-checker/v1/post-scan-results/' . $post_id );
		$request->set_param( 'violations', [] );
		$request->set_param( 'edacpScanToken', 'lease-token' );

		$response = rest_get_server()->dispatch( $request );

		$this->assertSame( 409, $response->get_status() );
	}

	/**
	 * A full site scan save for a post that is still scanned goes through.
	 */
	public function test_a_full_site_scan_save_for_a_scanned_status_is_accepted(): void {
		update_option( 'edac_post_types', [ 'post' ] );
		$post_id = self::factory()->post->create( [ 'post_status' => 'publish' ] );
		wp_set_current_user( self::factory()->user->create( [ 'role' => 'administrator' ] ) );

		$request = new WP_REST_Request( 'POST', '/accessibility-checker/v1/post-scan-results/' . $post_id );
		$request->set_param( 'violations', [] );
		$request->set_param( 'edacpScanToken', 'lease-token' );

		$response = rest_get_server()->dispatch( $request );

		$this->assertSame( 200, $response->get_status() );
	}

	/**
	 * A save without the full site scan's token, as the editor sends, is not refused for the post's status.
	 */
	public function test_a_save_without_a_scan_token_is_not_refused_for_its_status(): void {
		update_option( 'edac_post_types', [ 'post' ] );
		$post_id = self::factory()->post->create( [ 'post_status' => 'trash' ] );
		wp_set_current_user( self::factory()->user->create( [ 'role' => 'administrator' ] ) );

		$request = new WP_REST_Request( 'POST', '/accessibility-checker/v1/post-scan-results/' . $post_id );
		$request->set_param( 'violations', [] );

		$response = rest_get_server()->dispatch( $request );

		$this->assertSame( 200, $response->get_status() );
	}
}
