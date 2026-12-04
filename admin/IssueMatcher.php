<?php
/**
 * Matches a new scan's findings to the issues already saved for a post.
 *
 * @package Accessibility_Checker
 */

namespace EqualizeDigital\AccessibilityChecker\Admin;

use EDAC\Admin\Insert_Rule_Data;

/**
 * Keeps a saved issue, and any dismissal on it, with its element across rescans.
 *
 * A CSS selector only says where an element sits, and it can change while the element stays the
 * same. Before the findings are saved, this class works out which saved row belongs to which
 * finding and moves the row to the finding's selector, so that the selector lookup in
 * Insert_Rule_Data then updates the right row.
 *
 * @since x.x.x
 */
class IssueMatcher {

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
	 * Move saved issues to the selectors their elements have in this scan.
	 *
	 * @since x.x.x
	 *
	 * A finding marked `approximate` has no markup, or only axe's shortened copy of it, because the
	 * element had gone. It cannot be compared, so a saved issue at its selector is kept unchanged.
	 *
	 * @param object $post     The scanned post. Must have an ID and a post_type.
	 * @param array  $findings Findings, each with `rule`, `selector`, `ancestry`, `xpath`, `object` (raw outer HTML)
	 *                         and optionally `approximate`.
	 *
	 * @return array Keys of the approximate findings that should not be saved: they kept a saved issue, or the
	 *               same element is also described in this scan.
	 *
	 * @throws \RuntimeException When a saved issue cannot be moved. Nothing should be saved after that.
	 */
	public function reconcile( object $post, array $findings ): array {
		global $wpdb;
		$table_name = $wpdb->prefix . 'accessibility_checker';

		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Reading the current state of the plugin's own table during a write.
		$rows = $wpdb->get_results(
			$wpdb->prepare(
				'SELECT id, type, rule, selector, ancestry, xpath, object, ignre FROM %i WHERE postid = %d AND siteid = %d ORDER BY ignre DESC, id ASC',
				$table_name,
				$post->ID,
				get_current_blog_id()
			),
			ARRAY_A
		);

		$approximate = array_filter( $findings, static fn( $finding ) => ! empty( $finding['approximate'] ) );
		$findings    = $this->prepare_findings( array_diff_key( $findings, $approximate ) );
		$claimed     = [];

		foreach ( $findings as $finding ) {
			$claimed[ $finding['rule'] . "\n" . $finding['selector'] ] = true;
		}

		// Shortened markup must not be saved over the full markup of the same element.
		$skip = [];

		foreach ( $approximate as $key => $finding ) {
			if ( isset( $claimed[ $finding['rule'] . "\n" . Insert_Rule_Data::sanitize_selector( $finding['selector'] ?? '' ) ] ) ) {
				$skip[ $key ] = true;
				unset( $approximate[ $key ] );
			}
		}

		if ( ! $rows ) {
			return $skip;
		}

		// A vanished element that still answers to a saved issue's own selector is that issue's element, so
		// no other element with the same markup may take the saved issue away from it.
		$held    = $this->keep_approximate( $rows, [], $claimed, $approximate, true );
		$matches = $this->match( array_diff_key( $rows, $held ), $findings );

		// An issue nobody has dismissed has no decision to protect, so it stays with its selector
		// even when the markup there has changed.
		$used = array_flip( $matches );

		foreach ( [ false, true ] as $allow_aliases ) {
			$by_selector = [];

			foreach ( $findings as $finding_index => $finding ) {
				if ( ! isset( $used[ $finding_index ] ) ) {
					foreach ( $this->saved_forms( $finding['selector'], $allow_aliases ) as $selector ) {
						$by_selector[ $finding['rule'] . "\n" . $selector ][] = $finding_index;
					}
				}
			}

			foreach ( $rows as $row_index => $row ) {
				if ( isset( $matches[ $row_index ] ) || '1' === (string) $row['ignre'] ) {
					continue;
				}

				foreach ( $by_selector[ $row['rule'] . "\n" . $row['selector'] ] ?? [] as $finding_index ) {
					if ( ! isset( $used[ $finding_index ] ) ) {
						$matches[ $row_index ]  = $finding_index;
						$used[ $finding_index ] = true;
						break;
					}
				}
			}
		}

		$kept      = $skip;
		$kept_rows = $this->keep_approximate( $rows, $matches, $claimed, $approximate );

		// Another approximate finding for the same rule and selector (combined rules report one rule twice)
		// describes the same element, so it must not be saved over the row that was kept.
		$held_pairs = [];
		foreach ( $kept_rows as $row_index => $key ) {
			$held_pairs[ $rows[ $row_index ]['rule'] . "\n" . Insert_Rule_Data::sanitize_selector( $approximate[ $key ]['selector'] ?? '' ) ] = true;
		}

		foreach ( $approximate as $key => $finding ) {
			if ( isset( $held_pairs[ $finding['rule'] . "\n" . Insert_Rule_Data::sanitize_selector( $finding['selector'] ?? '' ) ] ) ) {
				$kept[ $key ] = true;
			}
		}

		foreach ( $rows as $row_index => $row ) {
			$changes = [];

			if ( isset( $kept_rows[ $row_index ] ) ) {
				$kept[ $kept_rows[ $row_index ] ] = true;
				$selector                         = $row['selector'];
				// Checked off as still present, so the cleanup after the save leaves it.
				$changes['recordcheck'] = 1;
			} elseif ( isset( $matches[ $row_index ] ) ) {
				$selector = $findings[ $matches[ $row_index ] ]['selector'];
			} elseif ( isset( $claimed[ $row['rule'] . "\n" . $row['selector'] ] ) ) {
				// Its element is gone but something else now answers to its selector. Take the
				// selector away so that element cannot pick up this row or its dismissal.
				// Control characters are stripped from every finding, so none can ever equal this.
				$selector = "\x01stale-id-" . $row['id'];
			} else {
				$selector = $row['selector'];
			}

			if ( $row['selector'] !== $selector ) {
				$changes['selector'] = $selector;
			}

			// Rows are looked up and cleared by post type, so they have to follow a change of type.
			if ( $row['type'] !== $post->post_type ) {
				$changes['type'] = $post->post_type;

				if ( ! isset( $matches[ $row_index ] ) && ! isset( $kept_rows[ $row_index ] ) ) {
					$changes['recordcheck'] = 0;
				}
			}

			if ( $changes ) {
				// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Writing to the plugin's own table.
				if ( false === $wpdb->update( $table_name, $changes, [ 'id' => $row['id'] ] ) ) {
					// Saving over rows that have not been moved could put a dismissal on the wrong element.
					throw new \RuntimeException( esc_html__( 'The saved issues could not be updated, so the scan results were not saved.', 'accessibility-checker' ) );
				}
			}
		}

		return $kept;
	}

