<?php
/**
 * Admin notice dismissal AJAX behaviour tests.
 *
 * @package Accessibility_Checker
 */

use EDAC\Admin\Admin_Notices;

/**
 * Tests for the admin notice dismissal AJAX handlers and the Black Friday notice gate.
 *
 * The campaign handlers are fire-and-forget writes: the admin JS hides the notice only when
 * the response `success` is true, and each notice renderer then reads the dismissal option
 * back to decide whether to render at all. Nothing asserted the option names, the cleanup of
 * older campaigns' options or the failure responses before this file.
 *
 * @covers \EDAC\Admin\Admin_Notices::edac_black_friday_notice
 * @covers \EDAC\Admin\Admin_Notices::edac_black_friday_notice_ajax
 * @covers \EDAC\Admin\Admin_Notices::edac_gaad_presale_notice_ajax
 * @covers \EDAC\Admin\Admin_Notices::edac_gaad_sale_notice_ajax
 * @covers \EDAC\Admin\Admin_Notices::edac_review_notice_ajax
 */
class AdminNoticesAjaxTest extends WP_Ajax_UnitTestCase {

	/**
	 * Notices handler under test.
	 *
	 * @var Admin_Notices
	 */
	private $notices;

	/**
	 * Administrator the requests run as.
	 *
	 * @var int
	 */
	protected static $admin_id;

	/**
	 * Create the shared user fixture for this test class.
	 *
	 * @param WP_UnitTest_Factory $factory Factory instance.
	 * @return void
	 */
	public static function wpSetUpBeforeClass( $factory ) {
		self::$admin_id = $factory->user->create( [ 'role' => 'administrator' ] );
	}

	/**
	 * Register the notice AJAX handlers on their own actions.
	 *
	 * @return void
	 */
	protected function setUp(): void {
		parent::setUp();

		wp_set_current_user( self::$admin_id );

		$this->notices = new Admin_Notices();
		add_action( 'wp_ajax_edac_black_friday_notice_ajax', [ $this->notices, 'edac_black_friday_notice_ajax' ] );
		add_action( 'wp_ajax_edac_gaad_presale_notice_ajax', [ $this->notices, 'edac_gaad_presale_notice_ajax' ] );
		add_action( 'wp_ajax_edac_gaad_sale_notice_ajax', [ $this->notices, 'edac_gaad_sale_notice_ajax' ] );
		add_action( 'wp_ajax_edac_review_notice_ajax', [ $this->notices, 'edac_review_notice_ajax' ] );
	}

	/**
	 * Remove the handlers and the current user after each test.
	 *
	 * @return void
	 */
	protected function tearDown(): void {
		remove_action( 'wp_ajax_edac_black_friday_notice_ajax', [ $this->notices, 'edac_black_friday_notice_ajax' ] );
		remove_action( 'wp_ajax_edac_gaad_presale_notice_ajax', [ $this->notices, 'edac_gaad_presale_notice_ajax' ] );
		remove_action( 'wp_ajax_edac_gaad_sale_notice_ajax', [ $this->notices, 'edac_gaad_sale_notice_ajax' ] );
		remove_action( 'wp_ajax_edac_review_notice_ajax', [ $this->notices, 'edac_review_notice_ajax' ] );
		wp_set_current_user( 0 );

		parent::tearDown();
	}

	/**
	 * A dismissal is stored under the option its notice renderer reads and clears older campaigns' options.
	 *
	 * @dataProvider data_notice_handlers
	 *
	 * @param string   $action         The wp_ajax_ action the admin JS posts.
	 * @param string   $option         The option the notice renderer checks.
	 * @param string[] $legacy_options Dismissal options left behind by earlier campaigns.
	 * @return void
	 */
	public function test_notice_dismissal_stores_the_dismissal_and_clears_older_options( string $action, string $option, array $legacy_options ): void {
		foreach ( $legacy_options as $legacy_option ) {
			update_option( $legacy_option, true );
			$this->assertTrue( (bool) get_option( $legacy_option ), 'Precondition: the legacy option must exist before the request.' );
		}

		$response = $this->dispatch_notice_ajax( $action );

		$this->assertTrue( $response['success'] );
		$this->assertSame( 'true', $response['data'], 'The admin JS JSON.parses response.data, so the handler has to send the JSON-encoded update result.' );

		// A boolean option reads back as the string '1', so the assertion mirrors how the renderer tests it.
		$this->assertTrue( (bool) get_option( $option ), 'The dismissal must be stored under the option the notice renderer reads.' );

		foreach ( $legacy_options as $legacy_option ) {
			$this->assertFalse( get_option( $legacy_option ), 'Dismissal options from an earlier campaign must be cleared.' );
		}
	}

