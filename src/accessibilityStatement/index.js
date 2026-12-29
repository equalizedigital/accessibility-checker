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
	const closeButton = dialog.querySelector( '[data-edac-accessibility-close]' );
	const browserDialog = typeof dialog.showModal === 'function';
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

		if ( browserDialog ) {
			if ( ! dialog.open ) {
				dialog.showModal();
			}
		} else {
			dialog.setAttribute( 'open', '' );
		}

		document.documentElement.classList.add( 'edac-accessibility-dialog-open' );
		if ( closeButton ) {
			closeButton.focus();
		}
	};

	const close = () => {
		if ( browserDialog && typeof dialog.close === 'function' && dialog.open ) {
			dialog.close();
		} else {
			dialog.removeAttribute( 'open' );
		}
		restoreFocus();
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

	dialog.addEventListener( 'cancel', ( event ) => {
		if ( ! browserDialog ) {
			event.preventDefault();
			close();
		}
	} );

	if ( ! browserDialog ) {
		dialog.addEventListener( 'keydown', ( event ) => {
			if ( event.key === 'Escape' ) {
				event.preventDefault();
				close();
			}
		} );
	}

	dialog.addEventListener( 'close', restoreFocus );
}

if ( document.readyState === 'loading' ) {
	document.addEventListener( 'DOMContentLoaded', () => initAccessibilityButton() );
} else {
	initAccessibilityButton();
}
