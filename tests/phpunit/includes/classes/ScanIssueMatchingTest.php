<?php
/**
 * Tests that dismissals stay with their element across rescans.
 *
 * @package Accessibility_Checker
 */

/**
 * Drives the real scan-results and dismiss endpoints, then inspects the issues table.
 *
 * @group rest
 */
class ScanIssueMatchingTest extends WP_UnitTestCase {

	private const STAR  = '<i class="fa fa-star" aria-hidden="true"></i>';
	private const TRASH = '<i class="fa fa-trash" aria-hidden="true"></i>';

	/**
	 * Post being scanned.
	 *
	 * @var int
	 */
	private $post_id;

	/**
	 * Set up the table, routes, user and post.
	 *
	 * @return void
	 */
	public function setUp(): void {
		parent::setUp();
		update_option( 'edac_post_types', [ 'post', 'page' ] );
		( new \EDAC\Admin\Update_Database() )->edac_update_database();
		do_action( 'init' );
		do_action( 'rest_api_init' );
		wp_set_current_user( self::factory()->user->create( [ 'role' => 'administrator' ] ) );
		$this->post_id = self::factory()->post->create();
	}

	/**
	 * Build one violation the way the page scanner reports it.
	 *
	 * @param string      $selector CSS selector.
	 * @param string      $html     Element outer HTML.
	 * @param string      $ancestry Full nth-child path.
	 * @param string      $rule     Rule slug.
	 * @param string|null $xpath    XPath, when it differs from a path built out of the ancestry.
	 * @return array
	 */
	private function violation( $selector, $html = self::STAR, $ancestry = '', $rule = 'aria_hidden', $xpath = null ) {
		$ancestry = '' === $ancestry ? 'html > body > ' . ( is_string( $selector ) ? $selector : 'x-host' ) : $ancestry;

		return [
			'ruleId'   => $rule,
			'html'     => $html,
			'impact'   => 'warning',
			'selector' => [ $selector ],
			'ancestry' => [ $ancestry ],
			'xpath'    => [ null === $xpath ? '/' . str_replace( ' > ', '/', $ancestry ) : $xpath ],
		];
	}

	/**
	 * Save a scan result for the post.
	 *
	 * @param array $violations Violations.
	 * @return void
	 */
	private function scan( array $violations ) {
		$request = new WP_REST_Request( 'POST', '/accessibility-checker/v1/post-scan-results/' . $this->post_id );
		$request->set_header( 'content-type', 'application/json' );
		$request->set_body( wp_json_encode( [ 'violations' => $violations ] ) );
		$response = rest_get_server()->dispatch( $request );
		$this->assertSame( 200, $response->get_status(), wp_json_encode( $response->get_data() ) );
	}

	/**
	 * All issue rows for the post, oldest first.
	 *
	 * @return array
	 */
	private function rows() {
		global $wpdb;
		return $wpdb->get_results( $wpdb->prepare( 'SELECT * FROM %i WHERE postid = %d ORDER BY id', $wpdb->prefix . 'accessibility_checker', $this->post_id ), ARRAY_A ); // phpcs:ignore WordPress.DB
	}

	/**
	 * Dismiss an issue with a comment.
	 *
	 * @param int $id Issue row ID.
	 * @return void
	 */
	private function dismiss( $id ) {
		$request = new WP_REST_Request( 'POST', '/accessibility-checker/v1/dismiss-issue/' . $id );
		$request->set_param( 'action', 'dismiss' );
		$request->set_param( 'reason', 'false_positive' );
		$request->set_param( 'comment', 'Reviewed <em>decorative</em> icon' );
		$this->assertSame( 200, rest_get_server()->dispatch( $request )->get_status() );
	}

	/**
	 * Assert exactly one row is dismissed, with its comment, on the expected selector.
	 *
	 * @param string $selector Expected selector of the dismissed row.
	 * @return array The dismissed row.
	 */
	private function assert_only_dismissed( $selector ) {
		$dismissed = array_values( wp_list_filter( $this->rows(), [ 'ignre' => '1' ] ) );
		$this->assertCount( 1, $dismissed, 'Expected exactly one dismissed issue.' );
		$this->assertSame( $selector, $dismissed[0]['selector'] );
		$this->assertSame( 'false_positive', $dismissed[0]['ignre_reason'] );
		$this->assertStringContainsString( 'decorative', $dismissed[0]['ignre_comment'] );
		return $dismissed[0];
	}

	/** Two elements with the same markup and the same problem are two issues, on the first scan and after. */
	public function test_identical_markup_at_two_places_is_two_issues() {
		$scan = [
			$this->violation( '.first > i', self::STAR, 'html > body > div:nth-child(1) > i' ),
			$this->violation( '.second > i', self::STAR, 'html > body > div:nth-child(2) > i' ),
		];

		$this->scan( $scan );
		$first = $this->rows();
		$this->assertSame( [ '.first > i', '.second > i' ], wp_list_pluck( $first, 'selector' ) );
		$this->assertSame( $first[0]['object'], $first[1]['object'] );

		$this->scan( $scan );
		$this->assertSame( wp_list_pluck( $first, 'id' ), wp_list_pluck( $this->rows(), 'id' ) );

		// Dismissing one leaves the other open, and a rescan does not swap or merge them.
		$this->dismiss( $first[1]['id'] );
		$this->scan( $scan );
		$this->assertSame( $first[1]['id'], $this->assert_only_dismissed( '.second > i' )['id'] );
		$this->assertCount( 2, $this->rows() );
	}

	/** A second identical element appearing later gets an issue of its own. */
	public function test_identical_element_added_later_is_a_new_issue() {
		$first = $this->violation( '.first > i', self::STAR, 'html > body > div:nth-child(1) > i' );
		$this->scan( [ $first ] );
		$id = $this->rows()[0]['id'];

		$this->scan( [ $first, $this->violation( '.second > i', self::STAR, 'html > body > div:nth-child(2) > i' ) ] );

		$this->assertSame( [ '.first > i', '.second > i' ], wp_list_pluck( $this->rows(), 'selector' ) );
		$this->assertSame( $id, $this->rows()[0]['id'] );
	}

