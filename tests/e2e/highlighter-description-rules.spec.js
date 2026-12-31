/**
 * Highlighter description — warning rules, severity badges and WCAG labels.
 *
 * Every other highlighter fixture uses error rules, so the warning branch of the
 * description (badge text, breakdown wording, severity mapping) was untested. The
 * severity and WCAG values come from the PHP rule metadata, which means a mismatch
 * between a JS rule id and its PHP class shows up here as a missing badge.
 */
const { test, expect } = require( '@playwright/test' );
const {
	createPost,
	deletePost,
	seedIssues,
	getIssues,
	openHighlighter,
	openHighlighterPanel,
	ensureScannablePostTypes,
	restoreOptionSnapshot,
	attemptAll,
} = require( './e2e-fixtures' );

const PREFIX = 'edac-warn';

/**
 * Two warning rules with different severities.
 *
 * @return {Array} Violations.
 */
function violations() {
	return [
		{
			ruleId: 'link_blank',
			impact: 'warning',
			html: `<a id="${ PREFIX }-blank" href="https://example.com" target="_blank">External</a>`,
			selector: `#${ PREFIX }-blank`,
		},
		{
			ruleId: 'empty_paragraph_tag',
			impact: 'warning',
			html: `<p id="${ PREFIX }-empty"></p>`,
			selector: `#${ PREFIX }-empty`,
		},
	];
}

test.describe( 'highlighter description for warning rules', () => {
	let snapshot;
	let fixture;
	let rows;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		snapshot = await ensureScannablePostTypes( page );
		fixture = await createPost( page, {
			title: `Warnings fixture ${ Date.now() }`,
			content: [
				'<h1>Warnings fixture</h1>',
				`<a id="${ PREFIX }-blank" href="https://example.com" target="_blank">External</a>`,
				`<p id="${ PREFIX }-empty"></p>`,
			].join( '' ),
		} );
		const seeded = await seedIssues( page, fixture.id, violations() );
		expect( seeded.body?.success ).toBe( true );
		rows = await getIssues( page, fixture.id );
		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		const page = await browser.newPage();
		try {
			await attemptAll( [
				() => deletePost( page, fixture?.id ),
				() => restoreOptionSnapshot( page, snapshot ),
			] );
		} finally {
			await page.close();
		}
	} );

	/**
	 * Open the panel and select the issue for a selector.
	 *
	 * @param {Object} page     Playwright page.
	 * @param {string} selector Seeded selector.
	 */
	async function select( page, selector ) {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );

		const row = rows.find( ( item ) => item.selector === selector );
		expect( row, `stored row for ${ selector }` ).toBeTruthy();

		const tooltip = page.locator( `.edac-highlight-btn[data-id="${ row.id }"]` );
		await tooltip.waitFor( { state: 'attached', timeout: 120_000 } );
		await tooltip.dispatchEvent( 'click' );
		await expect( page.locator( '.edac-highlight-panel-description-title-text' ) ).not.toBeEmpty();
	}

	test( 'a warning rule gets the Needs Review badge', async ( { page } ) => {
		await select( page, `#${ PREFIX }-blank` );
		const badge = page.locator( '.edac-highlight-panel-description-title .edac-badge--warning' );
		await expect( badge ).toBeAttached();
		await expect( badge ).toContainText( 'Needs Review' );
	} );

	test( 'a warning rule uses the warning marker style', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );

		const row = rows.find( ( item ) => item.selector === `#${ PREFIX }-blank` );
		await expect( page.locator( `.edac-highlight-btn[data-id="${ row.id }"]` ) ).toHaveClass(
			/edac-highlight-btn-warning/
		);
	} );

	test( 'the severity badge names the rule’s severity', async ( { page } ) => {
		await select( page, `#${ PREFIX }-blank` );
		await expect( page.locator( '.edac-badge--severity-medium' ) ).toContainText( 'Medium' );
	} );

	test( 'a lower-severity rule gets the low badge', async ( { page } ) => {
		await select( page, `#${ PREFIX }-empty` );
		await expect( page.locator( '.edac-badge--severity-low' ) ).toContainText( 'Low' );
	} );

	test( 'the WCAG reference carries the rule’s success criterion', async ( { page } ) => {
		await select( page, `#${ PREFIX }-blank` );
		await expect( page.locator( '.edac-highlight-panel-description-wcag' ) ).toContainText( '3.2.2' );
	} );

	test( 'the WCAG label is a heading for screen-reader navigation', async ( { page } ) => {
		await select( page, `#${ PREFIX }-blank` );
		const label = page.locator( '.edac-highlight-panel-description-wcag-label' ).first();
		await expect( label ).toHaveAttribute( 'role', 'heading' );
		await expect( label ).toHaveAttribute( 'aria-level', '4' );
	} );

	test( 'the summary counts warnings separately from problems', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );

		const breakdown = page.locator( '.edac-highlight-summary-breakdown' );
		await expect( breakdown ).toContainText( '2 Need Review' );
		await expect( breakdown ).toContainText( '0 Problems' );
	} );

	test( 'the total counts both warnings', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		await expect( page.locator( '.edac-highlight-summary-total' ) ).toContainText( '2 issues found' );
	} );
} );
