/**
 * The accessible name that axe works out for an element. Empty if it has none or is hidden.
 *
 * @param {HTMLElement} node The element.
 * @return {string} The name, without the characters that say nothing by themselves.
 */
export const accessibleName = ( node ) => {
	try {
		return ( window.axe.commons.text.accessibleText( node ) || '' ).replace( /\s+/g, ' ' ).trim();
	} catch {
		return ''; // axe has not looked at this element
	}
};

/**
 * Whether an element has a name that says something, so not only spaces, dashes or underscores.
 *
 * @param {HTMLElement} node The element.
 * @return {boolean} True if there is one.
 */
export const hasName = ( node ) => /[^\s\-—_]/.test( accessibleName( node ) );
