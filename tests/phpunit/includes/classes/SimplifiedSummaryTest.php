<?php
/**
 * Class EDACSimplifiedSummaryTest
 *
 * @package Accessibility_Checker
 */

use EDAC\Inc\Simplified_Summary;

/**
 * Simplified_Summary test case.
 */
class SimplifiedSummaryTest extends WP_UnitTestCase {

	/**
	 * Instance of the Simplified_Summary class.
	 *
	 * Holds an instance of the Simplified_Summary class
	 * which is used to test its methods.
	 *
	 * @var Admin_Notices $simplified_summary.
	 */
	private $simplified_summary;

	/**
	 * Set up the test fixture.
	 *
	 * Initializes the testing environment before each test.
	 *
	 * @return void
	 */
	public function setUp(): void {
		parent::setUp();
		$this->simplified_summary = new Simplified_Summary();
	}

	/**
	 * Clean up the test fixture.
	 *
	 * The core test framework does not reset the block template global.
	 *
	 * @return void
	 */
	public function tearDown(): void {
		global $_wp_current_template_content;
		$_wp_current_template_content = null;
		unset( $_COOKIE[ 'wp-postpass_' . COOKIEHASH ] ); // phpcs:ignore WordPressVIPMinimum.Variables.RestrictedVariables.cache_constraints___COOKIE -- Clearing the test-only password cookie so it does not leak into other tests.
		parent::tearDown();
	}

	/**
	 * Tests output of simplified_summary_markup with a summary.
	 *
	 * Verifies that the correct HTML markup is returned when a post
	 * has a simplified summary.
	 *
	 * @return void
	 */
	public function test_simplified_summary_markup_with_summary() {
		$post_id = self::factory()->post->create();
		update_post_meta( $post_id, '_edac_simplified_summary', 'This is a simplified summary.' );

		$output = $this->simplified_summary->simplified_summary_markup( $post_id );
		$this->assertStringContainsString( '<div class="edac-simplified-summary">', $output );
		$this->assertStringContainsString( '<h2>Simplified Summary</h2>', $output );
		$this->assertStringContainsString( '<p>This is a simplified summary.</p>', $output );
		$this->assertStringContainsString( '</div>', $output );
	}

	/**
	 * Tests output of simplified_summary_markup without a summary.
	 *
	 * Ensures that an empty string is returned when a post does not
	 * have a simplified summary.
	 *
	 * @return void
	 */
	public function test_simplified_summary_markup_without_summary() {
		$post_id = self::factory()->post->create();

		$output = $this->simplified_summary->simplified_summary_markup( $post_id );
		$this->assertEmpty( $output );
	}

	/**
	 * Creates a post with a summary and sets it up as the current global post.
	 *
	 * @param string $content The post content.
	 * @return int The post ID.
	 */
	private function create_post_in_loop( $content = 'Post content.' ) {
		$post_id = self::factory()->post->create( [ 'post_content' => $content ] );
		update_post_meta( $post_id, '_edac_simplified_summary', 'This is a simplified summary.' );
		update_option( 'edac_simplified_summary_prompt', 'always' );
		update_option( 'edac_simplified_summary_position', 'after' );

		global $post;
		$post = get_post( $post_id ); // phpcs:ignore WordPress.WP.GlobalVariablesOverride.Prohibited -- Setting up the loop for the test.
		setup_postdata( $post );

		return $post_id;
	}

	/**
	 * Tests that the summary is auto-inserted when not manually placed.
	 *
	 * @return void
	 */
	public function test_output_simplified_summary_auto_inserts_when_not_manually_placed() {
		$this->create_post_in_loop();

		$output = $this->simplified_summary->output_simplified_summary( 'Post content.' );
		$this->assertStringContainsString( 'edac-simplified-summary', $output );
	}

	/**
	 * Tests that auto-insertion is suppressed when the block is in the post content.
	 *
	 * @return void
	 */
	public function test_output_simplified_summary_suppressed_when_block_in_content() {
		$this->create_post_in_loop( '<!-- wp:edac/simplified-summary /--><!-- wp:paragraph --><p>Post content.</p><!-- /wp:paragraph -->' );

		$output = $this->simplified_summary->output_simplified_summary( 'Post content.' );
		$this->assertStringNotContainsString( 'edac-simplified-summary', $output );
	}

	/**
	 * Tests that auto-insertion is suppressed when the shortcode is in the post content.
	 *
	 * @return void
	 */
	public function test_output_simplified_summary_suppressed_when_shortcode_in_content() {
		$this->create_post_in_loop( 'Post content. [edac_simplified_summary]' );

		$output = $this->simplified_summary->output_simplified_summary( 'Post content.' );
		$this->assertStringNotContainsString( 'edac-simplified-summary', $output );
	}

