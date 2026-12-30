<?php
/**
 * Tests for the content of a simplified summary.
 *
 * @package Accessibility_Checker
 */

use DaveChild\TextStatistics\TextStatistics;
use EDAC\Inc\Simplified_Summary;
use EqualizeDigital\AccessibilityChecker\SimplifiedSummary\SummaryContent;

/**
 * SummaryContent test case.
 *
 * @covers \EqualizeDigital\AccessibilityChecker\SimplifiedSummary\SummaryContent
 */
class SummaryContentTest extends WP_UnitTestCase {

	/**
	 * A summary with every kind of formatting.
	 *
	 * @var string
	 */
	const FORMATTED = '<h3>Key points</h3><p>Use <strong>bold</strong>, <em>italics</em> and <a href="https://example.com/">links</a>.</p><ul><li>Find errors</li><li>Use <code>&lt;main&gt;</code></li></ul>';

	/**
	 * Allow the formatting a plugin might allow.
	 *
	 * @return void
	 */
	private function allow_formatting(): void {
		add_filter(
			'edac_filter_simplified_summary_allowed_html',
			static function () {
				return [
					'p'      => [],
					'br'     => [],
					'ul'     => [],
					'li'     => [],
					'h3'     => [],
					'strong' => [],
					'em'     => [],
					'code'   => [],
					'a'      => [ 'href' => true ],
				];
			}
		);
	}

	/**
	 * Save a summary through the REST route.
	 *
	 * @param string $summary The summary.
	 * @return array The post ID and the response's data.
	 */
	private function save( string $summary ): array {
		wp_set_current_user( self::factory()->user->create( [ 'role' => 'administrator' ] ) );
		$post_id = self::factory()->post->create();
		$request = new WP_REST_Request( 'POST', '/accessibility-checker/v1/simplified-summary/' . $post_id );
		$request->set_header( 'Content-Type', 'application/json' );
		$request->set_body( wp_json_encode( [ 'summary' => $summary ] ) );
		$response = rest_get_server()->dispatch( $request );
		$this->assertSame( 200, $response->get_status() );

		return [ $post_id, $response->get_data() ];
	}

	/**
	 * A tag outside the usual formatting is kept when a plugin allows it, and recognized when that plugin is gone.
	 *
	 * @return void
	 */
	public function test_other_allowed_formatting_is_saved(): void {
		$allow = static function () {
			return [
				'ruby' => [],
			];
		};
		add_filter( 'edac_filter_simplified_summary_allowed_html', $allow );
		[ $post_id ] = $this->save( '<ruby>Important</ruby> <s>words</s>' );
		$saved       = get_post_meta( $post_id, '_edac_simplified_summary', true );
		$this->assertSame( '<ruby>Important</ruby> words', $saved );

		remove_filter( 'edac_filter_simplified_summary_allowed_html', $allow );
		$this->assertTrue( SummaryContent::is_formatted( $saved ) );
		$this->assertSame( 'Important words', SummaryContent::to_plain_text( $saved ) );
	}

	/**
	 * Line breaks keep the words around them apart, with or without attributes.
	 *
	 * @return void
	 */
	public function test_line_breaks_separate_words(): void {
		$this->assertSame( "First\nSecond\nThird", SummaryContent::to_plain_text( '<p>First<br>Second<br class="clear" />Third</p>' ) );
	}

	/**
	 * Without a plugin that allows formatting, the words are saved alone, each block on its own line.
	 *
	 * @return void
	 */
	public function test_formatting_is_removed_by_default(): void {
		[ $post_id, $data ] = $this->save( '<p>One <strong>bold</strong> word:</p><ul><li>First</li><li>Second</li></ul><script>alert(1)</script>' );

		$this->assertSame( "One bold word:\n\nFirst\nSecond", get_post_meta( $post_id, '_edac_simplified_summary', true ) );
		$this->assertFalse( $data['simplified_summary_is_formatted'] );
	}