	/**
	 * Identical elements that only position tells apart, with the selectors axe reports for them.
	 * Each case is: positions before, which one is dismissed, positions after, where it should end up.
	 *
	 * @return array
	 */
	public function provide_identical_siblings() {
		return [
			'text added above, first dismissed'  => [ [ 1, 2 ], 0, [ 2, 3 ], 2 ],
			'text added above, second dismissed' => [ [ 1, 2 ], 1, [ 2, 3 ], 3 ],
			'text added between'                 => [ [ 1, 2 ], 1, [ 1, 3 ], 3 ],
			'other copy removed'                 => [ [ 1, 2 ], 1, [ 0 ], 0 ],
			'the dismissed copy removed'         => [ [ 1, 2 ], 0, [ 0 ], 0 ],
			'text removed above'                 => [ [ 2, 3 ], 1, [ 1, 2 ], 2 ],
			'ten or more siblings stay in order' => [ [ 9, 10 ], 1, [ 10, 11 ], 11 ],
		];
	}

	/**
	 * Positions shifting, or a copy going, must not delete or move a dismissal.
	 *
	 * @dataProvider provide_identical_siblings
	 *
	 * @param int[] $before   Child positions in the first scan.
	 * @param int   $dismiss  Index of the issue to dismiss.
	 * @param int[] $after    Child positions in the second scan; 0 is an only child, which gets no position.
	 * @param int   $expected Position that should hold the dismissal.
	 * @return void
	 */
	public function test_identical_siblings_keep_their_dismissal( $before, $dismiss, $after, $expected ) {
		$selector = static fn( $position ) => $position ? "i:nth-child($position)" : 'i';
		$scan     = fn( $positions ) => $this->scan(
			array_map( fn( $position ) => $this->violation( $selector( $position ), self::STAR, 'html > body > div > ' . $selector( $position ) ), $positions )
		);

		$scan( $before );
		$this->dismiss( $this->rows()[ $dismiss ]['id'] );
		$scan( $after );

		$this->assert_only_dismissed( $selector( $expected ) );
	}

	/** Control: an unchanged rescan keeps the dismissal on the same row. */
	public function test_unchanged_rescan_keeps_dismissal() {
		$scan = [ $this->violation( '.fa-star' ) ];
		$this->scan( $scan );
		$id = $this->rows()[0]['id'];
		$this->dismiss( $id );
		$this->scan( $scan );

		$this->assertSame( $id, $this->assert_only_dismissed( '.fa-star' )['id'] );
	}

	/** Problem 1: adding an identical element changes the original's selector. */
	public function test_selector_shift_keeps_dismissal_on_the_original_element() {
		$this->scan( [ $this->violation( '.fa-star', self::STAR, 'html > body > div:nth-child(2) > i' ) ] );
		$id = $this->rows()[0]['id'];
		$this->dismiss( $id );
		$this->scan(
			[
				$this->violation( '.beta > .fa-star', self::STAR, 'html > body > div:nth-child(2) > i' ),
				$this->violation( '.gamma > .fa-star', self::STAR, 'html > body > div:nth-child(3) > i' ),
			]
		);

		$this->assertSame( $id, $this->assert_only_dismissed( '.beta > .fa-star' )['id'] );
		$this->assertCount( 2, $this->rows() );
	}

	/** PRO-1437: content removed above a link changes its position but not the element. */
	public function test_removing_content_above_keeps_dismissal() {
		$link = '<a href="https://example.com/open-house-map.pdf">event map (PDF)</a>';
		$this->scan( [ $this->violation( 'p:nth-child(8) > a', $link, 'html > body > p:nth-child(8) > a', 'link_pdf' ) ] );
		$this->dismiss( $this->rows()[0]['id'] );
		$this->scan( [ $this->violation( 'p:nth-child(6) > a', $link, 'html > body > p:nth-child(6) > a', 'link_pdf' ) ] );

		$this->assert_only_dismissed( 'p:nth-child(6) > a' );
	}

	/** Problem 2: a different element taking over the selector must not inherit the dismissal. */
	public function test_different_element_at_same_selector_is_not_dismissed() {
		$this->scan( [ $this->violation( 'li:nth-child(1) > i' ) ] );
		$this->dismiss( $this->rows()[0]['id'] );
		$this->scan( [ $this->violation( 'li:nth-child(1) > i', self::TRASH ) ] );

		$rows = $this->rows();
		$this->assertCount( 1, $rows );
		$this->assertSame( '0', $rows[0]['ignre'] );
		$this->assertEmpty( $rows[0]['ignre_comment'] );
	}

	/** Problem 2: the dismissal follows its element when another takes its old selector. */
	public function test_dismissal_follows_element_when_another_takes_its_selector() {
		$this->scan( [ $this->violation( 'li:nth-child(1) > i' ) ] );
		$this->dismiss( $this->rows()[0]['id'] );
		$this->scan(
			[
				$this->violation( 'li:nth-child(1) > i', self::TRASH ),
				$this->violation( 'li:nth-child(2) > i' ),
			]
		);

		$this->assert_only_dismissed( 'li:nth-child(2) > i' );
		$this->assertCount( 2, $this->rows() );
	}

	/**
	 * Selectors that sanitize_text_field() would alter.
	 *
	 * @return array
	 */
	public function provide_selectors_sanitizing_alters() {
		return [
			'percent encoded' => [ 'a[href$="my%20file.pdf"] > i' ],
			'double space'    => [ 'a[aria-label="Read  more"] > i' ],
			'angle bracket'   => [ 'i[title="a<b"]' ],
		];
	}

	/**
	 * Problem 3: the selector is stored as reported and the dismissal survives.
	 *
	 * @dataProvider provide_selectors_sanitizing_alters
	 *
	 * @param string $selector Selector.
	 * @return void
	 */
	public function test_selector_is_not_mangled_on_save( $selector ) {
		$this->scan( [ $this->violation( $selector ) ] );
		$this->assertSame( $selector, $this->rows()[0]['selector'] );
		$this->assertSame( 'html > body > ' . $selector, $this->rows()[0]['ancestry'] );
		$id = $this->rows()[0]['id'];
		$this->dismiss( $id );
		$this->scan( [ $this->violation( $selector ) ] );

		$this->assertSame( $id, $this->assert_only_dismissed( $selector )['id'] );
	}

	/** Problem 3: rows already saved with a mangled selector keep their dismissal. */
	public function test_previously_mangled_selector_keeps_dismissal() {
		global $wpdb;
		$selector = 'a[href$="my%20file.pdf"] > i';
		$this->scan( [ $this->violation( $selector ) ] );
		$id = $this->rows()[0]['id'];
		$this->dismiss( $id );
		$wpdb->update( // phpcs:ignore WordPress.DB
			$wpdb->prefix . 'accessibility_checker',
			[
				'selector' => sanitize_text_field( $selector ),
				'ancestry' => '',
				'xpath'    => '',
			],
			[ 'id' => $id ] 
		); // phpcs:ignore WordPress.DB
		$this->scan( [ $this->violation( $selector ), $this->violation( '.other > i' ) ] );

		$this->assertSame( $id, $this->assert_only_dismissed( $selector )['id'] );
	}

