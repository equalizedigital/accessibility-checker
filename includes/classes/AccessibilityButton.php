<?php
/**
 * Class file for the floating accessibility button and modal.
 *
 * @package Accessibility_Checker
 */

namespace EqualizeDigital\AccessibilityChecker;

/**
 * Renders the floating accessibility button, its modal and the manual placement shortcode.
 *
 * @since x.x.x
 */
class AccessibilityButton {

	/**
	 * Shortcode tag for manual button placement.
	 *
	 * @since x.x.x
	 *
	 * @var string
	 */
	public const SHORTCODE = 'edac_accessibility_button';

	/**
	 * Whether the automatically positioned button has already been output.
	 *
	 * @since x.x.x
	 *
	 * @var bool
	 */
	private $button_rendered = false;

	/**
	 * Register WordPress hooks.
	 *
	 * @since x.x.x
	 *
	 * @return void
	 */
	public function init_hooks(): void {
		add_action( 'wp_body_open', [ $this, 'output_auto_button' ], 1 );
		add_action( 'wp_footer', [ $this, 'output_footer' ] );
		add_shortcode( self::SHORTCODE, [ $this, 'render_shortcode' ] );
	}

	/**
	 * Whether the accessibility button is enabled.
	 *
	 * @since x.x.x
	 *
	 * @return bool
	 */
	public static function is_enabled(): bool {
		return (bool) get_option( 'edac_accessibility_button_enabled', 0 );
	}

	/**
	 * Get the configured button position.
	 *
	 * @since x.x.x
	 *
	 * @return string One of left, right or manual.
	 */
	public static function get_position(): string {
		$position = get_option( 'edac_accessibility_button_position', 'right' );

		return in_array( $position, [ 'left', 'right', 'manual' ], true ) ? $position : 'right';
	}

	/**
	 * Get the configured button color style.
	 *
	 * @since x.x.x
	 *
	 * @return string One of dark or light.
	 */
	public static function get_style(): string {
		$style = get_option( 'edac_accessibility_button_style', 'dark' );

		return in_array( $style, [ 'dark', 'light' ], true ) ? $style : 'dark';
	}

	/**
	 * Get the default modal description text.
	 *
	 * @since x.x.x
	 *
	 * @return string
	 */
	public static function get_default_modal_text(): string {
		return sprintf(
			// translators: %s is the site name.
			__( '%s is committed to accessibility on our website. We regularly monitor and improve our website to support ongoing WCAG conformance.', 'accessibility-checker' ),
			get_bloginfo( 'name' )
		);
	}

	/**
	 * Get the modal description text.
	 *
	 * @since x.x.x
	 *
	 * @return string
	 */
	public static function get_modal_text(): string {
		$text = get_option( 'edac_accessibility_button_modal_text' );

		if ( is_string( $text ) && '' !== trim( $text ) ) {
			return $text;
		}

		return self::get_default_modal_text();
	}

	/**
	 * Get the help link URL when the help link is enabled and has a URL.
	 *
	 * @since x.x.x
	 *
	 * @return string
	 */
	public static function get_help_link_url(): string {
		if ( ! get_option( 'edac_include_accessibility_help_link' ) ) {
			return '';
		}

		$url = get_option( 'edac_accessibility_help_link_url' );

		return is_string( $url ) ? trim( $url ) : '';
	}

	/**
	 * Get the configured accessibility policy URL.
	 *
	 * @since x.x.x
	 *
	 * @return string
	 */
	public static function get_policy_url(): string {
		$policy_page = get_option( 'edac_accessibility_policy_page' );

		if ( ! $policy_page ) {
			return '';
		}

		$policy_page = is_numeric( $policy_page ) ? get_page_link( (int) $policy_page ) : $policy_page;

		return $policy_page ? (string) $policy_page : '';
	}

