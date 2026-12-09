import apiFetch from '@wordpress/api-fetch';

export const CLASS_NAME = 'sr-only-show-always';

let observerCleanup = null;
let domReadyPromise = null;

export const toggleClassOnDocumentBody = ( targetDocument, checked ) => {
	targetDocument?.body?.classList.toggle( CLASS_NAME, checked );
	targetDocument?.querySelectorAll( '.editor-styles-wrapper' )?.forEach( ( element ) => {
		element.classList.toggle( CLASS_NAME, checked );
	} );
};

export const applySrOnlyVisibility = ( checked ) => {
	toggleClassOnDocumentBody( document, checked );

	document.querySelectorAll( 'iframe' ).forEach( ( iframe ) => {
		try {
			toggleClassOnDocumentBody( iframe.contentDocument, checked );
		} catch ( iframeAccessError ) {
			// Ignore cross-document access failures.
		}
	} );
};

const waitForDocumentBody = () => {
	if ( document.body ) {
		return Promise.resolve();
	}

	if ( ! domReadyPromise ) {
		domReadyPromise = new Promise( ( resolve ) => {
			const handleReady = () => {
				if ( document.body ) {
					resolve();
					return;
				}

				window.requestAnimationFrame( handleReady );
			};

			if ( document.readyState === 'loading' ) {
				document.addEventListener( 'DOMContentLoaded', handleReady, { once: true } );
				return;
			}

			handleReady();
		} );
	}

	return domReadyPromise;
};

export const fetchUserMetaValue = async ( metaKey ) => {
	const response = await apiFetch( { path: '/wp/v2/users/me', method: 'GET' } );
	return Boolean( response?.meta?.[ metaKey ] );
};

const observeSrOnlyVisibility = () => {
	const handleFrameLoad = ( event ) => {
		watchFrameDocument( event.target );
	};

	const frameObservers = new Map();

	const watchFrameDocument = ( iframe ) => {
		frameObservers.get( iframe )?.disconnect();

		let frameDocument;
		try {
			frameDocument = iframe.contentDocument;
		} catch ( iframeAccessError ) {
			return;
		}

		if ( ! frameDocument ) {
			return;
		}

		const sync = () => {
			const checked = document.body?.classList.contains( CLASS_NAME ) ?? false;
			toggleClassOnDocumentBody( frameDocument, checked );
		};

		const frameObserver = new MutationObserver( sync );
		frameObserver.observe( frameDocument, { childList: true } );
		if ( frameDocument.documentElement ) {
			frameObserver.observe( frameDocument.documentElement, { childList: true } );
		}
		if ( frameDocument.body ) {
			frameObserver.observe( frameDocument.body, { attributes: true, attributeFilter: [ 'class' ] } );
		}

		frameObservers.set( iframe, frameObserver );
		sync();
	};

	const attachListener = ( iframe ) => {
		iframe.addEventListener( 'load', handleFrameLoad );
		watchFrameDocument( iframe );
	};

	const detachListener = ( iframe ) => {
		iframe.removeEventListener( 'load', handleFrameLoad );
		frameObservers.get( iframe )?.disconnect();
	};

	const iframes = Array.from( document.querySelectorAll( 'iframe' ) );
	iframes.forEach( attachListener );

	const observer = new MutationObserver( ( mutations ) => {
		mutations.forEach( ( mutation ) => {
			mutation.addedNodes.forEach( ( node ) => {
				if ( node.nodeType !== Node.ELEMENT_NODE ) {
					return;
				}

				if ( node.tagName === 'IFRAME' ) {
					attachListener( node );
					return;
				}

				node.querySelectorAll?.( 'iframe' ).forEach( attachListener );
			} );
		} );
	} );

	if ( document.body ) {
		observer.observe( document.body, { childList: true, subtree: true } );
	}

	return () => {
		observer.disconnect();
		iframes.forEach( detachListener );
		frameObservers.forEach( ( frameObserver ) => frameObserver.disconnect() );
		frameObservers.clear();
	};
};

export const ensureSrOnlyVisibilityObserver = () => {
	if ( observerCleanup ) {
		return Promise.resolve();
	}

	return waitForDocumentBody().then( () => {
		if ( observerCleanup ) {
			return;
		}

		observerCleanup = observeSrOnlyVisibility();
	} );
};

export const initializeSrOnlyVisibilityPreference = async ( metaKey ) => {
	await ensureSrOnlyVisibilityObserver();

	if ( typeof window.edacSrOnlyFormat?.showSrTextInEditor === 'boolean' ) {
		applySrOnlyVisibility( window.edacSrOnlyFormat.showSrTextInEditor );
		return;
	}

	try {
		const checked = await fetchUserMetaValue( metaKey );
		applySrOnlyVisibility( checked );
	} catch ( fetchError ) {
		// Leave the default hidden state in place if the preference lookup fails.
	}
};
