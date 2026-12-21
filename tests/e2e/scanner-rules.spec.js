/**
 * Scanner detection matrix — real axe runs, not seeded rows.
 *
 * Every other spec in this directory asserts what the plugin does with *stored*
 * results. This file is the only place that asserts the scanner actually finds
 * things, so it is deliberately built around crafted pages and the plugin's own
 * `runAccessibilityScan()` bundle.
 *
 * Each page carries several violations and a clean control element. The control
 * matters as much as the violation: an image with alt text must not appear in the
 * `img_alt_missing` set, or the rule is useless on a real site.
 */
const { test, expect } = require( '@playwright/test' );
const {
	createPost,
	deletePost,
	withOptions,
	ensureScannablePostTypes,
	restoreOptionSnapshot,
} = require( './e2e-fixtures' );
const { runScan } = require( './helpers' );

/**
 * Run the scanner on a page and return its findings and reported rule ids.
 *
 * @param {Object} page Playwright page.
 * @param {string} url  Page URL.
 * @return {Promise<{findings: Array, rules: Set<string>}>} Findings and rule ids.
 */
async function scanPage( page, url ) {
	await page.goto( url, { waitUntil: 'load' } );
	const findings = await runScan( page );
	return { findings, rules: new Set( findings.map( ( finding ) => finding.rule ) ) };
}

