<?php
/**
 * Tests for the scheduled orphaned issues cleanup.
 *
 * @package Accessibility_Checker
 */

use EDAC\Admin\Orphaned_Issues_Cleanup;
use EqualizeDigital\AccessibilityChecker\Tests\TestHelpers\DatabaseHelpers;

/**
 * Tests for Orphaned_Issues_Cleanup.
 *
 * @covers \EDAC\Admin\Orphaned_Issues_Cleanup::init_hooks
 * @covers \EDAC\Admin\Orphaned_Issues_Cleanup::schedule_event
 * @covers \EDAC\Admin\Orphaned_Issues_Cleanup::get_orphaned_post_ids
 * @covers \EDAC\Admin\Orphaned_Issues_Cleanup::run_cleanup
 * @covers \EDAC\Admin\Orphaned_Issues_Cleanup::get_trashed_post_ids_with_meta
 * @covers \EDAC\Admin\Orphaned_Issues_Cleanup::run_trashed_posts_cleanup
 */
class OrphanedIssuesCleanupTest extends WP_UnitTestCase {

	/**
	 * The class under test.
	 *
	 * @var Orphaned_Issues_Cleanup
	 */
	private $cleanup;

	/**
	 * The plugin issues table name.
	 *
	 * @var string
	 */
	private $table_name;

	/**
	 * Create the plugin table and the class under test.
	 */
	public function setUp(): void {
		global $wpdb;

		$this->table_name = $wpdb->prefix . 'accessibility_checker';
		$this->cleanup    = new Orphaned_Issues_Cleanup();

		// Create the table before the parent setUp so its per-test transaction
		// is not implicitly committed by the table DDL.
		DatabaseHelpers::create_table();

		// The issues table is shared between test classes and survives the
		// per-test transaction rollback, so clear this site's rows to keep the
		// orphan detection order-independent.
		$wpdb->delete( // phpcs:ignore WordPress.DB.DirectDatabaseQuery -- clearing prior fixtures for this test class.
			$this->table_name,
			[ 'siteid' => get_current_blog_id() ],
			[ '%d' ]
		);

		parent::setUp();
	}

	/**
	 * Remove the fixtures created by these tests.
	 */
	public function tearDown(): void {
		delete_option( 'edac_post_types' );
		wp_clear_scheduled_hook( Orphaned_Issues_Cleanup::EVENT );
		DatabaseHelpers::drop_table();

		parent::tearDown();
	}

	/**
	 * Insert an issue row straight into the plugin table.
	 *
	 * @param int      $post_id The post id the issue is stored against.
	 * @param string   $type    The post type recorded with the issue.
	 * @param int|null $site_id The blog id, defaults to the current blog.
	 */
	private function insert_issue( int $post_id, string $type = 'post', ?int $site_id = null ): void {
		global $wpdb;

		$wpdb->insert( // phpcs:ignore WordPress.DB.DirectDatabaseQuery -- direct insert is the test fixture.
			$this->table_name,
			[
				'postid'        => $post_id,
				'siteid'        => $site_id ?? get_current_blog_id(),
				'type'          => $type,
				'rule'          => 'empty_link',
				'ruletype'      => 'error',
				'object'        => '<a></a>',
				'recordcheck'   => 1,
				'user'          => 0,
				'ignre'         => 0,
				'ignre_user'    => null,
				'ignre_date'    => null,
				'ignre_comment' => null,
				'ignre_global'  => 0,
			]
		);
	}

	/**
	 * Count the issue rows stored for a post.
	 *
	 * @param int $post_id The post id to count rows for.
	 * @return int
	 */
	private function count_issues_for( int $post_id ): int {
		global $wpdb;

		// The count is returned as a string, so cast it for comparisons.
		return (int) $wpdb->get_var( // phpcs:ignore WordPress.DB.DirectDatabaseQuery -- counting the test fixture rows.
			$wpdb->prepare( 'SELECT COUNT(*) FROM %i WHERE postid = %d', $this->table_name, $post_id )
		);
	}

	/**
	 * Registering the hooks schedules the event and adds the cleanup callback.
	 */
	public function test_init_hooks_schedules_the_event_and_adds_the_callback(): void {
		wp_clear_scheduled_hook( Orphaned_Issues_Cleanup::EVENT );

		$this->cleanup->init_hooks();

		$this->assertNotFalse( wp_next_scheduled( Orphaned_Issues_Cleanup::EVENT ) );
		$this->assertSame( 10, has_action( Orphaned_Issues_Cleanup::EVENT, [ $this->cleanup, 'run_cleanup' ] ) );
	}

