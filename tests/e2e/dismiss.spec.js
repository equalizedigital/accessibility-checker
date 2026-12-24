/**
 * Dismissing an issue from the meta box Details tab: its Dismiss button opens the issue
 * details modal at the dismiss section, the dismissal persists, and it can be undone.
 */
const { test, expect } = require( '@playwright/test' );
const {
	sel,
	FIXTURE_CONTENT,
	createPage,
	deletePage,
	openBlockEditor,
	expandMetaBoxes,
} = require( './helpers' );

const DISMISS_BUTTON = '.edac-details-rule-records-record-actions-ignore';
const MODAL = '.edac-analysis__issue-modal';
const DISMISS_PANEL = '.edac-analysis__dismiss-panel';

/**
 * Open the Details tab and expand a rule until its first record's Dismiss button shows.
 *
 * The panel re-renders (and falls back to the Summary tab) when scan data arrives, and the
 * button is shown only once the metabox script finds the modal, so the whole sequence is
 * retried until the button is visible.
 *
 * @param {Object} page      Playwright page.
 * @param {string} ruleTitle Displayed rule title.
 * @return {Object} Locator for the rule's first record Dismiss button.
 */
async function openFirstRecord( page, ruleTitle ) {
	const title = page.locator( sel.detailsRuleTitle, { hasText: ruleTitle } ).first();
	const action = page.locator( '.edac-details-rule', { has: title } ).locator( DISMISS_BUTTON ).first();

	await expect( async () => {
		await page.locator( sel.detailsTab ).click();
		if ( ! ( await action.isVisible() ) ) {
			// Short, so a panel that has just switched tabs is retried instead of waited on.
			await title.click( { timeout: 2_000 } );
		}
		await expect( action ).toBeVisible( { timeout: 2_000 } );
	} ).toPass( { timeout: 120_000 } );

	return action;
}

/**
 * Load the editor, then open the modal from a rule's first Dismiss button.
 *
 * @param {Object} page      Playwright page.
 * @param {number} postId    The fixture page.
 * @param {string} ruleTitle Displayed rule title.
 * @return {{button: Object, panel: Object}} The Dismiss button and the modal's dismiss panel.
 */
async function openDismissPanel( page, postId, ruleTitle ) {
	await openBlockEditor( page, postId );
	await expandMetaBoxes( page );
	const button = await openFirstRecord( page, ruleTitle );
	await button.click();

	const panel = page.locator( MODAL ).locator( DISMISS_PANEL );
	await expect( panel ).toBeVisible( { timeout: 30_000 } );
	return { button, panel };
}

test.describe( 'dismissing an issue', () => {
	test.use( { viewport: { width: 1440, height: 1100 } } );

	let fixture;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		fixture = await createPage( page, { title: 'Dismiss fixture', content: FIXTURE_CONTENT } );
		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		const page = await browser.newPage();
		await deletePage( page, fixture.id );
		await page.close();
	} );

	test( 'dismisses in the issue modal with a reason, persists across reload, and can be undone', async ( { page } ) => {
		// The metabox has no dismiss panel of its own: its Dismiss button opens the modal's.
		let { button, panel } = await openDismissPanel( page, fixture.id, 'Empty Button' );
		await expect( page.locator( '.edac-details-rule-records-record-ignore' ) ).toHaveCount( 0 );

		await panel.getByLabel( /false positive/i ).check();
		await panel.locator( 'textarea' ).fill( 'e2e dismissal' );

		const dismissed = page.waitForResponse( ( res ) => /dismiss-issue\/\d+/.test( res.url() ) && res.request().method() === 'POST' );
		await panel.locator( 'form' ).getByRole( 'button', { name: 'Dismiss Issue', exact: true } ).click();
		expect( ( await dismissed ).status() ).toBe( 200 );

		// Reload: the issue comes back dismissed, with the reason and comment it was saved with.
		( { button, panel } = await openDismissPanel( page, fixture.id, 'Empty Button' ) );
		await expect( button ).toHaveClass( /\bactive\b/ );
		await expect( panel.getByRole( 'button', { name: /Issue Dismissed.*False positive/i } ) ).toBeVisible();
		await expect( panel.locator( '.edac-analysis__dismissed-comment-body' ) ).toHaveText( 'e2e dismissal' );

		// Undo, so the fixture goes back to its original state.
		const undone = page.waitForResponse( ( res ) => /dismiss-issue\/\d+/.test( res.url() ) && res.request().method() === 'POST' );
		await panel.getByRole( 'button', { name: 'Reopen Issue' } ).click();
		expect( ( await undone ).status() ).toBe( 200 );

		// Reload once more: the undo persisted, so the issue is dismissible again.
		( { button, panel } = await openDismissPanel( page, fixture.id, 'Empty Button' ) );
		await expect( button ).not.toHaveClass( /\bactive\b/ );
		await expect( panel.locator( 'form' ).getByRole( 'button', { name: 'Dismiss Issue', exact: true } ) ).toBeVisible();
	} );
} );
