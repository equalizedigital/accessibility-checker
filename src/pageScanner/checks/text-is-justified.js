/**
 * Axe core check for elements that are aligned to justify.
 *
 * @param {Node} node The node to evaluate.
 * @return {boolean} True if the node is justified, false otherwise.
 */

import textJustified, { TEXT_JUSTIFIED_CHECK_THRESHOLD } from '../rules/text-justified';

export default {
	id: 'text_is_justified',
	evaluate: ( node ) => {
		const isJustified = ( element ) => window.getComputedStyle( element ).textAlign.toLowerCase() === 'justify';
		if ( ! isJustified( node ) ) {
			return false;
		}

		// Alignment is inherited, so a long text is left to the innermost element the rule looks at.
		const reportedByItself = ( element ) => element !== node &&
			( ( element.matches( textJustified.selector ) && textJustified.matches( element ) ) || reportedByItself( element.parentElement ) );

		// A wrapper can be justified while the elements holding its text are not.
		let ownText = '';
		let justifiedText = false;
		const walker = document.createTreeWalker( node, NodeFilter.SHOW_TEXT );
		while ( walker.nextNode() ) {
			if ( reportedByItself( walker.currentNode.parentElement ) ) {
				continue;
			}
			ownText += walker.currentNode.data;
			if ( ! walker.currentNode.data.trim() ) {
				continue;
			}
			// The closest element that says how its text is aligned decides.
			let element = walker.currentNode.parentElement;
			while ( element !== node && ! window.getComputedStyle( element ).textAlign ) {
				element = element.parentElement;
			}
			justifiedText ||= isJustified( element );
		}
		return justifiedText && ownText.trim().length >= TEXT_JUSTIFIED_CHECK_THRESHOLD;
	},
};
