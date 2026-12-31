const hasHiddenVisibility = ( style ) => style.visibility === 'hidden' || style.visibility === 'collapse';

const isHidden = ( node ) => {
	if ( node.hidden || node.getAttribute( 'aria-hidden' ) === 'true' ) {
		return true;
	}
	const style = window.getComputedStyle( node );
	return style.display === 'none' || hasHiddenVisibility( style );
};

/**
 * Collect the label or content of a link or a directly referenced element.
 * Follow descendant aria-labelledby only outside a referenced subtree.
 *
 * @param {Element} element    Element contributing to the name.
 * @param {boolean} referenced Whether the element is directly referenced by aria-labelledby.
 * @return {string} Label, text and non-decorative image alternatives.
 */
export const getLinkAccessibleName = ( element, referenced = false ) => {
	const parts = [];
	const includeHidden = referenced && isHidden( element );

	const traverse = ( node ) => {
		if ( node.nodeType === Node.TEXT_NODE ) {
			parts.push( node.textContent );
			return;
		}
		if ( node.nodeType !== Node.ELEMENT_NODE ) {
			return;
		}
		// Hidden elements can name a link when referenced directly.
		if ( node !== element && ! includeHidden && isHidden( node ) ) {
			return;
		}
		const referencedName = node !== element && ! referenced ? getReferencedName( node ) : '';
		const label = referencedName || node.getAttribute( 'aria-label' )?.trim();
		if ( label ) {
			parts.push( label );
			return;
		}
		if ( node.nodeName === 'IMG' ) {
			const roles = node.getAttribute( 'role' )?.split( /\s+/ );
			if ( ! roles?.includes( 'none' ) && ! roles?.includes( 'presentation' ) ) {
				parts.push( node.alt );
			}
			return;
		}
		node.childNodes.forEach( traverse );
	};

	// A closed menu passes visibility to every descendant. Reset it on the link
	// so children hidden by their own styles still drop out. Keep the link out
	// of rendering during the read to avoid starting visibility transitions.
	if ( ! referenced && ! element.getAttribute( 'aria-label' )?.trim() && hasHiddenVisibility( window.getComputedStyle( element ) ) ) {
		const originalStyle = element.getAttribute( 'style' );
		try {
			element.style.setProperty( 'display', 'none', 'important' );
			element.style.setProperty( 'visibility', 'visible', 'important' );
			traverse( element );
		} finally {
			// Sync the CSSOM first so Chrome doesn't recreate an empty style attribute.
			element.setAttribute( 'style', originalStyle ?? '' );
			if ( originalStyle === null ) {
				element.removeAttribute( 'style' );
			}
		}
	} else {
		traverse( element );
	}
	const name = parts.join( ' ' ).replace( /\s+/g, ' ' ).trim();
	return name || element.getAttribute( 'title' )?.trim() || '';
};

// Resolve ID references in author order. An invalid reference contributes
// nothing and must not prevent fallback to aria-label or the link contents.
export const getReferencedName = ( node ) => {
	const ids = node.getAttribute( 'aria-labelledby' )?.trim();
	if ( ! ids ) {
		return '';
	}
	return ids.split( /\s+/ )
		.map( ( id ) => node.ownerDocument.getElementById( id ) )
		.filter( Boolean )
		.map( ( element ) => getLinkAccessibleName( element, true ) )
		.join( ' ' ).trim();
};

// Keep the scanner's existing checks for links the warning fix hasn't touched.
export const getProcessedLinkName = ( link ) => {
	if ( link.getAttribute( 'data-nww-processed' ) !== 'true' ) {
		return null;
	}
	return getReferencedName( link ) || getLinkAccessibleName( link );
};
