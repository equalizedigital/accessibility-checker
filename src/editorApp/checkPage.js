/* eslint-disable padded-blocks, no-multiple-empty-lines */
/* global edac_editor_app */

import { info, debug } from './helpers';
import { showNotice as showCommonNotice } from './../common/helpers';

const showNotice = ( options ) => {
	// eslint-disable-next-line camelcase
	if ( ! window.edac_editor_app?.hideNotices ) {
		showCommonNotice( options );
	}
};

const postData = async ( url = '', data = {} ) => {


	return await fetch( url, {
		method: 'POST',
		headers: {
			// eslint-disable-next-line camelcase
			'X-WP-Nonce': edac_script_vars.restNonce,
			'Content-Type': 'application/json',
		},
		body: JSON.stringify( data ),
	} ).then( ( res ) => {
		return res.json();
	} ).catch( () => {
		return {};
	} );

};

const saveScanResults = ( postId, violations, densityMetrics ) => {
	document.querySelector( '.edac-panel' )?.classList.add( 'edac-panel-loading' );
	// eslint-disable-next-line camelcase
	postData( edac_editor_app.edacApiUrl + '/post-scan-results/' + postId, {
		violations,
		densityMetrics,
	} ).then( ( data ) => {
		info( 'Saving ' + postId + ': done' );

		// Create and dispatch an event to tell legacy admin.js to refresh tabs. Refactor this.
		const customEvent = new CustomEvent( 'edac_js_scan_save_complete' );
		top.dispatchEvent( customEvent );

		if ( ! data.success ) {
			info( 'Saving ' + postId + ': error' );

			showNotice( {
				msg: 'Whoops! It looks like there was a problem updating. Please try again.',
				type: 'warning',
			} );
		}

		document.querySelector( '.edac-panel' )?.classList.remove( 'edac-panel-loading' );
	} );
};

/**
 * Get the URL to load in the scan iframe.
 *
 * When the editor is cross-origin isolated (WordPress 7.1+ sends a
 * Document-Isolation-Policy header on block editor screens in Chromium 137+),
 * the browser treats a same-origin iframe that is not isolated the same way as
 * cross-origin. The editor then can't read the iframe, so the scan can't run.
 * Adding a marker to the URL tells the server to send a matching policy header
 * on the scan request, which puts the iframe in the same agent cluster.
 *
 * `window.crossOriginIsolated` is used (not just the presence of a header) because
 * browsers ignore the header in insecure contexts, where nothing needs passing on.
 *
 * @param {string} previewUrl The URL that will be scanned.
 * @return {string} The URL to load in the iframe.
 */
export const getScanIframeUrl = ( previewUrl ) => {
	if ( window.crossOriginIsolated !== true ) {
		return previewUrl;
	}

	try {
		const url = new URL( previewUrl, window.location.href );
		url.searchParams.set( 'edac_isolated', '1' );
		return url.toString();
	} catch ( e ) {
		return previewUrl;
	}
};

/**
 * Inject an iframe into the page and load the previewUrl for scanning.
 *
 * @param {string} previewUrl The URL to load in the iframe.
 * @param {number} postID     The post ID to pass to the iframe.
 */
