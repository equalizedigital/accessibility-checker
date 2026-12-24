<?php
/**
 * Tests for the fix settings modal built by the details AJAX response.
 *
 * @package Accessibility_Checker
 */

use EDAC\Admin\Ajax;
use EDAC\Admin\Update_Database;
use EqualizeDigital\AccessibilityChecker\Admin\AdminPage\FixesPage;
use EqualizeDigital\AccessibilityChecker\Fixes\FixesManager;

/**
 * Tests for Ajax::details()'s fix settings modal and the upsell branches of the
 * FixesSettingType traits it renders through.
 *
 * A rule that declares fixes gets a hidden modal holding one fieldset per fix,
 * and every field in it is drawn by FixesPage::checkbox()/text() with
 * `location => 'details-panel'`. An upsell field plus a location is what emits
 * the "Get Pro" link, and only this path supplies both: the Fixes settings page
 * registers its fields without a location, and the frontend highlighter passes
 * its own.
 *
 * @covers \EDAC\Admin\Ajax::details
 * @covers \EqualizeDigital\AccessibilityChecker\Admin\AdminPage\FixesPage::checkbox
 * @covers \EqualizeDigital\AccessibilityChecker\Admin\AdminPage\FixesPage::text
 */
class AjaxDetailsFixSettingsModalTest extends WP_Ajax_UnitTestCase {

	/**
	 * The controls id the modal and the Fix button share.
	 */
	const CONTROLS_ID = 'edac-fix-modal-missing_form_label__add_label_to_unlabelled_form_fields__comment-search-label';

	/**
	 * Admin user ID.
	 *
	 * @var int
	 */
	protected static $admin_id;

	/**
	 * Post the issues are attached to.
	 *
	 * @var int
	 */
	protected static $post_id;

	/**
	 * Create the table and the shared post.
	 *
	 * @param WP_UnitTest_Factory $factory Factory instance.
	 * @return void
	 */
	public static function wpSetUpBeforeClass( $factory ) {
		( new Update_Database() )->edac_update_database();

		self::$admin_id = $factory->user->create( [ 'role' => 'administrator' ] );
		self::$post_id  = $factory->post->create(
			[
				'post_type'   => 'post',
				'post_status' => 'publish',
				'post_author' => self::$admin_id,
			]
		);
	}

	/**
	 * Remove the post and user.
	 *
	 * @return void
	 */
	public static function wpTearDownAfterClass() {
		wp_delete_post( self::$post_id, true );
		wp_delete_user( self::$admin_id );
	}

	/**
	 * Clear this post's issues and register the fixes.
	 *
	 * Fixes register on `plugins_loaded` at priority 20, which has already fired
	 * when the suite boots, so the manager is empty unless the test registers
	 * them. That is what lets a rule's 'fixes' slugs resolve to real objects.
	 *
	 * @return void
	 */
	protected function setUp(): void {
		parent::setUp();

		global $wpdb;
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- clearing fixtures shared with the rest of the suite.
		$wpdb->delete( $wpdb->prefix . 'accessibility_checker', [ 'postid' => self::$post_id ] );

		FixesManager::get_instance()->register_fixes();

		wp_set_current_user( self::$admin_id );
	}

	/**
	 * Reset the current user.
	 *
	 * @return void
	 */
	protected function tearDown(): void {
		wp_set_current_user( 0 );

		parent::tearDown();
	}

	/**
	 * Insert one issue row for a rule.
	 *
	 * @param string $rule   Rule slug.
	 * @param array  $extra  Extra columns merged over the defaults.
	 * @param string $markup Markup for the affected element.
	 * @return void
	 */
	private function add_issue( string $rule, array $extra = [], string $markup = '<input type="text">' ): void {
		global $wpdb;

		$wpdb->insert( // phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- test fixture.
			$wpdb->prefix . 'accessibility_checker',
			array_merge(
				[
					'postid'       => self::$post_id,
					'siteid'       => get_current_blog_id(),
					'type'         => 'post',
					'rule'         => $rule,
					'ruletype'     => 'error',
					'object'       => $markup,
					'selector'     => 'input',
					'recordcheck'  => 1,
					'user'         => self::$admin_id,
					'ignre'        => 0,
					'ignre_global' => 0,
				],
				$extra
			)
		);
	}

	/**
	 * Run the details handler and return the HTML it produced.
	 *
	 * @return string
	 */
	private function get_details_html(): string {
		$_POST['nonce']   = wp_create_nonce( 'ajax-nonce' );
		$_POST['post_id'] = self::$post_id;

		add_action( 'wp_ajax_edac_details_ajax', [ new Ajax(), 'details' ] );

		try {
			$this->_handleAjax( 'edac_details_ajax' );
		} catch ( WPAjaxDieContinueException $exception ) {
			unset( $exception );
		} finally {
			remove_all_actions( 'wp_ajax_edac_details_ajax' );
		}

		$response = json_decode( $this->_last_response, true );
		$this->assertIsArray( $response );
		$this->assertTrue( $response['success'] );

		$html = json_decode( $response['data'], true );
		$this->assertIsString( $html );

		return $html;
	}