	/**
	 * An event already scheduled with the expected recurrence is left alone.
	 */
	public function test_schedule_event_leaves_an_existing_event_alone(): void {
		wp_clear_scheduled_hook( Orphaned_Issues_Cleanup::EVENT );
		$timestamp = time() + HOUR_IN_SECONDS;
		wp_schedule_event( $timestamp, Orphaned_Issues_Cleanup::RECURRENCE, Orphaned_Issues_Cleanup::EVENT );

		Orphaned_Issues_Cleanup::schedule_event();

		$this->assertSame( $timestamp, wp_next_scheduled( Orphaned_Issues_Cleanup::EVENT ) );
	}

	/**
	 * An event scheduled with a different recurrence is rescheduled.
	 */
	public function test_schedule_event_reschedules_a_stale_recurrence(): void {
		wp_clear_scheduled_hook( Orphaned_Issues_Cleanup::EVENT );
		wp_schedule_event( time() + HOUR_IN_SECONDS, 'hourly', Orphaned_Issues_Cleanup::EVENT );

		Orphaned_Issues_Cleanup::schedule_event();

		$event = wp_get_scheduled_event( Orphaned_Issues_Cleanup::EVENT );
		$this->assertNotFalse( $event );
		$this->assertSame( Orphaned_Issues_Cleanup::RECURRENCE, $event->schedule );
	}

	/**
	 * The event is created when nothing is scheduled.
	 */
	public function test_schedule_event_creates_the_event_when_it_is_missing(): void {
		wp_clear_scheduled_hook( Orphaned_Issues_Cleanup::EVENT );

		Orphaned_Issues_Cleanup::schedule_event();

		$event = wp_get_scheduled_event( Orphaned_Issues_Cleanup::EVENT );
		$this->assertNotFalse( $event );
		$this->assertSame( Orphaned_Issues_Cleanup::RECURRENCE, $event->schedule );
	}

	/**
	 * Nothing is deleted when every issue belongs to a scannable post.
	 */
	public function test_run_cleanup_reports_nothing_to_do_for_scannable_posts(): void {
		update_option( 'edac_post_types', [ 'post' ] );
		$post = self::factory()->post->create_and_get( [ 'post_type' => 'post' ] );
		$this->insert_issue( $post->ID );

		$this->assertSame( [], $this->cleanup->run_cleanup() );
		$this->assertSame( 1, $this->count_issues_for( $post->ID ) );
	}

	/**
	 * Issues for posts that no longer exist are deleted.
	 */
	public function test_run_cleanup_deletes_issues_for_missing_posts(): void {
		update_option( 'edac_post_types', [ 'post' ] );
		$post      = self::factory()->post->create_and_get( [ 'post_type' => 'post' ] );
		$orphan_id = 987654;
		$this->insert_issue( $orphan_id );
		$this->insert_issue( $post->ID );

		// The ids come back from the database as strings, so compare the cast values.
		$this->assertSame( [ $orphan_id ], array_map( 'intval', $this->cleanup->run_cleanup() ) );
		$this->assertSame( 0, $this->count_issues_for( $orphan_id ) );
		$this->assertSame( 1, $this->count_issues_for( $post->ID ) );
	}

	/**
	 * Issues for posts whose type is no longer scannable are deleted.
	 */
	public function test_run_cleanup_deletes_issues_for_unscannable_post_types(): void {
		update_option( 'edac_post_types', [ 'post' ] );
		$page = self::factory()->post->create_and_get( [ 'post_type' => 'page' ] );
		$this->insert_issue( $page->ID, 'page' );

		$this->assertSame( [ $page->ID ], array_map( 'intval', $this->cleanup->run_cleanup() ) );
		$this->assertSame( 0, $this->count_issues_for( $page->ID ) );
	}

	/**
	 * Orphan detection is scoped to the current site and honours the batch size.
	 */
	public function test_get_orphaned_post_ids_limits_to_the_site_and_batch_size(): void {
		update_option( 'edac_post_types', [ 'post' ] );
		$this->insert_issue( 987651 );
		$this->insert_issue( 987652 );
		$this->insert_issue( 987653, 'post', get_current_blog_id() + 1 );

		$this->cleanup->set_batch_size( 5 );
		$this->assertEqualsCanonicalizing( [ 987651, 987652 ], array_map( 'intval', $this->cleanup->get_orphaned_post_ids() ) );

		$this->cleanup->set_batch_size( 1 );
		$this->assertCount( 1, $this->cleanup->get_orphaned_post_ids() );
	}

	/**
	 * With no scannable post types configured every issue is treated as orphaned.
	 */
	public function test_get_orphaned_post_ids_falls_back_to_all_issues_without_scannable_post_types(): void {
		delete_option( 'edac_post_types' );
		$post = self::factory()->post->create_and_get( [ 'post_type' => 'post' ] );
		$this->insert_issue( $post->ID );

		$this->assertSame( [ $post->ID ], array_map( 'intval', $this->cleanup->get_orphaned_post_ids() ) );
	}

