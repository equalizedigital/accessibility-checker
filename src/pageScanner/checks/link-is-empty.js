import { hasName } from '../helpers/accessible-name.js';

export default {
	id: 'link-is-empty',
	evaluate( node ) {
		// Skip if the link has no href attribute
		if ( ! node.hasAttribute( 'href' ) ) {
			return false;
		}

		// Skip if there is a name attribute
		if ( node.hasAttribute( 'name' ) ) {
			return false;
		}

		// Check if the link has visible text content
		const hasVisibleText = Array.from( node.childNodes ).some( ( child ) => {
			// For text nodes, check if they have non-space content
			if ( child.nodeType === Node.TEXT_NODE ) {
				return child.textContent.replace( /[\s\u00A0\-—_]/g, '' ) !== '';
			}
			// For element nodes, check if they're not aria-hidden and have content
			if ( child.nodeType === Node.ELEMENT_NODE ) {
				if ( child.getAttribute( 'aria-hidden' ) === 'true' ) {
					return false;
				}
				// Read as a browser reads it for a name, so without hidden text inside it
				const text = window.axe.commons.text.accessibleText( child, { inLabelledByContext: true } );
				return text.replace( /[\s\u00A0\-—_]/g, '' ) !== '';
			}
			return false;
		} );

		if ( hasVisibleText ) {
			return false;
		}

		// Check for aria-label or title on the link itself
		if ( node.hasAttribute( 'aria-label' ) && node.getAttribute( 'aria-label' ).trim() !== '' ) {
			return false;
		}

		if ( node.hasAttribute( 'title' ) && node.getAttribute( 'title' ).trim() !== '' ) {
			return false;
		}

		// Check aria-labelledby
		if ( node.hasAttribute( 'aria-labelledby' ) ) {
			const labelledbyIds = node.getAttribute( 'aria-labelledby' ).split( ' ' );
			const labelledbyElements = labelledbyIds.map( ( id ) => document.getElementById( id ) ).filter( Boolean );
			if ( labelledbyElements.some( ( el ) => el.textContent.trim() !== '' ) ) {
				return false;
			}
		}

		// Check for images with alt text
		const images = node.querySelectorAll( 'img' );
		for ( const img of images ) {
			if ( img.hasAttribute( 'alt' ) && img.getAttribute( 'alt' ).trim() !== '' ) {
				return false;
			}
		}

		// Check for inputs with value
		const inputs = node.querySelectorAll( 'input' );
		for ( const input of inputs ) {
			if ( input.hasAttribute( 'value' ) && input.getAttribute( 'value' ).trim() !== '' ) {
				return false;
			}
		}

		// Check for icons with title or aria-label
		const icons = node.querySelectorAll( 'i' );
		for ( const icon of icons ) {
			if ( ( icon.hasAttribute( 'title' ) && icon.getAttribute( 'title' ).trim() !== '' ) ||
          ( icon.hasAttribute( 'aria-label' ) && icon.getAttribute( 'aria-label' ).trim() !== '' ) ) {
				return false;
			}
		}

		// Check for SVGs with title
		const svgs = node.querySelectorAll( 'svg' );
		for ( const svg of svgs ) {
			if ( svg.querySelector( 'title' ) ) {
				return false;
			}
		}

		// If we've reached here, the link is empty
		return ! hasName( node );
	},
};