	/**
	 * Pair each approximate finding with a saved issue at its selector that nothing else has taken.
	 *
	 * @param array $rows        Saved rows, dismissed ones first.
	 * @param array $matches     Finding index keyed by row index, for the findings with markup.
	 * @param array $claimed     Rule and selector pairs that findings with markup hold.
	 * @param array $approximate Approximate findings, keyed as the caller knows them.
	 * @param bool  $exact_only  Only compare the selector as reported, not the forms earlier versions saved.
	 *
	 * @return array Approximate finding key keyed by row index.
	 */
	private function keep_approximate( array $rows, array $matches, array $claimed, array $approximate, bool $exact_only = false ): array {
		$kept = [];

		foreach ( $approximate as $key => $finding ) {
			$selector = Insert_Rule_Data::sanitize_selector( $finding['selector'] ?? '' );

			if ( '' === $selector ) {
				continue;
			}

			foreach ( $exact_only ? [ false ] : [ false, true ] as $allow_aliases ) {
				$forms = $this->saved_forms( $selector, $allow_aliases );

				foreach ( $rows as $row_index => $row ) {
					// A row whose own selector a described element now holds is not available, even when the
					// vanished element reaches it through the older, altered form.
					if ( isset( $matches[ $row_index ] ) || isset( $kept[ $row_index ] ) || isset( $claimed[ $row['rule'] . "\n" . $row['selector'] ] ) ) {
						continue;
					}

					if ( $row['rule'] === $finding['rule'] && in_array( $row['selector'], $forms, true ) ) {
						$kept[ $row_index ] = $key;
						continue 3;
					}
				}
			}
		}

		return $kept;
	}

