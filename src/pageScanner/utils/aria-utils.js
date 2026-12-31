/**
 * Check if ARIA attributes that reference elements by ID point to existing elements.
 *
 * @param {Node}   node          The node to evaluate.
 * @param {string} attributeName The ARIA attribute name to check (e.g., 'aria-labelledby').
 * @return {boolean} True if the element doesn't have it, or all that it refers to exists, false otherwise.
 */
export function checkAriaReferences( node, attributeName ) {
	if ( ! node.hasAttribute( attributeName ) ) {
		return true;
	}
	const attrValue = node.getAttribute( attributeName );
	if ( ! attrValue.trim() ) {
		return false; // An empty one is a mistake too
	}
	const ids = attrValue.split( /\s+/ ).filter( ( id ) => id.trim() );
	// Inside shadow DOM, ids are those of that part
	const root = node.getRootNode();
	const find = ( id ) => ( root.getElementById ? root : document ).getElementById( id );
	return ids.every( ( id ) => find( id ) !== null );
}
