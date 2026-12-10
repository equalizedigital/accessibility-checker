/**
 * Block editor — dismissing from the Details tab.
 *
 * This is the server-rendered ignore panel (`IgnoreUI::render_ignore_panel`) wired
 * up with jQuery: expand, choose a reason, submit, and the row is re-rendered in
 * place before the panel refreshes from a second AJAX call. The highlighter has its
 * own dismiss UI; this one is separate code and had no UI-level coverage.
 *
 * The issue id is read from the panel's own `aria-controls` value rather than from
 * a seeded row, because opening the editor runs a scan and rewrites the stored rows.
 */
const { test, expect } = require( '@playwright/test' );
const { createPost, deletePost, ensureScannablePostTypes, restoreOptionSnapshot } = require( './e2e-fixtures' );
const { openBlockEditor, expandMetaBoxes } = require( './helpers' );

const MARKUP = [
	'<h1>Ignore fixture</h1>',
	'<button id="ignore-button"></button>',
	'<img id="ignore-img" src="/wp-content/plugins/accessibility-checker/assets/images/logo.svg">',
	'<a id="ignore-link" href="/"></a>',
].join( '' );

test.describe( 'editor details ignore panel', () => {
	let snapshot;
	let fixture;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		snapshot = await ensureScannablePostTypes( page );
		fixture = await createPost( page, {
			title: `Ignore fixture ${ Date.now() }`,
			content: MARKUP,
		} );
		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		const page = await browser.newPage();
		await deletePost( page, fixture?.id );
		await restoreOptionSnapshot( page, snapshot );
		await page.close();
	} );

	/**
	 * Open the editor on the Details tab and wait for the first issue record.
	 *
	 * @param {Object} page Playwright page.
	 * @return {Promise<Object>} The first record's ignore button.
	 */
	async function openDetails( page ) {
		await openBlockEditor( page, fixture.id );
		await expandMetaBoxes( page );

		// The first scan re-selects Summary when it completes, so retry the tab click
		// and the wait together (gutenberg.spec.js uses the same pattern).
		await expect( async () => {
			await page.locator( '#edac-details-tab' ).click();
			await expect( page.locator( '.edac-details-rule-title-arrow' ).first() ).toBeVisible( {
				timeout: 2_000,
			} );
		} ).toPass( { timeout: 180_000 } );

		// Records live inside a collapsed rule panel (`display: none` until the
		// heading arrow is pressed), so expand the first rule before using it.
		const arrow = page.locator( '.edac-details-rule-title-arrow' ).first();
		if ( ( await arrow.getAttribute( 'aria-expanded' ) ) !== 'true' ) {
			await arrow.click();
		}

		const controls = await arrow.getAttribute( 'aria-controls' );
		const panel = page.locator( `#${ controls }` );
		const record = panel.locator( '.edac-details-rule-records-record' ).first();
		await record.waitFor( { state: 'visible', timeout: 120_000 } );

		return record.locator( '.edac-details-rule-records-record-actions-ignore' );
	}

	/**
	 * The issue id encoded in an ignore button's aria-controls.
	 *
	 * @param {Object} button Locator.
	 * @return {Promise<string>} Issue id.
	 */
	async function issueIdFor( button ) {
		const controls = await button.getAttribute( 'aria-controls' );
		const match = /record-ignore-(\d+)$/.exec( controls || '' );
		expect( match, `issue id in aria-controls (${ controls })` ).toBeTruthy();
		return match[ 1 ];
	}

	/**
	 * Read one stored row from inside the editor page.
	 *
	 * @param {Object} page    Playwright page.
	 * @param {string} issueId Issue id.
	 * @return {Promise<Object>} Row.
	 */
	async function storedRow( page, issueId ) {
		const nonce = await page.evaluate(
			() => window.edac_editor_app?.restNonce || window.edac_script_vars?.restNonce
		);
		const result = await page.evaluate(
			async ( args ) => {
				const res = await fetch( `/wp-json/edac-e2e/v1/issues?post_id=${ args.postId }`, {
					headers: { 'X-WP-Nonce': args.nonce },
					credentials: 'same-origin',
				} );
				return res.json();
			},
			{ postId: fixture.id, nonce }
		);
		return ( result.issues || [] ).find( ( row ) => String( row.id ) === String( issueId ) );
	}

	test( 'each issue row has an ignore control', async ( { page } ) => {
		const button = await openDetails( page );
		await expect( button ).toBeVisible();
	} );

	test( 'the ignore control is collapsed initially', async ( { page } ) => {
		const button = await openDetails( page );
		await expect( button ).toHaveAttribute( 'aria-expanded', 'false' );
	} );

	test( 'expanding reveals the ignore panel', async ( { page } ) => {
		const button = await openDetails( page );
		const issueId = await issueIdFor( button );
		await button.click();

		await expect( button ).toHaveAttribute( 'aria-expanded', 'true' );
		await expect( page.locator( `#edac-details-rule-records-record-ignore-${ issueId }` ) ).toBeVisible();
	} );

	test( 'the panel offers the three reasons with the first selected', async ( { page } ) => {
		const button = await openDetails( page );
		const issueId = await issueIdFor( button );
		await button.click();

		const panel = page.locator( `#edac-details-rule-records-record-ignore-${ issueId }` );
		await expect( panel.locator( 'input[type="radio"]' ) ).toHaveCount( 3 );
		await expect( panel.locator( `input[name="edac-ignore-reason-${ issueId }"]:checked` ) ).toHaveValue(
			'accessible'
		);
	} );

	test( 'the panel has a labelled comment field', async ( { page } ) => {
		const button = await openDetails( page );
		const issueId = await issueIdFor( button );
		await button.click();

		await expect(
			page.locator( `label[for="edac-details-rule-records-record-ignore-comment-${ issueId }"]` )
		).toHaveText( 'Comment' );
	} );

	test( 'dismissing marks the row and the stored issue', async ( { page } ) => {
		const button = await openDetails( page );
		const issueId = await issueIdFor( button );
		await button.click();

		const panel = page.locator( `#edac-details-rule-records-record-ignore-${ issueId }` );
		await panel.locator( `input[name="edac-ignore-reason-${ issueId }"][value="false_positive"]` ).check();
		await panel.locator( '.edac-details-rule-records-record-ignore-submit' ).click();

		await expect( button.locator( '.edac-details-rule-records-record-actions-ignore-label' ) ).toHaveText(
			'Dismissed',
			{ timeout: 120_000 }
		);
		await expect
			.poll( async () => String( ( await storedRow( page, issueId ) ).ignre ), { timeout: 120_000 } )
			.toBe( '1' );
	} );

	test( 'the submit control flips to reopen after dismissing', async ( { page } ) => {
		const button = await openDetails( page );
		const issueId = await issueIdFor( button );
		await button.click();

		const panel = page.locator( `#edac-details-rule-records-record-ignore-${ issueId }` );
		await panel.locator( '.edac-details-rule-records-record-ignore-submit' ).click();

		await expect( panel.locator( '.edac-details-rule-records-record-ignore-submit' ) ).toHaveAttribute(
			'data-action',
			'disable',
			{ timeout: 120_000 }
		);
	} );

	test( 'reopening restores the row and the stored flag', async ( { page } ) => {
		const button = await openDetails( page );
		const issueId = await issueIdFor( button );
		await button.click();

		const panel = page.locator( `#edac-details-rule-records-record-ignore-${ issueId }` );
		await panel.locator( '.edac-details-rule-records-record-ignore-submit' ).click();
		await expect( panel.locator( '.edac-details-rule-records-record-ignore-submit' ) ).toHaveAttribute(
			'data-action',
			'disable',
			{ timeout: 120_000 }
		);

		// The panel refresh after the first action re-renders the record, so the
		// panel starts collapsed again; reopen it before pressing reopen.
		if ( ( await button.getAttribute( 'aria-expanded' ) ) !== 'true' ) {
			await button.click();
		}
		await panel.locator( '.edac-details-rule-records-record-ignore-submit' ).click();
		await expect( panel.locator( '.edac-details-rule-records-record-ignore-submit' ) ).toHaveAttribute(
			'data-action',
			'enable',
			{ timeout: 120_000 }
		);
		await expect
			.poll( async () => String( ( await storedRow( page, issueId ) ).ignre ), { timeout: 120_000 } )
			.toBe( '0' );
	} );
} );
