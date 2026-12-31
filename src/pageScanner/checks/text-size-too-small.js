/**
 * Axe core check against nodes to determine if the text size is too small.
 *
 * @param {Node} node The node to evaluate.
 * @return {boolean} True if the text size is equal to or below the minimum size. False otherwise.
 */

import { fontSizeInPx, isScreenReaderOnly } from '../helpers/helpers';
import textSmallRule from '../rules/text-small';

const SMALL_FONT_SIZE_THRESHOLD = 10;
const NOT_SHOWN_AS_TEXT = 'script, style, noscript, template, svg';

const isHiddenWithin = ( element, node ) => {
	for ( let current = element; current && current !== node; current = current.parentElement ) {
		if ( window.getComputedStyle( current ).display === 'none' ) {
			return true;
		}
	}
	return false;
};

// The text nodes this node answers for: its own, and those in elements the rule does not look at.
// Text in an element the rule does look at is judged there.
const ownTextNodes = ( node ) => {
	const textNodes = [];
	const walker = document.createTreeWalker( node, NodeFilter.SHOW_TEXT );
	while ( walker.nextNode() ) {
		const parent = walker.currentNode.parentElement;
		if (
			walker.currentNode.data.trim() && // not the spaces between elements
			( parent === node || (
				parent.closest( textSmallRule.selector ) === node &&
				! parent.closest( NOT_SHOWN_AS_TEXT ) &&
				! isHiddenWithin( parent, node )
			) )
		) {
			textNodes.push( walker.currentNode );
		}
	}
	return textNodes;
};

const isTooSmall = ( element ) => {
	// Screen-reader-only elements are visually hidden intentionally — font size
	// is irrelevant for text that sighted users never see.
	if ( isScreenReaderOnly( element ) ) {
		return false;
	}

	const fontSize = fontSizeInPx( element );

	// font-size: 0 means the text isn't rendering at all (commonly used as a
	// layout technique on icon widget containers). That's not "too small to read".
	return fontSize !== 0 && fontSize <= SMALL_FONT_SIZE_THRESHOLD;
};

export default {
	id: 'text_size_too_small',
	evaluate: ( node ) => {
		// If the node has no text content then it can't have text that's too small.
		if ( ! node.textContent.trim().length ) {
			return false;
		}

		return ownTextNodes( node ).some( ( textNode ) => isTooSmall( textNode.parentElement ) );
	},
};
