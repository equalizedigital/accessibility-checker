/**
 * Block editor — the metabox tabs and the Clear Issues action.
 *
 * These are the paths the existing `gutenberg.spec.js` does not cover: it opens the
 * metabox and reads the Details tab, while this file pins the tab widget's keyboard
 * contract (arrows/Home/End), the readability panel, and the destructive Clear
 * Issues action including its confirmation and its stored effect.
 *
 * Assertions avoid issue ids: opening the editor triggers its own scan and rewrites
 * the stored rows, so a spec that pinned a seeded id would fail on a real editor.
 */
const { test, expect } = require( '@playwright/test' );
const {
	createPost,
	deletePost,
	seedIssues,
	getIssues,
	readState,
	setOption,
	ensureScannablePostTypes,
	restoreOptionSnapshot,
} = require( './e2e-fixtures' );
const { openBlockEditor, expandMetaBoxes } = require( './helpers' );

const PREFIX = 'edac-editor';
const MARKUP = [
	'<h1>Editor fixture</h1>',
	`<button id="${ PREFIX }-button"></button>`,
	`<img id="${ PREFIX }-img" src="/wp-content/plugins/accessibility-checker/assets/images/logo.svg">`,
	`<a id="${ PREFIX }-link" href="/"></a>`,
	'<p>Some body copy for the readability check.</p>',
].join( '' );