	/**
	 * Clean the findings the same way they will be saved, one per rule and selector.
	 *
	 * @param array $findings Raw findings.
	 *
	 * @return array
	 */
	private function prepare_findings( array $findings ): array {
		$prepared = [];

		foreach ( $findings as $finding ) {
			$selector = Insert_Rule_Data::sanitize_selector( $finding['selector'] ?? '' );

			// Without these there is nothing to match on, and Insert_Rule_Data saves nothing without an object.
			if ( '' === $selector || empty( $finding['rule'] ) || empty( $finding['object'] ) ) {
				continue;
			}

			$prepared[ $finding['rule'] . "\n" . $selector ] = [
				'rule'      => $finding['rule'],
				'selector'  => $selector,
				'ancestry'  => Insert_Rule_Data::sanitize_selector( $finding['ancestry'] ?? '' ),
				'xpath'     => Insert_Rule_Data::sanitize_selector( $finding['xpath'] ?? '' ),
				'signature' => $this->signature( $finding['rule'], esc_attr( $finding['object'] ) ),
			];
		}

		return array_values( $prepared );
	}

	/**
	 * Pair saved rows with findings. Both must be for the same rule and the same element markup.
	 *
	 * The passes run from the strongest evidence to the weakest, and each row and finding is used
	 * once. Rows arrive with dismissed ones first so they get the first choice. Findings are
	 * indexed by what each pass compares, because a page can have thousands of issues.
	 *
	 * @param array $rows     Saved rows.
	 * @param array $findings Prepared findings.
	 *
	 * @return array Finding index keyed by row index.
	 */
	private function match( array $rows, array $findings ): array {
		$groups = [];
		foreach ( $rows as $row_index => $row ) {
			$groups[ $row_index ] = $row['rule'] . "\n" . $this->signature( $row['rule'], (string) $row['object'] );
		}

		$passes = [
			[ 'selector', 'ancestry' ], // Same selector and same place in the document.
			[ 'selector', 'xpath' ],
			[ 'selector' ],             // Same selector.
			[ 'ancestry', 'xpath' ],    // Same place in the document, under a new selector.
		];

		$group_rows     = [];
		$group_findings = [];

		foreach ( $groups as $row_index => $group ) {
			$group_rows[ $group ][] = $row_index;
		}

		foreach ( $findings as $finding_index => $finding ) {
			$group_findings[ $finding['rule'] . "\n" . $finding['signature'] ][] = $finding_index;
		}

		// Identical elements need settling first, because one's new position can be another's old one.
		$matches = $this->match_identical( $rows, $findings, $group_rows, $group_findings );
		$used    = array_fill_keys( $matches, true );

		// Each pass first compares values as reported, then the forms earlier versions saved.
		$attempts = [];
		foreach ( $passes as $fields ) {
			$attempts[] = [ $fields, false ];
			$attempts[] = [ $fields, true ];
		}

		foreach ( $attempts as list( $fields, $allow_aliases ) ) {
			$index = [];

			foreach ( $findings as $finding_index => $finding ) {
				if ( isset( $used[ $finding_index ] ) ) {
					continue;
				}

				$keys = [ $finding['rule'] . "\n" . $finding['signature'] ];
				foreach ( $fields as $field ) {
					$longer = [];
					foreach ( $keys as $key ) {
						foreach ( $this->saved_forms( $finding[ $field ], $allow_aliases ) as $value ) {
							$longer[] = $key . "\n" . $value;
						}
					}
					$keys = $longer;
				}

				foreach ( $keys as $key ) {
					$index[ $key ][] = $finding_index;
				}
			}

			// How far into each list has been handed out, so no entry is looked at twice.
			$next = [];

			foreach ( $rows as $row_index => $row ) {
				if ( isset( $matches[ $row_index ] ) ) {
					continue;
				}

				$key = $groups[ $row_index ];
				foreach ( $fields as $field ) {
					$key .= "\n" . $row[ $field ];
				}

				$list     = $index[ $key ] ?? [];
				$position = $next[ $key ] ?? 0;

				while ( isset( $list[ $position ], $used[ $list[ $position ] ] ) ) {
					++$position;
				}

				// An altered form can stand for several values, so it has to point at just one.
				if ( $allow_aliases && count( array_diff( $list, array_keys( $used ) ) ) > 1 ) {
					continue;
				}

				if ( isset( $list[ $position ] ) ) {
					$matches[ $row_index ]      = $list[ $position ];
					$used[ $list[ $position ] ] = true;
					++$position;
				}

				$next[ $key ] = $position;
			}
		}

		// Last resorts, for an element that has moved. First, only when there was one saved row with this
		// markup and there is one finding with it: with more of either there is no telling which is which,
		// even if the earlier passes have since paired some of them off.
		foreach ( $group_rows as $group => $row_indexes ) {
			if ( 1 !== count( $row_indexes ) || 1 !== count( $group_findings[ $group ] ?? [] ) ) {
				continue;
			}

			if ( ! isset( $matches[ $row_indexes[0] ] ) && ! isset( $used[ $group_findings[ $group ][0] ] ) ) {
				$matches[ $row_indexes[0] ] = $group_findings[ $group ][0];
			}
		}

		// More identical elements than there were saved issues means copies were added, and nothing stored
		// says which one a dismissal belongs to. It is the same markup and the same problem, so the first
		// copy on the page keeps it and the others are open: the dismissal and its comment are not lost.
		foreach ( $group_rows as $group => $row_indexes ) {
			if ( count( $group_findings[ $group ] ?? [] ) <= count( $row_indexes ) ) {
				continue;
			}

			$free = array_values( array_filter( $group_findings[ $group ], static fn( $finding_index ) => ! isset( $used[ $finding_index ] ) ) );

			foreach ( $row_indexes as $row_index ) {
				if ( ! isset( $matches[ $row_index ] ) && '1' === (string) $rows[ $row_index ]['ignre'] && $free ) {
					$matches[ $row_index ]          = array_shift( $free );
					$used[ $matches[ $row_index ] ] = true;
				}
			}
		}

		return $matches;
	}