	/** Problem 4: a pre-selector row, put through the real 1.0.5 migration, keeps its dismissal. */
	public function test_legacy_placeholder_selector_keeps_dismissal() {
		global $wpdb;
		$table = $wpdb->prefix . 'accessibility_checker';
		$this->scan( [ $this->violation( '.fa-star' ) ] );
		$id = $this->rows()[0]['id'];
		$this->dismiss( $id );
		$wpdb->query( $wpdb->prepare( 'UPDATE %i SET selector = NULL, ancestry = NULL, xpath = NULL WHERE id = %d', $table, $id ) ); // phpcs:ignore WordPress.DB
		update_option( 'edac_db_version', '1.0.4' );
		( new \EDAC\Admin\Update_Database() )->edac_update_database();
		$this->assertSame( 'legacy-id-' . $id, $this->rows()[0]['selector'] );

		$this->scan( [ $this->violation( '.fa-star' ) ] );

		$this->assertSame( $id, $this->assert_only_dismissed( '.fa-star' )['id'] );
	}

	/** When identical elements cannot be told apart, the dismissal goes to the first one and the rest are open. */
	public function test_identical_elements_that_cannot_be_told_apart_give_the_first_the_dismissal() {
		$this->scan( [ $this->violation( '.fa-star' ) ] );
		$id = $this->rows()[0]['id'];
		$this->dismiss( $id );
		$this->scan(
			[
				$this->violation( '.x > i', self::STAR, 'html > body > div:nth-child(7) > i' ),
				$this->violation( '.y > i', self::STAR, 'html > body > div:nth-child(8) > i' ),
			]
		);

		$this->assertSame( $id, $this->assert_only_dismissed( '.x > i' )['id'] );
		$this->assertCount( 2, $this->rows() );
	}

	/** Edge: MySQL's default collation must not treat selectors differing by case as one. */
	public function test_selectors_differing_only_by_case_are_separate_issues() {
		$scan = [ $this->violation( '.Icon', self::STAR ), $this->violation( '.icon', self::TRASH ) ];
		$this->scan( $scan );
		$this->assertCount( 2, $this->rows() );
		$this->dismiss( $this->rows()[0]['id'] );
		$this->scan( $scan );

		$this->assert_only_dismissed( '.Icon' );
		$this->assertCount( 2, $this->rows() );
	}

	/** Edge: shadow DOM selectors arrive as a nested array. */
	public function test_shadow_dom_selectors_are_distinct_and_stable() {
		$scan = [
			$this->violation( [ 'x-card', '.one' ], self::STAR, 'html > body > x-card:nth-child(1)' ),
			$this->violation( [ 'x-card', '.two' ], self::TRASH, 'html > body > x-card:nth-child(2)' ),
		];
		$this->scan( $scan );
		$this->assertCount( 2, $this->rows() );
		$this->dismiss( $this->rows()[0]['id'] );
		$this->scan( $scan );

		$this->assert_only_dismissed( 'x-card >>> .one' );
		$this->assertCount( 2, $this->rows() );
	}

	/** Edge: changing a post's type must not drop dismissals or strand old rows. */
	public function test_post_type_change_keeps_dismissal() {
		$this->scan( [ $this->violation( '.fa-star' ) ] );
		$this->dismiss( $this->rows()[0]['id'] );
		set_post_type( $this->post_id, 'page' );
		$this->scan( [ $this->violation( '.fa-star' ) ] );

		$this->assertSame( 'page', $this->assert_only_dismissed( '.fa-star' )['type'] );
		$this->assertCount( 1, $this->rows() );
	}

	/** Edge: generated hashes in markup change between renders without the element changing. */
	public function test_generated_markup_tokens_do_not_reopen() {
		$html = '<div class="wp-container-core-group-is-layout-%s wp-elements-%s"><input type="hidden" name="_wpnonce" value="%s"><img src="a.png?ver=%s"></div>';
		$this->scan( [ $this->violation( '.box', sprintf( $html, 'ec1e7a1e', '11aa22bb', 'aaaaaaaaaa', '1.0' ) ) ] );
		$this->dismiss( $this->rows()[0]['id'] );
		$this->scan( [ $this->violation( '.box', sprintf( $html, '9f8e7d6c', '33cc44dd', 'bbbbbbbbbb', '1.1' ) ) ] );

		$this->assert_only_dismissed( '.box' );
	}

	/** Edge: the same element reported twice in one scan (combined rules) stays one issue. */
	public function test_duplicate_violations_in_one_scan_make_one_issue() {
		$this->scan( [ $this->violation( '.fa-star' ) ] );
		$this->dismiss( $this->rows()[0]['id'] );
		$this->scan( [ $this->violation( '.new > i' ), $this->violation( '.new > i' ) ] );

		$this->assert_only_dismissed( '.new > i' );
		$this->assertCount( 1, $this->rows() );
	}

	/** Edge: a dismissal never moves between rules. */
	public function test_dismissal_does_not_cross_rules() {
		$this->scan( [ $this->violation( '.fa-star' ) ] );
		$this->dismiss( $this->rows()[0]['id'] );
		$this->scan( [ $this->violation( '.fa-star', self::STAR, '', 'empty_link' ) ] );

		$this->assertSame( [ '0' ], wp_list_pluck( $this->rows(), 'ignre' ) );
	}

	/** An open issue keeps its row when its element is edited in place. */
	public function test_open_issue_keeps_its_row_when_the_element_is_edited() {
		$this->scan( [ $this->violation( '.box', '<p>One</p>' ) ] );
		$id = $this->rows()[0]['id'];
		$this->scan( [ $this->violation( '.box', '<p>Two</p>' ) ] );

		$this->assertSame( [ $id ], wp_list_pluck( $this->rows(), 'id' ) );
	}

	/** A dismissed element that is edited needs reviewing again. */
	public function test_dismissed_issue_reopens_when_the_element_is_edited() {
		$this->scan( [ $this->violation( '.box', '<p>One</p>' ) ] );
		$this->dismiss( $this->rows()[0]['id'] );
		$this->scan( [ $this->violation( '.box', '<p>Two</p>' ) ] );

		$this->assertSame( [ '0' ], wp_list_pluck( $this->rows(), 'ignre' ) );
	}

