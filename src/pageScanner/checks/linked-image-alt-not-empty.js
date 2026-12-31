/**
 * Check that linked images have non-empty alt text.
 *
 * This check evaluates whether images inside anchor tags have meaningful alternative text.
 * It fails if an image has an empty or whitespace-only alt attribute, unless:
 * - The link itself has sufficient descriptive text
 * - The image is hidden or decorative (role="presentation" or aria-hidden="true")
 * - The anchor has aria-label or title attributes
 */

import { hasName } from '../helpers/accessible-name.js';
import { isInHiddenSubtree } from '../helpers/helpers.js';
import { getVisibleImages, hasAccessibleText } from '../helpers/linkedImageUtils.js';

export default {
	id: 'linked_image_alt_not_empty',
	evaluate: ( node ) => {
		if ( node.nodeName.toLowerCase() !== 'a' ) {
			return true;
		}

		// Links in display:none / hidden / aria-hidden subtrees are not rendered,
		// so their images are not reported. Closed visibility:hidden panels still scan.
		if ( isInHiddenSubtree( node ) ) {
			return true;
		}

		// Also a short text, such as Home, aria-labelledby, or another image in the link
		if ( hasAccessibleText( node ) || hasName( node ) ) {
			return true;
		}

		const images = getVisibleImages( node );
		if ( images.length === 0 ) {
			return true;
		}

		// Check each visible image for non-empty alt text
		return images.every( ( img ) => {
			const alt = img.getAttribute( 'alt' );
			const roleTokens = ( img.getAttribute( 'role' ) || '' ).toLowerCase().split( /\s+/ );
			const ariaHidden = img.getAttribute( 'aria-hidden' );

			if ( roleTokens.includes( 'presentation' ) || roleTokens.includes( 'none' ) || ariaHidden === 'true' ) {
				return true;
			}

			// Check for empty string, or whitespace-only alt text. No alt at all is what
			// linked_image_alt_present is about
			return alt === null || alt.trim() !== '';
		} );
	},
};
