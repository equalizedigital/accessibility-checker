<?php
/**
 * Tests for the fix-field markup the frontend highlighter assembles.
 *
 * @package Accessibility_Checker
 */

use EDAC\Admin\Frontend_Highlight;
use EDAC\Admin\Update_Database;
use EqualizeDigital\AccessibilityChecker\Fixes\FixesManager;

/**
 * Tests for the fix settings fields Frontend_Highlight::ajax() builds.
 *
 * A rule that declares fixes gets its fixes' settings fields rendered into the payload, each
 * one drawn by FixesPage with `location => 'frontend-highlighter'` - which is one of only two
 * paths that supplies a location, and therefore one of only two that can emit the Get Pro
 * upsell link. The fields are grouped by `group_name` into fieldsets and the markup ends with a
 * closing fieldset per fix.
 *
 * @covers \EDAC\Admin\Frontend_Highlight::ajax
 */
class FrontendHighlightFixFieldsTest extends WP_Ajax_UnitTestCase {

	/**
	 * Post the issues are recorded against.
	 *
	 * @var int
	 */
	protected static $post_id;

	/**
	 * Administrator holding the frontend highlighter capability.
	 *
	 * @var int
	 */
	protected static $admin_id;

	/**
	 * Create the table and the shared fixtures.
	 *
	 * @param WP_UnitTest_Factory $factory Factory instance.
	 * @return void
	 */
	public static function wpSetUpBeforeClass( $factory ) {
		( new Update_Database() )->edac_update_database();

		self::$admin_id = $factory->user->create( [ 'role' => 'administrator' ] );
		self::$post_id  = $factory->post->create(
			[
				'post_type'    => 'post',
				'post_status'  => 'publish',
				'post_content' => '<p>Content for the fix fields tests.</p>',
			]
		);
	}

	/**
	 * Remove the shared fixtures.
	 *
	 * @return void
	 */
	public static function wpTearDownAfterClass() {
		wp_delete_post( self::$post_id, true );
		wp_delete_user( self::$admin_id );
	}

	/**
	 * Clear this post's issues, register the fixes and log in an authorised user.
	 *
	 * Fixes register on `plugins_loaded` at priority 20, which has already fired when the
	 * suite boots, so the manager is empty unless the test registers them. That is what lets
	 * a rule's 'fixes' slugs resolve to real fix objects.
	 *
	 * @return void
	 */
	protected function setUp(): void {
		parent::setUp();

		global $wpdb;
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- clearing fixtures shared with the rest of the suite.
		$wpdb->delete( $wpdb->prefix . 'accessibility_checker', [ 'postid' => self::$post_id ] );

		FixesManager::get_instance()->register_fixes();

		edac_ignore_capability()->sync_matrix( [ 'edac_view_frontend_highlighter' => [ 'administrator' ] ] );
		wp_set_current_user( self::$admin_id );

		add_action( 'wp_ajax_edac_frontend_highlight_ajax', [ new Frontend_Highlight(), 'ajax' ] );
	}