	/**
	 * Known limitation: identical markup inserted at exactly the dismissed element's old place
	 * cannot be told apart from it, so the place wins. The other copy is still reported as open.
	 */
	public function test_identical_element_inserted_at_the_same_place_takes_the_dismissal() {
		$this->scan( [ $this->violation( '.fa-star', self::STAR, 'html > body > div:nth-child(1) > i' ) ] );
		$this->dismiss( $this->rows()[0]['id'] );
		$this->scan(
			[
				$this->violation( '.new > i', self::STAR, 'html > body > div:nth-child(1) > i' ),
				$this->violation( '.old > i', self::STAR, 'html > body > div:nth-child(2) > i' ),
			]
		);

		$this->assert_only_dismissed( '.new > i' );
		$this->assertCount( 2, $this->rows() );
	}

	/** Edge: lazy loading state depends on how far a page had loaded when it was scanned. */
	public function test_lazy_loading_state_does_not_reopen() {
		$this->scan( [ $this->violation( '.hero', '<img class="hero lazyload" data-ll-status="loading" src="a.png">' ) ] );
		$this->dismiss( $this->rows()[0]['id'] );
		$this->scan( [ $this->violation( '.hero', '<img class="hero lazyloaded" data-ll-status="loaded" src="a.png">' ) ] );

		$this->assert_only_dismissed( '.hero' );
	}

	/** The normalisation of generated values must not hide a real change. */
	public function test_changed_image_source_reopens() {
		$this->scan( [ $this->violation( '.hero', '<img class="hero lazyloaded" src="a.png?ver=1">' ) ] );
		$this->dismiss( $this->rows()[0]['id'] );
		$this->scan( [ $this->violation( '.hero', '<img class="hero lazyloaded" src="b.png?ver=1">' ) ] );

		$this->assertSame( [ '0' ], wp_list_pluck( $this->rows(), 'ignre' ) );
	}

	/** A retired row must not be reachable by any selector a scan can report. */
	public function test_retired_row_cannot_be_claimed_by_a_finding() {
		$this->scan( [ $this->violation( '.slot' ) ] );
		$id = $this->rows()[0]['id'];
		$this->dismiss( $id );

		$this->scan(
			[
				$this->violation( '.slot', self::TRASH ),
				$this->violation( 'stale-id-' . $id, '<b></b>' ),
			]
		);

		$this->assertSame( [ '0', '0' ], wp_list_pluck( $this->rows(), 'ignre' ) );
		$this->assertNotContains( $id, wp_list_pluck( $this->rows(), 'id' ) );
	}

	/** If a saved row cannot be moved, nothing is saved over it. */
	public function test_failed_relocation_stops_the_save() {
		$this->scan( [ $this->violation( '.slot' ) ] );
		$this->dismiss( $this->rows()[0]['id'] );
		$before = $this->rows();

		$break = static function ( $query ) {
			return preg_match( '/^UPDATE `?\w*accessibility_checker`? SET `selector`/', $query ) ? 'SELECT * FROM edac_no_such_table' : $query;
		};
		add_filter( 'query', $break );
		global $wpdb;
		$suppress = $wpdb->suppress_errors( true );
		$request  = new WP_REST_Request( 'POST', '/accessibility-checker/v1/post-scan-results/' . $this->post_id );
		$request->set_header( 'content-type', 'application/json' );
		$request->set_body( wp_json_encode( [ 'violations' => [ $this->violation( '.slot', self::TRASH ) ] ] ) );
		$response = rest_get_server()->dispatch( $request );
		$wpdb->suppress_errors( $suppress );
		remove_filter( 'query', $break );

		$this->assertSame( 500, $response->get_status() );
		$this->assertCount( 1, $this->rows() );
		$this->assertSame( $before[0]['object'], $this->rows()[0]['object'] );
		$this->assertSame( '1', $this->rows()[0]['ignre'] );
	}

	/** An exact selector wins over one that only matches after the old sanitising. */
	public function test_exact_selector_is_preferred_over_a_sanitised_alias() {
		$this->scan( [ $this->violation( 'a[href$="myfile.pdf"] > i' ) ] );
		$this->dismiss( $this->rows()[0]['id'] );
		$this->scan(
			[
				$this->violation( 'a[href$="my%20file.pdf"] > i', self::STAR, 'html > body > x1' ),
				$this->violation( 'a[href$="myfile.pdf"] > i', self::STAR, 'html > body > x2' ),
			]
		);

		$this->assert_only_dismissed( 'a[href$="myfile.pdf"] > i' );
	}

	/** One of several identical elements disappearing must not hand its dismissal to a new one. */
	public function test_removed_dismissed_copy_does_not_pass_to_a_new_copy() {
		$this->scan(
			[
				$this->violation( '.a', self::STAR, 'html > body > a' ),
				$this->violation( '.b', self::STAR, 'html > body > b' ),
			]
		);
		$this->dismiss( $this->rows()[0]['id'] );
		$this->scan(
			[
				$this->violation( '.b', self::STAR, 'html > body > b' ),
				$this->violation( '.c', self::STAR, 'html > body > c' ),
			]
		);

		$this->assertSame( [ '0', '0' ], wp_list_pluck( $this->rows(), 'ignre' ) );
	}

	/** Lazy loading words in a URL are part of the element. */
	public function test_lazy_loading_words_in_a_source_are_not_ignored() {
		$this->scan( [ $this->violation( '.hero', '<img class="hero" src="/lazyloading.png">' ) ] );
		$this->dismiss( $this->rows()[0]['id'] );
		$this->scan( [ $this->violation( '.hero', '<img class="hero" src="/lazyloaded.png">' ) ] );

		$this->assertSame( [ '0' ], wp_list_pluck( $this->rows(), 'ignre' ) );
	}

