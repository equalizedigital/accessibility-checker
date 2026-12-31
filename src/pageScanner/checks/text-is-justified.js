/**
 * Axe core check for elements that are aligned to justify.
 *
 * @param {Node} node The node to evaluate.
 * @return {boolean} True if the node is justified, false otherwise.
 */

import textJustified from '../rules/text-justified';

export default {
	id: 'text_is_justified',
	evaluate: ( node ) => {
		// Alignment is inherited, so leave a long text to the innermost element the rule looks at.
		if ( Array.from( node.querySelectorAll( textJustified.selector ) ).some( textJustified.matches ) ) {
			return false;
		}

		const isJustified = ( element ) => window.getComputedStyle( element ).textAlign.toLowerCase() === 'justify';
		if ( ! isJustified( node ) ) {
			return false;
		}

		// A wrapper can be justified while the elements holding its text are not.
		const walker = document.createTreeWalker( node, NodeFilter.SHOW_TEXT );
		while ( walker.nextNode() ) {
			if ( ! walker.currentNode.data.trim() ) {
				continue;
			}
			// The closest element that says how its text is aligned decides.
			let element = walker.currentNode.parentElement;
			while ( element !== node && ! window.getComputedStyle( element ).textAlign ) {
				element = element.parentElement;
			}
			if ( isJustified( element ) ) {
				return true;
			}
		}
		return false;
	},
};
