<?php
/**
 * The content of a post's simplified summary.
 *
 * @package Accessibility_Checker
 */

namespace EqualizeDigital\AccessibilityChecker\SimplifiedSummary;

use DaveChild\TextStatistics\TextStatistics;

/**
 * Cleans, scores and converts the content of a simplified summary.
 *
 * A summary is plain text unless another plugin allows formatting with the
 * edac_filter_simplified_summary_allowed_html filter. A formatted summary stays
 * formatted after that plugin is gone, until someone saves it again.
 *
 * @since 1.55.0
 */
class SummaryContent {

	/**
	 * Tags that can't be inside a paragraph, and the paragraph itself.
	 *
	 * @var string
	 */
	const BLOCK_TAGS = 'address|article|aside|blockquote|details|div|dl|fieldset|figure|footer|form|h[1-6]|header|hr|main|nav|ol|p|pre|section|table|ul';

	/**
	 * Tags a formatted summary can have inside a line of text.
	 *
	 * A fixed list, not the tags allowed now, so that formatting is still recognized
	 * after the plugin that allowed it is gone.
	 *
	 * @var string
	 */
	const INLINE_TAGS = 'a|abbr|b|bdi|bdo|big|br|cite|code|data|dd|del|dfn|dt|em|font|i|img|ins|kbd|li|mark|q|s|samp|small|span|strike|strong|sub|summary|sup|time|tt|u|var|wbr';

	/**
	 * The HTML a summary may be saved with, in the format wp_kses() takes.
	 *
	 * @since 1.55.0
	 *
	 * @return array Empty when summaries are plain text.
	 */
	public static function get_allowed_html(): array {
		/**
		 * Filter the HTML that a simplified summary may be saved with.
		 *
		 * Summaries are plain text by default. Return the tags and attributes to
		 * keep, in the format wp_kses() takes, to allow formatting.
		 *
		 * @since 1.55.0
		 *
		 * @param array $allowed_html The allowed tags and attributes. Default empty, for plain text.
		 */
		$allowed_html = apply_filters( 'edac_filter_simplified_summary_allowed_html', [] );

		return is_array( $allowed_html ) ? $allowed_html : [];
	}

	/**
	 * Clean a summary before it is saved.
	 *
	 * @since 1.55.0
	 *
	 * @param string $summary The unslashed summary.
	 * @return string
	 */
	public static function sanitize( string $summary ): string {
		$allowed_html = self::get_allowed_html();

		if ( ! self::is_formatted( $summary ) ) {
			return sanitize_textarea_field( $summary );
		}

		if ( ! $allowed_html ) {
			// Keep the blocks and list items on their own lines, so their words don't run together.
			return sanitize_textarea_field( self::to_plain_text( $summary ) );
		}

		// Tags that aren't allowed lose the tag and keep their text, which would leave code behind for these two.
		$summary = (string) preg_replace( '@<(script|style)[^>]*?>.*?</\\1>@si', '', wp_check_invalid_utf8( $summary ) );
		$summary = trim( force_balance_tags( wp_kses( $summary, $allowed_html ) ) );

		return '' === self::to_plain_text( $summary ) ? '' : $summary;
	}

	/**
	 * Whether a summary has formatting.
	 *
	 * @since 1.55.0
	 *
	 * @param string $summary The summary.
	 * @return bool
	 */
	public static function is_formatted( string $summary ): bool {
		return 1 === preg_match( '@</?(?:' . self::BLOCK_TAGS . '|' . self::INLINE_TAGS . ')(?:\s[^<>]*)?/?>@i', $summary );
	}

	/**
	 * The summary as HTML to display. The caller escapes it.
	 *
	 * A summary with its own blocks can't go in a paragraph, so only one without them gets it.
	 *
	 * @since 1.55.0
	 *
	 * @param string $summary The summary.
	 * @return string
	 */
	public static function to_html( string $summary ): string {
		if ( 1 === preg_match( '@<(?:' . self::BLOCK_TAGS . ')(?:\s[^<>]*)?/?>@i', $summary ) ) {
			return $summary;
		}

		return '<p>' . $summary . '</p>';
	}

	/**
	 * The summary's words without formatting, for a plain text field.
	 *
	 * Blocks and list items go on lines of their own. Entities are decoded, so escape the result.
	 *
	 * @since 1.55.0
	 *
	 * @param string $summary The summary.
	 * @return string
	 */
	public static function to_plain_text( string $summary ): string {
		if ( self::is_formatted( $summary ) ) {
			$summary = (string) preg_replace( '@\s*<br(?:\s[^<>]*)?/?>\s*|\s*</li>\s*@i', "\n", $summary );
			$summary = (string) preg_replace( '@\s*</?(?:' . self::BLOCK_TAGS . ')(?:\s[^<>]*)?/?>\s*@i', "\n\n", $summary );
			$summary = wp_strip_all_tags( $summary );
			$summary = (string) preg_replace( "@\n{3,}@", "\n\n", $summary );
		}

		return trim( html_entity_decode( $summary, ENT_QUOTES | ENT_HTML5, 'UTF-8' ) );
	}

	/**
	 * The Flesch-Kincaid grade level of a summary.
	 *
	 * @since 1.55.0
	 *
	 * @param string $summary The summary, as it is saved.
	 * @return int 0 when there is not enough content for a grade.
	 */
	public static function get_grade( string $summary ): int {
		if ( ! class_exists( TextStatistics::class ) ) {
			return 0;
		}

		return edac_normalize_fk_grade( ( new TextStatistics() )->fleschKincaidGradeLevel( $summary ) );
	}
}
