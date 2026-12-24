<?php
/**
 * Tests for Connected Services page license context behavior.
 *
 * @package Accessibility_Checker
 */

use EqualizeDigital\AccessibilityChecker\Admin\AdminPage\ConnectedServicesPage;
use EqualizeDigital\AccessibilityChecker\MyDot\Connector;

/**
 * Test cases for connected services fallback-aware license handling.
 */
class ConnectedServicesPageTest extends WP_UnitTestCase {

	/**
	 * Connected services page instance.
	 *
	 * @var ConnectedServicesPage
	 */
	private $page;

	/**
	 * Set up test state.
	 */
	public function setUp(): void {
		parent::setUp();
		$this->page = new ConnectedServicesPage( 'manage_options' );

		delete_option( 'edac_license_status' );
		delete_option( 'edacp_license_status' );
		delete_option( 'edac_site_id' );
		delete_option( 'edac_license_error' );
		delete_option( 'edacp_license_error' );
		delete_option( 'edac_fallback_active' );
	}

	/**
	 * Clean up test state.
	 */
	public function tearDown(): void {
		delete_option( 'edac_license_status' );
		delete_option( 'edacp_license_status' );
		delete_option( 'edac_site_id' );
		delete_option( 'edac_license_error' );
		delete_option( 'edacp_license_error' );
		delete_option( 'edac_fallback_active' );

		parent::tearDown();
	}

	/**
	 * Invoke a private static method on the connected services page.
	 *
	 * @param string $method_name Method name.
	 * @param array  $arguments   Arguments.
	 * @return mixed
	 * @throws ReflectionException If reflection fails.
	 */
	private function invoke_private_static_method( string $method_name, array $arguments = [] ) {
		$reflection = new ReflectionClass( ConnectedServicesPage::class );
		$method     = $reflection->getMethod( $method_name );
		$method->setAccessible( true );

		return $method->invokeArgs( null, $arguments );
	}

	/**
	 * Invoke a private method on the connected services page.
	 *
	 * @param string $method_name Method name.
	 * @param array  $arguments   Arguments.
	 * @return mixed
	 * @throws ReflectionException If reflection fails.
	 */
	private function invoke_private_method( string $method_name, array $arguments = [] ) {
		$reflection = new ReflectionClass( ConnectedServicesPage::class );
		$method     = $reflection->getMethod( $method_name );
		$method->setAccessible( true );

		return $method->invokeArgs( $this->page, $arguments );
	}

	/**
	 * Ensures valid Pro remains authoritative when it is installed and connected.
	 *
	 * @throws ReflectionException If reflection fails.
	 */
	public function test_resolve_license_context_uses_pro_when_pro_is_valid() {
		$context = $this->invoke_private_static_method(
			'resolve_license_context',
			[ true, 'valid', 'valid', 'site-123', false ]
		);

		$this->assertTrue( $context['has_pro_plugin'] );
		$this->assertTrue( $context['is_pro'] );
		$this->assertSame( 'valid', $context['status'] );
		$this->assertTrue( $context['is_connected'] );
	}

	/**
	 * Ensures fallback to free state when Pro is installed but no longer valid.
	 *
	 * @throws ReflectionException If reflection fails.
	 */
	public function test_resolve_license_context_falls_back_to_free_when_pro_is_invalid() {
		$context = $this->invoke_private_static_method(
			'resolve_license_context',
			[ true, 'expired', 'valid', 'site-123', false ]
		);

		$this->assertTrue( $context['has_pro_plugin'] );
		$this->assertFalse( $context['is_pro'] );
		$this->assertSame( 'valid', $context['status'] );
		$this->assertTrue( $context['is_connected'] );
	}

	/**
	 * Ensures notice context uses free error and reports tab when Pro is not effective.
	 *
	 * @throws ReflectionException If reflection fails.
	 */
	public function test_resolve_error_context_uses_free_when_effective_license_is_not_pro() {
		update_option( 'edac_license_error', 'invalid' );
		update_option( 'edacp_license_error', 'expired' );

		$context = $this->invoke_private_static_method( 'resolve_error_context', [ false ] );

		$this->assertSame( 'invalid', $context['error'] );
		$this->assertSame( 'accessibility-reports', $context['tab'] );
	}

