<?php
/**
 * AJAX details behavior tests.
 *
 * @package Accessibility_Checker
 */

use EDAC\Admin\Ajax;
use EDAC\Admin\Update_Database;

/**
 * Tests for the AJAX details response.
 */
class AjaxDetailsTest extends WP_Ajax_UnitTestCase {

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
	 * Post ID used for tests.
	 *
	 * @var int
	 */
	protected static $post_id;

	/**
	 * Subscriber user ID, used for the capability guard.
	 *
	 * @var int
	 */
	protected static $subscriber_id;

	/**
	 * Create shared fixtures for this test class.
	 *
	 * @param WP_UnitTest_Factory $factory Factory instance.
	 * @return void
	 */
	public static function wpSetUpBeforeClass( $factory ) {
		( new Update_Database() )->edac_update_database();

		self::$admin_id      = $factory->user->create( [ 'role' => 'administrator' ] );
		self::$subscriber_id = $factory->user->create( [ 'role' => 'subscriber' ] );
		self::$post_id       = $factory->post->create(
			[
				'post_type'    => 'post',
				'post_status'  => 'publish',
				'post_author'  => self::$admin_id,
				'post_content' => '<p>Content for AJAX details tests.</p>',
			]
		);

		global $wpdb;
		$table_name = $wpdb->prefix . 'accessibility_checker';
		$wpdb->delete( // phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Clearing prior fixtures for this focused AJAX regression test.
			$table_name,
			[
				'postid' => self::$post_id,
				'siteid' => get_current_blog_id(),
				'rule'   => 'empty_link',
			]
		);
		$base_row = [
			'postid'        => self::$post_id,
			'siteid'        => get_current_blog_id(),
			'type'          => 'post',
			'rule'          => 'empty_link',
			'ruletype'      => 'error',
			'object'        => '<a></a>',
			'selector'      => 'a[href="#"]',
			'recordcheck'   => 1,
			'user'          => self::$admin_id,
			'ignre'         => 0,
			'ignre_global'  => 0,
			'ignre_user'    => null,
			'ignre_date'    => null,
			'ignre_reason'  => null,
			'ignre_comment' => null,
		];

		// First record: no image and no landmark, so both cells are empty.
		$wpdb->insert( $table_name, $base_row ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Using direct query for a focused AJAX regression test.

		// Second record: has an image and a landmark, so both cells have content.
		$wpdb->insert( // phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Using direct query for a focused AJAX regression test.
			$table_name,
			array_merge(
				$base_row,
				[
					'object'            => '<a href="#"><img src="https://example.org/photo.jpg"></a>',
					'selector'          => 'main a[href="#"]',
					'landmark'          => 'main',
					'landmark_selector' => 'main',
				]
			)
		);
	}

	/**
	 * Clean up shared fixtures for this test class.
	 *
	 * @return void
	 */
	public static function wpTearDownAfterClass() {
		global $wpdb;
		$table_name = $wpdb->prefix . 'accessibility_checker';
		$wpdb->delete( // phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Cleaning focused AJAX regression test fixtures.
			$table_name,
			[
				'postid' => self::$post_id,
				'siteid' => get_current_blog_id(),
				'rule'   => 'empty_link',
			]
		);

		wp_delete_post( self::$post_id, true );
		wp_delete_user( self::$admin_id );
		wp_delete_user( self::$subscriber_id );
	}

	/**
	 * Set up before each test.
	 *
	 * @return void
	 */
	protected function setUp(): void {
		parent::setUp();

		wp_set_current_user( self::$admin_id );

		$this->ajax = new Ajax();
		add_action( 'wp_ajax_edac_details_ajax', [ $this->ajax, 'details' ] );
	}

	/**
	 * Clean up after each test.
	 *
	 * @return void
	 */
	protected function tearDown(): void {
		remove_action( 'wp_ajax_edac_details_ajax', [ $this->ajax, 'details' ] );
		wp_set_current_user( 0 );

		parent::tearDown();
	}

	/**
	 * Verify the expand button references the rendered rule heading.
	 *
	 * @return void
	 */
	public function test_details_expand_button_is_labelled_by_rule_heading(): void {
		$xpath    = $this->get_details_xpath();
		$document = $xpath->document;
		$heading  = $xpath->query( '//h3[@id="edac-details-rule-heading-empty_link"]' );
		$button   = $xpath->query( '//button[@aria-labelledby="edac-details-rule-heading-empty_link"]' );

		$this->assertSame( 1, $heading->length );
		$this->assertSame( 1, $button->length );
		$heading_markup = $document->saveHTML( $heading->item( 0 ) );
		$heading_text   = preg_replace( '/\s+/', ' ', $heading->item( 0 )->textContent );

		$this->assertIsString( $heading_text );
		$this->assertStringContainsString( '2', $heading_text );
		$this->assertStringContainsString( 'total', $heading_markup );
		$this->assertStringContainsString( 'Critical', $heading_text );
	}

	/**
	 * Verify each issue cell has a screen reader only heading for its column.
	 *
	 * @return void
	 */
	public function test_details_record_cells_have_screen_reader_headings(): void {
		$xpath   = $this->get_details_xpath();
		$expects = [
			'edac-details-rule-records-record-object'   => 'Affected Code',
			'edac-details-rule-records-record-image'    => 'Image',
			'edac-details-rule-records-record-landmark' => 'Landmark',
			'edac-details-rule-records-record-actions'  => 'Actions',
		];

		// The visual labels row uses the same column names, in the same order.
		$labels = $xpath->query( '//div[@class="edac-details-rule-records-labels-label"]' );
		$this->assertSame( count( $expects ), $labels->length );
		foreach ( array_values( $expects ) as $index => $label ) {
			$this->assertSame( $label, trim( $labels->item( $index )->textContent ) );
		}

		foreach ( $expects as $cell_class => $label ) {
			$cells = $xpath->query( $this->cell_query( $cell_class ) );
			$this->assertSame( 2, $cells->length, $cell_class );

			foreach ( $cells as $cell ) {
				$headings = $xpath->query( './h5[@class="screen-reader-text"]', $cell );
				$this->assertSame( 1, $headings->length, $cell_class );
				$this->assertSame( $label, trim( $headings->item( 0 )->textContent ) );
			}
		}

		// Each Issue ID heading is followed by its record with all four field headings.
		$records = $xpath->query( '//h4[@class="screen-reader-text"]/following-sibling::div[1][@class="edac-details-rule-records-record"]' );
		$this->assertSame( 2, $records->length );
		foreach ( $records as $record ) {
			$this->assertSame( count( $expects ), $xpath->query( './/h5[@class="screen-reader-text"]', $record )->length );
		}
	}

	/**
	 * Verify empty Image and Landmark cells say "None" to screen readers, and filled cells do not.
	 *
	 * @return void
	 */
	public function test_details_empty_cells_have_screen_reader_none_text(): void {
		$xpath = $this->get_details_xpath();
		$none  = './span[@class="screen-reader-text"][normalize-space()="None"]';

		$image_cells    = $xpath->query( $this->cell_query( 'edac-details-rule-records-record-image' ) );
		$landmark_cells = $xpath->query( $this->cell_query( 'edac-details-rule-records-record-landmark' ) );
		$this->assertSame( 2, $image_cells->length );
		$this->assertSame( 2, $landmark_cells->length );

		$empty_cells  = 0;
		$filled_cells = 0;
		foreach ( [ $image_cells, $landmark_cells ] as $cells ) {
			foreach ( $cells as $cell ) {
				$has_content = $xpath->query( './img | ./a', $cell )->length > 0;
				$none_count  = $xpath->query( $none, $cell )->length;

				$this->assertSame( $has_content ? 0 : 1, $none_count );
				$has_content ? ++$filled_cells : ++$empty_cells;
			}
		}

		// One record has no image or landmark, the other has both.
		$this->assertSame( 2, $empty_cells );
		$this->assertSame( 2, $filled_cells );
	}

	/**
	 * Verify each issue has a Details button for the issue details modal, hidden until the
	 * metabox script finds the modal, with what the modal needs to open on it.
	 *
	 * @return void
	 */
	public function test_details_records_have_a_details_button_for_the_issue_modal(): void {
		$xpath   = $this->get_details_xpath();
		$buttons = $xpath->query( $this->cell_query( 'edac-details-rule-records-record-actions' ) . '/button[@class="edac-details-rule-records-record-actions-details"]' );

		$this->assertSame( 2, $buttons->length );
		foreach ( $buttons as $button ) {
			$issue_id = $button->getAttribute( 'data-issue-id' );
			$this->assertMatchesRegularExpression( '/^[1-9][0-9]*$/', $issue_id );
			$this->assertSame( 'empty_link', $button->getAttribute( 'data-rule' ) );
			$this->assertSame( get_permalink( self::$post_id ), $button->getAttribute( 'data-view-link' ) );
			$this->assertSame( 'Details for issue ' . $issue_id, $button->getAttribute( 'aria-label' ) );
			$this->assertSame( 'button', $button->getAttribute( 'type' ) );
			$this->assertTrue( $button->hasAttribute( 'hidden' ) );
			$this->assertStringContainsString( 'Details', $xpath->evaluate( 'string(.)', $button ) );
		}
	}

	/**
	 * Verify each issue's Dismiss button opens the issue details modal at its dismiss section,
	 * and that the metabox no longer renders its own dismiss panel.
	 *
	 * @return void
	 */
	public function test_details_dismiss_button_opens_the_issue_modal_instead_of_an_inline_panel(): void {
		$xpath   = $this->get_details_xpath();
		$buttons = $xpath->query( $this->class_query( 'button', 'edac-details-rule-records-record-actions-ignore' ) );

		$this->assertSame( 2, $buttons->length );
		foreach ( $buttons as $button ) {
			$issue_id = $button->getAttribute( 'data-issue-id' );
			$this->assertMatchesRegularExpression( '/^[1-9][0-9]*$/', $issue_id );
			$this->assertSame( 'dismiss', $button->getAttribute( 'data-section' ) );
			$this->assertSame( 'empty_link', $button->getAttribute( 'data-rule' ) );
			$this->assertSame( get_permalink( self::$post_id ), $button->getAttribute( 'data-view-link' ) );
			$this->assertSame( 'dialog', $button->getAttribute( 'aria-haspopup' ) );
			$this->assertSame( 'Dismiss issue ' . $issue_id, $button->getAttribute( 'aria-label' ) );
			$this->assertSame( 'button', $button->getAttribute( 'type' ) );
			$this->assertTrue( $button->hasAttribute( 'hidden' ) );
			$this->assertFalse( $button->hasAttribute( 'aria-controls' ) );
			$this->assertStringContainsString( 'Dismiss', $xpath->evaluate( 'string(.)', $button ) );
		}

		$this->assertSame( 0, $xpath->query( $this->class_query( 'div', 'edac-details-rule-records-record-ignore' ) )->length );
		$this->assertSame( 0, $xpath->query( '//textarea' )->length );
		$this->assertSame( 0, $xpath->query( '//input[@type="radio"]' )->length );
	}

	/**
	 * Verify a dismissed issue's button says so, and says what it opens.
	 *
	 * @return void
	 */
	public function test_details_dismiss_button_of_a_dismissed_issue(): void {
		global $wpdb;
		$table_name = $wpdb->prefix . 'accessibility_checker';
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Focused fixture read.
		$issue_id = (int) $wpdb->get_var( $wpdb->prepare( 'SELECT id FROM %i WHERE postid = %d AND rule = %s ORDER BY id LIMIT 1', $table_name, self::$post_id, 'empty_link' ) );
		$wpdb->update( $table_name, [ 'ignre' => 1 ], [ 'id' => $issue_id ] ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Focused fixture change, rolled back after the test.

		$xpath  = $this->get_details_xpath();
		$button = $xpath->query( $this->class_query( 'button', 'edac-details-rule-records-record-actions-ignore' ) . '[@data-issue-id="' . $issue_id . '"]' )->item( 0 );

		$this->assertNotNull( $button );
		$this->assertStringContainsString( ' active', $button->getAttribute( 'class' ) );
		$this->assertSame( 'Issue ' . $issue_id . ' is dismissed: reopen it or see why', $button->getAttribute( 'aria-label' ) );
		$this->assertStringContainsString( 'Dismissed', $xpath->evaluate( 'string(.)', $button ) );
	}

	/**
	 * Verify a rule with fixes gets a Fix button that opens the issue details modal at its fix
	 * section, for users who may change settings, and no hidden Thickbox settings markup.
	 *
	 * @return void
	 */
	public function test_details_fix_button_opens_the_issue_modal_instead_of_a_thickbox(): void {
		global $wpdb;
		$wpdb->insert( // phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Focused fixture, rolled back after the test.
			$wpdb->prefix . 'accessibility_checker',
			[
				'postid'      => self::$post_id,
				'siteid'      => get_current_blog_id(),
				'type'        => 'post',
				'rule'        => 'link_blank',
				'ruletype'    => 'warning',
				'object'      => '<a href="https://example.org" target="_blank">Example</a>',
				'selector'    => 'a[target="_blank"]',
				'recordcheck' => 1,
				'user'        => self::$admin_id,
				'ignre'       => 0,
			]
		);
		$issue_id = (int) $wpdb->insert_id;

		$xpath   = $this->get_details_xpath();
		$buttons = $xpath->query( $this->class_query( 'button', 'edac-details-rule-records-record-actions-fix' ) );

		$this->assertSame( 1, $buttons->length );
		$button = $buttons->item( 0 );
		$this->assertSame( (string) $issue_id, $button->getAttribute( 'data-issue-id' ) );
		$this->assertSame( 'link_blank', $button->getAttribute( 'data-rule' ) );
		$this->assertSame( 'fix', $button->getAttribute( 'data-section' ) );
		$this->assertSame( 'dialog', $button->getAttribute( 'aria-haspopup' ) );
		$this->assertSame( 'Fix settings for issue ' . $issue_id, $button->getAttribute( 'aria-label' ) );
		$this->assertSame( 'button', $button->getAttribute( 'type' ) );
		$this->assertTrue( $button->hasAttribute( 'hidden' ) );
		$this->assertFalse( $button->hasAttribute( 'aria-controls' ) );

		$this->assertSame( 0, $xpath->query( $this->class_query( 'div', 'edac-details-fix-settings' ) )->length );
		$this->assertSame( 0, $xpath->query( $this->class_query( 'button', 'edac-fix-settings--button--save' ) )->length );

		// A user who may not change settings gets no Fix button.
		$editor_id = self::factory()->user->create( [ 'role' => 'editor' ] );
		wp_set_current_user( $editor_id );
		$xpath = $this->get_details_xpath();
		$this->assertSame( 0, $xpath->query( $this->class_query( 'button', 'edac-details-rule-records-record-actions-fix' ) )->length );
	}

	/**
	 * Build an XPath query that matches elements with the given class.
	 *
	 * @param string $tag        Element name.
	 * @param string $class_name Class name.
	 * @return string
	 */
	private function class_query( string $tag, string $class_name ): string {
		return '//' . $tag . '[contains(concat(" ", normalize-space(@class), " "), " ' . $class_name . ' ")]';
	}

	/**
	 * Verify the request guards reject a missing or invalid nonce, a request
	 * without a post ID, and a user who cannot edit the requested post.
	 *
	 * @return void
	 */
	public function test_details_rejects_invalid_requests(): void {
		$rejections = [
			[ 'admin', [ 'nonce' => null ], 'Permission Denied' ],
			[ 'admin', [ 'nonce' => 'not-a-real-nonce' ], 'Permission Denied' ],
			[ 'admin', [ 'post_id' => null ], 'The post ID was not set' ],
			[ 'subscriber', [], 'You do not have permission to view this information for this post.' ],
		];

		foreach ( $rejections as [ $role, $payload, $message ] ) {
			wp_set_current_user( 'subscriber' === $role ? self::$subscriber_id : self::$admin_id );

			$response = $this->dispatch_details(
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
	 * Verify a dismissed issue is reported beside the rule's open count rather
	 * than counted as open.
	 *
	 * @return void
	 */
	public function test_details_reports_dismissed_issues_separately(): void {
		self::insert_issue_row( [ 'ignre' => 1 ] );

		$xpath   = $this->get_details_xpath();
		$heading = $xpath->query( '//h3[@id="edac-details-rule-heading-empty_link"]' );

		$this->assertSame( 1, $heading->length );

		$text = preg_replace( '/\s+/', ' ', $heading->item( 0 )->textContent );
		$this->assertStringContainsString( '(2)', $text );

		$dismissed = $xpath->query( './span[@class="edac-details-rule-count-ignore"]', $heading->item( 0 ) );

		$this->assertSame( 1, $dismissed->length );
		$this->assertSame( '1 Dismissed Issue', trim( $dismissed->item( 0 )->textContent ) );
	}

	/**
	 * Verify an SVG in the saved markup is rendered in the Image cell as a data
	 * URI image.
	 *
	 * @return void
	 */
	public function test_details_renders_an_svg_object_as_a_data_uri_image(): void {
		$id = self::insert_issue_row(
			[
				'object'   => '<a href="#"><svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg></a>',
				'selector' => 'main a[href="#"] svg',
			]
		);

		$xpath = $this->get_details_xpath();
		$svg   = $xpath->query( $this->cell_query( 'edac-details-rule-records-record-image' ) . '/img[starts-with(@src,"data:image/svg+xml")]' );

		$this->assertSame( 1, $svg->length );
		$this->assertSame( 'image for issue ' . $id, $svg->item( 0 )->getAttribute( 'alt' ) );
	}

	/**
	 * Verify a warning rule with issues reports an active warning count.
	 *
	 * @return void
	 */
	public function test_details_counts_issues_for_a_warning_rule(): void {
		self::insert_issue_row(
			[
				'rule'     => 'aria_hidden',
				'ruletype' => 'warning',
			]
		);

		$xpath   = $this->get_details_xpath();
		$heading = $xpath->query( '//h3[@id="edac-details-rule-heading-aria_hidden"]' );

		$this->assertSame( 1, $heading->length );

		$count = $xpath->query( './span[contains(@class,"edac-details-rule-count-warning")]', $heading->item( 0 ) );

		$this->assertSame( 1, $count->length );
		$this->assertStringContainsString( 'active', $count->item( 0 )->getAttribute( 'class' ) );
		$this->assertStringContainsString( '(1)', $count->item( 0 )->textContent );
	}

	/**
	 * Build an XPath query that matches record cells with the given class.
	 *
	 * @param string $cell_class Cell class name.
	 * @return string
	 */
	private function cell_query( string $cell_class ): string {
		return '//div[contains(concat(" ", normalize-space(@class), " "), " ' . $cell_class . ' ")]';
	}

	/**
	 * Run the details AJAX request and return an XPath for the returned HTML.
	 *
	 * @return DOMXPath
	 */
	private function get_details_xpath(): DOMXPath {
		$_POST['nonce']   = wp_create_nonce( 'ajax-nonce' );
		$_POST['post_id'] = self::$post_id;
		// Each request's response, not the earlier ones' too.
		$this->_last_response = '';

		try {
			$this->_handleAjax( 'edac_details_ajax' );
		} catch ( WPAjaxDieContinueException $exception ) {
			$this->assertNotEmpty( $this->_last_response );
		}

		$response = json_decode( $this->_last_response, true );
		$this->assertTrue( $response['success'] );

		$encoded_html = $response['data'];
		$this->assertIsString( $encoded_html );
		$this->assertJson( $encoded_html );

		$html = json_decode( $encoded_html, true );
		$this->assertIsString( $html );

		$document              = new DOMDocument();
		$internal_errors_state = libxml_use_internal_errors( true );
		try {
			$document->loadHTML( '<div>' . $html . '</div>', LIBXML_HTML_NOIMPLIED | LIBXML_HTML_NODEFDTD );
		} finally {
			libxml_clear_errors();
			libxml_use_internal_errors( $internal_errors_state );
		}

		return new DOMXPath( $document );
	}

	/**
	 * Send the details request with the given payload and return the decoded response.
	 *
	 * Assigns the superglobals wholesale and clears the captured response first,
	 * because _handleAjax() leaves $_REQUEST and $_last_response behind between
	 * requests.
	 *
	 * @param array $payload The request payload.
	 * @return array The decoded JSON body.
	 */
	private function dispatch_details( array $payload ): array {
		$_POST                = $payload;
		$_REQUEST             = $payload;
		$this->_last_response = '';

		try {
			$this->_handleAjax( 'edac_details_ajax' );
		} catch ( WPAjaxDieContinueException $exception ) {
			$this->assertNotEmpty( $this->_last_response );
		}

		$response = json_decode( $this->_last_response, true );
		$this->assertIsArray( $response );

		return $response;
	}

	/**
	 * Record an issue row for the test post.
	 *
	 * @param array $overrides Column values that differ from the base row.
	 * @return int The new row ID.
	 */
	private static function insert_issue_row( array $overrides ): int {
		global $wpdb;

		$wpdb->insert( // phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Fixtures for the details payload, which reads this table directly.
			$wpdb->prefix . 'accessibility_checker',
			$overrides + [
				'postid'        => self::$post_id,
				'siteid'        => get_current_blog_id(),
				'type'          => 'post',
				'rule'          => 'empty_link',
				'ruletype'      => 'error',
				'object'        => '<a></a>',
				'selector'      => 'a[href="#"]',
				'recordcheck'   => 1,
				'user'          => self::$admin_id,
				'ignre'         => 0,
				'ignre_global'  => 0,
				'ignre_user'    => null,
				'ignre_date'    => null,
				'ignre_reason'  => null,
				'ignre_comment' => null,
			]
		);

		return (int) $wpdb->insert_id;
	}
}
