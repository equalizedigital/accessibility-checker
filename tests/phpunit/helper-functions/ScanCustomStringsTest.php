<?php
/**
 * Tests for edac_get_scan_custom_strings().
 *
 * @package Accessibility_Checker
 */

/**
 * Tests for the custom strings passed to the scanner.
 *
 * @covers ::edac_get_scan_custom_strings
 */
class ScanCustomStringsTest extends WP_UnitTestCase {

	/**
	 * The list names the scanner reads.
	 *
	 * @var string[]
	 */
	private const KEYS = [
		'ambiguousPhrases',
		'behavioralPhrases',
		'newWindowPhrases',
		'altStartsWith',
		'altEndsWith',
		'altExact',
		'altContains',
		'transcriptTerms',
	];

	/**
	 * Removes filters added by a test.
	 */
	public function tearDown(): void {
		remove_all_filters( 'edac_scan_custom_strings' );

		parent::tearDown();
	}

	/**
	 * Every list is present and empty by default.
	 */
	public function test_defaults_are_empty_lists(): void {
		$this->assertSame( array_fill_keys( self::KEYS, [] ), edac_get_scan_custom_strings() );
	}

	/**
	 * Only non-empty strings in known lists are kept, as sequential arrays.
	 */
	public function test_filtered_values_are_cleaned(): void {
		add_filter(
			'edac_scan_custom_strings',
			static function ( $strings ) {
				$strings['ambiguousPhrases'] = [ 'læs mere', '', '  ', 5, null, ' klik her ' ];
				$strings['altExact']         = 'not an array';
				$strings['unknown']          = [ 'x' ];

				return $strings;
			}
		);

		$expected                     = array_fill_keys( self::KEYS, [] );
		$expected['ambiguousPhrases'] = [ 'læs mere', 'klik her' ];

		$this->assertSame( $expected, edac_get_scan_custom_strings() );
	}

	/**
	 * A filter that returns something other than an array is ignored.
	 */
	public function test_non_array_filter_result_falls_back(): void {
		add_filter( 'edac_scan_custom_strings', '__return_false' );

		$this->assertSame( array_fill_keys( self::KEYS, [] ), edac_get_scan_custom_strings() );
	}
}