test.describe( 'scanner rules', () => {
	let snapshot;
	const fixtures = {};

	const pages = {
		images: [
			'<h1>Images</h1>',
			'<p>Body copy.</p>',
			'<img id="no-alt" src="/wp-content/plugins/accessibility-checker/assets/images/logo.svg">',
			'<img id="empty-alt" alt="" src="/wp-content/plugins/accessibility-checker/assets/images/logo.svg">',
			'<img id="good-alt" alt="A description" src="/wp-content/plugins/accessibility-checker/assets/images/logo.svg">',
			'<a id="linked-img" href="/"><img src="/wp-content/plugins/accessibility-checker/assets/images/logo.svg"></a>',
			'<img id="redundant" alt="Company logo" title="Company logo" src="/wp-content/plugins/accessibility-checker/assets/images/logo.svg">',
		].join( '' ),
		links: [
			'<h1>Links</h1>',
			'<p>Body copy.</p>',
			'<a id="url-text" href="/somewhere">https://example.com/page</a>',
			'<a id="pdf" href="/files/report.pdf">Annual report</a>',
			'<a id="blank" href="https://example.com" target="_blank">External</a>',
			'<a id="ambiguous" href="/more">Click here</a>',
			'<a id="proper" href="/about">About our team</a>',
		].join( '' ),
		structure: [
			'<h3>Starts at three</h3>',
			'<p></p>',
			'<h2></h2>',
			'<button id="empty-button"></button>',
			'<a id="empty-anchor" href="/"></a>',
			'<table><tr><th></th></tr><tr><td>Cell</td></tr></table>',
			'<table><tr><td>No header</td></tr></table>',
		].join( '' ),
		forms: [
			'<h1>Forms and ARIA</h1>',
			'<p>Body copy.</p>',
			'<label for="unlabelled">Label</label><input id="unlabelled" type="text">',
			'<input id="no-label" type="text">',
			'<div aria-labelledby="does-not-exist">Broken reference</div>',
			'<iframe src="about:blank"></iframe>',
			'<p style="text-align: justify">' + 'Justified copy that runs on long enough to matter to the rule. '.repeat( 5 ) + '</p>',
			'<p><u>Underlined text</u></p>',
		].join( '' ),
		plain: [ '<h1>Headings present</h1>', '<p>Body copy.</p>' ].join( '' ),
		// The rule only applies to long content (>400 words) and counts h2-h6 or ARIA
		// headings as subheadings (src/pageScanner/checks/has-subheadings-if-long-content.js).
		noHeadings: `<h1>No subheadings here</h1><p>Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it. Accessible content needs structure so that everyone can navigate it.</p>`,
	};

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		snapshot = await ensureScannablePostTypes( page );

		for ( const [ name, content ] of Object.entries( pages ) ) {
			fixtures[ name ] = await createPost( page, {
				title: `Scanner ${ name } ${ Date.now() }`,
				content,
			} );
		}

		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		const page = await browser.newPage();
		for ( const fixture of Object.values( fixtures ) ) {
			await deletePost( page, fixture?.id );
		}
		await restoreOptionSnapshot( page, snapshot );
		await page.close();
	} );

	test( 'the images fixture flags its image rules and leaves the good image alone', async ( { page } ) => {
		const { findings, rules } = await scanPage( page, fixtures.images.link );

		await test.step( 'flags an image with no alt attribute', async () => {
			expect.soft( rules ).toContain( 'img_alt_missing' );
		} );
		await test.step( 'does not flag an image with alt text', async () => {
			// Scoped to the good image: the same page deliberately contains an empty-alt
			// image, so a page-wide "does not contain img_alt_empty" would be false.
			const onGoodImage = findings.filter( ( finding ) => finding.selector.includes( 'good-alt' ) );
			expect.soft( onGoodImage ).toEqual( [] );
		} );
		await test.step( 'flags an image with an empty alt attribute as a warning rule', async () => {
			expect.soft( rules ).toContain( 'img_alt_empty' );
		} );
		await test.step( 'flags a linked image with no alt text', async () => {
			expect.soft( rules ).toContain( 'img_linked_alt_missing' );
		} );
		await test.step( 'flags alt text that repeats the word image', async () => {
			expect.soft( rules ).toContain( 'img_alt_redundant' );
		} );
	} );

	test( 'the links fixture flags its link rules and leaves the proper link alone', async ( { page } ) => {
		const { findings, rules } = await scanPage( page, fixtures.links.link );

		await test.step( 'flags link text that is a bare URL', async () => {
			expect.soft( rules ).toContain( 'link_text_is_url' );
		} );
		await test.step( 'flags a link to a PDF', async () => {
			expect.soft( rules ).toContain( 'link_pdf' );
		} );
		await test.step( 'flags a link that opens in a new window', async () => {
			expect.soft( rules ).toContain( 'link_blank' );
		} );
		await test.step( 'flags ambiguous link text', async () => {
			expect.soft( rules ).toContain( 'link_ambiguous_text' );
		} );
		await test.step( 'does not flag descriptive link text as ambiguous', async () => {
			const onProperLink = findings.filter( ( finding ) => finding.selector.includes( 'proper' ) );
			expect.soft( onProperLink.map( ( finding ) => finding.rule ) ).not.toContain( 'link_ambiguous_text' );
		} );
	} );

	test( 'the structure fixture flags its semantic rules', async ( { page } ) => {
		const { rules } = await scanPage( page, fixtures.structure.link );

		const expected = [
			[ 'flags an empty button', 'empty_button' ],
			[ 'flags an empty link', 'empty_link' ],
			[ 'flags an empty heading', 'empty_heading_tag' ],
			[ 'flags an empty paragraph', 'empty_paragraph_tag' ],
			[ 'flags a heading order that starts too deep', 'heading-order' ],
			[ 'flags an empty table header cell', 'empty_table_header' ],
			[ 'flags a table without a header row', 'missing_table_header' ],
		];
		for ( const [ label, rule ] of expected ) {
			await test.step( label, async () => {
				expect.soft( rules ).toContain( rule );
			} );
		}
	} );

	test( 'the forms fixture flags its form and ARIA rules', async ( { page } ) => {
		const { rules } = await scanPage( page, fixtures.forms.link );

		const expected = [
			[ 'flags an input with no label', 'label' ],
			[ 'flags a broken ARIA reference', 'aria_broken_reference' ],
			[ 'flags an iframe with no title', 'frame-title' ],
			[ 'flags justified text', 'text_justified' ],
			[ 'flags underlined text', 'underlined_text' ],
		];
		for ( const [ label, rule ] of expected ) {
			await test.step( label, async () => {
				expect.soft( rules ).toContain( rule );
			} );
		}
	} );

	test( 'flags long content with no subheadings', async ( { page } ) => {
		// The highlighter adds its own aria-level="2" heading to scannable pages, which
		// would satisfy the check, so scan the page while it is not a scannable type.
		await withOptions( page, { edac_post_types: [ 'post' ] }, async () => {
			const { rules } = await scanPage( page, fixtures.noHeadings.link );
			expect( rules ).toContain( 'missing_headings' );
		} );
	} );

	test( 'a clean page keeps headings in order and produces a short violation list', async ( { page } ) => {
		const { rules } = await scanPage( page, fixtures.plain.link );

		await test.step( 'does not flag a page whose headings are in order', async () => {
			expect.soft( rules ).not.toContain( 'heading-order' );
			expect.soft( rules ).not.toContain( 'missing_headings' );
		} );
		await test.step( 'a clean page produces a short violation list', async () => {
			expect.soft( rules.has( 'empty_button' ) ).toBe( false );
			expect.soft( rules.has( 'empty_link' ) ).toBe( false );
			expect.soft( rules.has( 'img_alt_missing' ) ).toBe( false );
		} );
	} );
} );
