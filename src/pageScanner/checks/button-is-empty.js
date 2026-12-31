import { hasName } from '../helpers/accessible-name.js';

export default {
	id: 'button_is_empty',
	evaluate( node ) {
		// Get all aria-hidden and visually hidden elements
		const getVisibleTextContent = ( element ) => {
			const hiddenTexts = [];

			// Get aria-hidden content
			element.querySelectorAll( '[aria-hidden="true"]' ).forEach( ( el ) => {
				hiddenTexts.push( el.cloneNode( true ).textContent );
			} );

			// visibility is inherited, so when the button sits in a closed tab or accordion every
			// child reports hidden too. In that case force the button visible while reading, so only
			// children hidden on their own are counted, then put the original style back. A visible
			// button is never touched, so no extra style recalculation or DOM mutation happens.
			const needsOverride = window.getComputedStyle( element ).visibility === 'hidden';
			const originalStyle = element.getAttribute( 'style' );
			if ( needsOverride ) {
				element.style.setProperty( 'visibility', 'visible', 'important' );
			}

			// Get visually hidden content
			try {
				Array.from( element.getElementsByTagName( '*' ) ).forEach( ( el ) => {
					const style = window.getComputedStyle( el );
					if ( style.display === 'none' || style.visibility === 'hidden' ) {
						hiddenTexts.push( el.textContent );
					}
				} );
			} finally {
				if ( needsOverride ) {
					if ( originalStyle === null ) {
						// Browsers keep an empty style="" after removeAttribute() once the style
						// has been changed through the CSSOM, so remove only our declaration and
						// then drop the attribute if nothing else is in it.
						element.style.removeProperty( 'visibility' );
						if ( ! element.getAttribute( 'style' ) ) {
							element.removeAttribute( 'style' );
						}
					} else {
						element.setAttribute( 'style', originalStyle );
					}
				}
			}

			// Remove all hidden content from text
			let text = element.textContent;
			hiddenTexts.forEach( ( hiddenText ) => {
				text = text.replace( hiddenText, '' );
			} );

			return text.trim();
		};

		// Check for visible text content (excluding hidden content)
		const textContent = getVisibleTextContent( node );
		if ( textContent && textContent.length > 0 ) {
			return false;
		}

		// Check for aria-label or title attributes
		const ariaLabel = node.getAttribute( 'aria-label' );
		const ariaDescription = node.getAttribute( 'aria-description' );
		const title = node.getAttribute( 'title' );
		if ( ariaLabel || ariaDescription || title ) {
			return false;
		}

		// Check for aria-labelledby attribute
		const ariaLabelledby = node.getAttribute( 'aria-labelledby' );
		if ( ariaLabelledby ) {
			const ids = ariaLabelledby.split( /\s+/ );
			for ( const id of ids ) {
				const labelElement = document.getElementById( id );
				if ( labelElement?.textContent?.trim() ) {
					return false;
				}
			}
		}

		// Check for aria-describedby attribute
		const ariaDescribedby = node.getAttribute( 'aria-describedby' );
		if ( ariaDescribedby ) {
			const ids = ariaDescribedby.split( /\s+/ );
			for ( const id of ids ) {
				const descElement = document.getElementById( id );
				if ( descElement?.textContent?.trim() ) {
					return false;
				}
			}
		}

		// Check for an image with alt text
		const images = node.querySelectorAll( 'img' );
		for ( const img of images ) {
			if ( img.getAttribute( 'alt' )?.trim() ) {
				return false;
			}
		}

		// An image used as the button gets its accessible name from its own alt text.
		if ( node.matches( 'img, input[type="image"]' ) && node.getAttribute( 'alt' )?.trim() ) {
			return false;
		}

		// Check for input with a value attribute
		if ( node.tagName.toLowerCase() === 'input' && node.getAttribute( 'value' ) ) {
			return false;
		}

		// Check for <i> elements with aria-label or title
		const icons = node.querySelectorAll( 'i' );
		for ( const icon of icons ) {
			if (
				icon.getAttribute( 'title' )?.trim() ||
				icon.getAttribute( 'aria-label' )?.trim() ||
				icon.getAttribute( 'aria-description' )?.trim()
			) {
				return false;
			}
		}

		// Check for SVG elements with title
		const svgs = node.querySelectorAll( 'svg' );
		for ( const svg of svgs ) {
			if (
				svg.querySelector( 'title' )?.textContent?.trim() ||
				svg.getAttribute( 'aria-label' )?.trim() ||
				svg.getAttribute( 'aria-description' )?.trim()
			) {
				return false;
			}
		}

		// Check for a <label>
		// Read as a browser reads it for a name, so without hidden text inside it
		const labelText = ( label ) => window.axe.commons.text.accessibleText( label, { inLabelledByContext: true } );
		if ( Array.from( node.labels || [] ).some( ( label ) => labelText( label ).trim() ) ) {
			return false;
		}

		// Browsers name a submit or reset button without a value by themselves
		if ( node.matches( 'input[type="submit"]:not([value]), input[type="reset"]:not([value])' ) ) {
			return false;
		}

		// axe names an empty value or image button by itself, but that says nothing
		if ( node.tagName.toLowerCase() === 'input' && ( node.type === 'image' || node.hasAttribute( 'value' ) ) ) {
			return true;
		}

		// Any other way to name it, such as an image by its role
		return ! hasName( node );
	},
};