	/**
	 * Markup that changes between scans although nobody edited the element.
	 *
	 * @return array
	 */
	public function provide_unedited_elements() {
		return [
			'page body'                   => [ 'missing_headings', 'body', '<body class="page logged-in"><script>var s={"nonce":"aaaaaaaaaa"};</script><p>Posted 1 hour ago</p></body>', '<body class="page"><script>var s={"nonce":"bbbbbbbbbb"};</script><p>Posted 3 hours ago</p></body>' ],
			'carousel state'              => [ 'slider_present', '.slider', '<div class="slider slick-slider" style="width:900px"><div class="slick-active" aria-hidden="false">1</div></div>', '<div class="slider slick-slider slick-initialized" style="width:600px"><div class="slick-active" aria-hidden="true">1</div></div>' ],
			'table rows'                  => [ 'missing_table_header', '.prices', '<table class="prices"><tr><td>1</td></tr></table>', '<table class="prices"><tr><td>2</td></tr></table>' ],
			'core image loading'          => [ 'img_alt_redundant', '.wp-image-12', '<img class="wp-image-12" src="a.png" alt="a" sizes="auto, 100vw">', '<img fetchpriority="high" decoding="async" loading="lazy" class="wp-image-12" src="a.png" alt="a" sizes="100vw">' ],
			'regenerated video id'        => [ 'video_present', '.embed', '<iframe class="embed" id="fitvid776065" src="https://www.youtube.com/embed/abc"></iframe>', '<iframe class="embed" id="fitvid935769" src="https://www.youtube.com/embed/abc"></iframe>' ],
			'video id with an apostrophe' => [ 'video_present', '.embed', "<iframe class=\"embed\" id=\"fitvid'old\" src=\"https://www.youtube.com/embed/abc\"></iframe>", "<iframe class=\"embed\" id=\"fitvid'new\" src=\"https://www.youtube.com/embed/abc\"></iframe>" ],
			'missing transcript video id' => [ 'missing_transcript', '.embed', '<iframe class="embed" id="fitvid776065" src="https://www.youtube.com/embed/abc" title="Video"></iframe>', '<iframe class="embed" id="fitvid935769" src="https://www.youtube.com/embed/abc" title="Video"></iframe>' ],
			'embed plus video id'         => [ 'video_present', '.embed', '<iframe class="__youtube_prefs__" id="_ytid_54299" src="https://www.youtube.com/embed/abc" title="Video"></iframe>', '<iframe class="__youtube_prefs__" id="_ytid_42931" src="https://www.youtube.com/embed/abc" title="Video"></iframe>' ],
			'bare video file id'          => [ 'aria_hidden', '.embed', '<embed class="embed" id="fitvid1" src="clip.mp4">', '<embed class="embed" id="fitvid2" src="clip.mp4">' ],
			'embed plus wrapper id'       => [ 'aria_hidden', '.embed', '<div class="embed" id="_ytid_54299">x</div>', '<div class="embed" id="_ytid_42931">x</div>' ],
		];
	}

	/**
	 * Review: none of these should reopen.
	 *
	 * @dataProvider provide_unedited_elements
	 *
	 * @param string $rule     Rule.
	 * @param string $selector Selector.
	 * @param string $before   Markup when dismissed.
	 * @param string $after    Markup at the next scan.
	 * @return void
	 */
	public function test_unedited_element_stays_dismissed( $rule, $selector, $before, $after ) {
		$this->scan( [ $this->violation( $selector, $before, '', $rule ) ] );
		$this->dismiss( $this->rows()[0]['id'] );
		$this->scan( [ $this->violation( $selector, $after, '', $rule ) ] );

		$this->assert_only_dismissed( $selector );
	}

	/**
	 * Different elements that must stay different after normalising.
	 *
	 * @return array
	 */
	public function provide_different_elements() {
		return [
			'link to another version of a file' => [ 'link_pdf', '<a href="/report.pdf?ver=2023">Report</a>', '<a href="/report.pdf?ver=2024">Report</a>' ],
			'another table'                     => [ 'missing_table_header', '<table class="prices"></table>', '<table class="staff"></table>' ],
			'another video inside the player'   => [ 'video_present', '<video class="player"><source src="a.mp4"></video>', '<video class="player"><source src="b.mp4"></video>' ],
			'another video frame'               => [ 'video_present', '<iframe src="https://example.com/embed/a"></iframe>', '<iframe src="https://example.com/embed/b"></iframe>' ],
			'alt text that looks like an id'    => [ 'img_alt_redundant', "<img src=\"a.png\" alt='Use id=\"old\"'>", "<img src=\"a.png\" alt='Use id=\"new\"'>" ],
			'text that looks like an id'        => [ 'aria_hidden', '<span>Use id="old"</span>', '<span>Use id="new"</span>' ],
			'another element id'                => [ 'aria_hidden', '<div class="panel" id="tab-1">Same</div>', '<div class="panel" id="tab-2">Same</div>' ],
			'another iframe id'                 => [ 'frame-title', '<iframe class="map" id="map-old" src="https://maps.example.com/embed"></iframe>', '<iframe class="map" id="map-new" src="https://maps.example.com/embed"></iframe>' ],
			'video iframe author id'            => [ 'video_present', '<iframe class="embed" id="hero-video" src="https://www.youtube.com/embed/abc"></iframe>', '<iframe class="embed" id="promo-video" src="https://www.youtube.com/embed/abc"></iframe>' ],
		];
	}

	/**
	 * Review: these must reopen.
	 *
	 * @dataProvider provide_different_elements
	 *
	 * @param string $rule   Rule.
	 * @param string $before Markup when dismissed.
	 * @param string $after  Markup at the next scan.
	 * @return void
	 */
	public function test_different_element_reopens( $rule, $before, $after ) {
		$this->scan( [ $this->violation( '.spot', $before, 'html > body > one', $rule ) ] );
		$this->dismiss( $this->rows()[0]['id'] );
		$this->scan( [ $this->violation( '.spot', $after, 'html > body > one', $rule ) ] );

		$this->assertSame( [ '0' ], wp_list_pluck( $this->rows(), 'ignre' ) );
	}

	/** A site wide dismissal applied on insert, as Pro does, survives a moved element. */
	public function test_dismissal_applied_by_the_insert_filter_survives_a_move() {
		$ignore = static function ( $data ) {
			$data['ignre']        = 1;
			$data['ignre_global'] = 1;
			return $data;
		};
		add_filter( 'edac_filter_insert_rule_data', $ignore );
		$this->scan( [ $this->violation( '.one' ) ] );
		remove_filter( 'edac_filter_insert_rule_data', $ignore );
		$id = $this->rows()[0]['id'];
		$this->scan( [ $this->violation( '.two' ) ] );

		$this->assertSame( [ $id ], wp_list_pluck( $this->rows(), 'id' ) );
		$this->assertSame( '1', $this->rows()[0]['ignre_global'] );
		$this->assertSame( '1', $this->rows()[0]['ignre'] );
	}

	/**
	 * Save a scan in which one of the row relocations fails.
	 *
	 * @param array $violations Violations.
	 * @param int   $failing    Which relocation fails, counting from 1.
	 * @return void
	 */
	private function scan_failing_relocation( array $violations, $failing ) {
		global $wpdb;
		$seen  = 0;
		$break = static function ( $query ) use ( &$seen, $failing ) {
			if ( preg_match( '/^UPDATE `?\w*accessibility_checker`? SET `selector`/', $query ) && ++$seen === $failing ) {
				return 'SELECT * FROM edac_no_such_table';
			}
			return $query;
		};
		add_filter( 'query', $break );
		$suppress = $wpdb->suppress_errors( true );
		$request  = new WP_REST_Request( 'POST', '/accessibility-checker/v1/post-scan-results/' . $this->post_id );
		$request->set_header( 'content-type', 'application/json' );
		$request->set_body( wp_json_encode( [ 'violations' => $violations ] ) );
		$status = rest_get_server()->dispatch( $request )->get_status();
		$wpdb->suppress_errors( $suppress );
		remove_filter( 'query', $break );

		$this->assertSame( 500, $status );
		$this->assertGreaterThanOrEqual( $failing, $seen );
	}