	/**
	 * Ensures notice context uses Pro error and license tab when Pro is effective.
	 *
	 * @throws ReflectionException If reflection fails.
	 */
	public function test_resolve_error_context_uses_pro_when_effective_license_is_pro() {
		update_option( 'edac_license_error', 'invalid' );
		update_option( 'edacp_license_error', 'expired' );

		$context = $this->invoke_private_static_method( 'resolve_error_context', [ true ] );

		$this->assertSame( 'expired', $context['error'] );
		$this->assertSame( 'license', $context['tab'] );
	}

	/**
	 * Ensures dynamic error context follows effective license authority.
	 *
	 * @throws ReflectionException If reflection fails.
	 */
	public function test_get_error_context_follows_effective_license_context() {
		update_option( 'edac_license_status', 'valid' );
		update_option( 'edacp_license_status', 'expired' );
		update_option( 'edac_site_id', 'site-123' );
		update_option( 'edac_license_error', 'invalid' );
		update_option( 'edacp_license_error', 'expired' );

		$context = $this->invoke_private_method( 'get_error_context' );

		$this->assertSame( 'invalid', $context['error'] );
		$this->assertSame( 'accessibility-reports', $context['tab'] );
	}

	/**
	 * Ensures fallback marker does not disconnect reports when Free is valid and the site remains connected.
	 *
	 * @throws ReflectionException If reflection fails.
	 */
	public function test_resolve_license_context_keeps_free_fallback_connected_when_site_id_exists() {
		$context = $this->invoke_private_static_method(
			'resolve_license_context',
			[ true, 'expired', 'valid', 'site-123', true ]
		);

		$this->assertFalse( $context['is_pro'] );
		$this->assertSame( 'valid', $context['status'] );
		$this->assertTrue( $context['is_connected'] );
	}

	/**
	 * Ensures degraded notice context is shown when Pro is invalid and Free is valid.
	 *
	 * @throws ReflectionException If reflection fails.
	 */
	public function test_resolve_degraded_notice_context_connected_mode() {
		$context = $this->invoke_private_static_method(
			'resolve_degraded_notice_context',
			[ true, false, 'expired', 'valid', true, false ]
		);

		$this->assertTrue( $context['show'] );
		$this->assertSame( 'connected', $context['mode'] );
	}

	/**
	 * Ensures degraded notice context switches to reconnect mode while fallback is active.
	 *
	 * @throws ReflectionException If reflection fails.
	 */
	public function test_resolve_degraded_notice_context_reconnect_mode_during_fallback() {
		$context = $this->invoke_private_static_method(
			'resolve_degraded_notice_context',
			[ true, false, 'expired', 'valid', false, true ]
		);

		$this->assertTrue( $context['show'] );
		$this->assertSame( 'reconnect', $context['mode'] );
	}

	/**
	 * Ensures degraded notice does not show when Pro is still authoritative.
	 *
	 * @throws ReflectionException If reflection fails.
	 */
	public function test_resolve_degraded_notice_context_hidden_when_pro_is_valid() {
		$context = $this->invoke_private_static_method(
			'resolve_degraded_notice_context',
			[ true, true, 'valid', 'valid', true, false ]
		);

		$this->assertFalse( $context['show'] );
		$this->assertSame( '', $context['mode'] );
	}

	/**
	 * Ensures degraded notice message explains connected degraded mode.
	 *
	 * @throws ReflectionException If reflection fails.
	 */
	public function test_get_degraded_notice_message_connected_mode() {
		update_option( 'edacp_license_status', 'expired' );
		update_option( 'edac_fallback_active', false );

		$message = $this->invoke_private_method(
			'get_degraded_notice_message',
			[
				[
					'has_pro_plugin' => true,
					'is_pro'         => false,
					'status'         => 'valid',
					'is_connected'   => true,
				],
			]
		);

		$this->assertIsString( $message );
		$this->assertStringContainsString( 'Free email reports', $message );
	}

