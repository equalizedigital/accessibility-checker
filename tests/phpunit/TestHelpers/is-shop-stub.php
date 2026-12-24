<?php
/**
 * Stand-in for WooCommerce's is_shop(), which is not loaded in these tests.
 *
 * @package Accessibility_Checker\Tests
 */

if ( ! function_exists( 'is_shop' ) ) {
	/**
	 * Whether the request is the Shop page.
	 *
	 * @return bool True only while a test says so.
	 */
	function is_shop() {
		return ! empty( $GLOBALS['edac_test_is_shop'] );
	}
}