	/**
	 * Scans where two rows both move: first the elements, then what the next scan reports.
	 *
	 * @return array
	 */
	public function provide_partial_relocations() {
		$one = 'html > body > one';
		$two = 'html > body > two';

		return [
			'different elements swap selectors' => [ [ '.a', self::STAR, $one ], [ '.b', self::TRASH, $two ], [ '.b', self::STAR, $one ], [ '.a', self::TRASH, $two ] ],
			'identical elements both renamed'   => [ [ '.a', self::STAR, $one ], [ '.b', self::STAR, $two ], [ '.x', self::STAR, $one ], [ '.y', self::STAR, $two ] ],
			'each takes over the next name'     => [ [ '.a', self::STAR, $one ], [ '.b', self::TRASH, $two ], [ '.b', self::STAR, $one ], [ '.c', self::TRASH, $two ] ],
		];
	}

	/**
	 * After one relocation succeeds and the next fails, a retry still finds the right element.
	 *
	 * @dataProvider provide_partial_relocations
	 *
	 * @param array $first_old  Dismissed element in the first scan.
	 * @param array $second_old Open element in the first scan.
	 * @param array $first_new  The dismissed element in the next scan.
	 * @param array $second_new The open element in the next scan.
	 * @return void
	 */
	public function test_retry_after_partial_relocation( $first_old, $second_old, $first_new, $second_new ) {
		$this->scan( [ $this->violation( ...$first_old ), $this->violation( ...$second_old ) ] );
		$id = $this->rows()[0]['id'];
		$this->dismiss( $id );
		$next = [ $this->violation( ...$first_new ), $this->violation( ...$second_new ) ];

		$this->scan_failing_relocation( $next, 2 );
		$this->scan( $next );

		$row = $this->assert_only_dismissed( $first_new[0] );
		$this->assertSame( $id, $row['id'] );
		$this->assertSame( $first_new[2], $row['ancestry'] );
		$this->assertCount( 2, $this->rows() );
	}

	/** Rows saved while the highlighter had the element selected still match it afterwards. */
	public function test_highlighter_classes_saved_by_earlier_scans_are_ignored() {
		$classes = 'edac-highlight-element-selected edac-highlight-element-selected-min-width';
		$this->scan(
			[
				$this->violation( '.one', '<i class="light ' . $classes . '"></i>' ),
				$this->violation( '.two', '<b class="edac-highlight-element-selected"></b>' ),
			]
		);
		$this->dismiss( $this->rows()[0]['id'] );
		$this->dismiss( $this->rows()[1]['id'] );
		$this->scan( [ $this->violation( '.one', '<i class="light"></i>' ), $this->violation( '.two', '<b></b>' ) ] );

		$this->assertSame( [ '1', '1' ], wp_list_pluck( $this->rows(), 'ignre' ) );
	}

	/**
	 * Markup the scanner took from axe because the element had gone. axe shortens long markup.
	 *
	 * @param string $selector Selector.
	 * @param string $html     Fallback markup.
	 * @return array
	 */
	private function fallback_violation( $selector, $html ) {
		return array_merge( $this->violation( $selector, $html ), [ 'htmlIsFallback' => true ] );
	}

	/** Shortened markup says nothing about whether the element changed. */
	public function test_fallback_markup_keeps_the_stored_issue_as_it_was() {
		$full = '<div class="box"><p>A long paragraph</p></div>';
		$this->scan( [ $this->violation( '.box', $full ) ] );
		$id = $this->rows()[0]['id'];
		$this->dismiss( $id );
		$stored = $this->rows()[0]['object'];

		$this->scan( [ $this->fallback_violation( '.box', '<div class="box">' ) ] );

		$this->assertSame( $id, $this->assert_only_dismissed( '.box' )['id'] );
		$this->assertSame( $stored, $this->rows()[0]['object'] );
	}

	/** With nothing stored yet, the shortened markup is better than losing the issue. */
	public function test_fallback_markup_saves_a_new_issue() {
		$this->scan( [ $this->fallback_violation( '.box', '<div class="box">' ) ] );

		$this->assertCount( 1, $this->rows() );
		$this->assertSame( '0', $this->rows()[0]['ignre'] );
	}

	/** A vanished element must not keep an issue that a described element has already taken. */
	public function test_fallback_finding_does_not_override_a_described_one() {
		$this->scan( [ $this->violation( '.slot' ) ] );
		$this->dismiss( $this->rows()[0]['id'] );
		$this->scan(
			[
				$this->violation( '.slot', self::TRASH ),
				$this->fallback_violation( '.slot', self::STAR ),
			]
		);

		$this->assertNotContains( '1', wp_list_pluck( $this->rows(), 'ignre' ) );
	}

	/** Badly formed violations are skipped instead of failing the whole save. */
	public function test_malformed_violations_do_not_fail_the_save() {
		$this->scan(
			[
				'not an array',
				[ 'ruleId' => [ 'aria_hidden' ] ],
				array_merge( $this->violation( '.a' ), [ 'landmark' => [ 'main' ] ] ),
				array_merge( $this->violation( '.b' ), [ 'selector' => '.b' ] ),
			]
		);

		$this->assertSame( [ '.a', '.b' ], wp_list_pluck( $this->rows(), 'selector' ) );
	}

	/** Combined rules report one rule twice for an element. Neither report may save shortened markup over the kept row. */
	public function test_two_fallback_findings_for_one_element_keep_the_stored_markup() {
		$full = '<div class="box" aria-hidden="true"><p>A long paragraph</p></div>';
		$this->scan( [ $this->violation( '.box', $full ) ] );
		$id = $this->rows()[0]['id'];
		$this->dismiss( $id );
		$stored = $this->rows()[0]['object'];
		$short  = '<div class="box" aria-hidden="true">';

		// Both reports end up with the same final rule once combined rules are merged.
		$this->scan(
			[
				$this->fallback_violation( '.box', $short ),
				$this->fallback_violation( '.box', $short ),
			]
		);

		$this->assertSame( $id, $this->assert_only_dismissed( '.box' )['id'] );
		$this->assertSame( $stored, $this->rows()[0]['object'] );
		$this->assertCount( 1, $this->rows() );
	}