	/**
	 * Pair identical elements where comparing them one value at a time would go wrong.
	 *
	 * When there are as many as before and only their position tells them apart, they are paired in
	 * page order. When there are fewer, nothing says which one went, so dismissed issues choose
	 * first: it is the same markup and the same problem, and the dismissal and comment are kept.
	 *
	 * @param array $rows           Saved rows, dismissed ones first.
	 * @param array $findings       Prepared findings, in page order.
	 * @param array $group_rows     Row indexes keyed by rule and markup.
	 * @param array $group_findings Finding indexes keyed by rule and markup.
	 *
	 * @return array Finding index keyed by row index.
	 */
	private function match_identical( array $rows, array $findings, array $group_rows, array $group_findings ): array {
		$matches = [];

		foreach ( $group_rows as $group => $row_indexes ) {
			$finding_indexes = $group_findings[ $group ] ?? [];

			if ( count( $row_indexes ) < 2 || ! $finding_indexes ) {
				continue;
			}

			if ( count( $row_indexes ) > count( $finding_indexes ) ) {
				$matches += $this->match_dismissed_survivors( $rows, $findings, $row_indexes, $finding_indexes );
				continue;
			}

			if ( count( $row_indexes ) < count( $finding_indexes ) ) {
				continue;
			}

			$paths   = [];
			$shapes  = [];
			$current = [];

			foreach ( $finding_indexes as $finding_index ) {
				$finding   = $findings[ $finding_index ];
				$shapes[]  = $this->without_positions( $finding['selector'] );
				$current[] = $finding['selector'] . "\n" . $finding['ancestry'];
			}

			foreach ( $row_indexes as $row_index ) {
				$shapes[]            = $this->without_positions( (string) $rows[ $row_index ]['selector'] );
				$paths[ $row_index ] = (string) $rows[ $row_index ]['ancestry'];
			}

			$saved = array_map( static fn( $row_index ) => $rows[ $row_index ]['selector'] . "\n" . $rows[ $row_index ]['ancestry'], $row_indexes );

			// Distinct selectors identify their elements, an unchanged set needs no help, and without a
			// saved path there is no order to go by.
			if ( 1 !== count( array_unique( $shapes ) ) || ! array_diff( $saved, $current ) || in_array( '', $paths, true ) ) {
				continue;
			}

			// Natural order puts the paths in page order, as only the sibling numbers differ.
			uasort( $paths, 'strnatcmp' );
			$matches += array_combine( array_keys( $paths ), $finding_indexes );
		}

		return $matches;
	}