	/**
	 * Tests that auto-insertion is suppressed when the block is in the current block theme template.
	 *
	 * @return void
	 */
	public function test_output_simplified_summary_suppressed_when_block_in_template() {
		$this->create_post_in_loop();

		global $_wp_current_template_content;
		$_wp_current_template_content = '<!-- wp:edac/simplified-summary /--><!-- wp:post-content /-->';

		$output = $this->simplified_summary->output_simplified_summary( 'Post content.' );

		$this->assertStringNotContainsString( 'edac-simplified-summary', $output );
	}

	/**
	 * Tests that auto-insertion is suppressed when the shortcode is in the current block theme template.
	 *
	 * Covers a core Shortcode block containing [edac_simplified_summary] in an FSE template.
	 *
	 * @return void
	 */
	public function test_output_simplified_summary_suppressed_when_shortcode_in_template() {
		$this->create_post_in_loop();

		global $_wp_current_template_content;
		$_wp_current_template_content = '<!-- wp:shortcode -->[edac_simplified_summary]<!-- /wp:shortcode --><!-- wp:post-content /-->';

		$output = $this->simplified_summary->output_simplified_summary( 'Post content.' );

		$this->assertStringNotContainsString( 'edac-simplified-summary', $output );
	}

	/**
	 * Tests that the manually placed filter can suppress auto-insertion.
	 *
	 * @return void
	 */
	public function test_output_simplified_summary_suppressed_by_filter() {
		$this->create_post_in_loop();

		add_filter( 'edac_filter_simplified_summary_is_manually_placed', '__return_true' );
		$output = $this->simplified_summary->output_simplified_summary( 'Post content.' );
		remove_filter( 'edac_filter_simplified_summary_is_manually_placed', '__return_true' );

		$this->assertStringNotContainsString( 'edac-simplified-summary', $output );
	}

	/**
	 * Tests that the summary is not output for a password protected post.
	 *
	 * The summary comes from post meta, so it is not covered by core's own
	 * password gate in get_the_content(). A visitor without the password must
	 * not be able to read it.
	 *
	 * @return void
	 */
	public function test_output_simplified_summary_skipped_for_password_protected_post() {
		$post_id = $this->create_post_in_loop();
		wp_update_post(
			[
				'ID'            => $post_id,
				'post_password' => 'letmein',
			]
		);

		$output = $this->simplified_summary->output_simplified_summary( 'Post content.' );

		$this->assertStringNotContainsString( 'edac-simplified-summary', $output );
		$this->assertSame( 'Post content.', $output );
	}

	/**
	 * Tests that the summary is still output once the password is supplied.
	 *
	 * Mirrors post_password_required(): supplying the cookie that core checks
	 * for makes the post readable, so the summary has to come back.
	 *
	 * @return void
	 */
	public function test_output_simplified_summary_output_when_password_supplied() {
		$post_id = $this->create_post_in_loop();
		wp_update_post(
			[
				'ID'            => $post_id,
				'post_password' => 'letmein',
			]
		);
		$_COOKIE[ 'wp-postpass_' . COOKIEHASH ] = $this->get_post_password_cookie( 'letmein' ); // phpcs:ignore WordPressVIPMinimum.Variables.RestrictedVariables.cache_constraints___COOKIE -- Test request only; stands in for a visitor who has entered the password.

		$output = $this->simplified_summary->output_simplified_summary( 'Post content.' );

		$this->assertStringContainsString( 'edac-simplified-summary', $output );
	}

	/**
	 * Builds the cookie value core checks in post_password_required().
	 *
	 * Core expects a phpass hash prefixed with $P$B, not a value from
	 * wp_hash_password(), so it has to be made with the same hasher.
	 *
	 * @param string $password The post password.
	 * @return string
	 */
	private function get_post_password_cookie( $password ) {
		require_once ABSPATH . WPINC . '/class-phpass.php';
		$hasher = new PasswordHash( 8, true );

		return $hasher->HashPassword( $password );
	}