	/**
	 * A rule that declares fixes gets a modal holding every field of every fix.
	 *
	 * `missing_form_label` declares two fixes whose fields arrive merged into one
	 * group, so the modal is the only place both sets of controls meet.
	 */
	public function test_a_rule_with_fixes_gets_a_settings_modal(): void {
		$this->add_issue( 'missing_form_label' );

		$html = $this->get_details_html();

		// The id joins the rule slug and every fix slug; the Fix button points at it.
		$this->assertStringContainsString( 'id="' . self::CONTROLS_ID . '"', $html );
		$this->assertStringContainsString( 'data-fix="' . self::CONTROLS_ID . '"', $html );
		$this->assertStringContainsString( 'aria-controls="' . self::CONTROLS_ID . '"', $html );
		$this->assertSame( 1, substr_count( $html, 'id="edac-fix-modal-' ) );

		// The intro copy explains the scope of the settings.
		$this->assertStringContainsString( 'These settings enable global fixes across your entire site.', $html );
		$this->assertStringContainsString( 'a full site scan run to see fixes reflected in reports.', $html );

		// One fieldset per fix, each titled with the fix's nicename.
		$this->assertSame( 2, substr_count( $html, '<h2 class="edac-fix-settings--title">' ) );
		$this->assertStringContainsString( '<h2 class="edac-fix-settings--title">Add Labels to Comment and Search Forms</h2>', $html );

		// Fields from both fixes are rendered.
		$this->assertStringContainsString( 'id="edac_fix_add_label_to_unlabelled_form_fields"', $html );
		$this->assertStringContainsString( 'id="edac_fix_comment_label"', $html );
		$this->assertStringContainsString( 'id="edac_fix_search_label"', $html );

		// The Fix button's accessible name comes from the first fix's nicename.
		$this->assertStringContainsString( 'class="edac-details-rule-records-record-actions-fix"', $html );
		$this->assertStringContainsString( 'aria-label="Fix: Add Labels to Unlabelled Form Fields"', $html );

		// The save row is emitted once, after the last group.
		$this->assertSame( 1, substr_count( $html, 'edac-fix-settings--button--save' ) );
		$this->assertSame( 1, substr_count( $html, 'edac-fix-settings--notice-slot' ) );
	}

	/**
	 * A rule without fixes keeps its issue rows but grows no modal.
	 *
	 * The control for the test above: the modal depends on the rule declaring
	 * fixes, not on the response being non-empty.
	 */
	public function test_a_rule_without_fixes_renders_no_modal(): void {
		$this->add_issue( 'empty_link', [], '<a></a>' );

		$html = $this->get_details_html();

		$this->assertStringContainsString( 'edac-details-rule-heading-empty_link', $html );
		$this->assertStringContainsString( 'class="edac-details-rule-records-record"', $html );
		$this->assertStringNotContainsString( 'edac-fix-modal-', $html );
		$this->assertStringNotContainsString( 'Fix:', $html );
	}

	/**
	 * An upsell field renders a disabled control plus the Get Pro link.
	 *
	 * The link needs both `upsell` and a `location`.
	 *
	 * @dataProvider provider_upsell_fields
	 *
	 * @param string $method The trait method to call.
	 * @param array  $args   The field arguments.
	 * @param string $extra  A snippet only this field type should contain.
	 */
	public function test_upsell_field_renders_a_disabled_control_and_get_pro_link( string $method, array $args, string $extra ): void {
		ob_start();
		FixesPage::$method( $args ); // phpcs:ignore PHPCompatibility.FunctionUse.FirstClassCallableSyntax -- dynamic static call to a trait method.
		$html = (string) ob_get_clean();

		$this->assertStringContainsString( 'class="edac-fix--disabled edac-fix--upsell"', $html );
		$this->assertStringContainsString( 'disabled', $html );
		$this->assertStringContainsString( 'class="edac-fix--upsell-link"', $html );
		$this->assertStringContainsString( 'aria-label="Get Pro to unlock this feature, opens in a new window."', $html );
		$this->assertStringContainsString( '>Get Pro</a>', $html );
		$this->assertStringContainsString( 'fix=' . $args['fix_slug'], $html );
		$this->assertStringContainsString( $extra, $html );
	}

	/**
	 * Data provider for the upsell renderers.
	 *
	 * @return array<string, array{0: string, 1: array, 2: string}>
	 */
	public function provider_upsell_fields(): array {
		return [
			'checkbox' => [
				'checkbox',
				[
					'name'        => 'edac_fix_add_label_to_unlabelled_form_fields',
					'label'       => 'Label Form Fields',
					'description' => 'Add labels to unlabelled form fields.',
					'fix_slug'    => 'add_label_to_unlabelled_form_fields',
					'upsell'      => true,
					'location'    => 'details-panel',
				],
				'type="checkbox"',
			],
			'text'     => [
				'text',
				[
					'name'        => 'edac_fix_add_skip_link_target_id',
					'label'       => 'Main Content Target (required)',
					'description' => 'Define the IDs of the main content areas.',
					'fix_slug'    => 'skip_link',
					'upsell'      => true,
					'location'    => 'details-panel',
				],
				'type="text"',
			],
		];
	}

	/**
	 * A field missing its name or description renders nothing.
	 *
	 * @dataProvider provider_incomplete_fields
	 *
	 * @param array $args The incomplete field arguments.
	 */
	public function test_incomplete_field_renders_nothing( array $args ): void {
		ob_start();
		FixesPage::checkbox( $args );
		FixesPage::text( $args );
		$html = (string) ob_get_clean();

		$this->assertSame( '', $html );
	}

	/**
	 * Data provider for fields that cannot be rendered.
	 *
	 * @return array<string, array{0: array}>
	 */
	public function provider_incomplete_fields(): array {
		return [
			'only a label'     => [ [ 'label' => 'Label only' ] ],
			'name but no desc' => [
				[
					'name'  => 'edac_fix_x',
					'label' => 'Half a field',
				],
			],
			'desc but no name' => [ [ 'description' => 'Description only' ] ],
			'empty'            => [ [] ],
		];
	}
}
