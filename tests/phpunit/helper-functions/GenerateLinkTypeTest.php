<?php
/**
 * Class GenerateLinkTypeTest
 *
 * @package Accessibility_Checker
 */

/**
 * Test cases for edac_generate_link_type() function.
 */
class GenerateLinkTypeTest extends WP_UnitTestCase {

	/**
	 * Ensure software telemetry uses EDAC_KEY_VALID, not EDACP_KEY_VALID.
	 *
	 * @runInSeparateProcess
	 * @preserveGlobalState disabled
	 */
	public function test_software_param_uses_edac_key_valid_constant() {
		if ( ! defined( 'EDACP_VERSION' ) ) {
			define( 'EDACP_VERSION', 'test-pro-version' );
		}

		$expected_software = EDAC_KEY_VALID ? 'pro' : 'free';

		// Intentionally set the similarly named constant to the opposite value.
		define( 'EDACP_KEY_VALID', ! EDAC_KEY_VALID );

		$url = edac_generate_link_type();
		parse_str( wp_parse_url( $url, PHP_URL_QUERY ), $query_args );

		$this->assertArrayHasKey( 'software', $query_args );
		$this->assertSame( $expected_software, $query_args['software'] );
	}

	/**
	 * Ensure missing help_id does not raise notices and still builds a help URL.
	 */
	public function test_help_type_without_help_id_does_not_raise_notice() {
		$errors = [];
		// phpcs:ignore WordPress.PHP.DevelopmentFunctions.error_log_set_error_handler -- needed to assert no notices are raised by this regression test.
		set_error_handler(
			function ( $errno, $errstr ) use ( &$errors ) {
				$errors[] = $errstr;
				return true;
			}
		);

		$link = edac_generate_link_type(
			[ 'utm_campaign' => 'help-missing-id' ],
			'help',
			[]
		);

		restore_error_handler();

		$this->assertSame( [], $errors, 'Unexpected PHP notices were raised while generating the help link.' );
		$this->assertIsString( $link );
		$this->assertStringStartsWith( 'https://a11ychecker.com/help', $link );
		$this->assertStringContainsString( 'utm_campaign=help-missing-id', $link );
	}

	/**
	 * Non-array arguments are replaced with empty arrays rather than fataling.
	 */
	public function test_non_array_arguments_are_discarded() {
		$link = edac_generate_link_type( 'not-an-array', 'custom', 'not-an-array' );

		// Both arguments are discarded, so custom finds no base_link and falls back to pricing.
		$this->assertStringStartsWith( 'https://equalizedigital.com/accessibility-checker/pricing/', $link );
	}

	/**
	 * A string returned by the ref filter is added to the generated query args.
	 */
	public function test_ref_filter_supplies_the_ref_query_arg() {
		add_filter(
			'edac_filter_generate_link_type_ref',
			static function () {
				return 'unit-test-ref';
			}
		);

		$link = edac_generate_link_type();
		remove_all_filters( 'edac_filter_generate_link_type_ref' );

		parse_str( (string) wp_parse_url( $link, PHP_URL_QUERY ), $query_args );

		$this->assertSame( 'unit-test-ref', $query_args['ref'] );
	}
}
