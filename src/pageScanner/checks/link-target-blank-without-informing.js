/**
 * Axe core check against nodes to determine if link opens in new tab and if so has appropriate aria-label or aria-labelledby.
 */

import { __ } from '@wordpress/i18n';
import { accessibleName } from '../helpers/accessibleName.js';

const allowedPhrases = [
	__( 'new window', 'accessibility-checker' ),
	__( 'new tab', 'accessibility-checker' ),
	__( 'new document', 'accessibility-checker' ),
];

/**
 * Check for links that open in a new tab without informing the user.
 *
 * @param {HTMLElement} node The node to evaluate.
 *                           return {boolean} False if the node is a link that opens in a new tab without informing the user, true if informed.
 */
export default {
	id: 'link_target_blank_without_informing',
	evaluate: ( node ) => {
		// Bail early if not a link or not target blank.
		if ( node.tagName.toLowerCase() !== 'a' || node.getAttribute( 'target' ) !== '_blank' ) {
			return false;
		}

		// Check plain text.
		if ( checkTextHasInfoCallout( node.textContent ) ) {
			return false;
		}

		// Check aria-label.
		if ( node.hasAttribute( 'aria-label' ) && checkTextHasInfoCallout( node.getAttribute( 'aria-label' ) ) ) {
			return false;
		}

		// Check aria-labelledby.
		if ( node.hasAttribute( 'aria-labelledby' ) ) {
			const labelElement = document.getElementById( node.getAttribute( 'aria-labelledby' ) );
			if ( labelElement && checkTextHasInfoCallout( labelElement.textContent ) ) {
				return false;
			}
		}

		// Check image alt text.
		const images = node.querySelectorAll( 'img' );
		for ( const image of images ) {
			if ( checkTextHasInfoCallout( image.getAttribute( 'alt' ) ) ) {
				return false;
			}
		}

		// Check the whole name, which can be put together from several elements.
		if ( checkTextHasInfoCallout( accessibleName( node ) ) ) {
			return false;
		}

		// The warning can also be in the description, as in WCAG technique G201.
		const describedBy = ( node.getAttribute( 'aria-describedby' ) || '' ).split( /\s+/ );
		if ( describedBy.some( ( id ) => checkTextHasInfoCallout( descriptionText( document.getElementById( id ) ) ) ) ) {
			return false;
		}

		// Nothing so far has indicated that this is a new window/tab opener so this is a fail.
		return true;
	},
};

/**
 * The text an element gives to a description that points to it, so without what is hidden inside it.
 *
 * @param {HTMLElement|null} element The element.
 * @return {string} The text.
 */
const descriptionText = ( element ) => {
	try {
		return element ? window.axe.commons.text.accessibleText( element, { inLabelledByContext: true } ) : '';
	} catch {
		return ''; // axe has not looked at this element, such as one that no slot shows
	}
};

/**
 * Checks that some text contains a phrase that indicates a new window or tab opener.
 *
 * @param {string} text The text to check.
 * @return {boolean} True if the text contains a new window/tab phrase, false otherwise.
 */
const checkTextHasInfoCallout = ( text ) => {
	if ( ! text ) {
		return false;
	}
	// A line break in the source is a space to the reader
	const words = text.toLowerCase().replace( /\s+/g, ' ' );
	return allowedPhrases.some( ( phrase ) => words.includes( phrase ) );
};
