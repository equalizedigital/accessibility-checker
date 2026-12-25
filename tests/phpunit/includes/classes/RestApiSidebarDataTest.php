<?php
/**
 * REST API sidebar data behavior tests.
 *
 * @package Accessibility_Checker
 */

use EDAC\Inc\REST_Api;
use EDAC\Admin\Update_Database;

/**
 * Tests for REST_Api sidebar data helpers.
 *
 * @group rest
 */
class RestApiSidebarDataTest extends WP_UnitTestCase {
	/**
	 * Admin user ID.
	 *
	 * @var int
	 */
	protected static $admin_id;

	/**
	 * Limited user ID (subscriber with edit_posts capability).
	 *
	 * @var int
	 */
	protected static $limited_id;

	/**
	 * Post ID used for tests.
	 *
	 * @var int
	 */
	protected static $post_id;

	/**
	 * REST server instance for dispatching requests.
	 *
	 * @var WP_REST_Server|null
	 */
	private $server;

	/**
	 * Added filter callback reference for cleanup.
	 *
	 * @var callable|null
	 */
	private $rules_filter;

	/**
	 * Create shared fixtures for this test class.
	 *
	 * @param WP_UnitTest_Factory $factory Factory instance.
	 * @return void
	 */
	public static function wpSetUpBeforeClass( $factory ) {
		update_option( 'edac_post_types', [ 'post' ] );

		// Ensure plugin DB table exists for tests.
		( new Update_Database() )->edac_update_database();

		self::$admin_id   = $factory->user->create( [ 'role' => 'administrator' ] );
		self::$limited_id = $factory->user->create( [ 'role' => 'subscriber' ] );
		// Give limited user edit_posts but not edit_others_posts so they cannot edit admin's post.
		$user = new \WP_User( self::$limited_id );
		$user->add_cap( 'edit_posts' );

		self::$post_id = $factory->post->create(
			[
				'post_type'    => 'post',
				'post_status'  => 'publish',
				'post_author'  => self::$admin_id,
				'post_title'   => 'Sidebar Data Post',
				'post_content' => '<p>Content for sidebar data tests.</p>',
			]
		);
	}

	/**
	 * Set up before each test.
	 */
	protected function setUp(): void {
		parent::setUp();
		do_action( 'init' );
		do_action( 'rest_api_init' );
		$this->server = rest_get_server();
		wp_set_current_user( self::$admin_id );
	}

	/**
	 * Clean up after each test.
	 */
	protected function tearDown(): void {
		delete_post_meta( self::$post_id, '_edac_simplified_summary' );

		global $wpdb;
		$table_name = edac_get_valid_table_name( $wpdb->prefix . 'accessibility_checker' );
		if ( $table_name ) {
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
			$wpdb->delete( $table_name, [ 'postid' => self::$post_id ], [ '%d' ] );
		}

		if ( $this->rules_filter ) {
			remove_filter( 'edac_filter_register_rules', $this->rules_filter );
			$this->rules_filter = null;
		}

		wp_set_current_user( 0 );
		parent::tearDown();
	}

	/**
	 * Verify get_summary_data returns zeroed counts when the post has no issues.
	 */
	public function test_get_summary_data_returns_defaults() {
		$api     = new REST_Api();
		$method  = $this->get_private_method( $api, 'get_summary_data' );
		$summary = $method->invoke( $api, self::$post_id );

		foreach ( [ 'errors', 'contrast_errors', 'warnings', 'ignored' ] as $key ) {
			$this->assertSame( 0, $summary[ $key ], $key );
		}
	}

	/**
	 * Verify get_summary_data regenerates the summary instead of returning stale meta.
	 */
	public function test_get_summary_data_ignores_stale_meta() {
		update_post_meta(
			self::$post_id,
			'_edac_summary',
			[
				'passed_tests'    => 5,
				'errors'          => 99,
				'contrast_errors' => 1,
				'warnings'        => 3,
				'ignored'         => 4,
				'readability'     => 7,
			]
		);

		$api    = new REST_Api();
		$method = $this->get_private_method( $api, 'get_summary_data' );
		$result = $method->invoke( $api, self::$post_id );

		$this->assertSame( 0, $result['errors'] );
		$this->assertSame( 0, $result['ignored'] );
		$this->assertSame( $result['errors'], get_post_meta( self::$post_id, '_edac_summary', true )['errors'] );
	}

