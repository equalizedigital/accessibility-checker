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
	 * Move saved issues to the selectors their elements have in this scan.
	 *
	 * @since x.x.x
	 *
	 * @param object $post     The scanned post. Must have an ID and a post_type.
	 * @param array  $findings Findings, each with `rule`, `selector`, `ancestry`, `xpath` and `object` (raw outer HTML).
	 *
	 * @return void
	 */
	public function reconcile( object $post, array $findings ): void {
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

		if ( ! $rows ) {
			return;
		}

		$findings = $this->prepare_findings( $findings );

		$matches = $this->match( $rows, $findings );
		$claimed = [];

		foreach ( $findings as $finding ) {
			$claimed[ $finding['rule'] . "\n" . $finding['selector'] ] = true;
		}

		// An issue nobody has dismissed has no decision to protect, so it stays with its selector
		// even when the markup there has changed.
		$used = array_flip( $matches );
		foreach ( $rows as $row_index => $row ) {
			if ( isset( $matches[ $row_index ] ) || '1' === (string) $row['ignre'] ) {
				continue;
			}

			foreach ( $findings as $finding_index => $finding ) {
				if ( ! isset( $used[ $finding_index ] ) && $row['rule'] === $finding['rule'] && $this->is_same_value( $row['selector'], $finding['selector'] ) ) {
					$matches[ $row_index ]  = $finding_index;
					$used[ $finding_index ] = true;
					break;
				}
			}
		}

		foreach ( $rows as $row_index => $row ) {
			$changes = [];

			if ( isset( $matches[ $row_index ] ) ) {
				$selector = $findings[ $matches[ $row_index ] ]['selector'];
			} elseif ( isset( $claimed[ $row['rule'] . "\n" . $row['selector'] ] ) ) {
				// Its element is gone but something else now answers to its selector. Take the
				// selector away so that element cannot pick up this row or its dismissal.
				$selector = 'stale-id-' . $row['id'];
			} else {
				$selector = $row['selector'];
			}

			if ( $row['selector'] !== $selector ) {
				$changes['selector'] = $selector;
			}

			// Rows are looked up and cleared by post type, so they have to follow a change of type.
			if ( $row['type'] !== $post->post_type ) {
				$changes['type'] = $post->post_type;

				if ( ! isset( $matches[ $row_index ] ) ) {
					$changes['recordcheck'] = 0;
				}
			}

			if ( $changes ) {
				// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- Writing to the plugin's own table.
				$wpdb->update( $table_name, $changes, [ 'id' => $row['id'] ] );
			}
		}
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
				'signature' => $this->signature( esc_attr( $finding['object'] ) ),
			];
		}

		return array_values( $prepared );
	}

	/**
	 * Pair saved rows with findings. Both must be for the same rule and the same element markup.
	 *
	 * The passes run from the strongest evidence to the weakest, and each row and finding is used
	 * once. Rows arrive with dismissed ones first so they get the first choice.
	 *
	 * @param array $rows     Saved rows.
	 * @param array $findings Prepared findings.
	 *
	 * @return array Finding index keyed by row index.
	 */
	private function match( array $rows, array $findings ): array {
		$candidates     = [];
		$finding_groups = [];

		foreach ( $findings as $index => $finding ) {
			$finding_groups[ $finding['rule'] . "\n" . $finding['signature'] ][] = $index;
		}

		foreach ( $rows as $row_index => $row ) {
			$rows[ $row_index ]['group'] = $row['rule'] . "\n" . $this->signature( (string) $row['object'] );
			$candidates[ $row_index ]    = $finding_groups[ $rows[ $row_index ]['group'] ] ?? [];
		}

		$passes = [
			// Same selector and same place in the document.
			function ( $row, $finding ) {
				return $this->is_same_value( $row['selector'], $finding['selector'] )
					&& ( $this->is_same_value( $row['ancestry'], $finding['ancestry'] ) || $this->is_same_value( $row['xpath'], $finding['xpath'] ) );
			},
			// Same selector.
			function ( $row, $finding ) {
				return $this->is_same_value( $row['selector'], $finding['selector'] );
			},
			// Same place in the document, under a new selector.
			function ( $row, $finding ) {
				return $this->is_same_value( $row['ancestry'], $finding['ancestry'] ) && $this->is_same_value( $row['xpath'], $finding['xpath'] );
			},
		];

		$matches = [];
		$used    = [];

		foreach ( $passes as $is_match ) {
			foreach ( $candidates as $row_index => $finding_indexes ) {
				if ( isset( $matches[ $row_index ] ) ) {
					continue;
				}

				foreach ( $finding_indexes as $finding_index ) {
					if ( ! isset( $used[ $finding_index ] ) && $is_match( $rows[ $row_index ], $findings[ $finding_index ] ) ) {
						$matches[ $row_index ]  = $finding_index;
						$used[ $finding_index ] = true;
						break;
					}
				}
			}
		}

		// Last resort, for an element that has moved: only when it is the one row and the one finding
		// left with this markup. With more than one of either there is no telling which is which.
		$remaining_rows = [];
		foreach ( array_keys( $candidates ) as $row_index ) {
			if ( ! isset( $matches[ $row_index ] ) ) {
				$remaining_rows[ $rows[ $row_index ]['group'] ][] = $row_index;
			}
		}

		foreach ( $remaining_rows as $group => $row_indexes ) {
			$free = array_values( array_diff( $finding_groups[ $group ] ?? [], array_keys( $used ) ) );

			if ( 1 === count( $row_indexes ) && 1 === count( $free ) ) {
				$matches[ $row_indexes[0] ] = $free[0];
			}
		}

		return $matches;
	}

	/**
	 * Whether a saved selector, ancestry or XPath is the one in a finding.
	 *
	 * Rows saved by earlier versions hold the sanitize_text_field() form of the value.
	 *
	 * @param string|null $saved The saved value.
	 * @param string      $found The value in the finding.
	 *
	 * @return bool
	 */
	private function is_same_value( ?string $saved, string $found ): bool {
		if ( null === $saved || '' === $saved || '' === $found ) {
			return false;
		}

		return $saved === $found || sanitize_text_field( $found ) === $saved;
	}

	/**
	 * What identifies an element's markup.
	 *
	 * Values that WordPress and other tools generate afresh are removed, so that they do not
	 * make an unchanged element look like a new one.
	 *
	 * @param string $stored_object The element HTML, escaped as it is saved.
	 *
	 * @return string
	 */
	private function signature( string $stored_object ): string {
		$html     = html_entity_decode( $stored_object, ENT_QUOTES | ENT_HTML5 );
		$patterns = [
			// Block layout and element style classes, which end in a hash or counter.
			'/\b(wp-container-[a-z0-9-]*?is-layout|wp-container|wp-elements)-[0-9a-f]+\b/' => '$1',
			// Nonces in hidden fields, data attributes and query strings.
			'/(name=["\'][^"\']*nonce[^"\']*["\'][^>]*?value=["\'])[0-9a-f]{10}(?=["\'])/i' => '$1',
			'/(nonce[a-z_-]*=["\']?)[0-9a-f]{10}\b/i' => '$1',
			// Asset version query arguments.
			'/([?&]ver=)[^"\'&\s>]+/'                 => '$1',
			'/\s+/'                                   => ' ',
		];

		/**
		 * Filters the patterns removed from element HTML before two scans of it are compared.
		 *
		 * @since x.x.x
		 *
		 * @param array $patterns Replacements keyed by regular expression.
		 */
		$patterns = (array) apply_filters( 'edac_issue_signature_patterns', $patterns );

		foreach ( $patterns as $pattern => $replacement ) {
			$html = preg_replace( $pattern, $replacement, $html ) ?? $html;
		}

		return trim( $html );
	}
}
