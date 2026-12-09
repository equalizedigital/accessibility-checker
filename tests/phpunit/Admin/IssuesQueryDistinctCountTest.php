<?php
/**
 * Tests for Issues_Query::distinct_count().
 *
 * @package Accessibility_Checker
 */

use EDAC\Admin\Issues_Query;

/**
 * Class IssuesQueryDistinctCountTest
 *
 * Covers Issues_Query counting, filtering and ignore-state handling.
 *
 * @group scans-stats
 */
class IssuesQueryDistinctCountTest extends WP_UnitTestCase {

	/**
	 * Name of the issues table.
	 *
	 * @var string
	 */
	private $table;

	/**
	 * Create an issues table to test against.
	 */
	public function setUp(): void {
		global $wpdb;
		parent::setUp();

		$this->table = $wpdb->prefix . 'accessibility_checker';

		// phpcs:disable WordPress.DB -- Test-only table setup.
		$wpdb->query( "DROP TABLE IF EXISTS {$this->table}" );
		$wpdb->query(
			"CREATE TABLE {$this->table} (
				id bigint(20) NOT NULL AUTO_INCREMENT,
				postid bigint(20) NOT NULL,
				siteid bigint(20) NOT NULL,
				type text NOT NULL,
				rule text NOT NULL,
				ruletype text NOT NULL,
				object mediumtext NOT NULL,
				ignre mediumint(9) NOT NULL DEFAULT 0,
				ignre_global mediumint(9) NOT NULL DEFAULT 0,
				PRIMARY KEY (id)
			)"
		);
		// phpcs:enable WordPress.DB
	}

	/**
	 * Drop the test table.
	 */
	public function tearDown(): void {
		global $wpdb;
		// phpcs:ignore WordPress.DB -- Test-only table teardown.
		$wpdb->query( "DROP TABLE IF EXISTS {$this->table}" );
		parent::tearDown();
	}

	/**
	 * Insert an issue row.
	 *
	 * @param string $rule      Rule slug.
	 * @param string $markup    Object markup.
	 * @param int    $post_id   Post the issue belongs to.
	 * @param int    $dismissed 1 when the issue is dismissed.
	 * @param string $ruletype  Rule type, error or warning.
	 * @param string $type      Post type the issue was found on.
	 * @return void
	 */
	private function add_issue( string $rule, string $markup, int $post_id = 1, int $dismissed = 0, string $ruletype = 'error', string $type = 'post' ): void {
		global $wpdb;
		$wpdb->insert( // phpcs:ignore WordPress.DB -- Test data.
			$this->table,
			[
				'postid'       => $post_id,
				'siteid'       => get_current_blog_id(),
				'type'         => $type,
				'rule'         => $rule,
				'ruletype'     => $ruletype,
				'object'       => $markup,
				'ignre'        => $dismissed,
				'ignre_global' => 0,
			]
		);
	}

	/**
	 * A distinct issue is a unique rule and object pair, not a unique rule or object alone.
	 */
	public function test_distinct_count_counts_unique_rule_and_object_pairs() {
		$this->add_issue( 'rule_a', '<a>', 1 );
		$this->add_issue( 'rule_a', '<a>', 2 );
		$this->add_issue( 'rule_a', '<b>', 1 );
		$this->add_issue( 'rule_b', '<a>', 1 );

		$query = new Issues_Query( [], 100000, Issues_Query::FLAG_EXCLUDE_IGNORED | Issues_Query::FLAG_INCLUDE_ALL_POST_TYPES );

		$this->assertSame( 4, (int) $query->count() );
		$this->assertSame( 3, (int) $query->distinct_count() );
	}

	/**
	 * Dismissed issues are left out of the default distinct count.
	 */
	public function test_distinct_count_excludes_dismissed_issues() {
		$this->add_issue( 'rule_a', '<a>' );
		$this->add_issue( 'rule_a', '<b>', 1, 1 );

		$query = new Issues_Query( [], 100000, Issues_Query::FLAG_EXCLUDE_IGNORED | Issues_Query::FLAG_INCLUDE_ALL_POST_TYPES );

		$this->assertSame( 1, (int) $query->distinct_count() );
	}

	/**
	 * With no matching rows the count is zero.
	 */
	public function test_distinct_count_is_zero_without_issues() {
		$query = new Issues_Query( [], 100000, Issues_Query::FLAG_EXCLUDE_IGNORED | Issues_Query::FLAG_INCLUDE_ALL_POST_TYPES );

		$this->assertSame( 0, (int) $query->distinct_count() );
	}

	/**
	 * Posts with issues are counted once however many issues they have.
	 */
	public function test_distinct_posts_count_counts_each_post_once() {
		$this->add_issue( 'rule_a', '<a>', 1 );
		$this->add_issue( 'rule_b', '<b>', 1 );
		$this->add_issue( 'rule_a', '<a>', 2 );

		$query = new Issues_Query( [], 100000, Issues_Query::FLAG_INCLUDE_ALL_POST_TYPES );

		$this->assertSame( 2, (int) $query->distinct_posts_count() );
	}

	/**
	 * Results are truncated only when the table holds more rows than the record limit.
	 */
	public function test_has_truncated_results_compares_row_count_to_the_record_limit() {
		$this->add_issue( 'rule_a', '<a>' );
		$this->add_issue( 'rule_a', '<b>' );
		$this->add_issue( 'rule_a', '<c>' );

		$small = new Issues_Query( [], 2, Issues_Query::FLAG_INCLUDE_ALL_POST_TYPES );
		$large = new Issues_Query( [], 10, Issues_Query::FLAG_INCLUDE_ALL_POST_TYPES );

		$this->assertTrue( $small->has_truncated_results() );
		$this->assertFalse( $large->has_truncated_results() );
	}

	/**
	 * The ids of the matching issues are returned, and dismissed ones are left out by default.
	 */
	public function test_get_ids_returns_the_matching_issue_ids() {
		$this->add_issue( 'rule_a', '<a>' );
		$this->add_issue( 'rule_a', '<b>', 1, 1 );

		$query = new Issues_Query( [], 100000, Issues_Query::FLAG_INCLUDE_ALL_POST_TYPES );
		$ids   = wp_list_pluck( $query->get_ids(), 'id' );

		$this->assertCount( 1, $ids );
	}

	/**
	 * The ignore flags choose between open, dismissed and all issues.
	 */
	public function test_ignore_flags_select_open_dismissed_or_all_issues() {
		$this->add_issue( 'rule_a', '<a>' );
		$this->add_issue( 'rule_a', '<b>', 1, 1 );
		$this->add_issue( 'rule_a', '<c>', 1, 1 );

		$all_types = Issues_Query::FLAG_INCLUDE_ALL_POST_TYPES;

		$this->assertSame( 1, (int) ( new Issues_Query( [], 100000, $all_types ) )->count() );
		$this->assertSame( 2, (int) ( new Issues_Query( [], 100000, $all_types | Issues_Query::FLAG_ONLY_IGNORED ) )->count() );
		$this->assertSame( 3, (int) ( new Issues_Query( [], 100000, $all_types | Issues_Query::FLAG_INCLUDE_IGNORED ) )->count() );
	}

	/**
	 * The rule slug filter limits results to the listed rules.
	 */
	public function test_rule_slugs_filter_limits_results_to_the_listed_rules() {
		$this->add_issue( 'rule_a', '<a>' );
		$this->add_issue( 'rule_b', '<b>' );
		$this->add_issue( 'rule_c', '<c>' );

		$query = new Issues_Query( [ 'rule_slugs' => [ 'rule_a', 'rule_c' ] ], 100000, Issues_Query::FLAG_INCLUDE_ALL_POST_TYPES );

		$this->assertSame( 2, (int) $query->count() );
	}

	/**
	 * The rule type filter limits results to errors or warnings.
	 */
	public function test_rule_types_filter_limits_results_to_the_listed_types() {
		$this->add_issue( 'rule_a', '<a>', 1, 0, 'error' );
		$this->add_issue( 'rule_b', '<b>', 1, 0, 'warning' );
		$this->add_issue( 'rule_c', '<c>', 1, 0, 'warning' );

		$query = new Issues_Query( [ 'rule_types' => [ Issues_Query::RULETYPE_WARNING ] ], 100000, Issues_Query::FLAG_INCLUDE_ALL_POST_TYPES );

		$this->assertSame( 2, (int) $query->count() );
	}

	/**
	 * Colour contrast is a rule, not a rule type, so filtering on it matches the contrast rule.
	 */
	public function test_color_contrast_filter_matches_the_color_contrast_rule() {
		$this->add_issue( 'color_contrast_failure', '<a>', 1, 0, 'error' );
		$this->add_issue( 'rule_b', '<b>', 1, 0, 'error' );

		$query = new Issues_Query( [ 'rule_types' => [ Issues_Query::RULETYPE_COLOR_CONTRAST ] ], 100000, Issues_Query::FLAG_INCLUDE_ALL_POST_TYPES );

		$this->assertSame( 1, (int) $query->count() );
	}

	/**
	 * The post type filter limits results to scannable post types.
	 */
	public function test_post_types_filter_limits_results_to_the_listed_post_types() {
		update_option( 'edac_post_types', [ 'post', 'page' ] );

		$this->add_issue( 'rule_a', '<a>', 1, 0, 'error', 'post' );
		$this->add_issue( 'rule_a', '<b>', 2, 0, 'error', 'page' );

		$query = new Issues_Query( [ 'post_types' => [ 'page' ] ] );

		$this->assertSame( 1, (int) $query->count() );
	}
}
