/**
 * Find the element an axe selector points to.
 *
 * axe reports `[ selector ]` for an element in the document, and `[ [ host, selector ] ]` for one
 * inside shadow DOM: each shadow host in turn, then the element. Passing the nested form straight
 * to querySelector() joins it with commas, which finds the host instead of the element.
 *
 * @param {string|Array} selector The selector from an axe result node.
 * @return {Element|null} The element, or null when it cannot be found. Never throws: by the time a
 *                        result is processed the element may be gone, and a selector may be one
 *                        the browser rejects. Neither may cost the page its other results.
 */
export function getElementForSelector( selector ) {
	const steps = [ selector ].flat( Infinity ).filter( Boolean );
	let root = document;
	let element = null;

	for ( const step of steps ) {
		try {
			element = root?.querySelector( step ) ?? null;
		} catch ( error ) {
			return null;
		}

		if ( ! element ) {
			return null;
		}

		root = element.shadowRoot;
	}

	return element;
}

/**
 * Find the element for a selector as it is saved with an issue.
 *
 * The server joins a shadow DOM selector into one string: each host, then the element,
 * separated by " >>> ".
 *
 * @param {string} saved The saved selector or ancestry.
 * @return {Element|null} The element, or null when it cannot be found.
 */
export function getElementForSavedSelector( saved ) {
	return saved.includes( ' >>> ' )
		? getElementForSelector( [ saved.split( ' >>> ' ) ] )
		: document.querySelector( saved );
}

/**
 * The element in the document tree that holds an element: itself, or its outermost shadow host.
 *
 * @param {Element} element The element.
 * @return {Element} An element that document.querySelector() can reach.
 */
export function getDocumentTreeElement( element ) {
	let current = element;

	while ( current.getRootNode().host ) {
		current = current.getRootNode().host;
	}

	return current;
}

/**
 * Compare two elements by where they appear in the page, including inside shadow DOM.
 *
 * compareDocumentPosition() means nothing for elements in different trees, so compare the
 * hosts leading to each element, outermost first. Missing elements go last.
 *
 * @param {Element|null} a First element.
 * @param {Element|null} b Second element.
 * @return {number} Negative when a comes first, positive when b does, 0 when neither.
 */
export function compareElementOrder( a, b ) {
	if ( a === b ) {
		return 0;
	}

	if ( ! a || ! b ) {
		return a ? -1 : 1;
	}

	const path = ( element ) => {
		const steps = [ element ];

		while ( steps[ 0 ].getRootNode().host ) {
			steps.unshift( steps[ 0 ].getRootNode().host );
		}

		return steps;
	};

	const first = path( a );
	const second = path( b );
	const length = Math.min( first.length, second.length );

	for ( let i = 0; i < length; i++ ) {
		if ( first[ i ] !== second[ i ] ) {
			// eslint-disable-next-line no-bitwise
			return first[ i ].compareDocumentPosition( second[ i ] ) & Node.DOCUMENT_POSITION_PRECEDING ? 1 : -1;
		}
	}

	// One is a shadow host of the other.
	return first.length - second.length;
}

/**
 * The markup to save with a violation.
 *
 * When the element has gone, fall back to the copy axe took as it checked it. axe shortens long
 * markup, so the copy is flagged: it must not be compared with, or replace, what is already saved.
 *
 * @param {string|Array} selector The selector from the axe result node.
 * @param {string}       [source] The node's markup as axe recorded it.
 * @return {{html: string, htmlIsFallback: boolean}} The markup and whether it is axe's copy.
 */
export function getViolationMarkup( selector, source ) {
	const element = getElementForSelector( selector );

	return element
		? { html: element.outerHTML, htmlIsFallback: false }
		: { html: source ?? '', htmlIsFallback: true };
}
