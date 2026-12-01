/**
 * Find the element an axe selector points to.
 *
 * axe reports `[ selector ]` for an element in the document, and `[ [ host, selector ] ]` for one
 * inside shadow DOM: each shadow host in turn, then the element. Passing the nested form straight
 * to querySelector() joins it with commas, which finds the host instead of the element.
 *
 * @param {string|Array} selector The selector from an axe result node.
 * @return {Element|null} The element, or null when it cannot be found.
 */
export function getElementForSelector( selector ) {
	const steps = [ selector ].flat( Infinity ).filter( Boolean );
	let root = document;
	let element = null;

	for ( const step of steps ) {
		element = root?.querySelector( step ) ?? null;

		if ( ! element ) {
			return null;
		}

		root = element.shadowRoot;
	}

	return element;
}