	/**
	 * Give each dismissed issue one of the identical elements that remain.
	 *
	 * The one at its own selector and position is preferred, then its selector, then the first.
	 *
	 * @param array $rows            Saved rows.
	 * @param array $findings        Prepared findings.
	 * @param array $row_indexes     Rows with this markup.
	 * @param array $finding_indexes Findings with this markup, in page order.
	 *
	 * @return array Finding index keyed by row index.
	 */
	private function match_dismissed_survivors( array $rows, array $findings, array $row_indexes, array $finding_indexes ): array {
		$matches   = [];
		$free      = array_fill_keys( $finding_indexes, true );
		$dismissed = array_filter( $row_indexes, static fn( $row_index ) => '1' === (string) $rows[ $row_index ]['ignre'] );

		foreach ( [ [ 'selector', 'ancestry' ], [ 'selector' ], [] ] as $fields ) {
			foreach ( $dismissed as $row_index ) {
				if ( isset( $matches[ $row_index ] ) ) {
					continue;
				}

				foreach ( array_keys( $free ) as $finding_index ) {
					foreach ( $fields as $field ) {
						if ( (string) $rows[ $row_index ][ $field ] !== $findings[ $finding_index ][ $field ] ) {
							continue 2;
						}
					}

					$matches[ $row_index ] = $finding_index;
					unset( $free[ $finding_index ] );
					break;
				}
			}
		}

		return $matches;
	}

	/**
	 * A selector with the sibling numbers taken out.
	 *
	 * @param string $selector CSS selector.
	 *
	 * @return string
	 */
	private function without_positions( string $selector ): string {
		return (string) preg_replace( '/:nth-(?:child|of-type)\(\d+\)/', '', $selector );
	}

	/**
	 * The values a saved row may hold for a selector, ancestry or XPath found in this scan.
	 *
	 * Rows saved by earlier versions hold the sanitize_text_field() form of the value.
	 *
	 * @param string $found         The value in the finding.
	 * @param bool   $allow_aliases Whether to include the altered form.
	 *
	 * @return array Empty when there is nothing to compare.
	 */
	private function saved_forms( string $found, bool $allow_aliases ): array {
		if ( '' === $found ) {
			return [];
		}

		return $allow_aliases ? array_unique( array_filter( [ $found, sanitize_text_field( $found ) ] ) ) : [ $found ];
	}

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
	private function signature( string $rule, string $stored_object ): string {
		$html = html_entity_decode( $stored_object, ENT_QUOTES | ENT_HTML5 );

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
			 * @since x.x.x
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
			 * @since x.x.x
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