	/**
	 * Output the automatically positioned button when the theme calls wp_body_open.
	 *
	 * @since x.x.x
	 *
	 * @return void
	 */
	public function output_auto_button(): void {
		$position = self::get_position();

		if ( ! self::is_enabled() || ! in_array( $position, [ 'left', 'right' ], true ) ) {
			return;
		}

		$this->button_rendered = true;

		echo $this->get_button_html( $position ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- Markup is escaped in get_button_html().
	}

	/**
	 * Output the footer fallback button and the modal markup.
	 *
	 * @since x.x.x
	 *
	 * @return void
	 */
	public function output_footer(): void {
		if ( ! self::is_enabled() ) {
			return;
		}

		$position = self::get_position();

		if ( ! $this->button_rendered && in_array( $position, [ 'left', 'right' ], true ) ) {
			echo $this->get_button_html( $position ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- Markup is escaped in get_button_html().
		}

		echo $this->get_modal_html(); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- Markup is escaped in get_modal_html().
	}

	/**
	 * Render the button when the shortcode is used.
	 *
	 * @since x.x.x
	 *
	 * @return string
	 */
	public function render_shortcode(): string {
		if ( ! self::is_enabled() ) {
			return '';
		}

		return $this->get_button_html( 'manual' );
	}

	/**
	 * Build the button markup.
	 *
	 * @since x.x.x
	 *
	 * @param string $position Position class: left, right or manual.
	 * @return string
	 */
	private function get_button_html( string $position ): string {
		return sprintf(
			'<div class="edac-accessibility-button-wrapper edac-accessibility-button-wrapper--%1$s edac-accessibility-button-wrapper--%2$s">
				<button type="button" class="edac-accessibility-button" aria-label="%3$s" aria-haspopup="dialog" data-edac-accessibility-open>
					%4$s
				</button>
			</div>',
			esc_attr( $position ),
			esc_attr( self::get_style() ),
			esc_attr__( 'Accessibility Information', 'accessibility-checker' ),
			$this->get_icon_svg()
		);
	}

	/**
	 * Build the modal markup.
	 *
	 * @since x.x.x
	 *
	 * @return string
	 */
	private function get_modal_html(): string {
		$modal_text = self::get_modal_text();
		$policy_url = self::get_policy_url();
		$help_url   = self::get_help_link_url();
		$policy     = '';

		if ( $policy_url ) {
			$policy = ' ' . sprintf(
				// translators: %s is a link to the accessibility policy page with text "Accessibility Policy".
				esc_html__( 'Read our %s', 'accessibility-checker' ),
				'<a href="' . esc_url( $policy_url ) . '">' . esc_html__( 'Accessibility Policy', 'accessibility-checker' ) . '</a>.'
			);
		}

		$help = '';
		if ( $help_url ) {
			$help = sprintf(
				'<a class="edac-accessibility-dialog__help" href="%1$s">%2$s</a>',
				esc_url( $help_url ),
				esc_html__( 'Get Accessibility Help', 'accessibility-checker' )
			);
		}

		$logo = sprintf(
			'<a class="edac-accessibility-dialog__logo" href="%1$s" target="_blank" rel="noopener noreferrer" aria-label="%2$s"><img src="%3$s" alt="" width="391" height="115"></a>',
			esc_url( 'https://equalizedigital.com/accessibility-checker?utm_source=accessibility-checker&utm_medium=software&utm_campaign=wordpress-general' ),
			esc_attr__( 'Accessibility Checker (opens in a new window)', 'accessibility-checker' ),
			esc_url( EDAC_PLUGIN_URL . 'assets/images/accessibility-checker-logo-transparent-bg.svg' )
		);

		$description = wp_kses_post( nl2br( esc_html( $modal_text ) ) . $policy );

		return sprintf(
			'<dialog id="edac-accessibility-dialog" class="edac-accessibility-dialog" aria-labelledby="edac-accessibility-dialog-title" aria-describedby="edac-accessibility-dialog-description" data-edac-accessibility-dialog>
				<div class="edac-accessibility-dialog__content">
					<button type="button" class="edac-accessibility-dialog__close" aria-label="%1$s" data-edac-accessibility-close>%2$s</button>
					<h2 id="edac-accessibility-dialog-title" class="edac-accessibility-dialog__title">%3$s</h2>
					<p id="edac-accessibility-dialog-description" class="edac-accessibility-dialog__description">%4$s</p>
					%5$s
					%6$s
				</div>
			</dialog>',
			esc_attr__( 'Close', 'accessibility-checker' ),
			$this->get_close_icon_svg(),
			esc_html__( 'Accessibility', 'accessibility-checker' ),
			$description,
			$help,
			$logo
		);
	}

	/**
	 * Get the accessibility icon SVG.
	 *
	 * @since x.x.x
	 *
	 * @return string
	 */
	private function get_icon_svg(): string {
		return '<svg aria-hidden="true" focusable="false" width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="4.25" r="2.25" fill="currentColor"></circle><path fill="currentColor" d="M12 7.5c-2.5 0-4.8-.5-6.6-1.2l.5-1.7c1.6.5 3.7 1 6.1 1s4.5-.5 6.1-1l.5 1.7C16.8 7 14.5 7.5 12 7.5zm-1 1.5h2v4h4v2h-4v7h-2v-7H7v-2h4v-4z"></path></svg>';
	}

	/**
	 * Get the close icon SVG.
	 *
	 * @since x.x.x
	 *
	 * @return string
	 */
	private function get_close_icon_svg(): string {
		return '<svg aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 24 24"><path fill="currentColor" d="M18.3 5.71a1 1 0 0 0-1.41 0L12 10.59 7.11 5.7A1 1 0 0 0 5.7 7.11L10.59 12 5.7 16.89a1 1 0 1 0 1.41 1.41L12 13.41l4.89 4.89a1 1 0 0 0 1.41-1.41L13.41 12l4.89-4.89a1 1 0 0 0 0-1.4z"></path></svg>';
	}
}
