<?php
/**
 * Rule Registry for loading all accessibility rules.
 *
 * @package EqualizeDigital\AccessibilityChecker
 */

namespace EqualizeDigital\AccessibilityChecker\Rules;

/**
 * Rule Registry class for loading all accessibility rules.
 */
class RuleRegistry {
	/**
	 * Load all rules.
	 *
	 * They are maintained in src/rules/, from which `npm run build:rules` makes rules.php.
	 *
	 * @return array Array of all rule definitions.
	 */
	public static function load_rules(): array {
		return require __DIR__ . '/rules.php';
	}
}
