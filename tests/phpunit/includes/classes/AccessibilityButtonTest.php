<?php
/**
 * Tests for the floating accessibility button and modal.
 *
 * @package Accessibility_Checker
 */

use EqualizeDigital\AccessibilityChecker\AccessibilityButton;

/**
 * Accessibility button test case.
 */
class AccessibilityButtonTest extends WP_UnitTestCase {

	/**
	 * Instance of the AccessibilityButton class.
	 *
	 * @var AccessibilityButton
	 */
	private $button;

	/**
	 * Options used by these tests, removed on teardown.
	 *
	 * @var string[]
	 */
	private $options_to_clean = [
		'edac_accessibility_button_enabled',
		'edac_accessibility_button_position',
		'edac_accessibility_button_style',
		'edac_accessibility_button_modal_text',
		'edac_accessibility_policy_page',
		'edac_include_accessibility_help_link',
		'edac_accessibility_help_link_url',
	];

	/**
	 * Set up the test.
	 */
	protected function setUp(): void {
		parent::setUp();
		$this->button = new AccessibilityButton();
	}

	/**
	 * Remove options written by these tests.
	 */
	protected function tearDown(): void {
		foreach ( $this->options_to_clean as $option ) {
			delete_option( $option );
		}

		parent::tearDown();
	}

	/**
	 * Capture output from a method.
	 *
	 * @param callable $callback Callback that echoes output.
	 * @return string
	 */
	private function capture( callable $callback ): string {
		ob_start();
		$callback();
		return (string) ob_get_clean();
	}

	/**
	 * Nothing renders when the button is disabled.
	 */
	public function test_disabled_button_renders_nothing() {
		$this->assertSame( '', $this->capture( [ $this->button, 'output_auto_button' ] ) );
		$this->assertSame( '', $this->capture( [ $this->button, 'output_footer' ] ) );
		$this->assertSame( '', $this->button->render_shortcode() );
	}

	/**
	 * The auto button renders on wp_body_open and the footer does not duplicate it.
	 */
	public function test_auto_button_renders_on_body_open() {
		update_option( 'edac_accessibility_button_enabled', 1 );
		update_option( 'edac_accessibility_button_position', 'left' );
		update_option( 'edac_accessibility_button_style', 'light' );

		$body = $this->capture( [ $this->button, 'output_auto_button' ] );
		$this->assertStringContainsString( 'edac-accessibility-button-wrapper--left', $body );
		$this->assertStringContainsString( 'edac-accessibility-button-wrapper--light', $body );
		$this->assertStringContainsString( 'aria-label="Accessibility Information"', $body );
		$this->assertStringContainsString( 'aria-haspopup="dialog"', $body );

		$footer = $this->capture( [ $this->button, 'output_footer' ] );
		$this->assertStringContainsString( 'data-edac-accessibility-dialog', $footer );
		$this->assertStringNotContainsString( 'data-edac-accessibility-open', $footer );
	}

	/**
	 * The footer contains the button when wp_body_open did not run.
	 */
	public function test_footer_outputs_button_fallback() {
		update_option( 'edac_accessibility_button_enabled', 1 );
		update_option( 'edac_accessibility_button_position', 'right' );

		$footer = $this->capture( [ $this->button, 'output_footer' ] );

		$this->assertStringContainsString( 'edac-accessibility-button-wrapper--right', $footer );
		$this->assertStringContainsString( 'data-edac-accessibility-open', $footer );
		$this->assertStringContainsString( 'data-edac-accessibility-dialog', $footer );
	}

	/**
	 * Manual placement skips the automatic button and renders via the shortcode.
	 */
	public function test_manual_position_uses_shortcode() {
		update_option( 'edac_accessibility_button_enabled', 1 );
		update_option( 'edac_accessibility_button_position', 'manual' );

		$this->assertSame( '', $this->capture( [ $this->button, 'output_auto_button' ] ) );

		$footer = $this->capture( [ $this->button, 'output_footer' ] );
		$this->assertStringNotContainsString( 'data-edac-accessibility-open', $footer );
		$this->assertStringContainsString( 'data-edac-accessibility-dialog', $footer );

		$shortcode = $this->button->render_shortcode();
		$this->assertStringContainsString( 'edac-accessibility-button-wrapper--manual', $shortcode );
		$this->assertStringContainsString( 'data-edac-accessibility-open', $shortcode );
		$this->assertTrue( shortcode_exists( AccessibilityButton::SHORTCODE ) );
	}

	/**
	 * The modal contains its heading, description, policy link, help link and logo.
	 */
	public function test_modal_contains_configured_content() {
		update_option( 'edac_accessibility_button_enabled', 1 );
		update_option( 'edac_accessibility_button_modal_text', 'Custom accessibility message.' );
		update_option( 'edac_accessibility_policy_page', 'https://example.com/policy' );
		update_option( 'edac_include_accessibility_help_link', 1 );
		update_option( 'edac_accessibility_help_link_url', 'https://example.com/help' );

		$output = $this->capture( [ $this->button, 'output_footer' ] );

		$this->assertStringContainsString( 'aria-labelledby="edac-accessibility-dialog-title"', $output );
		$this->assertStringContainsString( '>Accessibility</h2>', $output );
		$this->assertStringContainsString( 'Custom accessibility message.', $output );
		$this->assertStringContainsString( 'Read our <a href="https://example.com/policy">Accessibility Policy</a>.', $output );
		$this->assertStringContainsString( '<a class="edac-accessibility-dialog__help" href="https://example.com/help">Get Accessibility Help</a>', $output );
		$this->assertStringContainsString( 'accessibility-checker-logo-transparent-bg.svg', $output );
		$this->assertStringContainsString( 'aria-label="Close"', $output );
	}

	/**
	 * The default modal text uses the site name and escapes stored text.
	 */
	public function test_modal_escapes_text_and_uses_site_name() {
		update_option( 'edac_accessibility_button_enabled', 1 );

		$default = $this->capture( [ $this->button, 'output_footer' ] );
		$this->assertStringContainsString( esc_html( get_bloginfo( 'name' ) ), $default );
		$this->assertStringContainsString( 'is committed to accessibility on our website.', $default );

		update_option( 'edac_accessibility_button_modal_text', '<script>alert(1)</script>' );
		$escaped = $this->capture( [ $this->button, 'output_footer' ] );
		$this->assertStringNotContainsString( '<script>', $escaped );
		$this->assertStringContainsString( '&lt;script&gt;', $escaped );
	}

	/**
	 * The help button and policy link are omitted when not configured.
	 */
	public function test_modal_omits_unconfigured_links() {
		update_option( 'edac_accessibility_button_enabled', 1 );

		$output = $this->capture( [ $this->button, 'output_footer' ] );

		$this->assertStringNotContainsString( 'edac-accessibility-dialog__help', $output );
		$this->assertStringNotContainsString( 'Read our', $output );
	}
}