	/**
	 * Ensures degraded notice message still appears when Pro is expired, fallback is active,
	 * and the free status is blank but the site remains connected.
	 *
	 * @throws ReflectionException If reflection fails.
	 */
	public function test_get_degraded_notice_message_connected_mode_during_fallback_with_blank_free_status() {
		update_option( 'edacp_license_status', 'expired' );
		update_option( 'edac_fallback_active', true );

		$message = $this->invoke_private_method(
			'get_degraded_notice_message',
			[
				[
					'has_pro_plugin' => true,
					'is_pro'         => false,
					'status'         => '',
					'is_connected'   => true,
				],
			]
		);

		$this->assertIsString( $message );
		$this->assertStringContainsString( 'Free email reports', $message );
	}

	/**
	 * Ensures degraded notice message explains reconnect mode during fallback.
	 *
	 * @throws ReflectionException If reflection fails.
	 */
	public function test_get_degraded_notice_message_reconnect_mode() {
		update_option( 'edacp_license_status', 'expired' );
		update_option( 'edac_fallback_active', true );

		$message = $this->invoke_private_method(
			'get_degraded_notice_message',
			[
				[
					'has_pro_plugin' => true,
					'is_pro'         => false,
					'status'         => 'valid',
					'is_connected'   => false,
				],
			]
		);

		$this->assertIsString( $message );
		$this->assertStringContainsString( 'not currently connected', $message );
	}

	/**
	 * Ensures free connected services renderer ignores the Pro license tab.
	 */
	public function test_maybe_render_tab_content_does_not_render_on_license_tab() {
		ob_start();
		$this->page->maybe_render_tab_content( 'license' );
		$output = ob_get_clean();

		$this->assertSame( '', $output );
	}

	/**
	 * Ensures degraded-state notice can be injected into the Pro license page hook.
	 *
	 * @runInSeparateProcess
	 * @preserveGlobalState disabled
	 */
	public function test_render_pro_license_degraded_notice_outputs_when_pro_is_invalid_and_free_is_valid() {
		if ( ! defined( 'EDACP_VERSION' ) ) {
			define( 'EDACP_VERSION', 'test-pro-version' );
		}

		update_option( 'edacp_license_status', 'expired' );
		update_option( 'edac_license_status', 'valid' );
		update_option( 'edac_site_id', 'site-123' );
		update_option( 'edac_fallback_active', false );

		ob_start();
		$this->page->render_pro_license_degraded_notice();
		$output = ob_get_clean();

		$this->assertStringContainsString( 'Free email reports', $output );
		$this->assertStringNotContainsString( 'Pro License Degraded to Free', $output );
	}

	/**
	 * Ensures connected services shows a connected-as-free state instead of the free license key form during degraded fallback.
	 *
	 * @runInSeparateProcess
	 * @preserveGlobalState disabled
	 */
	public function test_render_page_shows_connected_as_free_in_degraded_connected_state() {
		if ( ! defined( 'EDACP_VERSION' ) ) {
			define( 'EDACP_VERSION', 'test-pro-version' );
		}

		update_option( 'edacp_license_status', 'expired' );
		delete_option( 'edac_license_status' );
		update_option( 'edac_site_id', 'site-123' );
		update_option( 'edac_fallback_active', true );

		ob_start();
		$this->page->render_page();
		$output = ob_get_clean();

		$this->assertStringContainsString( 'this site remains connected for Free email reports', $output );
		$this->assertStringContainsString( 'Connected as Free', $output );
		$this->assertStringNotContainsString( 'Free License Key', $output );
	}

