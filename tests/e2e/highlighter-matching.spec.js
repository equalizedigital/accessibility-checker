/**
 * Front-end highlighter — element matching.
 *
 * The highlighter matches a stored issue to a live element in three ordered
 * strategies (selector, ancestry, normalised outer HTML). These specs pin that
 * order, the fallbacks, and what the user is told when a match is impossible,
 * because a silent strategy change is invisible until someone's stored report
 * stops pointing at anything.
 *
 * Issue ids come from the REST rows, not from list position: a spec that assumes
 * order breaks the moment the issues query ordering changes, and the failure then
 * looks like a matching bug.
 */
/* global Buffer */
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

const MARKUP = [
	'<main id="edac-main">',
	'<h1>Matching fixture</h1>',
	'<p>Body copy.</p>',
	'<img id="edac-target-img" src="/wp-content/plugins/accessibility-checker/assets/images/logo.svg">',
	'<button id="edac-target-button"></button>',
	'<a id="edac-target-link" href="/"></a>',
	'<div class="edac-dup">first duplicate</div>',
	'<div class="edac-dup">second duplicate</div>',
	'<button class="edac-html-only">html only</button>',
	'<span id="edac-hidden" style="display:none">hidden</span>',
	'<span id="edac-invisible" style="visibility:hidden;display:inline-block;width:40px;height:20px">invisible</span>',
	'<span id="edac-tiny" style="display:inline-block;width:6px;height:2px"></span>',
	'<div style="height:1500px" aria-hidden="true"></div>',
	'<button id="edac-far"></button>',
	'</main>',
].join( '' );

/**
 * The violation set for the matching fixture.
 *
 * Each entry is distinguishable after seeding by its selector, which is how the
 * specs find the one they care about without depending on row order.
 *
 * @return {Array} Violations.
 */
function violations() {
	return [
		{
			ruleId: 'empty_button',
			impact: 'error',
			html: '<button id="edac-target-button"></button>',
			selector: '#edac-target-button',
			ancestry: '#edac-target-button',
		},
		{
			// Selector and ancestry disagree: the selector must win.
			ruleId: 'empty_link',
			impact: 'error',
			html: '<a id="edac-target-link" href="/"></a>',
			selector: '#edac-target-link',
			ancestry: '#edac-target-button',
		},
		{
			// No selector at all, so the ancestry strategy is the only one left.
			ruleId: 'img_alt_missing',
			impact: 'error',
			html: '<img src="/wp-content/plugins/accessibility-checker/assets/images/logo.svg">',
			ancestry: '#edac-target-img',
		},
		{
			// Neither selector nor ancestry, but the markup is on the page. The stored
			// HTML has different attribute order and whitespace from the live element,
			// which is what the normalised comparison has to absorb.
			ruleId: 'empty_heading_tag',
			impact: 'error',
			html: '<button   class="edac-html-only"  >\n  html only\n</button>',
		},
		{
			// Nothing on the page matches this at all.
			ruleId: 'empty_button',
			impact: 'error',
			html: '<button id="edac-not-on-page"></button>',
			selector: '#edac-not-on-page',
		},
		{
			ruleId: 'empty_button',
			impact: 'error',
			html: '<span id="edac-hidden">hidden</span>',
			selector: '#edac-hidden',
		},
		{
			ruleId: 'empty_button',
			impact: 'error',
			html: '<span id="edac-invisible">invisible</span>',
			selector: '#edac-invisible',
		},
		{
			ruleId: 'empty_button',
			impact: 'error',
			html: '<span id="edac-tiny"></span>',
			selector: '#edac-tiny',
		},
		{
			// Far enough down the page that selecting it has to scroll.
			ruleId: 'empty_button',
			impact: 'error',
			html: '<button id="edac-far"></button>',
			selector: '#edac-far',
		},
		{
			// First of two identical elements, matched by class.
			ruleId: 'empty_button',
			impact: 'error',
			html: '<div class="edac-dup">first duplicate</div>',
			selector: '.edac-dup',
		},
	];
}