	/**
	 * Plugin meta left on trashed posts is removed by the scheduled cleanup.
	 */
	public function test_run_cleanup_removes_plugin_meta_from_trashed_posts(): void {
		update_option( 'edac_post_types', [ 'post' ] );
		$trashed = self::factory()->post->create_and_get( [ 'post_status' => 'trash' ] );
		$live    = self::factory()->post->create_and_get( [ 'post_status' => 'publish' ] );
		foreach ( [ $trashed->ID, $live->ID ] as $post_id ) {
			update_post_meta( $post_id, '_edac_summary', [ 'passed_tests' => 1 ] );
			update_post_meta( $post_id, '_edac_issue_density', 2 );
			update_post_meta( $post_id, 'unrelated_meta', 'keep' );
		}

		$this->cleanup->run_cleanup();

		$this->assertSame( '', get_post_meta( $trashed->ID, '_edac_summary', true ) );
		$this->assertSame( '', get_post_meta( $trashed->ID, '_edac_issue_density', true ) );
		$this->assertSame( 'keep', get_post_meta( $trashed->ID, 'unrelated_meta', true ) );
		$this->assertSame( 2, (int) get_post_meta( $live->ID, '_edac_issue_density', true ) );
	}

	/**
	 * Only trashed posts that still have plugin meta are picked up, within the batch size.
	 */
	public function test_get_trashed_post_ids_with_meta_only_returns_trashed_posts_with_plugin_meta(): void {
		$with_meta    = self::factory()->post->create( [ 'post_status' => 'trash' ] );
		$second       = self::factory()->post->create( [ 'post_status' => 'trash' ] );
		$without_meta = self::factory()->post->create( [ 'post_status' => 'trash' ] );
		$published    = self::factory()->post->create( [ 'post_status' => 'publish' ] );
		update_post_meta( $with_meta, '_edac_summary', 'x' );
		update_post_meta( $second, '_edacp_something', 'x' );
		update_post_meta( $without_meta, 'other_meta', 'x' );
		update_post_meta( $published, '_edac_summary', 'x' );

		$this->assertEqualsCanonicalizing( [ $with_meta, $second ], $this->cleanup->get_trashed_post_ids_with_meta() );

		$this->cleanup->set_batch_size( 1 );
		$this->assertCount( 1, $this->cleanup->get_trashed_post_ids_with_meta() );
	}

	/**
	 * Issue rows stored for a trashed post are removed along with its meta.
	 */
	public function test_run_trashed_posts_cleanup_also_removes_issue_rows(): void {
		$trashed = self::factory()->post->create( [ 'post_status' => 'trash' ] );
		update_post_meta( $trashed, '_edac_summary', 'x' );
		$this->insert_issue( $trashed );

		$this->assertSame( [ $trashed ], $this->cleanup->run_trashed_posts_cleanup() );
		$this->assertSame( 0, $this->count_issues_for( $trashed ) );
		$this->assertSame( [], $this->cleanup->get_trashed_post_ids_with_meta() );
	}

	/**
	 * A post restored after the batch was selected is skipped and keeps its data.
	 */
	public function test_run_trashed_posts_cleanup_skips_posts_restored_after_selection(): void {
		$still_trashed = self::factory()->post->create( [ 'post_status' => 'trash' ] );
		$restored      = self::factory()->post->create( [ 'post_status' => 'publish' ] );
		foreach ( [ $still_trashed, $restored ] as $post_id ) {
			update_post_meta( $post_id, '_edac_summary', 'x' );
			$this->insert_issue( $post_id );
		}

		// Simulate the batch having been selected while both posts were still in the trash.
		$cleanup = new class( [ $still_trashed, $restored ] ) extends Orphaned_Issues_Cleanup {
			/**
			 * The stale batch of post IDs.
			 *
			 * @var int[]
			 */
			private $batch;

			/**
			 * Store the stale batch.
			 *
			 * @param int[] $batch Post IDs selected before one was restored.
			 */
			public function __construct( array $batch ) {
				$this->batch = $batch;
			}

			/**
			 * Return the stale batch instead of querying.
			 *
			 * @return int[]
			 */
			public function get_trashed_post_ids_with_meta(): array {
				return $this->batch;
			}
		};

		$this->assertSame( [ $still_trashed ], $cleanup->run_trashed_posts_cleanup() );
		$this->assertSame( '', get_post_meta( $still_trashed, '_edac_summary', true ) );
		$this->assertSame( 0, $this->count_issues_for( $still_trashed ) );
		$this->assertSame( 'x', get_post_meta( $restored, '_edac_summary', true ) );
		$this->assertSame( 1, $this->count_issues_for( $restored ) );
	}
}
