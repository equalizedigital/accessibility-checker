/**
 * Check if the anchor's target exists in the DOM.
 *
 * @param {Node} node The anchor node to evaluate.
 * @return {boolean} True if the target element exists, false otherwise.
 */

export default {
	id: 'anchor_exists',
	evaluate: ( node ) => {
		const href = node.getAttribute( 'href' );

		// Extract the fragment identifier (remove the # prefix, and a text fragment after it)
		const fragment = href.slice( 1 ).replace( /(?<=.):~:[^]*$/, '' );

		// If the fragment is empty, we can't check for existence, this shouldn't be possible
		// due to the selectors passed here - but adding for type safety
		if ( fragment === '' ) {
			return true;
		}

		// The top of the page, a text fragment, and the routes of an app, which are no ids.
		// Only #! is not one: templates write it for a link that leads nowhere yet
		if ( /^top$/i.test( fragment ) || /^(:~:|\/|!.)/.test( fragment ) ) {
			return true;
		}

		// Use CSS.escape() to safely handle special characters in selectors
		const idSelector = `#${ CSS.escape( fragment ) }`;

		// First try the standard CSS selector approach (finds elements with matching IDs)
		if ( document.querySelector( idSelector ) !== null ) {
			return true;
		}

		// If no ID match found, check for anchor elements with matching name attribute
		// Also escape the fragment for the name attribute selector
		const namedAnchor = document.querySelector( `a[name="${ CSS.escape( fragment ) }"]` );

		if ( namedAnchor !== null ) {
			return true;
		}

		// Browsers look for the decoded name next, such as café for caf%C3%A9
		try {
			const decoded = CSS.escape( decodeURIComponent( fragment ) );
			return document.querySelector( `#${ decoded }, a[name="${ decoded }"]` ) !== null;
		} catch {
			return false; // it is not encoded
		}
	},
};

