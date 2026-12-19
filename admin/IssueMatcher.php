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
 * @since 1.54.0
 */
class IssueMatcher {

	/**
	 * Builds what identifies the element behind a saved issue or a finding.
	 *
	 * @var IssueSignature
	 */
	private $signatures;

	/**
	 * Set up the signature builder.
	 */
	public function __construct() {
		$this->signatures = new IssueSignature();
	}

	/**
	 * Move saved issues to the selectors their elements have in this scan.
	 *
	 * @since 1.54.0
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
		$held    = $this->keep_approximate( $rows, [], $claimed, $approximate );
		$matches = $this->match( array_diff_key( $rows, $held ), $findings );

		// An issue nobody has dismissed has no decision to protect, so it stays with its selector
		// even when the markup there has changed.
		$used = array_flip( $matches );

		$by_selector = [];

		foreach ( $findings as $finding_index => $finding ) {
			if ( ! isset( $used[ $finding_index ] ) ) {
				$by_selector[ $finding['rule'] . "\n" . $finding['selector'] ][] = $finding_index;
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
	 *
	 * @return array Approximate finding key keyed by row index.
	 */
	private function keep_approximate( array $rows, array $matches, array $claimed, array $approximate ): array {
		$kept = [];

		foreach ( $approximate as $key => $finding ) {
			$selector = Insert_Rule_Data::sanitize_selector( $finding['selector'] ?? '' );

			if ( '' === $selector ) {
				continue;
			}

			foreach ( $rows as $row_index => $row ) {
				// A row whose own selector a described element now holds is not available to a vanished one.
				if ( isset( $matches[ $row_index ] ) || isset( $kept[ $row_index ] ) || isset( $claimed[ $row['rule'] . "\n" . $row['selector'] ] ) ) {
					continue;
				}

				if ( $row['rule'] === $finding['rule'] && $row['selector'] === $selector ) {
					$kept[ $row_index ] = $key;
					continue 2;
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
				'signature' => $this->signatures->of( $finding['rule'], esc_attr( $finding['object'] ) ),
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
			$groups[ $row_index ] = $row['rule'] . "\n" . $this->signatures->of( $row['rule'], (string) $row['object'] );
		}

		$passes = [
			[ 'selector', 'ancestry' ], // Same selector and same place in the document.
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

		foreach ( $passes as $fields ) {
			$index = [];

			foreach ( $findings as $finding_index => $finding ) {
				if ( isset( $used[ $finding_index ] ) ) {
					continue;
				}

				$key = $finding['rule'] . "\n" . $finding['signature'];
				foreach ( $fields as $field ) {
					// An empty value says nothing about the element, so it is never a reason to pair.
					$value = (string) $finding[ $field ];

					if ( 'xpath' === $field ) {
						$value = $this->xpath_without_ids( $value );
					}

					if ( '' === $value ) {
						continue 2;
					}
					$key .= "\n" . $value;
				}

				$index[ $key ][] = $finding_index;
			}

			// How far into each list has been handed out, so no entry is looked at twice.
			$next = [];

			foreach ( $rows as $row_index => $row ) {
				if ( isset( $matches[ $row_index ] ) ) {
					continue;
				}

				$key = $groups[ $row_index ];
				foreach ( $fields as $field ) {
					$value = (string) $row[ $field ];

					if ( 'xpath' === $field ) {
						$value = $this->xpath_without_ids( $value );
					}

					$key .= "\n" . $value;
				}

				$list     = $index[ $key ] ?? [];
				$position = $next[ $key ] ?? 0;

				while ( isset( $list[ $position ], $used[ $list[ $position ] ] ) ) {
					++$position;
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
	 * An XPath without the unique element ids axe puts in it, so a regenerated id does not hide the same position.
	 *
	 * @param string $xpath XPath.
	 *
	 * @return string
	 */
	private function xpath_without_ids( string $xpath ): string {
		return (string) preg_replace( '/\[@id=(?:\'[^\']*\'|"[^"]*")\]/', '', $xpath );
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
}
