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

		const style = window.getComputedStyle( node );
		return style.textAlign.toLowerCase() === 'justify';
	},
};
