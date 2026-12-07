<?php
/**
 * Tests for edac_post_types helper.
 *
 * @package Accessibility_Checker
 */

/**
 * Tests for edac_post_types.
 */
class PostTypesTest extends WP_UnitTestCase {

	/**
	 * The helper tolerates non-array filter values, unknown slugs and duplicates.
	 *
	 * @dataProvider filter_values
	 *
	 * @param mixed $filter_value What the edac_filter_post_types filter returns.
	 * @param array $expected     The expected post type list.
	 */
	public function test_edac_post_types_normalises_the_filter_value( $filter_value, array $expected ): void {
		add_filter(
			'edac_filter_post_types',
			static function () use ( $filter_value ) {
				return $filter_value;
			}
		);

		$result = edac_post_types();

		remove_all_filters( 'edac_filter_post_types' );

		$this->assertSame( $expected, $result );
	}

	/**
	 * Data provider for test_edac_post_types_normalises_the_filter_value.
	 *
	 * @return array
	 */
	public function filter_values(): array {
		return [
			'a string is cast to an array'     => [ 'post', [ 'post' ] ],
			'duplicates collapse to one entry' => [ [ 'post', 'post', 'page' ], [ 'post', 'page' ] ],
			'an unregistered slug is dropped'  => [ [ 'post', 'not_a_real_post_type' ], [ 'post' ] ],
		];
	}
}