	/**
	 * The add_page() method wires the connected services tab and the three
	 * callbacks that render its content: the tab filter, the tab-content action,
	 * the Pro license-page notice and the notice display (at priority 1001, so it
	 * runs after the default admin notices).
	 *
	 * @covers \EqualizeDigital\AccessibilityChecker\Admin\AdminPage\ConnectedServicesPage::add_page
	 */
	public function test_add_page_wires_the_tab_and_the_license_notices() {
		$this->page->add_page();

		$this->assertNotFalse( has_filter( 'edac_filter_settings_tab_items', [ $this->page, 'add_connected_services_tab' ] ) );
		$this->assertSame( 10, has_action( 'edac_settings_tab_content', [ $this->page, 'maybe_render_tab_content' ] ) );
		$this->assertSame( 10, has_action( 'edacp_license_page_before_form', [ $this->page, 'render_pro_license_degraded_notice' ] ) );
		$this->assertSame( 1001, has_action( 'in_admin_header', [ $this->page, 'register_admin_notices' ] ) );
	}

	/**
	 * The tab callback leaves the tabs it is handed untouched: the free plugin no
	 * longer owns a license tab, so it returns the array unchanged rather than
	 * adding, removing or reordering anything.
	 *
	 * @covers \EqualizeDigital\AccessibilityChecker\Admin\AdminPage\ConnectedServicesPage::add_connected_services_tab
	 */
	public function test_add_connected_services_tab_leaves_the_tabs_unchanged() {
		$tabs = [
			[
				'slug'  => 'general',
				'label' => 'General',
				'order' => 1,
			],
		];

		$this->assertSame( $tabs, $this->page->add_connected_services_tab( $tabs ) );
	}

	/**
	 * The tab content callback renders the connected services page on that tab
	 * only, so the page markup is not echoed into every other settings tab. The
	 * page render is intercepted so the assertion is about the branch, not the
	 * markup.
	 *
	 * @covers \EqualizeDigital\AccessibilityChecker\Admin\AdminPage\ConnectedServicesPage::maybe_render_tab_content
	 */
	public function test_maybe_render_tab_content_renders_on_the_connected_services_tab_only() {
		$probe = new class( 'manage_options' ) extends ConnectedServicesPage {
			/**
			 * How many times the tab callback reached the page render.
			 *
			 * @var int
			 */
			public $render_calls = 0;

			/**
			 * Record the call instead of rendering the page.
			 *
			 * @return void
			 */
			public function render_page() {
				++$this->render_calls;
			}
		};

		$probe->maybe_render_tab_content( 'general' );
		$probe->maybe_render_tab_content( null );
		$this->assertSame( 0, $probe->render_calls );

		$probe->maybe_render_tab_content( 'connected-services' );
		$this->assertSame( 1, $probe->render_calls );
	}

	/**
	 * The register_admin_notices() method hooks the page's own notice display onto
	 * admin_notices, which add_page() only runs once the admin header renders.
	 *
	 * @covers \EqualizeDigital\AccessibilityChecker\Admin\AdminPage\ConnectedServicesPage::register_admin_notices
	 */
	public function test_register_admin_notices_registers_the_notice_display() {
		$this->assertFalse( has_action( 'admin_notices', [ $this->page, 'admin_notices' ] ) );

		$this->page->register_admin_notices();

		$this->assertSame( 10, has_action( 'admin_notices', [ $this->page, 'admin_notices' ] ) );
	}

	/**
	 * The license error notice carries a stable id so the admin script can
	 * announce it to screen readers after the license form is submitted.
	 *
	 * @covers \EqualizeDigital\AccessibilityChecker\Admin\AdminPage\ConnectedServicesPage::admin_notices
	 */
	public function test_admin_notices_renders_license_error_with_id() {
		update_option( 'edac_license_error', 'invalid' );

		ob_start();
		$this->page->admin_notices();
		$output = ob_get_clean();

		$this->assertStringContainsString( '<div id="edac-license-notice" class="notice notice-error">', $output );
	}