test.describe( 'highlighter element matching', () => {
	let snapshot;
	let fixture;
	let rows;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		snapshot = await ensureScannablePostTypes( page );
		fixture = await createPost( page, {
			title: `Highlighter matching fixture ${ Date.now() }`,
			content: MARKUP,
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
	 * The stored row for a selector.
	 *
	 * @param {string} selector Selector used when seeding.
	 * @return {Object} Row.
	 */
	function rowFor( selector ) {
		const row = rows.find(
			( item ) =>
				item.selector === selector || ( ! item.selector && ( item.ancestry || '' ).includes( selector.slice( 1 ) ) )
		);
		if ( ! row ) {
			throw new Error( `No seeded row for ${ selector }.` );
		}
		return row;
	}

	/**
	 * Open the panel and click the tooltip for a stored issue.
	 *
	 * @param {Object} page     Playwright page.
	 * @param {string} selector Seeded selector.
	 * @return {Promise<Object>} Tooltip locator.
	 */
	async function selectBySelector( page, selector ) {
		const row = rowFor( selector );
		const tooltip = page.locator( `.edac-highlight-btn[data-id="${ row.id }"]` );
		await tooltip.waitFor( { state: 'attached', timeout: 120_000 } );
		await tooltip.dispatchEvent( 'click' );
		await expect( page.locator( '.edac-highlight-panel-description-title-text' ) ).not.toBeEmpty();
		return tooltip;
	}

	test( 'the highlighter matches by selector, ancestry and normalised HTML', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );

		await test.step( 'matches an element by its stored selector', async () => {
			await selectBySelector( page, '#edac-target-button' );
			await expect( page.locator( '#edac-target-button' ) ).toHaveClass( /edac-highlight-element-selected/ );
		} );

		await test.step( 'prefers the selector when the ancestry points elsewhere', async () => {
			await selectBySelector( page, '#edac-target-link' );
			await expect( page.locator( '#edac-target-link' ) ).toHaveClass( /edac-highlight-element-selected/ );
			await expect( page.locator( '#edac-target-button' ) ).not.toHaveClass( /edac-highlight-element-selected/ );
		} );

		await test.step( 'falls back to the ancestry when no selector is stored', async () => {
			const row = rows.find( ( item ) => ( item.ancestry || '' ).includes( 'edac-target-img' ) );
			expect( row ).toBeTruthy();
			const tooltip = page.locator( `.edac-highlight-btn[data-id="${ row.id }"]` );
			await tooltip.waitFor( { state: 'attached', timeout: 120_000 } );
			await tooltip.dispatchEvent( 'click' );

			await expect( page.locator( '#edac-target-img' ) ).toHaveClass( /edac-highlight-element-selected/ );
		} );

		await test.step( 'falls back to normalised outer HTML when neither selector nor ancestry is stored', async () => {
			const htmlRow = rows.find( ( row ) => row.object.includes( 'edac-html-only' ) );
			const tooltip = page.locator( `.edac-highlight-btn[data-id="${ htmlRow.id }"]` );
			await tooltip.waitFor( { state: 'attached', timeout: 120_000 } );
			await tooltip.dispatchEvent( 'click' );

			// The element is still matched, which is what proves the comparison is
			// normalised rather than a byte-for-byte outerHTML equality check.
			await expect( page.locator( '.edac-html-only' ) ).toHaveClass( /edac-highlight-element-selected/ );
		} );
	} );

	test( 'an unmatched issue reports its notice, rule title and flagged title container', async ( { page } ) => {
		const missingRow = rowFor( '#edac-not-on-page' );
		await openHighlighter(
			page,
			`${ fixture.link }${ fixture.link.includes( '?' ) ? '&' : '?' }edac=${ missingRow.id }`
		);
		await page.waitForSelector( '#edac-highlight-panel-controls', { state: 'visible', timeout: 120_000 } );

		await test.step( 'an issue that matches nothing is reported as not found on the page', async () => {
			await expect( page.locator( '.edac-highlight-panel-description-notice' ) ).toHaveText(
				'The element was not found on the page.'
			);
		} );

		await test.step( 'an unmatched issue still renders its rule title', async () => {
			await expect( page.locator( '.edac-highlight-panel-description-title-text' ) ).toHaveText( 'Empty Button' );
		} );

		await test.step( 'the title container is flagged when it carries a notice', async () => {
			await expect( page.locator( '.edac-highlight-panel-description-title' ) ).toHaveClass(
				/edac-highlight-panel-description-title--has-notice/
			);
		} );
	} );

	test( 'a matched but invisible element is reported as not visible', async ( { page } ) => {
		const hiddenRow = rowFor( '#edac-invisible' );
		await openHighlighter(
			page,
			`${ fixture.link }${ fixture.link.includes( '?' ) ? '&' : '?' }edac=${ hiddenRow.id }`
		);
		await page.waitForSelector( '#edac-highlight-panel-controls', { state: 'visible', timeout: 120_000 } );

		await expect( page.locator( '.edac-highlight-panel-description-notice' ) ).toContainText(
			'not visible'
		);
	} );

	// PROBABLE BUG: selecting a zero-width display:none element adds -min-width (display:inline-block !important) before the visibility check, so no notice shows.
	test.fixme( 'a matched display:none element is reported as not visible', async ( { page } ) => {
		const hiddenRow = rowFor( '#edac-hidden' );
		await openHighlighter(
			page,
			`${ fixture.link }${ fixture.link.includes( '?' ) ? '&' : '?' }edac=${ hiddenRow.id }`
		);
		await page.waitForSelector( '#edac-highlight-panel-controls', { state: 'visible', timeout: 120_000 } );

		await expect( page.locator( '.edac-highlight-panel-description-notice' ) ).toContainText(
			'not visible'
		);
	} );

	test( 'tooltip semantics and selecting or clearing issue highlights', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
		const row = rowFor( '#edac-target-button' );
		const tooltip = page.locator( `.edac-highlight-btn[data-id="${ row.id }"]` );
		await tooltip.waitFor( { state: 'attached', timeout: 120_000 } );

		await test.step( 'a tooltip’s label names the rule and its position', async () => {
			await expect( tooltip ).toHaveAttribute( 'aria-label', /Open details for Empty Button, \d+ of \d+/ );
		} );

		await test.step( 'a tooltip is a dialog opener', async () => {
			await expect( page.locator( '.edac-highlight-btn' ).first() ).toHaveAttribute( 'aria-haspopup', 'dialog' );
		} );

		await test.step( 'a tooltip records which element it belongs to', async () => {
			await expect( tooltip ).toHaveAttribute( 'data-target-element', /.+/ );
		} );

		const first = await selectBySelector( page, '#edac-target-button' );
		await test.step( 'selecting an issue marks the element and its tooltip as selected', async () => {
			await expect( page.locator( '#edac-target-button' ) ).toHaveClass( /edac-highlight-element-selected/ );
			await expect( first ).toHaveClass( /edac-highlight-btn-selected/ );
		} );

		const second = await selectBySelector( page, '#edac-target-img' );
		await test.step( 'selecting another issue clears the previous element and tooltip highlight', async () => {
			await expect( page.locator( '#edac-target-button' ) ).not.toHaveClass( /edac-highlight-element-selected/ );
			await expect( page.locator( '#edac-target-img' ) ).toHaveClass( /edac-highlight-element-selected/ );
			await expect( first ).not.toHaveClass( /edac-highlight-btn-selected/ );
			await expect( second ).toHaveClass( /edac-highlight-btn-selected/ );
		} );
	} );

	test( 'off-screen, minimum-size and duplicate-element selections behave correctly', async ( { page } ) => {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );

		await test.step( 'selecting an off-screen issue scrolls its element into view', async () => {
			await selectBySelector( page, '#edac-far' );
			const box = await page.locator( '#edac-far' ).boundingBox();
			const viewport = page.viewportSize();
			expect( box ).not.toBeNull();
			expect( box.y ).toBeGreaterThanOrEqual( 0 );
			expect( box.y ).toBeLessThan( viewport.height );
		} );

		await selectBySelector( page, '#edac-tiny' );
		await test.step( 'a very narrow element gets the minimum-width helper class', async () => {
			await expect( page.locator( '#edac-tiny' ) ).toHaveClass( /edac-highlight-element-selected-min-width/ );
		} );

		await test.step( 'a very short element gets the minimum-height helper class', async () => {
			await expect( page.locator( '#edac-tiny' ) ).toHaveClass( /edac-highlight-element-selected-min-height/ );
		} );

		await test.step( 'two identical elements resolve to the first match', async () => {
			await selectBySelector( page, '.edac-dup' );
			const first = page.locator( '.edac-dup' ).first();
			const second = page.locator( '.edac-dup' ).nth( 1 );
			await expect( first ).toHaveClass( /edac-highlight-element-selected/ );
			await expect( second ).not.toHaveClass( /edac-highlight-element-selected/ );
		} );
	} );

	test( 'a landmark parameter highlights the landmark and its hidden label', async ( { page } ) => {
		const encoded = Buffer.from( '#edac-main', 'utf8' ).toString( 'base64' );
		await openHighlighter(
			page,
			`${ fixture.link }${ fixture.link.includes( '?' ) ? '&' : '?' }edac_landmark=${ encodeURIComponent( encoded ) }`
		);

		await test.step( 'a landmark parameter highlights the landmark element', async () => {
			await expect( page.locator( '#edac-main' ) ).toHaveClass( /edac-landmark-highlight/, { timeout: 120_000 } );
		} );

		const label = page.locator( '.edac-landmark-label' );
		await label.waitFor( { state: 'attached', timeout: 120_000 } );

		await test.step( 'a landmark highlight carries a visible label', async () => {
			await expect( label ).toContainText( 'Landmark:' );
		} );

		await test.step( 'a landmark label is hidden from assistive technology', async () => {
			await expect( label ).toHaveAttribute( 'aria-hidden', 'true' );
		} );
	} );

	test( 'highlighting a second landmark removes the first label', async ( { page } ) => {
		const first = Buffer.from( '#edac-main', 'utf8' ).toString( 'base64' );
		const second = Buffer.from( '#edac-target-button', 'utf8' ).toString( 'base64' );

		await openHighlighter(
			page,
			`${ fixture.link }${ fixture.link.includes( '?' ) ? '&' : '?' }edac_landmark=${ encodeURIComponent( first ) }`
		);
		await page.locator( '.edac-landmark-label' ).waitFor( { state: 'attached', timeout: 120_000 } );

		await page.goto(
			`${ fixture.link }${ fixture.link.includes( '?' ) ? '&' : '?' }edac_landmark=${ encodeURIComponent( second ) }`,
			{ waitUntil: 'domcontentloaded' }
		);

		await expect( page.locator( '.edac-landmark-label' ) ).toHaveCount( 1, { timeout: 120_000 } );
	} );
} );