	/**
	 * Allowed formatting is saved as it is, and reported with its plain text.
	 *
	 * @return void
	 */
	public function test_allowed_formatting_is_saved(): void {
		$this->allow_formatting();
		[ $post_id, $data ] = $this->save( self::FORMATTED );

		$this->assertSame( self::FORMATTED, get_post_meta( $post_id, '_edac_simplified_summary', true ) );
		$this->assertTrue( $data['simplified_summary_is_formatted'] );
		$this->assertSame( "Key points\n\nUse bold, italics and links.\n\nFind errors\nUse <main>", $data['simplified_summary_text'] );
	}

	/**
	 * HTML that isn't allowed is removed on the server, whatever sends it.
	 *
	 * @dataProvider data_disallowed_html
	 *
	 * @param string $summary  The summary sent.
	 * @param string $expected The summary saved.
	 * @return void
	 */
	public function test_other_html_is_removed( string $summary, string $expected ): void {
		$this->allow_formatting();
		$this->assertSame( $expected, SummaryContent::sanitize( $summary ) );
	}

	/**
	 * Data provider for HTML that isn't allowed.
	 *
	 * @return array
	 */
	public static function data_disallowed_html(): array {
		return [
			'script'          => [ '<p>Hi</p><script>alert(1)</script>', '<p>Hi</p>' ],
			'event handler'   => [ '<p onclick="alert(1)">Hi</p>', '<p>Hi</p>' ],
			'unsafe link'     => [ '<p><a href="javascript:alert(1)">Hi</a></p>', '<p><a href="alert(1)">Hi</a></p>' ],
			'link attributes' => [ '<p><a href="/a" target="_blank" style="color:red">Hi</a></p>', '<p><a href="/a">Hi</a></p>' ],
			'other tags'      => [ '<h2>Title</h2><p><img src="a.png">Hi <u>there</u></p>', 'Title<p>Hi there</p>' ],
			'unclosed tags'   => [ '<ul><li>One', '<ul><li>One</li></ul>' ],
			'no words'        => [ '<p> </p><ul><li></li></ul>', '' ],
			'plain text'      => [ "One < two\nThree", "One &lt; two\nThree" ],
		];
	}

	/**
	 * Backslashes, such as in a class name, are kept.
	 *
	 * @return void
	 */
	public function test_backslashes_are_kept(): void {
		$this->allow_formatting();
		[ $post_id ] = $this->save( '<p>Use <code>App\Checker</code>.</p>' );

		$this->assertSame( '<p>Use <code>App\Checker</code>.</p>', get_post_meta( $post_id, '_edac_simplified_summary', true ) );
	}

	/**
	 * A summary with blocks is not put inside a paragraph, and one without them still is.
	 *
	 * @dataProvider data_markup
	 *
	 * @param string $summary  The saved summary.
	 * @param string $expected The markup after the heading.
	 * @return void
	 */
	public function test_markup_is_valid( string $summary, string $expected ): void {
		$post_id = self::factory()->post->create();
		update_post_meta( $post_id, '_edac_simplified_summary', $summary );

		$this->assertSame(
			'<div class="edac-simplified-summary"><h2>Simplified Summary</h2>' . $expected . '</div>',
			( new Simplified_Summary() )->simplified_summary_markup( $post_id )
		);
	}

	/**
	 * Data provider for the markup.
	 *
	 * @return array
	 */
	public static function data_markup(): array {
		return [
			'plain text'       => [ 'Plain words.', '<p>Plain words.</p>' ],
			'inline HTML only' => [ 'Some <strong>bold</strong>.', '<p>Some <strong>bold</strong>.</p>' ],
			// No plugin allows formatting here, so this is also what a site sees without one.
			'formatted'        => [ self::FORMATTED, self::FORMATTED ],
		];
	}

	/**
	 * The grade is what the scoring library gives the saved summary.
	 *
	 * @return void
	 */
	public function test_grade_is_unchanged(): void {
		foreach ( [ 'The cat sat on the mat. It was happy to be there.', self::FORMATTED, '' ] as $summary ) {
			$this->assertSame(
				edac_normalize_fk_grade( ( new TextStatistics() )->fleschKincaidGradeLevel( $summary ) ),
				SummaryContent::get_grade( $summary )
			);
		}
	}
}