	/**
	 * Data provider for the three promotional notice handlers.
	 *
	 * @return array<string, array{string, string, string[]}>
	 */
	public static function data_notice_handlers(): array {
		return [
			'black friday' => [
				'edac_black_friday_notice_ajax',
				'edac_black_friday_2026_notice_dismiss',
				[
					'edac_black_friday_2025_notice_dismiss',
					'edac_black_friday_2024_notice_dismiss',
					'edac_black_friday_2023_notice_dismiss',
				],
			],
			'gaad presale' => [
				'edac_gaad_presale_notice_ajax',
				'edac_gaad_presale_notice_dismiss_2026',
				[],
			],
			'gaad sale'    => [
				'edac_gaad_sale_notice_ajax',
				'edac_gaad_sale_notice_dismiss_2026',
				[
					'edac_gaad_notice_dismiss_2026',
					'edac_gaad_notice_dismiss_2025',
					'edac_gaad_notice_dismiss_2024',
					'edac_gaad_notice_dismiss',
				],
			],
		];
	}

	/**
	 * A missing or invalid nonce is rejected by every notice handler.
	 *
	 * @return void
	 */
	public function test_notice_dismissal_rejects_a_missing_or_invalid_nonce(): void {
		$actions   = array_keys( self::data_notice_handlers() );
		$actions[] = 'edac_review_notice_ajax';

		foreach ( $actions as $action ) {
			foreach ( [ null, 'not-a-real-nonce' ] as $nonce ) {
				$response = $this->dispatch_notice_ajax( $action, [ 'nonce' => $nonce ] );

				$this->assertFalse( $response['success'] );
				$this->assertStringContainsString( 'Permission Denied', $this->_last_response );
			}
		}
	}

	/**
	 * Dismissing an already dismissed campaign is reported as an unsuccessful update.
	 *
	 * @return void
	 */
	public function test_notice_dismissal_reports_an_already_stored_option_as_unsuccessful(): void {
		foreach ( self::data_notice_handlers() as $handler ) {
			$first = $this->dispatch_notice_ajax( $handler[0] );
			$this->assertTrue( $first['success'], 'Precondition: the first dismissal must succeed.' );
			$this->assertTrue( (bool) get_option( $handler[1] ) );

			$second = $this->dispatch_notice_ajax( $handler[0] );

			$this->assertFalse( $second['success'] );
			$this->assertStringContainsString( "Update option wasn't successful", $this->_last_response );
		}
	}

	/**
	 * The review notice stores the chosen action and only "pause" sets the reminder.
	 *
	 * @return void
	 */
	public function test_review_notice_dismissal_records_the_chosen_action(): void {
		$review_actions = [
			'stop'  => false,
			'pause' => true,
		];

		foreach ( $review_actions as $review_action => $reminder ) {
			delete_option( 'edac_review_notice' );
			delete_transient( 'edac_review_notice_reminder' );

			$response = $this->dispatch_notice_ajax( 'edac_review_notice_ajax', [ 'review_action' => $review_action ] );

			$this->assertTrue( $response['success'] );
			$this->assertSame( 'true', $response['data'] );
			$this->assertSame( $review_action, get_option( 'edac_review_notice' ) );
			$this->assertSame( $reminder, (bool) get_transient( 'edac_review_notice_reminder' ), $review_action );
		}
	}

	/**
	 * The review notice rejects a request that carries no review action.
	 *
	 * @return void
	 */
	public function test_review_notice_dismissal_rejects_a_missing_action(): void {
		$response = $this->dispatch_notice_ajax( 'edac_review_notice_ajax' );

		$this->assertFalse( $response['success'] );
		$this->assertStringContainsString( 'The review action value was not set', $this->_last_response );
	}

