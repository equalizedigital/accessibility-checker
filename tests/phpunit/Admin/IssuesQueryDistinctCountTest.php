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
	 * @return void
	 */
	private function add_issue( string $rule, string $markup, int $post_id = 1, int $dismissed = 0 ): void {
		global $wpdb;
		$wpdb->insert( // phpcs:ignore WordPress.DB -- Test data.
			$this->table,
			[
				'postid'       => $post_id,
				'siteid'       => get_current_blog_id(),
				'type'         => 'post',
				'rule'         => $rule,
				'ruletype'     => 'error',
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
}
