/**
 * Focus helpers for a dismissed issue in the server-rendered details panel.
 */

import { ISSUE_BUTTONS } from './open-issue-details';

const RULE_PANEL_SELECTOR = '.edac-details-rule-records';
const RULE_BUTTON_SELECTOR = '.edac-details-rule-title-arrow';
const RULE_TITLE_SELECTOR = '.edac-details-rule-title';
const ISSUE_RECORD_SELECTOR = '.edac-details-rule-records-record';
const ISSUE_RECORD_ID_PREFIX = 'edac-details-rule-records-record-';
const ISSUE_RECORD_IGNORE_PREFIX = 'edac-details-rule-records-record-ignore-';
const ISSUE_RECORD_DISMISS_BUTTON = '.edac-details-rule-records-record-ignore-submit';
const ISSUE_RECORD_IGNORE_BUTTON = '.edac-details-rule-records-record-actions-ignore';

/**
 * Find the rule button that controls a panel.
 *
 * @param {Document|Element} root    The root to search.
 * @param {string}           panelId The controlled panel ID.
 * @return {HTMLElement|null} The matching rule display button.
 */
export const findRuleDisplayBtn = ( root, panelId ) => {
	if ( ! panelId ) {
		return null;
	}

	const rulePanelDisplayButtons = Array.from( root.querySelectorAll( RULE_BUTTON_SELECTOR ) );
	const rulePanelDisplayButton = rulePanelDisplayButtons.find( ( button ) => button.getAttribute( 'aria-controls' ) === panelId ) || null;

	return rulePanelDisplayButton;
};

/**
 * Capture stable focus context for the issue being dismissed or reopened.
 *
 * @param {HTMLElement|null} submitButton The dismiss or reopen submit button.
 * @return {Object|null} The dismissal focus context.
 */
export const captureDismissIssueFocusContext = ( submitButton ) => {
	const issueRecord = submitButton?.closest( ISSUE_RECORD_SELECTOR );
	const rulePanel = issueRecord?.closest( RULE_PANEL_SELECTOR );
	const issueId = submitButton?.dataset?.id;

	if ( ! issueRecord || ! rulePanel || ! issueId ) {
		return null;
	}

	return {
		issueId: String( issueId ),
		rulePanelId: rulePanel.id,
	};
};

/**
 * Find an issue's dismiss button by its issue ID.
 *
 * @param {Document}    root    The document containing the metabox.
 * @param {string|null} issueId The issue ID.
 * @return {HTMLElement|null} The issue button.
 */
const findIssueDismissBtn = ( root, issueId ) => {
	const issue = root.getElementById( ISSUE_RECORD_ID_PREFIX + issueId );

	const dismissBtn = issue?.querySelector( ISSUE_RECORD_DISMISS_BUTTON ) || null;

	return dismissBtn;
};

/**
 * Open a panel and update its controlling button's expanded state.
 *
 * @param {HTMLElement|null} panel  The panel to open.
 * @param {HTMLElement|null} button The button controlling the panel.
 */
const expandPanel = ( panel, button ) => {
	if ( ! panel ) {
		return;
	}

	panel.style.display = 'block';
	button?.setAttribute( 'aria-expanded', 'true' );
};

/**
 * Expand the acted rule and restore focus after its markup is replaced.
 *
 * @param {Object|null} context The dismissal focus context.
 * @param {Document}    root    The document containing the metabox.
 * @return {HTMLElement|null} The focused element, or null.
 */
export const restoreDismissIssueFocus = ( context, root = document ) => {
	if ( ! context ) {
		return null;
	}

	const rulePanel = root.getElementById( context.rulePanelId );
	const ruleDisplayBtn = findRuleDisplayBtn( root, context.rulePanelId );

	// Dismissed in the issue details modal: back to the button that opened it (Details, Dismiss or
	// Fix) for that issue, with its rule open. Details if that button is gone.
	if ( ISSUE_BUTTONS[ context.focus ] ) {
		expandPanel( rulePanel, ruleDisplayBtn );
		if ( rulePanel ) {
			ruleDisplayBtn?.closest( RULE_TITLE_SELECTOR )?.classList.add( 'active' );
		}
		const findButton = ( kind ) => Array.from( root.querySelectorAll( ISSUE_BUTTONS[ kind ].selector ) )
			.find( ( button ) => button.dataset.issueId === context.issueId && ! button.hidden ) || null;
		const button = findButton( context.focus ) || findButton( 'details' );
		button?.focus();
		return button;
	}

	const rulePanelIgnore = root.getElementById( ISSUE_RECORD_IGNORE_PREFIX + context.issueId );
	const issueIgnoreBtn = rulePanelIgnore?.closest( ISSUE_RECORD_SELECTOR )?.querySelector( ISSUE_RECORD_IGNORE_BUTTON );

	expandPanel( rulePanel, ruleDisplayBtn );
	expandPanel( rulePanelIgnore, issueIgnoreBtn );

	if ( rulePanel ) {
		// Keep the rule title's visual state in sync with the open panel.
		ruleDisplayBtn?.closest( RULE_TITLE_SELECTOR )?.classList.add( 'active' );
	}

	const focusTarget = findIssueDismissBtn( root, context.issueId );

	focusTarget?.focus();

	return focusTarget;
};
