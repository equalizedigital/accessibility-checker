<?php
/**
 * Class SimplifiedSummaryShortcodeTest
 *
 * @package Accessibility_Checker
 */

use EqualizeDigital\AccessibilityChecker\Shortcodes\SimplifiedSummaryShortcode;

/**
 * SimplifiedSummaryShortcode test case.
 */
class SimplifiedSummaryShortcodeTest extends WP_UnitTestCase {

	/**
	 * Set up the test fixture.
	 *
	 * @return void
	 */
	public function setUp(): void {
		parent::setUp();

		if ( ! shortcode_exists( SimplifiedSummaryShortcode::SHORTCODE ) ) {
			( new SimplifiedSummaryShortcode() )->init_hooks();
		}
	}

	/**
	 * Tests that the shortcode renders the summary for the current post.
	 *
	 * @return void
	 */
	public function test_shortcode_renders_summary_for_current_post() {
		$post_id = self::factory()->post->create();
		update_post_meta( $post_id, '_edac_simplified_summary', 'Shortcode summary.' );

		global $post;
		$post = get_post( $post_id ); // phpcs:ignore WordPress.WP.GlobalVariablesOverride.Prohibited -- Setting up the loop for the test.
		setup_postdata( $post );

		$output = do_shortcode( '[edac_simplified_summary]' );
		$this->assertStringContainsString( 'Shortcode summary.', $output );
		$this->assertStringContainsString( 'edac-simplified-summary', $output );
	}

	/**
	 * Tests that the shortcode accepts an explicit post_id attribute.
	 *
	 * @return void
	 */
	public function test_shortcode_accepts_post_id_attribute() {
		$post_id = self::factory()->post->create();
		update_post_meta( $post_id, '_edac_simplified_summary', 'Attribute summary.' );

		$output = do_shortcode( '[edac_simplified_summary post_id="' . $post_id . '"]' );
		$this->assertStringContainsString( 'Attribute summary.', $output );
	}

	/**
	 * Tests that the shortcode returns an empty string when the post has no summary.
	 *
	 * @return void
	 */
	public function test_shortcode_returns_empty_string_without_summary() {
		$post_id = self::factory()->post->create();

		$output = do_shortcode( '[edac_simplified_summary post_id="' . $post_id . '"]' );
		$this->assertSame( '', $output );
	}

	/**
	 * Tests that the shortcode does not expose summaries of non-public posts.
	 *
	 * @return void
	 */
	public function test_shortcode_does_not_render_non_public_posts() {
		$draft_id = self::factory()->post->create( [ 'post_status' => 'draft' ] );
		update_post_meta( $draft_id, '_edac_simplified_summary', 'Draft summary.' );

		$private_id = self::factory()->post->create( [ 'post_status' => 'private' ] );
		update_post_meta( $private_id, '_edac_simplified_summary', 'Private summary.' );

		$this->assertSame( '', do_shortcode( '[edac_simplified_summary post_id="' . $draft_id . '"]' ) );
		$this->assertSame( '', do_shortcode( '[edac_simplified_summary post_id="' . $private_id . '"]' ) );
	}

	/**
	 * Tests that the shortcode does not expose summaries of password-protected posts.
	 *
	 * @return void
	 */
	public function test_shortcode_does_not_render_password_protected_posts() {
		$protected_id = self::factory()->post->create( [ 'post_password' => 'secret' ] );
		update_post_meta( $protected_id, '_edac_simplified_summary', 'Protected summary.' );

		$this->assertSame( '', do_shortcode( '[edac_simplified_summary post_id="' . $protected_id . '"]' ) );
	}

	/**
	 * Tests that the shortcode returns an empty string outside the loop with no post_id.
	 *
	 * @return void
	 */
	public function test_shortcode_returns_empty_string_without_post() {
		global $post;
		$post = null; // phpcs:ignore WordPress.WP.GlobalVariablesOverride.Prohibited -- Clearing the loop for the test.

		$output = do_shortcode( '[edac_simplified_summary]' );
		$this->assertSame( '', $output );
	}

	/**
	 * Tests that the implicit (no post_id) form also refuses a password-protected post.
	 *
	 * The post_id attribute is optional, so the checks cannot depend on it being set.
	 *
	 * @return void
	 */
	public function test_shortcode_does_not_render_password_protected_current_post() {
		$post_id = self::factory()->post->create( [ 'post_password' => 'secret' ] );
		update_post_meta( $post_id, '_edac_simplified_summary', 'Protected summary.' );

		global $post;
		$post = get_post( $post_id ); // phpcs:ignore WordPress.WP.GlobalVariablesOverride.Prohibited -- Setting up the loop for the test.
		setup_postdata( $post );

		$this->assertSame( '', do_shortcode( '[edac_simplified_summary]' ) );
	}

	/**
	 * Tests that the implicit (no post_id) form also refuses non-public posts.
	 *
	 * @param string $post_status The status of the post.
	 *
	 * @dataProvider not_publicly_viewable_post_statuses
	 *
	 * @return void
	 */
	public function test_shortcode_does_not_render_non_public_current_post( $post_status ) {
		$post_id = self::factory()->post->create( [ 'post_status' => $post_status ] );
		update_post_meta( $post_id, '_edac_simplified_summary', 'Current post summary.' );

		global $post;
		$post = get_post( $post_id ); // phpcs:ignore WordPress.WP.GlobalVariablesOverride.Prohibited -- Setting up the loop for the test.
		setup_postdata( $post );

		$this->assertSame( '', do_shortcode( '[edac_simplified_summary]' ) );
	}

	/**
	 * Provides the post statuses that are not publicly viewable.
	 *
	 * @return array
	 */
	public function not_publicly_viewable_post_statuses() {
		return [
			[ 'draft' ],
			[ 'private' ],
		];
	}

	/**
	 * Tests that init_hooks registers the render callback for the shortcode tag.
	 *
	 * @return void
	 */
	public function test_init_hooks_registers_the_render_callback() {
		$original = $GLOBALS['shortcode_tags'][ SimplifiedSummaryShortcode::SHORTCODE ] ?? null;
		$this->assertNotNull( $original, 'The plugin registers the shortcode on load.' );

		$shortcode = new SimplifiedSummaryShortcode();
		$shortcode->init_hooks();

		try {
			$this->assertSame( [ $shortcode, 'render' ], $GLOBALS['shortcode_tags'][ SimplifiedSummaryShortcode::SHORTCODE ] );
		} finally {
			add_shortcode( SimplifiedSummaryShortcode::SHORTCODE, $original );
		}
	}
}