const injectIframe = ( previewUrl, postID ) => {

	// Gen unique id for this iframe
	const timestamp = new Date().getTime();
	const randomNumber = Math.floor( Math.random() * 1000 );
	const uniqueId = 'iframe' + '_' + timestamp + '_' + randomNumber;

	// inject the iframe
	const iframe = document.createElement( 'iframe' );
	iframe.setAttribute( 'id', uniqueId );
	iframe.setAttribute( 'src', getScanIframeUrl( previewUrl ) );
	iframe.style.width = screen.width + 'px';
	iframe.style.height = screen.height + 'px';
	iframe.style.position = 'absolute';
	iframe.style.left = '-' + screen.width + 'px';

	document.body.append( iframe );

	// Wait for the preview to load & inject the pageScanner script.
	iframe.addEventListener( 'load', function() {

		// Detect if the iframe was redirected away from the expected scan URL.
		// When a post type redirects requests (e.g., a non-publicly-queryable
		// post type redirecting to the homepage), the final URL will no longer
		// contain 'edac_pageScanner'. In that case, abort the scan and remove
		// the iframe.
		try {
			const loadedUrl = iframe.contentWindow.location.href;
			if ( loadedUrl && ! loadedUrl.includes( 'edac_pageScanner' ) ) {
				// eslint-disable-next-line no-console
				console.warn( 'EDAC: Scan aborted — iframe redirected away from expected scan URL.', loadedUrl );
				iframe.remove();
				return;
			}
		} catch ( e ) {
			// Cross-origin means the iframe was redirected off-site.
			// We cannot scan a cross-origin document, so abort.
			iframe.remove();
			return;
		}

		// Access the contentDocument of the iframe.
		const iframeDocument = iframe.contentDocument || iframe.contentWindow.document;

		// Pass the postID and iframe id into the document so we can reference them from the document.
		const body = iframeDocument.querySelector( 'body' );
		body.setAttribute( 'data-iframe-id', uniqueId );
		body.setAttribute( 'data-iframe-event-name', 'edac_scan_complete' );
		body.setAttribute( 'data-iframe-post-id', postID );

		if ( iframeDocument ) {
			const landmarkTypes = window?.edac_editor_app?.landmarkTypes;

			if ( window?.edac_editor_app?.maxAltLength || landmarkTypes ) {
				// Pass scan overrides into the iframe's own window so pageScanner.bundle.js
				// (injected below, into this same iframe document) can read them.
				iframeDocument.defaultView.scanOptions = {
					maxAltLength: window.edac_editor_app.maxAltLength,
					...( landmarkTypes && {
						landmarkTags: landmarkTypes.tags,
						landmarkRoles: landmarkTypes.roles,
						conditionalLandmarkTags: landmarkTypes.conditionalTags,
						conditionalLandmarkRoles: landmarkTypes.conditionalRoles,
					} ),
				};
			}

			// inject the scanner app.
			const scannerScriptElement = iframeDocument.createElement( 'script' );
			// eslint-disable-next-line camelcase
			scannerScriptElement.src = edac_editor_app.baseurl + '/build/pageScanner.bundle.js?v=' + edac_editor_app.version;
			iframeDocument.head.appendChild( scannerScriptElement );
		}
	} );
};
top.edacScanCompleteListenerAdded = false;
export const init = () => {
	// Listen for completed scans.
	if ( ! top.edacScanCompleteListenerAdded ) {
		top.edacScanCompleteListenerAdded = true;
		top.addEventListener( 'edac_scan_complete', function( event ) {
			const postId = event.detail.postId;
			const violations = event.detail.violations;
			const iframeId = event.detail.iframeId;

			// remove the iframe.
			setTimeout( function() {
				document.getElementById( iframeId )?.remove();
			}, 1000 );

			// A failed or timed-out scan has no real result: its empty violation list would be
			// saved as "the page is clean" and purge the post's stored issues and dismissals.
			if ( event.detail.failed ) {
				// eslint-disable-next-line no-console
				console.error( 'Accessibility Checker: scan failed for post ' + postId + ', saved results left unchanged.', event.detail.error, event.detail.errorMsgs );

				showNotice( {
					msg: wp.i18n.__( 'The accessibility scan did not finish, so your saved results were left unchanged.', 'accessibility-checker' ),
					type: 'error',
				} );
				return;
			}

			// save the scan results.
			saveScanResults( postId, violations, event?.detail?.densityMetrics );
		} );
	}

	//Listen for dispatches from the wp data store so we can trap the update/publish event
	let saving = false;
	let autosaving = false;

	top.edacPostSaveStateSubscribed = top.edacPostSaveStateSubscribed || false;
	if ( wp.data !== undefined && wp.data.subscribe !== undefined && ! top.edacPostSaveStateSubscribed ) {
		wp.data.subscribe( () => {
			top.edacPostSaveStateSubscribed = true;

			if ( wp.data.select( 'core/editor' ) === undefined ) {
				return;
			}

			if ( wp.data.select( 'core/editor' ).isAutosavingPost() ) {
				autosaving = true;
			}

			// Rescan the page if user saves post
			if ( wp.data.select( 'core/editor' ).isSavingPost() ) {
				saving = true;
			} else if ( saving ) {
				saving = false;

				if ( ! autosaving ) {
					// eslint-disable-next-line camelcase
					injectIframe( edac_editor_app.scanUrl, edac_editor_app.postID );
				} else {
					autosaving = false;
				}
			}
		} );
	} else {
		debug( 'Gutenberg is not enabled.' );
	}

	const editor = wp?.data?.select?.( 'core/editor' );
	const postStatus = editor?.getEditedPostAttribute( 'status' ) ?? window?.edac_editor_app?.postStatus;

	if ( ! postStatus || postStatus === 'auto-draft' ) {
		return;
	}

	// eslint-disable-next-line camelcase
	injectIframe( edac_editor_app.scanUrl, edac_editor_app.postID );
};