	/**
	 * The license context is derived from the stored option values, so the page
	 * reports what is actually saved: a connected Free license reports valid and
	 * connected, a stored Pro status is not treated as authority without the Pro
	 * plugin, and an empty install reports no status and no connection.
	 *
	 * @param array  $options                 Option name/value pairs to store before reading the context.
	 * @param bool   $expected_is_pro         Expected effective Pro authority.
	 * @param string $expected_status         Expected effective license status.
	 * @param bool   $expected_is_connected   Expected effective connection state.
	 *
	 * @dataProvider provider_stored_license_options
	 * @covers \EqualizeDigital\AccessibilityChecker\Admin\AdminPage\ConnectedServicesPage::get_license_context
	 * @throws ReflectionException If reflection fails.
	 */
	public function test_get_license_context_reads_the_stored_license_options( array $options, bool $expected_is_pro, string $expected_status, bool $expected_is_connected ) {
		foreach ( $options as $option_name => $option_value ) {
			update_option( $option_name, $option_value );
		}

		$context = $this->invoke_private_method( 'get_license_context' );

		$this->assertSame( $expected_is_pro, $context['is_pro'] );
		$this->assertSame( $expected_status, $context['status'] );
		$this->assertSame( $expected_is_connected, $context['is_connected'] );
	}

	/**
	 * Stored license option combinations and the context they resolve to on a
	 * site running the free plugin alone.
	 *
	 * @return array[]
	 */
	public function provider_stored_license_options() {
		return [
			'free license connected'        => [
				[
					'edac_license_status' => 'valid',
					'edac_site_id'        => 'site-123',
				],
				false,
				'valid',
				true,
			],
			'pro status stored without pro' => [
				[ 'edacp_license_status' => 'valid' ],
				false,
				'',
				false,
			],
			'nothing stored'                => [ [], false, '', false ],
		];
	}

	/**
	 * A disconnected site with nothing stored gets the connect form: the free
	 * licence key field, a Connect button and the two sign-up paragraphs.
	 * There is no connection to disconnect, so no Disconnect button renders.
	 *
	 * @covers \EqualizeDigital\AccessibilityChecker\Admin\AdminPage\ConnectedServicesPage::render_page
	 */
	public function test_render_page_shows_the_connect_form_when_unregistered() {
		$html = $this->render_page();

		$this->assertStringContainsString( 'Connect this site', $html );
		$this->assertStringContainsString( 'Enter your license key', $html );
		$this->assertStringContainsString( 'value="Connect Site"', $html );
		$this->assertStringContainsString( 'create a free account', $html );
		$this->assertStringNotContainsString( 'value="Disconnect Site"', $html );
	}

	/**
	 * A stored-but-expired licence on a still-registered site is labelled
	 * expired, keeps the disconnect action and points at the renewal page.
	 *
	 * @covers \EqualizeDigital\AccessibilityChecker\Admin\AdminPage\ConnectedServicesPage::render_page
	 */
	public function test_render_page_labels_an_expired_registered_licence() {
		update_option( 'edac_license_status', 'expired' );
		update_option( 'edac_site_id', 'site-123' );

		$html = $this->render_page();

		$this->assertStringContainsString( 'color:red', $html );
		$this->assertStringContainsString( 'value="Disconnect Site"', $html );
		$this->assertStringContainsString( 'Renew your license', $html );
		$this->assertStringNotContainsString( 'color:green', $html );
	}

	/**
	 * A connected free licence reports itself active, shows the stored key in
	 * the field and offers only the disconnect action.
	 *
	 * @covers \EqualizeDigital\AccessibilityChecker\Admin\AdminPage\ConnectedServicesPage::render_page
	 */
	public function test_render_page_reports_a_connected_licence_as_active() {
		update_option( 'edac_license_status', 'valid' );
		update_option( 'edac_site_id', 'site-123' );
		update_option( 'edacp_license_key', 'free-license-key' );

		$html = $this->render_page();

		$this->assertStringContainsString( 'color:green', $html );
		$this->assertStringContainsString( 'value="Disconnect Site"', $html );
		$this->assertStringContainsString( 'value="free-license-key"', $html );
		$this->assertStringNotContainsString( 'value="Connect Site"', $html );
	}

