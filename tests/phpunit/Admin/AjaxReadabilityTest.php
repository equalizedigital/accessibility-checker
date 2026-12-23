<?php
/**
 * AJAX readability behavior tests.
 *
 * @package Accessibility_Checker
 */

use EDAC\Admin\Ajax;

/**
 * Tests for the AJAX readability response.
 */
class AjaxReadabilityTest extends WP_Ajax_UnitTestCase {

	/**
	 * Prose whose Flesch-Kincaid grade sits below the ninth-grade boundary the
	 * handler compares against.
	 */
	private const SIMPLE_CONTENT = 'The cat sat on the mat. The dog ran to the van. We can see the sun.';

	/**
	 * Polysyllabic prose whose Flesch-Kincaid grade sits above the ninth-grade
	 * boundary the handler compares against.
	 */
	private const COMPLEX_CONTENT = 'Notwithstanding the aforementioned considerations, the comprehensive implementation of accessibility remediation strategies necessitates meticulous evaluation of interdependent organisational infrastructure and documentation requirements.';

	/**
	 * AJAX handler under test.
	 *
	 * @var Ajax
	 */
	private $ajax;

	/**
	 * Admin user ID.
	 *
	 * @var int
	 */
	protected static $admin_id;

	/**
	 * Subscriber user ID, used for the capability guard.
	 *
	 * @var int
	 */
	protected static $subscriber_id;

	/**
	 * Post ID used for tests.
	 *
	 * @var int
	 */
	protected static $post_id;

	/**
	 * Create shared fixtures for this test class.
	 *
	 * @param WP_UnitTest_Factory $factory Factory instance.
	 * @return void
	 */
	public static function wpSetUpBeforeClass( $factory ) {
		self::$admin_id      = $factory->user->create( [ 'role' => 'administrator' ] );
		self::$subscriber_id = $factory->user->create( [ 'role' => 'subscriber' ] );
		self::$post_id       = $factory->post->create(
			[
				'post_type'    => 'post',
				'post_status'  => 'publish',
				'post_author'  => self::$admin_id,
				'post_content' => '<p>Content for AJAX readability tests.</p>',
			]
		);
	}

	/**
	 * Remove the shared fixtures.
	 *
	 * @return void
	 */
	public static function wpTearDownAfterClass(): void {
		wp_delete_post( self::$post_id, true );
		wp_delete_user( self::$admin_id );
		wp_delete_user( self::$subscriber_id );
	}

	/**
	 * Set up before each test.
	 */
	protected function setUp(): void {
		parent::setUp();

		wp_set_current_user( self::$admin_id );

		// Reset the post meta and options the handler reads so each case starts clean.
		delete_post_meta( self::$post_id, '_edac_summary' );
		delete_post_meta( self::$post_id, '_edac_simplified_summary' );
		delete_option( 'edac_simplified_summary_prompt' );
		delete_option( 'edac_simplified_summary_position' );

		$this->ajax = new Ajax();
		add_action( 'wp_ajax_edac_readability_ajax', [ $this->ajax, 'readability' ] );
	}

	/**
	 * Clean up after each test.
	 */
	protected function tearDown(): void {
		remove_action( 'wp_ajax_edac_readability_ajax', [ $this->ajax, 'readability' ] );
		delete_option( 'edac_simplified_summary_prompt' );
		delete_option( 'edac_simplified_summary_position' );
		wp_set_current_user( 0 );

		parent::tearDown();
	}

	/**
	 * Verify that only reading levels above ninth grade fail.
	 *
	 * @dataProvider data_readability_grade_threshold
	 *
	 * @param string $readability   Stored readability label.
	 * @param string $expected_text Expected response text.
	 * @param string $expected_css  Expected result CSS class.
	 */
	public function test_readability_uses_above_ninth_grade_threshold( string $readability, string $expected_text, string $expected_css ) {
		update_post_meta(
			self::$post_id,
			'_edac_summary',
			[ 'readability' => $readability ]
		);

		$_POST['nonce']   = wp_create_nonce( 'ajax-nonce' );
		$_POST['post_id'] = self::$post_id;

		try {
			$this->_handleAjax( 'edac_readability_ajax' );
		} catch ( WPAjaxDieContinueException $exception ) {
			$this->assertNotEmpty( $this->_last_response );
		}

		$response = json_decode( $this->_last_response, true );
		$this->assertTrue( $response['success'] );

		$html = json_decode( $response['data'] );
		$this->assertIsString( $html );
		$this->assertStringContainsString( $expected_text, $html );
		$this->assertStringContainsString( $expected_css, $html );
	}

