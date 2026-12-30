/**
 * Accessibility button dialog behavior.
 */

/**
 * Wire the accessibility button triggers to their dialog.
 *
 * @param {Document|Element} root Element to search within.
 * @return {void}
 */
export function initAccessibilityButton( root = document ) {
	const dialog = root.querySelector( '[data-edac-accessibility-dialog]' );

	if ( ! dialog ) {
		return;
	}

	const triggers = root.querySelectorAll( '[data-edac-accessibility-open]' );

	// Without showModal() there is no focus trap, so do not offer the dialog.
	if ( typeof dialog.showModal !== 'function' ) {
		triggers.forEach( ( button ) => button.remove() );
		return;
	}

	const closeButton = dialog.querySelector( '[data-edac-accessibility-close]' );
	let trigger = null;

	const restoreFocus = () => {
		document.documentElement.classList.remove( 'edac-accessibility-dialog-open' );
		if ( trigger && typeof trigger.focus === 'function' ) {
			trigger.focus();
		}
		trigger = null;
	};

	const open = ( opener ) => {
		trigger = opener || null;

		if ( ! dialog.open ) {
			dialog.showModal();
		}

		document.documentElement.classList.add( 'edac-accessibility-dialog-open' );
		if ( closeButton ) {
			closeButton.focus();
		}
	};

	const close = () => {
		if ( dialog.open ) {
			dialog.close();
		}
	};

	triggers.forEach( ( button ) => {
		button.addEventListener( 'click', () => open( button ) );
	} );

	if ( closeButton ) {
		closeButton.addEventListener( 'click', close );
	}

	dialog.addEventListener( 'click', ( event ) => {
		if ( event.target === dialog ) {
			close();
		}
	} );

	dialog.addEventListener( 'close', restoreFocus );
}

if ( document.readyState === 'loading' ) {
	document.addEventListener( 'DOMContentLoaded', () => initAccessibilityButton() );
} else {
	initAccessibilityButton();
}