	/**
	 * Verify that only simplified summaries above ninth grade fail.
	 *
	 * @dataProvider data_readability_grade_threshold
	 *
	 * @param int  $word_count     Number of one-syllable words in the test summary.
	 * @param int  $expected_grade Expected normalized Flesch-Kincaid grade.
	 * @param bool $expected_failed Whether the summary should fail the threshold.
	 */
	public function test_get_readability_data_uses_above_ninth_grade_threshold( int $word_count, int $expected_grade, bool $expected_failed ) {
		$simplified_summary = str_repeat( 'cat ', $word_count - 1 ) . 'cat.';
		update_post_meta( self::$post_id, '_edac_simplified_summary', $simplified_summary );

		$api    = new REST_Api();
		$method = $this->get_private_method( $api, 'get_readability_data' );
		$data   = $method->invoke( $api, self::$post_id );

		$this->assertSame( $expected_grade, $data['simplified_summary_grade'] );
		$this->assertSame( $expected_failed, $data['simplified_summary_grade_failed'] );
	}

	/**
	 * Data provider for the ninth-grade boundary.
	 *
	 * @return array<string, array{int, int, bool}>
	 */
	public static function data_readability_grade_threshold(): array {
		return [
			'grade 9 passes' => [ 33, 9, false ],
			'grade 10 fails' => [ 36, 10, true ],
		];
	}

	/**
	 * Ensure get_details_data returns counts and passes rules without rows.
	 */
	public function test_get_details_data_counts_and_passed_rules() {
		global $wpdb;
		$table_name = edac_get_valid_table_name( $wpdb->prefix . 'accessibility_checker' );
		$this->assertNotNull( $table_name, 'Expected accessibility_checker table to exist for tests.' );

		list( $error_rule, $warning_rule ) = $this->get_sample_rules();

		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
		$wpdb->insert(
			$table_name,
			[
				'siteid'        => get_current_blog_id(),
				'rule'          => $error_rule['slug'],
				'postid'        => self::$post_id,
				'object'        => '<div></div>',
				'ruletype'      => 'error',
				'ignre'         => 0,
				'ignre_user'    => null,
				'ignre_date'    => null,
				'ignre_comment' => null,
			],
			[
				'%d',
				'%s',
				'%d',
				'%s',
				'%s',
				'%d',
				'%s',
				'%s',
				'%s',
			]
		);

		$api    = new REST_Api();
		$method = $this->get_private_method( $api, 'get_details_data' );
		$data   = $method->invoke( $api, self::$post_id );

		$this->assertArrayHasKey( 'errors', $data );
		$this->assertArrayHasKey( 'warnings', $data );
		$this->assertArrayHasKey( 'passed', $data );

		$this->assertNotEmpty( $data['errors'] );
		$first_error = $data['errors'][0];
		$this->assertSame( $error_rule['slug'], $first_error['slug'] );
		$this->assertSame( 1, $first_error['count'] );

		if ( $warning_rule ) {
			$passed_slugs = wp_list_pluck( $data['passed'], 'slug' );
			$this->assertContains( $warning_rule['slug'], $passed_slugs );
		}
	}

	/**
	 * Verify sidebar-data endpoint returns combined data structure.
	 */
	public function test_get_sidebar_data_endpoint_returns_payload() {
		$this->mock_rules(
			[
				[
					'slug'      => 'test_error',
					'rule_type' => 'error',
				],
			]
		);

		$request = new WP_REST_Request( 'GET', '/accessibility-checker/v1/sidebar-data/' . self::$post_id );
		$request->set_param( 'id', self::$post_id );
		$response = $this->server->dispatch( $request );

		$this->assertSame( 200, $response->get_status() );
		$data = $response->get_data();

		$this->assertTrue( $data['success'] );
		$this->assertArrayHasKey( 'data', $data );
		$this->assertArrayHasKey( 'summary', $data['data'] );
		$this->assertArrayHasKey( 'details', $data['data'] );
		$this->assertArrayHasKey( 'readability', $data['data'] );
		$this->assertSame( self::$post_id, $data['data']['post_id'] );
	}

