/**
 * The metabox's issue buttons (Details, Dismiss and Fix): each opens the issue details modal, as
 * the block editor sidebar does, so the Classic editor gets the same issue view. Dismiss and Fix
 * open it at their sections; the modal is where an issue is dismissed and its fixes are set.
 *
 * The modal takes the issue and its rule as the sidebar has them, from the sidebar-data route,
 * which is asked when a button is pressed so the modal shows the issue as it is now. The post
 * and its view link come from the metabox, as the Classic editor has no block editor store.
 */

import { __ } from '@wordpress/i18n';
import { speak } from '@wordpress/a11y';

// Each button, and the modal section it opens (null: the top).
export const ISSUE_BUTTONS = {
	details: { selector: '.edac-details-rule-records-record-actions-details', section: null },
	dismiss: { selector: '.edac-details-rule-records-record-actions-ignore', section: 'dismiss' },
	fix: { selector: '.edac-details-rule-records-record-actions-fix', section: 'fix' },
};
const RULE_PANEL_SELECTOR = '.edac-details-rule-records';

// Each press takes the next number; only the latest press opens the modal, so a slower answer
// for an issue pressed earlier can't open over (or after) the one pressed last.
let latestRequest = 0;

/**
 * Find an issue and its rule in the sidebar-data route's details.
 *
 * @param {Object} details The route's `details`: errors, warnings and passed rules.
 * @param {string} slug    The rule's slug.
 * @param {number} issueId The issue's ID.
 * @return {{issue: Object, rule: Object}|null} The issue and its rule, or null when it is gone.
 */
export const findIssue = ( details, slug, issueId ) => {
	const rules = [ ...( details?.errors || [] ), ...( details?.warnings || [] ), ...( details?.passed || [] ) ];
	for ( const rule of rules ) {
		if ( rule?.slug !== slug ) {
			continue;
		}
		const issue = ( rule.details || [] ).find( ( item ) => Number( item?.id ) === issueId );
		if ( issue ) {
			return { issue, rule };
		}
	}
	return null;
};

/**
 * Fetch the post's issues as the sidebar has them.
 *
 * @param {Object} vars   The metabox's script vars (edacApiUrl, restNonce).
 * @param {number} postId The post.
 * @return {Promise<Object>} The route's `details`.
 */
const fetchDetails = async ( vars, postId ) => {
	const response = await window.fetch( `${ vars.edacApiUrl }/sidebar-data/${ postId }`, {
		headers: { 'X-WP-Nonce': vars.restNonce || '' },
		credentials: 'same-origin',
	} );
	const payload = await response.json().catch( () => null );
	if ( ! response.ok || ! payload?.success ) {
		throw new Error( payload?.message || response.statusText );
	}
	return payload.data?.details || {};
};

/**
 * Show the issue buttons in a freshly loaded Details tab and open the modal from them.
 *
 * The tab is replaced each time it reloads, so this runs after every load. Without the modal
 * (its script not on this screen), the buttons stay hidden.
 *
 * @param {Element} container The Details tab.
 * @param {Object}  vars      The metabox's script vars (postID, edacApiUrl, restNonce).
 */
export const initIssueDetailsButtons = ( container, vars ) => {
	if ( ! container || ! window.edacIssueModal?.open ) {
		return;
	}
	const postId = Number( vars?.postID ) || 0;

	Object.entries( ISSUE_BUTTONS ).forEach( ( [ kind, { selector, section } ] ) => {
		container.querySelectorAll( selector ).forEach( ( button ) => initButton( button, kind, section, vars, postId ) );
	} );
};

/**
 * Show one issue button and open the modal from it.
 *
 * @param {HTMLElement} button  The button.
 * @param {string}      kind    Which button it is: details, dismiss or fix.
 * @param {string|null} section The modal section it opens.
 * @param {Object}      vars    The metabox's script vars.
 * @param {number}      postId  The post.
 */
const initButton = ( button, kind, section, vars, postId ) => {
	button.hidden = false;
	button.addEventListener( 'click', async () => {
		if ( 'true' === button.getAttribute( 'aria-busy' ) ) {
			return;
		}
		button.setAttribute( 'aria-busy', 'true' );
		const issueId = Number( button.dataset.issueId );
		const request = ++latestRequest;
		// The modal may be opened or closed elsewhere meanwhile (the block editor sidebar, with
		// the metabox shown too): this answer then must not open over it or reopen it.
		const generation = window.edacIssueModal.generation?.();
		// Where the metabox puts focus back after a dismiss in the modal reloads it: the same
		// button for this issue, in its rule's panel, opened again.
		const refreshContext = {
			issueId: String( issueId ),
			rulePanelId: button.closest( RULE_PANEL_SELECTOR )?.id || '',
			focus: kind,
		};
		try {
			const details = await fetchDetails( vars, postId );
			if ( request !== latestRequest || generation !== window.edacIssueModal.generation?.() ) {
				return;
			}
			const found = findIssue( details, button.dataset.rule, issueId );
			if ( ! found ) {
				speak( __( 'This issue is no longer reported. Refresh the analysis to see the current issues.', 'accessibility-checker' ), 'assertive' );
				return;
			}
			window.edacIssueModal.open( {
				...found,
				focusSection: section,
				postId,
				viewLink: button.dataset.viewLink || null,
				refreshContext,
			} );
		} catch ( error ) {
			if ( request !== latestRequest ) {
				return;
			}
			speak( __( 'The issue details could not be loaded. Please try again.', 'accessibility-checker' ), 'assertive' );
		} finally {
			button.removeAttribute( 'aria-busy' );
		}
	} );
};
