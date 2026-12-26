<?php
/**
 * Class RegisterRulesTest
 *
 * @package Accessibility_Checker
 */

use EqualizeDigital\AccessibilityChecker\Rules\AffectedDisabilities;
use EqualizeDigital\AccessibilityChecker\Rules\RuleRegistry;

/**
 * Tests the rules that are generated from src/rules/.
 */
class RegisterRulesTest extends WP_UnitTestCase {

	/**
	 * Tests the edac_register_rules function.
	 */
	public function test_edac_register_rules() {
		$rules = edac_register_rules();
		$this->assertIsArray( $rules );
		$this->assertNotEmpty( $rules );
	}

	/**
	 * Tests that the rules are a list with one entry per slug.
	 */
	public function test_rules_are_a_list_with_unique_slugs() {
		$rules = RuleRegistry::load_rules();
		$slugs = array_column( $rules, 'slug' );

		$this->assertSame( array_keys( $slugs ), array_keys( $rules ) );
		$this->assertSame( $slugs, array_values( array_unique( $slugs ) ) );
	}

	/**
	 * Tests that every rule has the keys and types that the plugin and Pro read.
	 */
	public function test_rules_have_the_expected_keys_and_types() {
		$criteria     = array_column( include EDAC_PLUGIN_DIR . 'includes/wcag.php', 'number' );
		$disabilities = ( new ReflectionClass( AffectedDisabilities::class ) )->getConstants();

		foreach ( RuleRegistry::load_rules() as $rule ) {
			foreach ( [ 'title', 'info_url', 'slug', 'summary', 'summary_plural', 'how_to_fix', 'wcag' ] as $key ) {
				$this->assertIsString( $rule[ $key ], $rule['slug'] );
				$this->assertNotSame( '', $rule[ $key ], $rule['slug'] );
			}
			$this->assertIsString( $rule['why_it_matters'], $rule['slug'] );
			$this->assertIsArray( $rule['references'], $rule['slug'] );
			$this->assertSame( 'js', $rule['ruleset'], $rule['slug'] );
			$this->assertContains( $rule['rule_type'], [ 'error', 'warning' ], $rule['slug'] );
			$this->assertContains( $rule['severity'], [ 1, 2, 3, 4 ], $rule['slug'] );
			$this->assertContains( $rule['wcag'], $criteria, $rule['slug'] );
			$this->assertSame( [], array_diff( $rule['affected_disabilities'], $disabilities ), $rule['slug'] );
		}
	}

	/**
	 * Tests that the placeholders of the texts are filled in.
	 */
	public function test_texts_have_no_placeholders_left() {
		foreach ( RuleRegistry::load_rules() as $rule ) {
			foreach ( [ 'title', 'summary', 'summary_plural', 'why_it_matters', 'how_to_fix' ] as $key ) {
				$this->assertDoesNotMatchRegularExpression( '/%(\d+\$)?s|`/', $rule[ $key ], $rule['slug'] );
			}
		}
	}

	/**
	 * Tests that the fixes that the rules name exist.
	 */
	public function test_fixes_of_rules_exist() {
		$slugs = [];
		foreach ( glob( EDAC_PLUGIN_DIR . 'includes/classes/Fixes/Fix/*.php' ) as $file ) {
			$slugs[] = ( 'EqualizeDigital\\AccessibilityChecker\\Fixes\\Fix\\' . basename( $file, '.php' ) )::get_slug();
		}

		foreach ( RuleRegistry::load_rules() as $rule ) {
			$this->assertSame( [], array_diff( $rule['fixes'] ?? [], $slugs ), $rule['slug'] );
		}
	}
}