	/**
	 * Data provider for the ninth-grade boundary.
	 *
	 * @return array<string, array{string, string, string}>
	 */
	public static function data_readability_grade_threshold(): array {
		return [
			'grade 9 passes' => [
				'9th Grade',
				'A simplified summary is not necessary when content reading level is 9th grade or below.',
				'passed-text-color',
			],
			'grade 10 fails' => [
				'10th Grade',
				'Your post has a reading level higher than 9th grade.',
				'failed-text-color',
			],
		];
	}

	/**
	 * The request guards reject a missing or invalid nonce, a request without a
	 * post ID, and a user who cannot edit the requested post.
	 *
	 * @return void
	 */
	public function test_readability_rejects_invalid_requests(): void {
		$rejections = [
			[ 'admin', [ 'nonce' => null ], 'Permission Denied' ],
			[ 'admin', [ 'nonce' => 'not-a-real-nonce' ], 'Permission Denied' ],
			[ 'admin', [ 'post_id' => null ], 'The post ID was not set' ],
			[ 'subscriber', [], 'You do not have permission to view this information for this post.' ],
		];

		foreach ( $rejections as [ $role, $payload, $message ] ) {
			wp_set_current_user( 'subscriber' === $role ? self::$subscriber_id : self::$admin_id );

			$response = $this->dispatch_readability(
				$payload + [
					'nonce'   => wp_create_nonce( 'ajax-nonce' ),
					'post_id' => self::$post_id,
				]
			);

			$this->assertFalse( $response['success'], $message );
			$this->assertStringContainsString( $message, (string) wp_json_encode( $response ) );
		}
	}

	/**
	 * A post whose content grade was never recorded reports that there is not
	 * enough content to analyse.
	 *
	 * @return void
	 */
	public function test_readability_reports_the_missing_content_grade(): void {
		$html = $this->request_readability_html( self::$post_id );

		$this->assertStringContainsString( 'Post Reading Grade Level:', $html );
		$this->assertStringContainsString( 'Your post does not contain enough content to calculate its reading level.', $html );
	}

	/**
	 * A post that fails the content grade reports the simplified summary's own
	 * reading grade next to it.
	 *
	 * @dataProvider data_simplified_summary_grade_states
	 *
	 * @param string $summary         Value for the _edac_simplified_summary meta.
	 * @param string $expected_text   The description sentence for that grade.
	 * @param string $expected_markup The grade's own markup, with its colour class.
	 * @return void
	 */
	public function test_readability_reports_the_simplified_summary_grade( string $summary, string $expected_text, string $expected_markup ): void {
		update_post_meta( self::$post_id, '_edac_summary', [ 'readability' => '10th Grade' ] );
		update_post_meta( self::$post_id, '_edac_simplified_summary', $summary );
		update_option( 'edac_simplified_summary_prompt', 'when required' );
		update_option( 'edac_simplified_summary_position', 'after' );

		$html = $this->request_readability_html( self::$post_id );

		$this->assertStringContainsString( 'Simplified Summary Reading Grade Level:', $html );
		$this->assertStringContainsString( $expected_text, $html );
		$this->assertStringContainsString( $expected_markup, $html );
	}