	/** A vanished element still at a dismissed row's selector keeps it, even if a copy with identical markup appears. */
	public function test_fallback_at_the_saved_selector_beats_an_identical_copy() {
		$this->scan( [ $this->violation( '.orig' ) ] );
		$id = $this->rows()[0]['id'];
		$this->dismiss( $id );

		$this->scan(
			[
				$this->violation( '.copy' ),
				$this->fallback_violation( '.orig', self::STAR ),
			]
		);

		$this->assertSame( $id, $this->assert_only_dismissed( '.orig' )['id'] );
	}

	/** A vanished element must not keep, by an old selector form, a row another element now answers to. */
	public function test_fallback_alias_does_not_hand_a_dismissal_to_a_replacement() {
		$plain = 'a[href$="myfile.pdf"] > i';
		$this->scan( [ $this->violation( $plain ) ] );
		$this->dismiss( $this->rows()[0]['id'] );
		$this->scan(
			[
				$this->violation( $plain, self::TRASH ),
				$this->fallback_violation( 'a[href$="my%20file.pdf"] > i', self::STAR ),
			]
		);

		$this->assertNotContains( '1', wp_list_pluck( $this->rows(), 'ignre' ) );
	}

	/**
	 * Whether the element already has a saved, dismissed issue when the scan reports it twice.
	 *
	 * @return array
	 */
	public function provide_saved_or_new() {
		return [
			'saved and dismissed' => [ true ],
			'new'                 => [ false ],
		];
	}

	/**
	 * Shortened markup must not replace the full markup reported for the same element in the same scan.
	 *
	 * @dataProvider provide_saved_or_new
	 *
	 * @param bool $saved Whether it is saved and dismissed first.
	 * @return void
	 */
	public function test_fallback_does_not_overwrite_the_described_element( $saved ) {
		$full = '<div class="box"><p>A long paragraph</p></div>';
		if ( $saved ) {
			$this->scan( [ $this->violation( '.box', $full ) ] );
			$this->dismiss( $this->rows()[0]['id'] );
		}

		$this->scan( [ $this->violation( '.box', $full ), $this->fallback_violation( '.box', '<div class="box">' ) ] );

		$this->assertCount( 1, $this->rows() );
		$this->assertSame( esc_attr( $full ), $this->rows()[0]['object'] );
		$this->assertSame( $saved ? '1' : '0', $this->rows()[0]['ignre'] );
	}

	/**
	 * Saved paths and selectors, and the identical copy added next to the dismissed one.
	 *
	 * Axe numbers a step of a path only when the element has a sibling of the same type, so adding
	 * a copy changes the dismissed element's path even though it has not moved.
	 *
	 * @return array
	 */
	public function provide_a_copy_added_next_to_a_lone_element() {
		$old = [ 'i', 'html > body > main > div > i' ];

		return [
			'added after'  => [
				$old,
				[ [ '.beta > i', 'html > body > main > div:nth-child(1) > i' ], [ '.gamma > i', 'html > body > main > div:nth-child(2) > i' ] ],
				'.beta > i',
			],
			'added before' => [
				$old,
				[ [ '.new > i', 'html > body > main > div:nth-child(1) > i' ], [ '.beta > i', 'html > body > main > div:nth-child(2) > i' ] ],
				'.new > i',
			],
		];
	}

	/**
	 * An identical copy added beside a dismissed element must not cost it the dismissal or its comment.
	 *
	 * @dataProvider provide_a_copy_added_next_to_a_lone_element
	 *
	 * @param array  $old      Selector and path saved with the dismissed element.
	 * @param array  $next      Selector and path of each element in the next scan, in page order.
	 * @param string $dismissed Selector that ends up dismissed.
	 * @return void
	 */
	public function test_copy_added_beside_a_lone_element_keeps_the_dismissal( $old, $next, $dismissed ) {
		$this->scan( [ $this->violation( $old[0], self::STAR, $old[1] ) ] );
		$id = $this->rows()[0]['id'];
		$this->dismiss( $id );
		$this->scan( array_map( fn( $found ) => $this->violation( $found[0], self::STAR, $found[1] ), $next ) );

		$this->assertSame( $id, $this->assert_only_dismissed( $dismissed )['id'] );
		$this->assertCount( 2, $this->rows() );
	}

	/** Without a new copy, an element that cannot be placed is not given a dismissal. */
	public function test_no_extra_copy_means_no_guessing() {
		$this->scan(
			[
				$this->violation( '.a', self::STAR, 'html > body > a' ),
				$this->violation( '.b', self::STAR, 'html > body > b' ),
			]
		);
		$this->dismiss( $this->rows()[0]['id'] );
		$this->scan(
			[
				$this->violation( '.c', self::STAR, 'html > body > c' ),
				$this->violation( '.d', self::STAR, 'html > body > d' ),
			]
		);

		$this->assertSame( [ '0', '0' ], wp_list_pluck( $this->rows(), 'ignre' ) );
	}

	/**
	 * Build the findings for a row of identical icons that each sit in a differently named link or button.
	 *
	 * The theme draws the same SVG in every place, so the markup says nothing about which icon is which.
	 * What tells the saved selectors apart is a link target or an aria-label inside each selector.
	 *
	 * @param string[] $selectors Selector of each icon, in page order.
	 * @return array
	 */
	private function identical_icons( array $selectors ) {
		$icon = '<svg viewBox="0 0 330 512" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="1em" height="1em"><path d="M305 159c9 9 9 25 0 34L177 321z"/></svg>';

		return array_map(
			fn( $selector, $position ) => $this->violation( $selector, $icon, 'html > body > nav > li:nth-child(' . ( $position + 1 ) . ') > svg' ),
			$selectors,
			array_keys( $selectors )
		);
	}

	/**
	 * A selector that names a link target or label: the same icon, an attribute in its path changes.
	 *
	 * @return array
	 */
	public function provide_icons_whose_selector_attribute_changes() {
		$arrow = static fn( $slug ) => 'a[href$="' . $slug . '"] > .dropdown-menu-toggle[role="presentation"] > .icon-arrow.gp-icon > svg[viewBox="0 0 330 512"]';
		$label = static fn( $name ) => 'button[aria-label="' . $name . '"] > .icon-search.gp-icon > svg[viewBox="0 0 330 512"]';

		$menu   = [ $arrow( '#home' ), $arrow( '#officials' ), $arrow( '#services' ) ];
		$search = [ $label( 'Search' ), $label( 'Open search' ), $label( 'Close search' ) ];

		$cases = [];

		foreach ( [ 0, 1, 2 ] as $position ) {
			$renamed_menu              = $menu;
			$renamed_menu[ $position ] = $arrow( '#renamed' );
			$cases[ 'menu link renamed at position ' . $position ] = [ $menu, $position, $renamed_menu ];

			$relabelled              = $search;
			$relabelled[ $position ] = $label( 'Reworded ' . $position );
			$cases[ 'button label reworded at position ' . $position ] = [ $search, $position, $relabelled ];
		}

		return $cases;
	}

