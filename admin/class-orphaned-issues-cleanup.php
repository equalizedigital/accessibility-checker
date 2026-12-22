<?php
/**
 * Scheduled cleanup of orphaned issues and leftover meta on trashed posts.
 *
 * @package Accessibility_Checker
 */

namespace EDAC\Admin;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class Orphaned_Issues_Cleanup
 *
 * @since 1.29.0
 */
class Orphaned_Issues_Cleanup {

	/**
	 * Cron event name.
	 *
	 * @var string
	 */
	const EVENT = 'edac_cleanup_orphaned_issues';

	/**
	 * Max number of posts to cleanup per run.
	 *
	 * @var int
	 */
	const BATCH_LIMIT = 50;

	/**
	 * Batch size for cleanup (overrides BATCH_LIMIT if set).
	 *
	 * @var int|null
	 */
	private ?int $batch_size = null;

	/**
	 * Register hooks.
	 *
	 * @since 1.29.0
	 *
	 * @return void
	 */
	public function init_hooks() {
		self::schedule_event();
		add_action( self::EVENT, [ $this, 'run_cleanup' ] );
	}

	/**
	 * The recurrence interval for the cleanup event.
	 *
	 * @var string
	 */
	const RECURRENCE = 'twicedaily';

	/**
	 * Schedule the cleanup event.
	 *
	 * If the event is already scheduled with a different recurrence,
	 * it will be rescheduled with the current recurrence.
	 *
	 * @since 1.29.0
	 *
	 * @return void
	 */
	public static function schedule_event() {
		$event = wp_get_scheduled_event( self::EVENT );

		if ( $event && self::RECURRENCE === $event->schedule ) {
			return;
		}

		wp_clear_scheduled_hook( self::EVENT );
		wp_schedule_event( time(), self::RECURRENCE, self::EVENT );
	}

	/**
	 * Unschedule the cleanup event.
	 *
	 * @since 1.29.0
	 *
	 * @return void
	 */
	public static function unschedule_event() {
		wp_clear_scheduled_hook( self::EVENT );
	}

	/**
	 * Set a custom batch size for this cleanup instance.
	 *
	 * @since 1.29.0
	 *
	 * @param int $batch_size A custom size of batch to process.
	 * @return void
	 */
	public function set_batch_size( int $batch_size ): void {
		$this->batch_size = $batch_size;
	}

	/**
	 * Get the batch size to use.
	 *
	 * @return int
	 */
	protected function get_batch_size(): int {
		return $this->batch_size ?? self::BATCH_LIMIT;
	}

	/**
	 * Get orphaned post IDs (posts in issues table but not in posts table).
	 *
	 * @since 1.29.0
	 *
	 * @return int[] Array of orphaned post IDs.
	 */
	public function get_orphaned_post_ids(): array {
		global $wpdb;
		$table_name = edac_get_valid_table_name( $wpdb->prefix . 'accessibility_checker' );
		if ( ! $table_name ) {
			return [];
		}

		$scannable_post_types = Settings::get_scannable_post_types();
		if ( empty( $scannable_post_types ) ) {
			// No scannable post types: treat all issues as orphaned for this site.
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
			return $wpdb->get_col(
				$wpdb->prepare(
					'SELECT DISTINCT postid FROM %i WHERE siteid = %d LIMIT %d',
					$table_name,
					get_current_blog_id(),
					$this->get_batch_size()
				)
			);
		}

		// Build placeholders for each post type.
		$placeholders = implode( ',', array_fill( 0, count( $scannable_post_types ), '%s' ) );
		$sql          = "SELECT DISTINCT t.postid
				FROM %i AS t
				LEFT JOIN {$wpdb->posts} AS p ON t.postid = p.ID
				WHERE t.siteid = %d
				AND (p.ID IS NULL OR p.post_type NOT IN ($placeholders))
				LIMIT %d";

		// Build arguments for prepare: table name, site id, ...post types, batch size.
		$args = array_merge(
			[ $sql, $table_name, get_current_blog_id() ],
			$scannable_post_types,
			[ $this->get_batch_size() ]
		);

		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery,WordPress.DB.PreparedSQL.NotPrepared,WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery.NoCaching -- Dynamic placeholders for IN() are required for security and cannot be avoided in this context.
		return $wpdb->get_col( call_user_func_array( [ $wpdb, 'prepare' ], $args ) );
	}

	/**
	 * Delete all issues for a given orphaned post ID.
	 *
	 * @since 1.29.0
	 *
	 * @param int $post_id The orphaned post ID.
	 */
	public function delete_orphaned_post( int $post_id ) {
		Purge_Post_Data::delete_post( $post_id );
	}

	/**
	 * Get IDs of trashed posts that still have Accessibility Checker post meta.
	 *
	 * Trashing a post normally purges its scan data straight away, but posts
	 * trashed before that behaviour existed, or by a path that skipped it,
	 * can keep their `_edac*` meta indefinitely.
	 *
	 * @since 1.54.0
	 *
	 * @return int[] Array of trashed post IDs that still have plugin meta.
	 */
	public function get_trashed_post_ids_with_meta(): array {
		global $wpdb;

		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Batched cleanup query, caching not required.
		$post_ids = $wpdb->get_col(
			$wpdb->prepare(
				"SELECT DISTINCT p.ID
				FROM {$wpdb->posts} AS p
				INNER JOIN {$wpdb->postmeta} AS pm ON pm.post_id = p.ID
				WHERE p.post_status = %s
				AND pm.meta_key LIKE %s
				LIMIT %d",
				'trash',
				$wpdb->esc_like( '_edac' ) . '%',
				$this->get_batch_size()
			)
		);

		return array_map( 'intval', $post_ids );
	}

	/**
	 * Remove leftover plugin data from trashed posts (batch process).
	 *
	 * Each post's status is rechecked just before it is purged, so a post
	 * restored from the trash after the batch was selected keeps its data.
	 *
	 * @since 1.54.0
	 *
	 * @return int[] Array of cleaned trashed post IDs.
	 */
	public function run_trashed_posts_cleanup(): array {
		$cleaned = [];
		foreach ( $this->get_trashed_post_ids_with_meta() as $post_id ) {
			if ( 'trash' !== get_post_status( $post_id ) ) {
				continue;
			}
			Purge_Post_Data::delete_post( $post_id );
			$cleaned[] = $post_id;
		}
		return $cleaned;
	}

	/**
	 * Cleanup orphaned issues and trashed post meta (batch process).
	 *
	 * @since 1.29.0
	 * @modified 1.54.0 Also cleans leftover meta from trashed posts.
	 *
	 * @return int[] Array of deleted orphaned post IDs.
	 */
	public function run_cleanup(): array {
		$this->run_trashed_posts_cleanup();

		$orphaned = $this->get_orphaned_post_ids();
		if ( empty( $orphaned ) ) {
			return [];
		}
		foreach ( $orphaned as $post_id ) {
			$this->delete_orphaned_post( (int) $post_id );
		}
		return $orphaned;
	}
}