	/**
	 * A stored licence error is printed as an admin notice so the failure is
	 * visible wherever the admin is, linking back to the tab that can fix it.
	 *
	 * @covers \EqualizeDigital\AccessibilityChecker\Admin\AdminPage\ConnectedServicesPage::admin_notices
	 */
	public function test_admin_notices_prints_a_stored_licence_error() {
		update_option( 'edac_license_error', 'missing' );

		$html = $this->render_admin_notices();

		$this->assertStringContainsString( 'notice notice-error', $html );
		$this->assertStringContainsString( 'check your license key', $html );
		$this->assertStringContainsString( 'tab=accessibility-reports', $html );
	}

	/**
	 * With no stored error for the current licence authority there is no notice
	 * at all, so the admin header is not polluted with an empty alert.
	 *
	 * @covers \EqualizeDigital\AccessibilityChecker\Admin\AdminPage\ConnectedServicesPage::admin_notices
	 */
	public function test_admin_notices_is_silent_without_a_stored_error() {
		$this->assertSame( '', $this->render_admin_notices() );
	}

	/**
	 * Each stored licence error code is reported with the message that explains
	 * it, so a validation failure is never announced as a different failure.
	 *
	 * @param string $error_code       The licence error code stored on the site.
	 * @param string $expected_message A fragment that identifies the message.
	 *
	 * @dataProvider provider_licence_error_messages
	 * @covers \EqualizeDigital\AccessibilityChecker\Admin\AdminPage\ConnectedServicesPage::get_error_message
	 * @throws ReflectionException If reflection fails.
	 */
	public function test_get_error_message_maps_each_licence_error_code( string $error_code, string $expected_message ) {
		$message = $this->invoke_private_method( 'get_error_message', [ $error_code, 'https://example.com/license' ] );

		$this->assertStringContainsString( $expected_message, $message );
		$this->assertStringContainsString( Connector::PRODUCT_NAME, $message );
	}

	/**
	 * Stored licence error codes and a fragment of the message each one produces.
	 * The final row is a code the plugin does not know, which has to fall through
	 * to the generic validation failure message.
	 *
	 * @return array[]
	 */
	public function provider_licence_error_messages() {
		return [
			'expired'             => [ 'expired', 'license has expired' ],
			'disabled'            => [ 'disabled', 'license key has been disabled' ],
			'revoked'             => [ 'revoked', 'license key has been disabled' ],
			'missing'             => [ 'missing', 'appears to be invalid' ],
			'invalid'             => [ 'invalid', 'is not active for this site' ],
			'site inactive'       => [ 'site_inactive', 'is not active for this site' ],
			'item name mismatch'  => [ 'item_name_mismatch', 'does not appear to be valid for' ],
			'no activations left' => [ 'no_activations_left', 'reached its site activation limit' ],
			'unrecognised code'   => [ 'unknown_error_code', 'There was an issue validating' ],
		];
	}

	/**
	 * An expired licence message links to the renewal page, so the admin can act
	 * on the error without hunting for the account dashboard.
	 *
	 * @covers \EqualizeDigital\AccessibilityChecker\Admin\AdminPage\ConnectedServicesPage::get_error_message
	 * @throws ReflectionException If reflection fails.
	 */
	public function test_get_error_message_expired_licence_links_to_the_renewal_page() {
		$message = $this->invoke_private_method( 'get_error_message', [ 'expired', 'https://example.com/license' ] );

		$this->assertStringContainsString( 'my.equalizedigital.com', $message );
		$this->assertStringContainsString( 'Please renew your license', $message );
	}

	/**
	 * Render the connected services page and capture its markup.
	 *
	 * @return string
	 */
	private function render_page(): string {
		ob_start();
		$this->page->render_page();

		return (string) ob_get_clean();
	}

	/**
	 * Render the licence admin notices and capture their markup.
	 *
	 * @return string
	 */
	private function render_admin_notices(): string {
		ob_start();
		$this->page->admin_notices();

		return (string) ob_get_clean();
	}
}