	/**
	 * Reset the current user and the capability matrix.
	 *
	 * @return void
	 */
	protected function tearDown(): void {
		remove_all_actions( 'wp_ajax_edac_frontend_highlight_ajax' );
		edac_ignore_capability()->sync_matrix( [] );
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
					'postid'   => self::$post_id,
					'siteid'   => get_current_blog_id(),
					'rule'     => $rule,
					'ruletype' => 'error',
					'object'   => $markup,
					'selector' => 'input',
				],
				$extra
			)
		);
	}

	/**
	 * Dispatch the highlighter AJAX action and return the decoded payload.
	 *
	 * The base class only replaces the captured response when the handler produced output, so
	 * a stale body has to be cleared before each dispatch.
	 *
	 * @return array The decoded payload, or an empty array when the request was rejected.
	 */
	private function get_payload(): array {
		$_POST['nonce']   = wp_create_nonce( 'frontend-highlighter' );
		$_POST['post_id'] = self::$post_id;

		$this->_last_response = '';

		try {
			$this->_handleAjax( 'edac_frontend_highlight_ajax' );
		} catch ( WPAjaxDieContinueException $exception ) {
			unset( $exception );
		}

		$response = json_decode( $this->_last_response, true );
		$this->assertIsArray( $response );
		$this->assertTrue( $response['success'] );

		$payload = json_decode( $response['data'], true );
		$this->assertIsArray( $payload );

		return $payload;
	}

	/**
	 * A rule that declares fixes has its settings fields rendered, one fieldset per group.
	 *
	 * `missing_form_label` declares two fixes. Their merged fields carry two `group_name`
	 * values, so the payload holds two groups and three controls.
	 *
	 * The close count is measured, not intended: the assembly closes the last group's fieldset
	 * at `class-frontend-highlight.php:237-241` and then appends another `</fieldset>` at
	 * `:244`, so the markup is unbalanced. That is recorded here so a change to either half is
	 * visible; see the PR body for the report.
	 */
	public function test_a_rule_with_fixes_gets_rendered_settings_fields(): void {
		$this->add_issue( 'missing_form_label' );

		$payload = $this->get_payload();
		$fields  = $payload['fixes']['missing_form_label']['fields'];

		$this->assertIsString( $fields );
		$this->assertNotSame( '', $fields );

		// Two grouped fields open a group each.
		$this->assertSame( 2, substr_count( $fields, '<fieldset>' ) );
		$this->assertSame( 2, substr_count( $fields, '<legend><h3 class="title">' ) );
		// Three closes for two opens: one at the second group, one at the last field, and one
		// appended terminator. The imbalance is the defect noted above.
		$this->assertSame( 3, substr_count( $fields, '</fieldset>' ) );
		$this->assertStringContainsString( 'Add Labels to Unlabelled Form Fields</h3>', $fields );
		$this->assertStringContainsString( 'Add Labels to Comment and Search Forms</h3>', $fields );

		// Every control of both fixes is present.
		$this->assertStringContainsString( 'id="edac_fix_add_label_to_unlabelled_form_fields"', $fields );
		$this->assertStringContainsString( 'id="edac_fix_comment_label"', $fields );
		$this->assertStringContainsString( 'id="edac_fix_search_label"', $fields );

		// The free build marks the Pro-only field as an upsell, and the highlighter is one of
		// the two paths that supplies the location the link needs.
		$this->assertStringContainsString( 'class="edac-fix--disabled edac-fix--upsell"', $fields );
		$this->assertStringContainsString( 'edac-fix--upsell-link', $fields );
		$this->assertStringContainsString( 'data-fix-slug="add_label_to_unlabelled_form_fields"', $fields );

		// The assembly terminates every fix's markup with a closing fieldset.
		$this->assertStringEndsWith( '</fieldset>', trim( $fields ) );
	}

	/**
	 * The groups appear in document order around the controls they hold.
	 *
	 * This is the assertion that pins the fieldset open/close placement rather than only
	 * counting tags: a change that closes a group at the wrong field reorders these markers.
	 */
	public function test_the_fix_fields_groups_appear_in_document_order(): void {
		$this->add_issue( 'missing_form_label' );

		$fields = $this->get_payload()['fixes']['missing_form_label']['fields'];

		$markers = [
			'Add Labels to Unlabelled Form Fields</h3>',
			'id="edac_fix_add_label_to_unlabelled_form_fields"',
			'</fieldset>',
			'Add Labels to Comment and Search Forms</h3>',
			'id="edac_fix_comment_label"',
			'id="edac_fix_search_label"',
		];

		$previous = -1;
		foreach ( $markers as $marker ) {
			$position = strpos( $fields, $marker );
			$this->assertNotFalse( $position, "Missing marker: {$marker}" );
			$this->assertGreaterThan( $previous, $position, "Marker out of order: {$marker}" );
			$previous = $position;
		}
	}

	/**
	 * A fix whose field carries no group_name opens no group, and its markup is unbalanced.
	 *
	 * The control is rendered and no fieldset is opened, yet the assembly still appends its
	 * closing fieldset — so this fix's markup carries two closes and no open. Rig-measured.
	 *
	 * The same payload leaves the fix's own `group_name` absent. The frontend highlighter builds
	 * its Fix button label from `fields[ Object.keys( fields )[ 0 ] ].group_name` in
	 * src/frontendHighlighterApp/index.js, so for these fixes that expression reads undefined;
	 * the assertion is here so a later fix to the payload shows up.
	 */
	public function test_a_fix_without_groups_opens_no_fieldset_and_has_no_group_name(): void {
		$this->add_issue( 'meta_viewport' );

		$fixes = $this->get_payload()['fixes']['meta_viewport'];

		$this->assertSame( 'edac_fix_meta_viewport_scalable', array_keys( $fixes )[0] );
		$this->assertArrayNotHasKey( 'group_name', $fixes['edac_fix_meta_viewport_scalable'] );

		$fields = $fixes['fields'];
		$this->assertStringContainsString( 'id="edac_fix_meta_viewport_scalable"', $fields );
		$this->assertSame( 0, substr_count( $fields, '<fieldset>' ) );
		$this->assertSame( 0, substr_count( $fields, '<legend>' ) );
		// Two closes for no open: the unconditional terminator at class-frontend-highlight.php:244.
		$this->assertSame( 2, substr_count( $fields, '</fieldset>' ) );
	}

	/**
	 * Repeated issue rows for one rule assemble the field markup once.
	 *
	 * The control for the grouping tests: the payload's fix map is keyed by rule slug, so two
	 * rows for the same rule must not double the controls.
	 */
	public function test_repeated_rows_for_one_rule_assemble_the_fields_once(): void {
		$this->add_issue( 'meta_viewport' );
		$this->add_issue( 'meta_viewport', [], '<meta name="viewport">' );

		$payload = $this->get_payload();

		$this->assertCount( 2, $payload['issues'] );
		$this->assertCount( 1, $payload['fixes'] );
		$this->assertSame(
			1,
			substr_count( $payload['fixes']['meta_viewport']['fields'], 'id="edac_fix_meta_viewport_scalable"' )
		);
	}

	/**
	 * A rule that declares no fixes keeps an empty fix map.
	 *
	 * The negative control: the map is populated because the rule declares fixes, not because
	 * the response carried issues.
	 */
	public function test_a_rule_without_fixes_keeps_an_empty_fix_map(): void {
		$this->add_issue( 'empty_paragraph_tag' );

		$payload = $this->get_payload();

		$this->assertNotEmpty( $payload['issues'] );
		$this->assertSame( [], $payload['fixes'] );
	}
}