	/**
	 * Verify permissions for sidebar-data endpoint.
	 */
	public function test_get_sidebar_data_endpoint_permissions() {
		$this->assertNotNull( $this->server );

		// Admin can GET sidebar data for the post they own.
		wp_set_current_user( self::$admin_id );
		$request = new \WP_REST_Request( 'GET', '/accessibility-checker/v1/sidebar-data/' . self::$post_id );
		$request->set_param( 'id', self::$post_id );
		$response = $this->server->dispatch( $request );
		$this->assertSame( 200, $response->get_status(), 'Admin should be allowed to access sidebar data for their post.' );
		$data = $response->get_data();
		$this->assertIsArray( $data );
		$this->assertArrayHasKey( 'success', $data );
		$this->assertTrue( $data['success'] );

		// Limited user cannot GET sidebar data for the admin-owned post.
		wp_set_current_user( self::$limited_id );
		$request2 = new \WP_REST_Request( 'GET', '/accessibility-checker/v1/sidebar-data/' . self::$post_id );
		$request2->set_param( 'id', self::$post_id );
		$response2 = $this->server->dispatch( $request2 );
		$this->assertSame( 403, $response2->get_status(), 'Limited user must not be allowed to access sidebar data for another user\'s post.' );
	}

	/**
	 * Verify that a limited user can access sidebar data for their own post.
	 */
	public function test_limited_user_can_access_own_post_sidebar_data() {
		wp_set_current_user( self::$limited_id );
		$own_post_id = self::factory()->post->create(
			[
				'post_type'   => 'post',
				'post_status' => 'draft',
				'post_author' => self::$limited_id,
			]
		);

		$request = new \WP_REST_Request( 'GET', '/accessibility-checker/v1/sidebar-data/' . $own_post_id );
		$request->set_param( 'id', $own_post_id );
		$response = $this->server->dispatch( $request );
		$this->assertSame( 200, $response->get_status(), 'Limited user should be allowed to access sidebar data for their own post.' );
		$data = $response->get_data();
		$this->assertIsArray( $data );
		$this->assertArrayHasKey( 'success', $data );
		$this->assertTrue( $data['success'] );
		$this->assertArrayHasKey( 'data', $data );
		$this->assertSame( $own_post_id, $data['data']['post_id'] );
	}

	/**
	 * Verify sidebar-data endpoint returns proper HTTP status codes for different scenarios.
	 */
	public function test_get_sidebar_data_endpoint_status_codes() {
		wp_set_current_user( self::$admin_id );

		// 200 OK for successful request.
		$request = new \WP_REST_Request( 'GET', '/accessibility-checker/v1/sidebar-data/' . self::$post_id );
		$request->set_param( 'id', self::$post_id );
		$response = $this->server->dispatch( $request );
		$this->assertSame( 200, $response->get_status(), 'Should return 200 for successful request.' );

		// 403 Forbidden when user lacks edit_post capability.
		wp_set_current_user( self::$limited_id );
		$request2 = new \WP_REST_Request( 'GET', '/accessibility-checker/v1/sidebar-data/' . self::$post_id );
		$request2->set_param( 'id', self::$post_id );
		$response2 = $this->server->dispatch( $request2 );
		$this->assertSame( 403, $response2->get_status(), 'Should return 403 when user cannot edit post.' );
	}

	/**
	 * Helper to expose private methods via reflection.
	 *
	 * @param object $instance Class instance.
	 * @param string $method   Method name.
	 *
	 * @return \ReflectionMethod
	 */
	private function get_private_method( $instance, $method ) {
		$ref = new \ReflectionMethod( $instance, $method );
		$ref->setAccessible( true );
		return $ref;
	}

	/**
	 * Helper to mock rule registry via filter.
	 *
	 * @param array $rules Rules to return from edac_register_rules.
	 * @return void
	 */
	private function mock_rules( array $rules ) {
		$this->rules_filter = function () use ( $rules ) {
			return $rules;
		};
		add_filter( 'edac_filter_register_rules', $this->rules_filter, 10, 0 );
	}

	/**
	 * Helper to fetch a sample error and warning rule from the registry.
	 *
	 * @return array{0:array,1:?array}
	 */
	private function get_sample_rules(): array {
		$rules        = edac_register_rules();
		$error_rule   = null;
		$warning_rule = null;

		foreach ( $rules as $rule ) {
			if ( 'error' === ( $rule['rule_type'] ?? null ) && ! $error_rule ) {
				$error_rule = $rule;
			}
			if ( 'warning' === ( $rule['rule_type'] ?? null ) && ! $warning_rule ) {
				$warning_rule = $rule;
			}
			if ( $error_rule && $warning_rule ) {
				break;
			}
		}

		// Ensure we at least have one error rule for tests.
		$this->assertNotNull( $error_rule, 'Expected at least one error rule.' );

		return [ $error_rule, $warning_rule ];
	}
}