	/**
	 * Tests that the summary is not output for posts that are not publicly viewable.
	 *
	 * @param string $post_status The status of the post.
	 *
	 * @dataProvider not_publicly_viewable_post_statuses
	 *
	 * @return void
	 */
	public function test_output_simplified_summary_skipped_for_non_public_post( $post_status ) {
		$post_id = $this->create_post_in_loop();
		wp_update_post(
			[
				'ID'          => $post_id,
				'post_status' => $post_status,
			]
		);

		$output = $this->simplified_summary->output_simplified_summary( 'Post content.' );

		$this->assertStringNotContainsString( 'edac-simplified-summary', $output );
		$this->assertSame( 'Post content.', $output );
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
	 * Tests that a term ID matching the post ID does not skip the visibility check.
	 *
	 * On an archive get_queried_object_id() is a term ID, so comparing IDs alone
	 * can match by coincidence. Here a category whose term_id equals a draft
	 * post's ID is queried while a secondary loop renders that draft.
	 *
	 * @return void
	 */
	public function test_output_simplified_summary_skipped_when_archive_term_id_matches_post_id() {
		$post_id = self::factory()->post->create(
			[
				'post_status'  => 'draft',
				'post_content' => 'Post content.',
			]
		);
		update_post_meta( $post_id, '_edac_simplified_summary', 'This is a simplified summary.' );
		update_option( 'edac_simplified_summary_prompt', 'always' );
		update_option( 'edac_simplified_summary_position', 'after' );

		$term_id = self::factory()->term->create( [ 'taxonomy' => 'category' ] );

		global $wpdb;
		// Forcing the IDs to collide is the whole point of this test.
		$wpdb->update( $wpdb->terms, [ 'term_id' => $post_id ], [ 'term_id' => $term_id ] ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Test fixture.
		$wpdb->update( $wpdb->term_taxonomy, [ 'term_id' => $post_id ], [ 'term_id' => $term_id ] ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Test fixture.
		clean_term_cache( [ $post_id, $term_id ], 'category' );
		wp_cache_flush();

		$this->go_to( get_category_link( $post_id ) );

		$this->assertInstanceOf( WP_Term::class, get_queried_object() );
		$this->assertSame( $post_id, get_queried_object_id() );

		global $post;
		$post = get_post( $post_id ); // phpcs:ignore WordPress.WP.GlobalVariablesOverride.Prohibited -- Rendering a secondary loop.
		setup_postdata( $post );

		$output = $this->simplified_summary->output_simplified_summary( 'Post content.' );

		$this->assertStringNotContainsString( 'edac-simplified-summary', $output );
	}

	/**
	 * Tests that an anonymous visitor gets no summary for a private post that is the queried post.
	 *
	 * Being the queried object does not prove the visitor may read the post.
	 *
	 * @return void
	 */
	public function test_output_simplified_summary_skipped_for_anonymous_visitor_on_queried_private_post() {
		wp_set_current_user( 0 );

		$post_id = self::factory()->post->create(
			[
				'post_type'    => 'page',
				'post_status'  => 'private',
				'post_content' => 'Post content.',
			]
		);
		update_post_meta( $post_id, '_edac_simplified_summary', 'This is a simplified summary.' );
		update_option( 'edac_simplified_summary_prompt', 'always' );
		update_option( 'edac_simplified_summary_position', 'after' );

		global $post, $wp_query;
		$post                        = get_post( $post_id ); // phpcs:ignore WordPress.WP.GlobalVariablesOverride.Prohibited -- Rendering a secondary loop.
		$wp_query->queried_object    = $post;
		$wp_query->queried_object_id = $post_id;
		setup_postdata( $post );

		$output = $this->simplified_summary->output_simplified_summary( 'Post content.' );

		$this->assertStringNotContainsString( 'edac-simplified-summary', $output );
	}

	/**
	 * Tests that init_hooks registers the content filter.
	 *
	 * @return void
	 */
	public function test_init_hooks_registers_the_content_filter() {
		$summary = new Simplified_Summary();
		$summary->init_hooks();

		try {
			$this->assertSame( 10, has_filter( 'the_content', [ $summary, 'output_simplified_summary' ] ) );
		} finally {
			remove_filter( 'the_content', [ $summary, 'output_simplified_summary' ] );
		}
	}

	/**
	 * Tests that the filter leaves the content alone when the prompt is disabled.
	 *
	 * @return void
	 */
	public function test_output_simplified_summary_leaves_content_alone_when_prompt_is_none() {
		$this->create_post_in_loop();
		update_option( 'edac_simplified_summary_prompt', 'none' );

		$content = '<p>Post content.</p>';

		$this->assertSame( $content, $this->simplified_summary->output_simplified_summary( $content ) );
	}

	/**
	 * Tests that the summary lands on the side of the content the setting asks for.
	 *
	 * @param string $position The stored edac_simplified_summary_position value.
	 *
	 * @dataProvider summary_positions
	 *
	 * @return void
	 */
	public function test_output_simplified_summary_places_the_summary_where_the_setting_asks( $position ) {
		$this->create_post_in_loop();
		update_option( 'edac_simplified_summary_position', $position );

		$output = $this->simplified_summary->output_simplified_summary( 'Post content.' );

		if ( 'before' === $position ) {
			$this->assertStringStartsWith( '<div class="edac-simplified-summary">', $output );
			$this->assertStringEndsWith( 'Post content.', $output );
			return;
		}

		$this->assertStringStartsWith( 'Post content.', $output );
		$this->assertStringEndsWith( '</div>', $output );
	}

	/**
	 * Provides the two supported summary positions.
	 *
	 * @return array
	 */
	public function summary_positions() {
		return [
			[ 'before' ],
			[ 'after' ],
		];
	}
}