	/**
	 * Repeating the review action already stored still reports success.
	 *
	 * An unchanged value makes update_option() return false, so the handler falls
	 * back to comparing the stored option rather than failing the request.
	 *
	 * @return void
	 */
	public function test_review_notice_dismissal_treats_an_unchanged_option_as_success(): void {
		$first = $this->dispatch_notice_ajax( 'edac_review_notice_ajax', [ 'review_action' => 'stop' ] );
		$this->assertTrue( $first['success'], 'Precondition: the first review action must succeed.' );

		$second = $this->dispatch_notice_ajax( 'edac_review_notice_ajax', [ 'review_action' => 'stop' ] );

		$this->assertTrue( $second['success'] );
		$this->assertSame( 'stop', get_option( 'edac_review_notice' ) );
	}

	/**
	 * A failed option write is reported as an unsuccessful update.
	 *
	 * @return void
	 */
	public function test_review_notice_dismissal_reports_a_failed_write(): void {
		// A pre-update filter that returns the stored value makes update_option() a no-op.
		add_filter( 'pre_update_option_edac_review_notice', '__return_false' );

		$response = $this->dispatch_notice_ajax( 'edac_review_notice_ajax', [ 'review_action' => 'stop' ] );

		remove_filter( 'pre_update_option_edac_review_notice', '__return_false' );

		$this->assertFalse( $response['success'] );
		$this->assertStringContainsString( "Update option wasn't successful", $this->_last_response );
		$this->assertFalse( get_option( 'edac_review_notice' ) );
	}

	/**
	 * The Black Friday notice renders only inside its November 23 to December 2 window.
	 *
	 * @return void
	 */
	public function test_black_friday_notice_renders_only_inside_its_window(): void {
		delete_option( 'edacp_license_status' ); // Without Pro the notice uses the free copy.

		$this->assertSame( '', $this->render_black_friday_notice( '20261203' ) );

		$inside = $this->render_black_friday_notice( '20261125' );

		$this->assertStringContainsString( 'edac_black_friday_notice', $inside );
		$this->assertStringContainsString( 'Black Friday special', $inside );
	}

	/**
	 * A dismissed Black Friday notice stays hidden inside its window.
	 *
	 * @return void
	 */
	public function test_black_friday_notice_is_silent_once_dismissed(): void {
		$rendered = $this->render_black_friday_notice( '20261125' );
		$this->assertNotSame( '', $rendered, 'Precondition: the notice renders inside the window before it is dismissed.' );

		update_option( 'edac_black_friday_2026_notice_dismiss', true );

		$this->assertSame( '', $this->render_black_friday_notice( '20261125' ) );
	}

	/**
	 * Render the Black Friday notice with the reported day faked.
	 *
	 * The date_i18n() function is not replaceable, but it applies a `date_i18n` filter to
	 * its result, which is how a test can land inside the notice's hardcoded date window.
	 *
	 * @param string $date The date to report, as Ymd.
	 * @return string The rendered notice.
	 */
	private function render_black_friday_notice( string $date ): string {
		$filter = static function () use ( $date ) {
			return $date;
		};
		add_filter( 'date_i18n', $filter );

		ob_start();
		$this->notices->edac_black_friday_notice();
		$html = (string) ob_get_clean();

		remove_filter( 'date_i18n', $filter );

		return $html;
	}

	/**
	 * Dispatch a notice AJAX action and decode the captured response.
	 *
	 * The base class does not clear $_POST or the captured body between requests, so a
	 * stale body from an earlier dispatch would otherwise pass for this one.
	 *
	 * @param string $action  The wp_ajax_ action to dispatch.
	 * @param array  $payload Request values; a valid nonce is added unless the case overrides it.
	 * @return array The decoded response body.
	 */
	private function dispatch_notice_ajax( string $action, array $payload = [] ): array {
		$_POST = $payload + [ 'nonce' => wp_create_nonce( 'ajax-nonce' ) ];

		$this->_last_response = '';

		try {
			$this->_handleAjax( $action );
		} catch ( WPAjaxDieContinueException $exception ) {
			$this->assertNotEmpty( $this->_last_response );
		}

		return (array) json_decode( $this->_last_response, true );
	}
}
