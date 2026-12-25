<?php
/**
 * IgnoreUI::render_ignore_panel() deprecation tests.
 *
 * @package Accessibility_Checker
 */

use EqualizeDigital\AccessibilityChecker\Admin\IgnoreUI;

/**
 * The server-rendered dismiss panel is deprecated, and still renders for Pro 1.x.
 */
class IgnoreUIDeprecationTest extends WP_UnitTestCase {

	/**
	 * Verify the panel says it is deprecated and still renders.
	 *
	 * @return void
	 */
	public function test_render_ignore_panel_is_deprecated_and_still_renders(): void {
		$this->setExpectedDeprecated( IgnoreUI::class . '::render_ignore_panel' );

		$html = IgnoreUI::render_ignore_panel(
			[
				'issue_id'          => 12,
				'ignore_type'       => 'error',
				'ignore_permission' => true,
			]
		);

		$this->assertStringContainsString( 'edac-details-rule-records-record-ignore-12', $html );
	}
}