	/**
	 * A formatted summary is edited as its words, with a warning, and passed whole to an editor.
	 *
	 * @return void
	 */
	public function test_readability_shows_a_formatted_summary_as_text(): void {
		$summary = '<p>Use <code>&lt;main&gt;</code></p>';
		update_post_meta( self::$post_id, '_edac_simplified_summary', $summary );
		update_option( 'edac_simplified_summary_prompt', 'always' );

		$html = $this->request_readability_html( self::$post_id );

		$this->assertStringContainsString( '>Use &lt;main&gt;</textarea>', $html );
		$this->assertStringContainsString( 'Saving it will remove the formatting.', $html );
		$this->assertStringContainsString( 'data-summary="' . htmlspecialchars( $summary, ENT_QUOTES ) . '" data-formatted="1"', $html );
	}

	/**
	 * Data provider for the simplified summary grade states.
	 *
	 * @return array<string, array{string, string, string}>
	 */
	public static function data_simplified_summary_grade_states(): array {
		return [
			// This text scores a Flesch-Kincaid grade of 0, so no grade is shown.
			'no measurable summary grade' => [
				self::SIMPLE_CONTENT,
				'Not enough content to determine an accurate reading level.',
				'<strong class="failed-text-color">None</strong>',
			],
			'passing summary grade'       => [
				'Hello world.',
				'Your simplified summary has a reading level at or below 9th grade.',
				'<strong class="passed-text-color">2nd</strong>',
			],
			'failing summary grade'       => [
				self::COMPLEX_CONTENT,
				'Your simplified summary has a reading level above 9th grade.',
				'<strong class="failed-text-color">12th</strong>',
			],
		];
	}

	/**
	 * A failing post whose prompt is disabled is told the summary is never
	 * inserted automatically.
	 *
	 * @return void
	 */
	public function test_readability_reports_the_disabled_prompt_notice(): void {
		update_post_meta( self::$post_id, '_edac_summary', [ 'readability' => '10th Grade' ] );
		update_option( 'edac_simplified_summary_prompt', 'none' );
		update_option( 'edac_simplified_summary_position', 'after' );

		$html = $this->request_readability_html( self::$post_id );

		$this->assertStringContainsString( 'Simplified summary is not being automatically inserted into the content.', $html );
		$this->assertStringContainsString( 'set to &ldquo;never.&rdquo;', $html );
	}

	/**
	 * A failing post whose summary position is manual is told the template
	 * needs a function call instead.
	 *
	 * @return void
	 */
	public function test_readability_reports_the_manual_position_notice(): void {
		update_post_meta( self::$post_id, '_edac_summary', [ 'readability' => '10th Grade' ] );
		update_option( 'edac_simplified_summary_prompt', 'when required' );
		update_option( 'edac_simplified_summary_position', 'none' );

		$html = $this->request_readability_html( self::$post_id );

		$this->assertStringContainsString( 'Simplified summary is not being automatically inserted into the content.', $html );
		$this->assertStringContainsString( 'set to &ldquo;manually&rdquo;', $html );
	}

	/**
	 * Send the readability request the admin page sends and return the decoded body.
	 *
	 * Assigns the superglobals wholesale and clears the captured response first,
	 * because _handleAjax() leaves $_REQUEST and $_last_response behind between
	 * tests.
	 *
	 * @param array $payload The request payload.
	 * @return array The decoded JSON body.
	 */
	private function dispatch_readability( array $payload ): array {
		$_POST                = $payload;
		$_REQUEST             = $payload;
		$this->_last_response = '';

		try {
			$this->_handleAjax( 'edac_readability_ajax' );
		} catch ( WPAjaxDieContinueException $exception ) {
			$this->assertNotEmpty( $this->_last_response );
		}

		$response = json_decode( $this->_last_response, true );
		$this->assertIsArray( $response );

		return $response;
	}

	/**
	 * Dispatch an authenticated readability request and unwrap its markup.
	 *
	 * @param int $post_id The post to analyse.
	 * @return string The rendered markup.
	 */
	private function request_readability_html( int $post_id ): string {
		$response = $this->dispatch_readability(
			[
				'nonce'   => wp_create_nonce( 'ajax-nonce' ),
				'post_id' => $post_id,
			]
		);

		$this->assertTrue( $response['success'] );

		$html = json_decode( (string) $response['data'] );
		$this->assertIsString( $html );

		return $html;
	}
}
