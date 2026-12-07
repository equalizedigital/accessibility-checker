<?php
/**
 * Class GetValidTableNameTest
 *
 * @package Accessibility_Checker
 */

/**
 * Test cases for edac_get_valid_table_name() function.
 */
class GetValidTableNameTest extends WP_UnitTestCase {

	/**
	 * Secondary table used for caching regression test.
	 *
	 * @var string
	 */
	private $alt_table;

	/**
	 * Sets up tables for testing.
	 */
	public function setUp(): void {
		parent::setUp();

		global $wpdb;

		$charset_collate = $wpdb->get_charset_collate();
		$main_table      = $wpdb->prefix . 'accessibility_checker';
		$this->alt_table = $wpdb->posts;

		require_once ABSPATH . 'wp-admin/includes/upgrade.php';

		$db_schema = "CREATE TABLE %s (
			id bigint(20) NOT NULL AUTO_INCREMENT,
			PRIMARY KEY  (id)
		) $charset_collate;";

		dbDelta( sprintf( $db_schema, $main_table ) );
	}

	/**
	 * Ensures the helper validates different tables without returning cached results.
	 */
	public function test_returns_requested_table_name_each_time() {
		global $wpdb;

		$main_table = $wpdb->prefix . 'accessibility_checker';

		$this->assertSame( $main_table, edac_get_valid_table_name( $main_table ) );
		$this->assertSame( $this->alt_table, edac_get_valid_table_name( $this->alt_table ) );
	}

	/**
	 * An invalid table name and a missing table both return null.
	 *
	 * @dataProvider invalid_table_names
	 *
	 * @param string $table_name A table name that must be rejected.
	 */
	public function test_returns_null_for_invalid_or_missing_tables( string $table_name ) {
		$this->assertNull( edac_get_valid_table_name( $table_name ) );
	}

	/**
	 * Data provider for test_returns_null_for_invalid_or_missing_tables.
	 *
	 * @return array
	 */
	public function invalid_table_names(): array {
		return [
			'spaces'               => [ 'not a table name' ],
			'punctuation'          => [ 'accessibility_checker;DROP' ],
			'valid name, no table' => [ 'edac_table_that_does_not_exist' ],
		];
	}
}
