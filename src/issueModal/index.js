/**
 * Issue Modal Bundle
 *
 * This bundle exports the IssueDetailsModal component and related utilities
 * for use in other parts of the application (e.g., admin pages, metaboxes).
 */

// Import styles
import './sass/issue-modal.scss';

import { createElement, render } from '@wordpress/element';
import { IssueDetailsModal } from './components/IssueDetailsModal';

// Export the main component and utilities
export { IssueDetailsModal, default } from './components/IssueDetailsModal';
export { default as IssueImage, extractImageUrls } from './components/IssueImage';
export { toggleIssueDismiss } from './api';
export { openIssueModal, closeIssueModal } from './global';

const MODAL_CONTAINER_ID = 'edac-issue-modal-root';

// Global flags for pending actions - set by IssueDetailsModal, read by handleClose
let pendingRescan = false;
let pendingRefetch = false;

// Exported functions to set the pending flags from the component
export const setPendingRescan = ( value ) => {
	pendingRescan = value;
};

export const setPendingRefetch = ( value ) => {
	pendingRefetch = value;
};

const ensureModalContainer = () => {
	let container = document.getElementById( MODAL_CONTAINER_ID );

	if ( ! container ) {
		container = document.createElement( 'div' );
		container.id = MODAL_CONTAINER_ID;
		document.body.appendChild( container );
	}

	return container;
};

const defaultState = {
	isOpen: false,
	issue: null,
	rule: null,
	focusSection: null,
	autoAction: null,
	onIgnore: null,
	postId: 0,
	viewLink: null,
	refreshContext: null,
};

let modalState = { ...defaultState };
let isClosing = false; // Guard to prevent multiple close calls
// Counts each open and close, whoever asked: a caller that loads before opening (the metabox)
// opens only if nothing opened or closed the modal meanwhile.
let generation = 0;

const renderModal = () => {
	const container = ensureModalContainer();
	render(
		createElement( IssueDetailsModal, {
			...modalState,
			onClose: handleClose,
		} ),
		container,
	);
};

const handleClose = () => {
	if ( isClosing ) {
		return;
	}
	isClosing = true;
	++generation;

	if ( pendingRefetch && ! pendingRescan ) {
		// The opener's context (the metabox's), so the reloaded list can put focus back.
		const event = new CustomEvent( 'edac-ignore-updated', {
			detail: { pending: true, refreshContext: modalState.refreshContext || null },
		} );
		window.dispatchEvent( event );
		pendingRefetch = false;
	}

	if ( pendingRescan ) {
		const rescanEvent = new CustomEvent( 'edac-scan-requested', {
			detail: { success: true },
		} );
		document.dispatchEvent( rescanEvent );
		pendingRescan = false;
	}

	setTimeout( () => {
		const container = document.getElementById( MODAL_CONTAINER_ID );
		if ( container ) {
			render( null, container );
		}
		modalState = { ...defaultState };
		isClosing = false;
	}, 0 );
};

/**
 * Open the modal for an issue.
 *
 * Outside the block editor, pass postId and viewLink (the post's permalink or preview link): the
 * modal reads them from the block editor's store only where there is one.
 *
 * @param {Object}        args                - Modal arguments.
 * @param {Object}        args.issue          - The issue, as in a rule's details.
 * @param {Object}        args.rule           - The rule it is reported under.
 * @param {string|null}   args.focusSection   - Section to focus on open.
 * @param {string|null}   args.autoAction     - Action to perform on open (e.g. 'restore').
 * @param {Function|null} args.onIgnore       - Called when the issue is dismissed or restored.
 * @param {number}        args.postId         - The post the issue is on.
 * @param {string|null}   args.viewLink       - The post's link for "View on page".
 * @param {Object|null}   args.refreshContext - Passed with the reload a dismiss asks for on close, so
 *                                            the opener can put focus back (the metabox does).
 */
const openIssueModal = ( { issue, rule, focusSection = null, autoAction = null, onIgnore = null, postId = 0, viewLink = null, refreshContext = null } ) => {
	isClosing = false;
	++generation;
	modalState = {
		...modalState,
		isOpen: true,
		issue,
		rule,
		focusSection,
		autoAction,
		onIgnore,
		postId,
		viewLink,
		refreshContext,
	};
	renderModal();
};

const closeIssueModal = () => {
	modalState = { ...defaultState };
};

// Expose a global API for opening the issue modal.
if ( typeof window !== 'undefined' ) {
	window.edacIssueModal = {
		open: openIssueModal,
		// For callers that load before opening: compare before and after, and open only if equal.
		generation: () => generation,
		close: closeIssueModal,
	};
}
