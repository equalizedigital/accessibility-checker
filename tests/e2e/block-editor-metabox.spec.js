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
	attemptAll,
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
		try {
			await attemptAll( [
				() => deletePost( page, fixture?.id ),
				() => restoreOptionSnapshot( page, metaboxSnapshot ),
				() => restoreOptionSnapshot( page, snapshot ),
			] );
		} finally {
			await page.close();
		}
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

	test( 'the metabox renders its tablist, names and initial status state', async ( { page } ) => {
		await openEditor( page );

		await test.step( 'the metabox renders a tablist', async () => {
			await expect( page.locator( '#edac-tabs ul[role="tablist"]' ) ).toBeVisible();
		} );

		await test.step( 'the tablist is labelled', async () => {
			await expect( page.locator( '#edac-tabs ul[role="tablist"]' ) ).toHaveAttribute(
				'aria-labelledby',
				'edac-tabs-label'
			);
		} );

		await test.step( 'the three panels are named in plain language', async () => {
			await expect( page.locator( '#edac-summary-tab' ) ).toHaveText( 'Accessibility Status' );
			await expect( page.locator( '#edac-details-tab' ) ).toHaveText( 'Accessibility Analysis' );
			await expect( page.locator( '#edac-readability-tab' ) ).toHaveText( 'Readability Analysis' );
		} );

		await test.step( 'the status panel is selected when the metabox opens', async () => {
			await expect( page.locator( '#edac-summary-tab' ) ).toHaveAttribute( 'aria-selected', 'true' );
			await expect( page.locator( '#edac-summary-panel' ) ).toBeVisible();
		} );
	} );

	test( 'tab clicks, keyboard navigation, details content and status progress work', async ( { page } ) => {
		await openEditor( page );
		// Wait for the editor's on-open scan to save so it stops resetting the selected tab.
		await expect( page.locator( '#edac-clear-issues-button' ) ).toBeEnabled( { timeout: 240_000 } );

		await test.step( 'clicking the analysis tab reveals the details panel', async () => {
			await page.locator( '#edac-details-tab' ).click();
			await expect( page.locator( '#edac-details-tab' ) ).toHaveAttribute( 'aria-selected', 'true' );
			await expect( page.locator( '#edac-details-panel' ) ).toBeVisible();
			await expect( page.locator( '#edac-summary-panel' ) ).toBeHidden();
		} );

		await test.step( 'the details panel lists the empty button rule', async () => {
			await expect( page.locator( '#edac-details-rule-heading-empty_button' ) ).toContainText(
				'Empty Button',
				{ timeout: 180_000 }
			);
		} );

		await test.step( 'the details panel links each issue to the page', async () => {
			await page.locator( '.edac-details-rule-records-record-actions-highlight-front' ).first().waitFor( {
				state: 'attached',
				timeout: 180_000,
			} );

			await expect(
				page.locator( '.edac-details-rule-records-record-actions-highlight-front' ).first()
			).toHaveAttribute( 'href', /edac=\d+/ );
		} );

		await test.step( 'the details panel offers an ignore control', async () => {
			await page.locator( '.edac-details-rule-records-record-actions-ignore' ).first().waitFor( {
				state: 'attached',
				timeout: 180_000,
			} );

			await expect( page.locator( '.edac-details-rule-records-record-actions-ignore' ).first() ).toHaveAttribute(
				'aria-expanded',
				'false'
			);
		} );

		await test.step( 'the status panel exposes a progress indicator', async () => {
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

		await test.step( 'clicking the readability tab reveals its panel', async () => {
			await page.locator( '#edac-readability-tab' ).click();
			await expect( page.locator( '#edac-readability-panel' ) ).toBeVisible();
			await expect( page.locator( '#edac-readability-tab' ) ).toHaveAttribute( 'aria-selected', 'true' );
		} );

		await test.step( 'ArrowRight moves to the next tab', async () => {
			await page.locator( '#edac-summary-tab' ).focus();
			await page.keyboard.press( 'ArrowRight' );
			await expect( page.locator( '#edac-details-tab' ) ).toHaveAttribute( 'aria-selected', 'true' );
		} );

		await test.step( 'ArrowLeft from the first tab wraps to the last', async () => {
			await page.locator( '#edac-summary-tab' ).focus();
			await page.keyboard.press( 'ArrowLeft' );
			await expect( page.locator( '#edac-readability-tab' ) ).toHaveAttribute( 'aria-selected', 'true' );
		} );

		await test.step( 'Home returns to the first tab', async () => {
			await page.locator( '#edac-details-tab' ).click();
			await page.locator( '#edac-details-tab' ).focus();
			await page.keyboard.press( 'Home' );
			await expect( page.locator( '#edac-summary-tab' ) ).toHaveAttribute( 'aria-selected', 'true' );
		} );

		await test.step( 'End moves to the last tab', async () => {
			await page.locator( '#edac-summary-tab' ).focus();
			await page.keyboard.press( 'End' );
			await expect( page.locator( '#edac-readability-tab' ) ).toHaveAttribute( 'aria-selected', 'true' );
		} );
	} );

	test( 'clear issues waits for the scan, asks for confirmation and deletes the stored rows', async ( { page } ) => {
		await openEditor( page );

		await test.step( 'clear issues is disabled until a scan has completed', async () => {
			// The editor scans on open; the button is only enabled once that scan's save
			// event has been received.
			await expect( page.locator( '#edac-clear-issues-button' ) ).toBeEnabled( { timeout: 240_000 } );
		} );

		await test.step( 'clear issues asks for confirmation', async () => {
			const message = new Promise( ( resolve ) => {
				page.once( 'dialog', ( dialog ) => {
					resolve( dialog.message() );
					dialog.dismiss();
				} );
			} );
			await page.locator( '#edac-clear-issues-button' ).click();

			expect( await message ).toContain( 'This will clear all issues for this post' );
		} );

		await test.step( 'confirming clear issues deletes the stored rows', async () => {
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
	} );
} );
