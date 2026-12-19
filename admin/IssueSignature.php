<?php
/**
 * Works out what identifies the element behind a saved issue.
 *
 * @package Accessibility_Checker
 */

namespace EqualizeDigital\AccessibilityChecker\Admin;

/**
 * Reduces an element's markup to the part that says which element it is.
 *
 * Which markup changes count as "the same element" decides whether a dismissal survives a rescan,
 * so it lives here on its own, with the filters that adjust it.
 *
 * @since 1.54.0
 */
class IssueSignature {

	/**
	 * Cached result of the signature patterns filter.
	 *
	 * @var array|null
	 */
	private $signature_patterns;

	/**
	 * Cached result of the region rules filter.
	 *
	 * @var array|null
	 */
	private $region_rules;

	/**
	 * What identifies the element behind an issue.
	 *
	 * Usually that is its whole markup. Some rules flag a region whose contents change by
	 * themselves, so only what names the region is compared for those.
	 *
	 * Values that WordPress and other tools generate afresh are removed, so that they do not
	 * make an unchanged element look like a new one.
	 *
	 * @param string $rule          Rule slug.
	 * @param string $stored_object The element HTML, escaped as it is saved.
	 *
	 * @return string
	 */
	public function of( string $rule, string $stored_object ): string {
		$html = html_entity_decode( $stored_object, ENT_QUOTES | ENT_HTML5 );

		// Video embeds get a random id from Embed Plus/FitVids on each render, so it does not name them.
		$tags = new \WP_HTML_Tag_Processor( $html );
		if ( $tags->next_tag() && $this->is_video_embed( $tags ) ) {
			$tags->remove_attribute( 'id' );
			$html = $tags->get_updated_html();
		}

		if ( null === $this->signature_patterns ) {
			$patterns = [
				// Block layout and element style classes, which end in a hash or counter.
				'/\b(wp-container-[a-z0-9-]*?is-layout|wp-container|wp-elements)-[0-9a-f]+\b/' => '$1',
				// Nonces in hidden fields, data attributes and query strings.
				'/(name=["\'][^"\']*nonce[^"\']*["\'][^>]*?value=["\'])[0-9a-f]{10}(?=["\'])/i' => '$1',
				'/(nonce[a-z_-]*=["\']?)[0-9a-f]{10}\b/i' => '$1',
				// JSON nonces in inline scripts.
				'/("[a-z_]*nonce"\s*:\s*")[0-9a-f]{10}(?=")/i' => '$1',
				// Asset version query arguments. Not in links, where they can name another document.
				'/(?:\ssrc(?:set)?=["\']|\G(?!^))[^"\'<>]*?[?&]ver=\K[^"\'&\s>]+/' => '',
				// Loading hints, which WordPress adds or removes as content above an image changes.
				'/\s(?:loading|fetchpriority|decoding)=(["\'])[a-z]*\1/' => '',
				'/(\ssizes=["\'])auto,\s*/'               => '$1',
				// The highlighter's own selection styling, which earlier versions could save with an element.
				'/\s*(?<![\w-])edac-(?:highlight-element-selected(?:-min-width|-min-height)?|landmark-highlight)(?![\w-])/' => '',
				'/(\sclass=["\'])\s+/'                    => '$1',
				'/\sclass=(["\'])\1/'                     => '',
				// Lazy loading state, which depends on how far the page had loaded when scanned.
				'/\s+data-ll-status=(["\'])[a-z]*\1/'     => '',
				'/(\sclass=(["\'])(?:(?!\2)[^<>])*?(?<![\w-]))lazyload(?:ed|ing)(?![\w-])/' => '$1lazyload',
				'/\s+/'                                   => ' ',
			];

			/**
			 * Filters the patterns removed from element HTML before two scans of it are compared.
			 *
			 * @since 1.54.0
			 *
			 * @param array $patterns Replacements keyed by regular expression.
			 */
			$this->signature_patterns = (array) apply_filters( 'edac_issue_signature_patterns', $patterns );
		}

		foreach ( $this->signature_patterns as $pattern => $replacement ) {
			$html = preg_replace( $pattern, $replacement, $html ) ?? $html;
		}

		if ( null === $this->region_rules ) {
			/**
			 * Filters the rules that flag a region whose contents are expected to change.
			 *
			 * @since 1.54.0
			 *
			 * @param array $rules Rule slugs.
			 */
			$this->region_rules = (array) apply_filters( 'edac_issue_region_rules', [ 'missing_headings', 'slider_present', 'video_present', 'missing_table_header', 'aria_broken_reference' ] );
		}

		if ( in_array( $rule, $this->region_rules, true ) ) {
			return $this->region_signature( $rule, $html );
		}

		return trim( $html );
	}

	/**
	 * Whether the tag is an embedded video, which can get a random id on each render from Embed Plus/FitVids.
	 *
	 * @param \WP_HTML_Tag_Processor $tags Tag at the current tag.
	 *
	 * @return bool
	 */
	private function is_video_embed( \WP_HTML_Tag_Processor $tags ): bool {
		if ( ! in_array( $tags->get_tag(), [ 'IFRAME', 'EMBED', 'OBJECT' ], true ) ) {
			return false;
		}

		$source = implode(
			' ',
			[
				(string) $tags->get_attribute( 'src' ),
				(string) $tags->get_attribute( 'data' ),
				(string) $tags->get_attribute( 'type' ),
				(string) $tags->get_attribute( 'data-ep-src' ),
				(string) $tags->get_attribute( 'class' ),
			]
		);

		return (bool) preg_match( '/youtube|youtu\.be|vimeo|video\/|\.(?:3gp|asf|asx|avi|flv|m4p|mov|mp4|mpeg|mpeg2|mpg|mpv|ogg|ogv|qtl|smi|smil|wav|wax|webm|wmv|wmp|wmx)(?:\?|$)/i', $source );
	}

	/**
	 * What names a region: its tag and identifying attributes, not what is inside it.
	 *
	 * @param string $rule Rule slug.
	 * @param string $html The region's HTML.
	 *
	 * @return string
	 */
	private function region_signature( string $rule, string $html ): string {
		$tags = new \WP_HTML_Tag_Processor( $html );

		if ( ! $tags->next_tag() ) {
			return trim( $html );
		}

		$parts = [ $tags->get_tag() ];

		// There is only one body, and its classes depend on who is looking at it.
		if ( 'BODY' === $parts[0] ) {
			return $parts[0];
		}

		foreach ( [ 'id', 'class', 'src', 'href', 'data', 'role', 'name', 'title', 'aria-label', 'aria-labelledby', 'aria-describedby', 'aria-owns' ] as $name ) {
			$value = (string) $tags->get_attribute( $name );

			if ( 'class' === $name ) {
				// Leave out classes that sliders and similar scripts toggle as they run.
				$classes = preg_split( '/\s+/', $value, -1, PREG_SPLIT_NO_EMPTY );
				$value   = implode( ' ', preg_grep( '/(^|-)(initialized|active|current|loaded|animated?)$/', $classes, PREG_GREP_INVERT ) );
			}

			$parts[] = $value;
		}

		// Which video it is can be given by elements inside the player.
		if ( 'video_present' === $rule ) {
			while ( $tags->next_tag() ) {
				$parts[] = (string) $tags->get_attribute( 'src' ) . (string) $tags->get_attribute( 'data' );
			}
		}

		return implode( '|', $parts );
	}
}