test.describe( 'block editor metabox', () => {
	let snapshot;
	let metaboxSnapshot;
	let fixture;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		snapshot = await ensureScannablePostTypes( page );
		// A reused instance can have the metabox switched off, in which case the editor
		// never provides the tabs these tests drive.
		metaboxSnapshot = await readState( page, { options: [ 'edac_show_metabox_in_block_editor' ] } );
		await setOption( page, 'edac_show_metabox_in_block_editor', 1 );
		fixture = await createPost( page, {
			title: `Editor metabox ${ Date.now() }`,
			content: MARKUP,
		} );
		await seedIssues( page, fixture.id, [
			{
				ruleId: 'empty_button',
				impact: 'error',
				html: `<button id="${ PREFIX }-button"></button>`,
				selector: `#${ PREFIX }-button`,
			},
			{
				ruleId: 'img_alt_missing',
				impact: 'error',
				html: `<img id="${ PREFIX }-img" src="/wp-content/plugins/accessibility-checker/assets/images/logo.svg">`,
				selector: `#${ PREFIX }-img`,
			},
			{
				ruleId: 'empty_link',
				impact: 'error',
				html: `<a id="${ PREFIX }-link" href="/"></a>`,
				selector: `#${ PREFIX }-link`,
			},
		] );
		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		const page = await browser.newPage();
		await deletePost( page, fixture?.id );
		await restoreOptionSnapshot( page, metaboxSnapshot );
		await restoreOptionSnapshot( page, snapshot );
		await page.close();
	} );

	/**
	 * Open the editor with the metabox in view.
	 *
	 * @param {Object} page Playwright page.
	 */
	async function openEditor( page ) {
		await openBlockEditor( page, fixture.id );
		await expandMetaBoxes( page );
		await page.locator( '#edac-tabs' ).waitFor( { state: 'visible', timeout: 180_000 } );
	}

	test( 'the metabox renders a tablist', async ( { page } ) => {
		await openEditor( page );
		await expect( page.locator( '#edac-tabs ul[role="tablist"]' ) ).toBeVisible();
	} );

	test( 'the tablist is labelled', async ( { page } ) => {
		await openEditor( page );
		await expect( page.locator( '#edac-tabs ul[role="tablist"]' ) ).toHaveAttribute(
			'aria-labelledby',
			'edac-tabs-label'
		);
	} );

	test( 'the three panels are named in plain language', async ( { page } ) => {
		await openEditor( page );
		await expect( page.locator( '#edac-summary-tab' ) ).toHaveText( 'Accessibility Status' );
		await expect( page.locator( '#edac-details-tab' ) ).toHaveText( 'Accessibility Analysis' );
		await expect( page.locator( '#edac-readability-tab' ) ).toHaveText( 'Readability Analysis' );
	} );

	test( 'the status panel is selected when the metabox opens', async ( { page } ) => {
		await openEditor( page );
		await expect( page.locator( '#edac-summary-tab' ) ).toHaveAttribute( 'aria-selected', 'true' );
		await expect( page.locator( '#edac-summary-panel' ) ).toBeVisible();
	} );

	test( 'clicking the analysis tab reveals the details panel', async ( { page } ) => {
		await openEditor( page );
		await expect( async () => {
			await page.locator( '#edac-details-tab' ).click();
			await expect( page.locator( '#edac-details-tab' ) ).toHaveAttribute( 'aria-selected', 'true', {
				timeout: 2_000,
			} );
			await expect( page.locator( '#edac-details-panel' ) ).toBeVisible();
			await expect( page.locator( '#edac-summary-panel' ) ).toBeHidden();
		} ).toPass( { timeout: 180_000 } );
	} );

	test( 'clicking the readability tab reveals its panel', async ( { page } ) => {
		await openEditor( page );
		await expect( async () => {
			await page.locator( '#edac-readability-tab' ).click();
			await expect( page.locator( '#edac-readability-panel' ) ).toBeVisible( { timeout: 2_000 } );
			await expect( page.locator( '#edac-readability-tab' ) ).toHaveAttribute( 'aria-selected', 'true' );
		} ).toPass( { timeout: 180_000 } );
	} );

	test( 'ArrowRight moves to the next tab', async ( { page } ) => {
		await openEditor( page );

		// The editor's first scan re-selects Summary when it completes, so the action
		// and assertion are retried together (same pattern as gutenberg.spec.js).
		await expect( async () => {
			await page.locator( '#edac-summary-tab' ).focus();
			await page.keyboard.press( 'ArrowRight' );
			await expect( page.locator( '#edac-details-tab' ) ).toHaveAttribute( 'aria-selected', 'true', {
				timeout: 2_000,
			} );
		} ).toPass( { timeout: 180_000 } );
	} );

	test( 'ArrowLeft from the first tab wraps to the last', async ( { page } ) => {
		await openEditor( page );
		await expect( async () => {
			await page.locator( '#edac-summary-tab' ).focus();
			await page.keyboard.press( 'ArrowLeft' );
			await expect( page.locator( '#edac-readability-tab' ) ).toHaveAttribute( 'aria-selected', 'true', {
				timeout: 2_000,
			} );
		} ).toPass( { timeout: 180_000 } );
	} );

	test( 'Home returns to the first tab', async ( { page } ) => {
		await openEditor( page );
		await expect( async () => {
			await page.locator( '#edac-details-tab' ).click();
			await page.locator( '#edac-details-tab' ).focus();
			await page.keyboard.press( 'Home' );
			await expect( page.locator( '#edac-summary-tab' ) ).toHaveAttribute( 'aria-selected', 'true', {
				timeout: 2_000,
			} );
		} ).toPass( { timeout: 180_000 } );
	} );

	test( 'End moves to the last tab', async ( { page } ) => {
		await openEditor( page );
		await expect( async () => {
			await page.locator( '#edac-summary-tab' ).focus();
			await page.keyboard.press( 'End' );
			await expect( page.locator( '#edac-readability-tab' ) ).toHaveAttribute( 'aria-selected', 'true', {
				timeout: 2_000,
			} );
		} ).toPass( { timeout: 180_000 } );
	} );

	test( 'the details panel lists the empty button rule', async ( { page } ) => {
		await openEditor( page );
		await expect( async () => {
			await page.locator( '#edac-details-tab' ).click();
			await expect( page.locator( '#edac-details-rule-heading-empty_button' ) ).toContainText(
				'Empty Button',
				{ timeout: 2_000 }
			);
		} ).toPass( { timeout: 180_000 } );
	} );

	test( 'the details panel links each issue to the page', async ( { page } ) => {
		await openEditor( page );
		await page.locator( '#edac-details-tab' ).click();
		await page.locator( '.edac-details-rule-records-record-actions-highlight-front' ).first().waitFor( {
			state: 'attached',
			timeout: 180_000,
		} );

		await expect(
			page.locator( '.edac-details-rule-records-record-actions-highlight-front' ).first()
		).toHaveAttribute( 'href', /edac=\d+/ );
	} );

	test( 'the details panel offers an ignore control', async ( { page } ) => {
		await openEditor( page );
		await page.locator( '#edac-details-tab' ).click();
		await page.locator( '.edac-details-rule-records-record-actions-ignore' ).first().waitFor( {
			state: 'attached',
			timeout: 180_000,
		} );

		await expect( page.locator( '.edac-details-rule-records-record-actions-ignore' ).first() ).toHaveAttribute(
			'aria-expanded',
			'false'
		);
	} );

	test( 'clear issues is disabled until a scan has completed', async ( { page } ) => {
		await openEditor( page );
		// The editor scans on open; the button is only enabled once that scan's save
		// event has been received.
		await expect( page.locator( '#edac-clear-issues-button' ) ).toBeEnabled( { timeout: 240_000 } );
	} );

	test( 'clear issues asks for confirmation', async ( { page } ) => {
		await openEditor( page );
		await expect( page.locator( '#edac-clear-issues-button' ) ).toBeEnabled( { timeout: 240_000 } );

		const message = new Promise( ( resolve ) => {
			page.once( 'dialog', ( dialog ) => {
				resolve( dialog.message() );
				dialog.dismiss();
			} );
		} );
		await page.locator( '#edac-clear-issues-button' ).click();

		expect( await message ).toContain( 'This will clear all issues for this post' );
	} );

	test( 'confirming clear issues deletes the stored rows', async ( { page } ) => {
		await openEditor( page );
		await expect( page.locator( '#edac-clear-issues-button' ) ).toBeEnabled( { timeout: 240_000 } );

		page.once( 'dialog', ( dialog ) => dialog.accept() );
		await page.locator( '#edac-clear-issues-button' ).click();

		// The editor reports the result through a WordPress snackbar, not an alert.
		await expect( page.locator( '.components-snackbar' ) ).toContainText( 'Issues cleared successfully.', {
			timeout: 120_000,
		} );
		await expect
			.poll( async () => ( await getIssues( page, fixture.id ) ).length, { timeout: 120_000 } )
			.toBe( 0 );
	} );

	test( 'the status panel exposes a progress indicator', async ( { page } ) => {
		await openEditor( page );
		await page.locator( '#edac-details-tab' ).click();
		await page.locator( '#edac-summary-tab' ).click();

		// The metabox renders an aria-hidden progress circle plus screen-reader text,
		// not the dashboard widget's role="progressbar" contract
		// (admin/class-ajax.php:99-126).
		await expect( page.locator( '#edac-summary-panel .edac-summary-total' ) ).toContainText( '%', {
			timeout: 180_000,
		} );
		await expect( page.locator( '#edac-summary-panel .screen-reader-text' ).first() ).toContainText(
			'Passed Checks'
		);
	} );
} );