	/**
	 * Identical icons keep a dismissal when the attribute that told their selectors apart changes.
	 *
	 * Regression: a page slug that was renamed, or a label that was reworded, changed one selector
	 * while the icon's markup stayed the same. The row was deleted as stale and an open one was added.
	 *
	 * @dataProvider provide_icons_whose_selector_attribute_changes
	 *
	 * @param string[] $before    Selector of each icon on the first scan.
	 * @param int      $dismissed Position of the icon that is dismissed.
	 * @param string[] $after     Selector of each icon on the second scan.
	 */
	public function test_identical_icons_keep_a_dismissal_when_their_selector_attribute_changes( $before, $dismissed, $after ) {
		$this->scan( $this->identical_icons( $before ) );
		$ids = wp_list_pluck( $this->rows(), 'id' );
		$this->assertCount( 3, $ids );

		$this->dismiss( $ids[ $dismissed ] );
		$this->scan( $this->identical_icons( $after ) );

		$this->assertCount( 3, $this->rows(), 'The icons are the same three, so no row is added or removed.' );
		$this->assertSame( $ids, wp_list_pluck( $this->rows(), 'id' ) );

		$kept = $this->assert_only_dismissed( $after[ $dismissed ] );
		$this->assertSame( $ids[ $dismissed ], $kept['id'] );
	}

	/** Every icon in the row changing at once (a site moved to another address) keeps every dismissal. */
	public function test_all_identical_icons_keep_their_dismissals_when_every_selector_changes() {
		$arrow  = static fn( $host ) => 'a[href^="' . $host . '"] > .icon-arrow > svg[viewBox="0 0 330 512"]';
		$before = [ $arrow( 'http://a.test/1' ), $arrow( 'http://a.test/2' ), $arrow( 'http://a.test/3' ) ];
		$after  = [ $arrow( 'https://b.test/1' ), $arrow( 'https://b.test/2' ), $arrow( 'https://b.test/3' ) ];

		$this->scan( $this->identical_icons( $before ) );
		$ids = wp_list_pluck( $this->rows(), 'id' );
		foreach ( $ids as $id ) {
			$this->dismiss( $id );
		}

		$this->scan( $this->identical_icons( $after ) );

		$rows = $this->rows();
		$this->assertSame( $ids, wp_list_pluck( $rows, 'id' ) );
		$this->assertSame( [ '1', '1', '1' ], wp_list_pluck( $rows, 'ignre' ) );
		$this->assertSame( $after, wp_list_pluck( $rows, 'selector' ) );
	}

	/** A regenerated element id is not a different element: the dismissal moves to the new selector. */
	public function test_regenerated_element_id_keeps_dismissal() {
		$before = '<iframe id="fitvid776065" src="https://www.youtube.com/embed/abc"></iframe>';
		$after  = '<iframe id="fitvid935769" src="https://www.youtube.com/embed/abc"></iframe>';
		$path   = 'html > body > iframe:nth-child(1)';

		$this->scan( [ $this->violation( '#fitvid776065', $before, $path, 'video_present', "//iframe[@id='fitvid776065']" ) ] );
		$id = $this->rows()[0]['id'];
		$this->dismiss( $id );
		$this->scan( [ $this->violation( '#fitvid935769', $after, $path, 'video_present', "//iframe[@id='fitvid935769']" ) ] );

		$kept = $this->assert_only_dismissed( '#fitvid935769' );
		$this->assertSame( $id, $kept['id'] );
	}

	/** Another rule reporting the same embedded video follows its regenerated id. */
	public function test_missing_transcript_keeps_dismissal_when_video_id_regenerates() {
		$before = '<iframe id="fitvid776065" title="Video" src="https://www.youtube.com/embed/abc"></iframe>';
		$after  = '<iframe id="fitvid935769" title="Video" src="https://www.youtube.com/embed/abc"></iframe>';
		$path   = 'html > body > main > iframe:nth-child(1)';

		$this->scan( [ $this->violation( '#fitvid776065', $before, $path, 'missing_transcript', "//iframe[@id='fitvid776065']" ) ] );
		$id = $this->rows()[0]['id'];
		$this->dismiss( $id );
		$this->scan( [ $this->violation( '#fitvid935769', $after, $path, 'missing_transcript', "//iframe[@id='fitvid935769']" ) ] );

		$kept = $this->assert_only_dismissed( '#fitvid935769' );
		$this->assertSame( $id, $kept['id'] );
	}

	/** Two copies of the same embed keep both dismissals when both ids regenerate. */
	public function test_two_identical_video_embeds_keep_dismissals_when_ids_regenerate() {
		$make   = static fn( $video_id ) => '<iframe title="Video" src="https://www.youtube.com/embed/abc" frameborder="0" allowfullscreen="" id="' . $video_id . '" width="100%"></iframe>';
		$first  = 'html > body > main > div:nth-child(1) > iframe';
		$second = 'html > body > main > div:nth-child(2) > iframe';

		$this->scan(
			[
				$this->violation( '#fitvid111111', $make( 'fitvid111111' ), $first, 'video_present', "//iframe[@id='fitvid111111']" ),
				$this->violation( '#fitvid222222', $make( 'fitvid222222' ), $second, 'video_present', "//iframe[@id='fitvid222222']" ),
			]
		);
		$ids = wp_list_pluck( $this->rows(), 'id' );
		foreach ( $ids as $id ) {
			$this->dismiss( $id );
		}

		$this->scan(
			[
				$this->violation( '#fitvid333333', $make( 'fitvid333333' ), $first, 'video_present', "//iframe[@id='fitvid333333']" ),
				$this->violation( '#fitvid444444', $make( 'fitvid444444' ), $second, 'video_present', "//iframe[@id='fitvid444444']" ),
			]
		);

		$rows = $this->rows();
		$this->assertSame( $ids, wp_list_pluck( $rows, 'id' ) );
		$this->assertSame( [ '1', '1' ], wp_list_pluck( $rows, 'ignre' ) );
		$this->assertSame( [ '#fitvid333333', '#fitvid444444' ], wp_list_pluck( $rows, 'selector' ) );
	}
}
