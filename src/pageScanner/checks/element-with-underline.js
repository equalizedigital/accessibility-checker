/**
 * Check the alpha channel of a computed CSS color.
 *
 * @param {string} color Computed text-decoration-color.
 * @return {boolean} True only for a fully transparent color.
 */
function isFullyTransparentColor( color ) {
	if ( color === 'transparent' ) {
		return true;
	}

	// Legacy rgba() uses a fourth comma-separated channel.
	if ( /^rgba\([^,()]+,[^,()]+,[^,()]+,\s*0(?:\.0+)?%?\s*\)$/.test( color ) ) {
		return true;
	}

	// Modern colors use a slash. An explicit "none" alpha renders as zero.
	return /\/\s*(?:0(?:\.0+)?%?|none)\s*\)$/.test( color );
}

/**
 * Axe core check for elements with underlines.
 *
 * @param {Node} node The node to evaluate.
 * @return {boolean} True if the node has a CSS underline that is not known to be fully transparent.
 */

export default {
	id: 'element_with_underline',
	evaluate( node ) {
		// Browsers underline an abbreviation with dots, and without text there is nothing to see
		if ( node.matches( 'abbr[title], acronym[title]' ) || ! node.textContent.trim() ) {
			return false;
		}

		const computedStyle = window.getComputedStyle( node );
		const textDecoration = computedStyle.getPropertyValue( 'text-decoration' );
		const textDecorationLine = computedStyle.getPropertyValue( 'text-decoration-line' );

		const hasUnderline = (
			textDecoration.includes( 'underline' ) ||
			textDecorationLine.includes( 'underline' )
		);

		if ( ! hasUnderline ) {
			return false;
		}

		const decorationColor = computedStyle.getPropertyValue( 'text-decoration-color' );
		return ! isFullyTransparentColor( decorationColor );
	},
};
