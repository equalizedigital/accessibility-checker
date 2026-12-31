import axe from 'axe-core';

// Simulate a translation catalog so we can exercise the Unicode
// normalization logic the same way it behaves on a translated site,
// without needing real WordPress locale data loaded in the test env.
// These source keys are deliberately distinct from the plain-English
// phrases exercised elsewhere in this file, so translating them doesn't
// remove the English phrases from the ambiguous-phrase list.
jest.mock( '@wordpress/i18n', () => ( {
	__: ( text ) => ( {
		'go here': 'Aquí', // í canonically decomposes to i + combining acute (U+0301) under NFD
		'keep reading': 'Læs mere', // precomposed diacritic (NFC); æ has no NFD decomposition
		click: 'Klik', // ASCII control, no diacritic
	}[ text ] ?? text ),
} ) );

beforeAll( async () => {
	const linkAmbiguousTextRuleModule = await import( '../../../src/pageScanner/rules/link-ambiguous-text.js' );
	const hasAmbiguousTextCheckModule = await import( '../../../src/pageScanner/checks/has-ambiguous-text.js' );

	axe.configure( {
		rules: [ linkAmbiguousTextRuleModule.default ],
		checks: [ hasAmbiguousTextCheckModule.default ],
	} );
} );

beforeEach( () => {
	document.body.innerHTML = '';
} );

describe( 'Link Ambiguous Text Rule', () => {
	const testCases = [
		// Passing cases — descriptive link text
		{
			name: 'should pass for descriptive link text',
			html: '<a href="/about">Learn about our team</a>',
			shouldPass: true,
		},
		{
			name: 'should pass for "Read More About Accessibility"',
			html: '<a href="/accessibility">Read More About Accessibility</a>',
			shouldPass: true,
		},
		{
			name: 'should pass for "Download Our Accessibility Guide"',
			html: '<a href="/guide.pdf">Download Our Accessibility Guide</a>',
			shouldPass: true,
		},
		{
			name: 'should pass for descriptive aria-label on ambiguous link text',
			html: '<a href="/team" aria-label="Learn about our team">Read more</a>',
			shouldPass: true,
		},
		{
			name: 'should pass for descriptive aria-labelledby',
			html: '<span id="link-label">Visit our accessibility resources</span><a href="/resources" aria-labelledby="link-label">here</a>',
			shouldPass: true,
		},
		{
			name: 'should pass for an image link with descriptive alt text',
			html: '<a href="/home"><img src="logo.png" alt="Return to homepage" /></a>',
			shouldPass: true,
		},
		{
			name: 'should pass for a link with no text content (empty link)',
			html: '<a href="/page"></a>',
			shouldPass: true,
		},
		{
			name: 'should pass for descriptive non-English text',
			html: '<a href="https://example.com">Se vores prisliste</a>',
			shouldPass: true,
		},

		// Failing cases — ambiguous link text
		{
			name: 'should fail for "click here"',
			html: '<a href="/page">click here</a>',
			shouldPass: false,
		},
		{
			name: 'should fail for "Click Here" (case-insensitive)',
			html: '<a href="/page">Click Here</a>',
			shouldPass: false,
		},
		{
			name: 'should fail for "here"',
			html: '<a href="/page">here</a>',
			shouldPass: false,
		},
		{
			name: 'should fail for "read more"',
			html: '<a href="/page">read more</a>',
			shouldPass: false,
		},
		{
			name: 'should fail for "learn more"',
			html: '<a href="/page">learn more</a>',
			shouldPass: false,
		},
		{
			name: 'should fail for "more"',
			html: '<a href="/page">more</a>',
			shouldPass: false,
		},
		{
			name: 'should fail for "download"',
			html: '<a href="/file.pdf">download</a>',
			shouldPass: false,
		},
		{
			name: 'should fail for "continue reading"',
			html: '<a href="/article">continue reading</a>',
			shouldPass: false,
		},
		{
			name: 'should fail for "details"',
			html: '<a href="/item">details</a>',
			shouldPass: false,
		},
		{
			name: 'should fail for ambiguous aria-label',
			html: '<a href="/page" aria-label="here">Visit our page</a>',
			shouldPass: false,
		},
		{
			name: 'should fail for ambiguous aria-labelledby',
			html: '<span id="lbl">click here</span><a href="/page" aria-labelledby="lbl">Visit page</a>',
			shouldPass: false,
		},
		{
			name: 'should fail for image link with ambiguous alt text',
			html: '<a href="/page"><img src="icon.png" alt="here" /></a>',
			shouldPass: false,
		},
		{
			name: 'should fail for "More..." (normalized to "more")',
			html: '<a href="/page">More...</a>',
			shouldPass: false,
		},

		// Behavioral suffixes — text describing how a link opens does not
		// make an ambiguous name descriptive (see #1891).
		{
			name: 'should fail for ambiguous aria-label with appended new-window text',
			html: '<a href="/page" target="_blank" aria-label="Read more, opens a new window">Read more</a>',
			shouldPass: false,
		},
		{
			name: 'should fail for ambiguous aria-label with appended new-tab text',
			html: '<a href="/page" target="_blank" aria-label="learn more, opens in a new tab">learn more</a>',
			shouldPass: false,
		},
		{
			name: 'should fail for ambiguous aria-label with stacked behavioral suffixes',
			html: '<a href="/page" aria-label="read more, opens a new window, opens in a new tab">read more</a>',
			shouldPass: false,
		},
		{
			name: 'should fail for ambiguous aria-labelledby with appended new-window text',
			html: '<span id="nw-lbl">click here, opens a new window</span><a href="/page" aria-labelledby="nw-lbl">Visit page</a>',
			shouldPass: false,
		},
		{
			name: 'should fail for image link with ambiguous alt plus new-window text',
			html: '<a href="/page"><img src="icon.png" alt="here, opens a new window" /></a>',
			shouldPass: false,
		},
		{
			name: 'should fail for ambiguous aria-label with "opens in new window" (no article)',
			html: '<a href="/page" aria-label="Read more (opens in new window)">Read more</a>',
			shouldPass: false,
		},
		{
			name: 'should fail for ambiguous aria-label with a leading behavioral phrase',
			html: '<a href="/page" aria-label="(opens in a new tab) Read more">Read more</a>',
			shouldPass: false,
		},
		{
			name: 'should pass when a behavioral phrase precedes a descriptive name',
			html: '<a href="/pricing" aria-label="opens a new window: pricing">Pricing</a>',
			shouldPass: true,
		},
		{
			name: 'should pass for descriptive aria-label with appended new-window text',
			html: '<a href="/pricing" target="_blank" aria-label="Read more about pricing, opens a new window">Read more</a>',
			shouldPass: true,
		},
		{
			name: 'should fail for exact "opens a new window" as the whole label',
			html: '<a href="/page" aria-label="opens a new window">Visit page</a>',
			shouldPass: false,
		},

		// Failing cases — translated phrases with Unicode diacritics
		{
			name: 'should fail for a translated phrase with a precomposed diacritic ("Aquí")',
			html: '<a href="https://example.com">Aquí</a>',
			shouldPass: false,
		},
		{
			name: 'should fail for a translated phrase with a decomposed combining mark ("Aqui" + U+0301)',
			html: `<a href="https://example.com">${ 'Aquí'.normalize( 'NFD' ) }</a>`,
			shouldPass: false,
		},
		{
			name: 'should fail for a translated phrase with a diacritic that has no NFD decomposition ("Læs mere")',
			html: '<a href="https://example.com">Læs mere</a>',
			shouldPass: false,
		},
		{
			name: 'should fail for a translated ASCII phrase ("Klik")',
			html: '<a href="https://example.com">Klik</a>',
			shouldPass: false,
		},
	];

	testCases.forEach( ( testCase ) => {
		test( testCase.name, async () => {
			document.body.innerHTML = testCase.html;

			const results = await axe.run( document.body, {
				runOnly: [ 'link_ambiguous_text' ],
			} );

			if ( testCase.shouldPass ) {
				expect( results.violations.length ).toBe( 0 );
			} else {
				expect( results.violations.length ).toBeGreaterThan( 0 );
				expect( results.violations[ 0 ].id ).toBe( 'link_ambiguous_text' );
			}
		} );
	} );

	describe( 'customized new-window fix string', () => {
		const run = () => axe.run( document.body, {
			runOnly: [ 'link_ambiguous_text' ],
		} );

		afterEach( () => {
			delete window.edac_frontend_fixes;
			delete window.anww_localized;
		} );

		test( 'should fail when the suffix matches the string injected for the new-window fix', async () => {
			// The new-window fix appends the string it reads from this same
			// global, so a site-customized string must also be recognized.
			window.edac_frontend_fixes = {
				new_window_warning: {
					localizedString: 'link opens in a popup',
				},
			};
			document.body.innerHTML = '<a href="/page" target="_blank" aria-label="Read more, link opens in a popup">Read more</a>';

			const results = await run();

			expect( results.violations.length ).toBeGreaterThan( 0 );
			expect( results.violations[ 0 ].id ).toBe( 'link_ambiguous_text' );
		} );

		test( 'should pass the same markup when no custom string is injected', async () => {
			document.body.innerHTML = '<a href="/page" target="_blank" aria-label="Read more, link opens in a popup">Read more</a>';

			const results = await run();

			expect( results.violations.length ).toBe( 0 );
		} );

		test( 'should fail when the suffix matches the string from the standalone new-window plugin', async () => {
			window.anww_localized = { localizedString: 'link opens in a popup' };
			document.body.innerHTML = '<a href="/page" target="_blank" aria-label="Read more, link opens in a popup">Read more</a>';

			const results = await run();

			expect( results.violations.length ).toBeGreaterThan( 0 );
			expect( results.violations[ 0 ].id ).toBe( 'link_ambiguous_text' );
		} );

		test.each( [ 5, { a: 1 }, '', '(*)' ] )( 'should ignore an unusable injected value (%p) without erroring', async ( value ) => {
			window.edac_frontend_fixes = { new_window_warning: { localizedString: value } };
			document.body.innerHTML = '<a href="/pricing">Pricing</a><a href="/page" aria-label="Read more, opens a new window">Read more</a>';

			const results = await run();

			expect( results.incomplete.length ).toBe( 0 );
			expect( results.violations.length ).toBeGreaterThan( 0 );
		} );
	} );
} );

describe( 'link_ambiguous_text: still reported', () => {
	test.each( [
		{ name: 'click here', html: '<a href="/x">Click here</a>' },
		{ name: 'vague image alt', html: '<a href="/x"><img src="/a.png" alt="Read more"></a>' },
	] )( 'reports $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'link_ambiguous_text' ] } );

		expect( results.violations.length ).toBeGreaterThan( 0 );
	} );
} );

describe( 'link_ambiguous_text: an image that says what a vague link text is about', () => {
	test.each( [
		{ name: 'image with alt', html: '<a href="/x">More <img src="/a.png" alt="about roads"></a>' },
		{ name: 'named svg', html: '<a href="/x">More <svg role="img" aria-label="about roads"></svg></a>' },
	] )( 'does not report $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'link_ambiguous_text' ] } );

		expect( results.violations ).toHaveLength( 0 );
	} );
} );

describe( 'link_ambiguous_text: a vague image link with space around the image', () => {
	test.each( [
		{ name: 'vague alt with line breaks around the image', html: '<a href="/x">\n  <img src="/a.png" alt="Read more">\n</a>' },
	] )( 'reports $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'link_ambiguous_text' ] } );

		expect( results.violations.length ).toBeGreaterThan( 0 );
	} );
} );

describe( 'link_ambiguous_text: an image that adds nothing to a vague link text', () => {
	test.each( [
		{ name: 'vague text and vague image alt', html: '<a href="/x">More <img src="/a.png" alt="Read more"></a>' },
		{ name: 'a descriptive image hidden from screen readers', html: '<a href="/x">More <img src="/a.png" alt="about roads" aria-hidden="true"></a>' },
	] )( 'reports $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'link_ambiguous_text' ] } );

		expect( results.violations.length ).toBeGreaterThan( 0 );
	} );
} );

describe( 'link_ambiguous_text: an image link with a descriptive second image', () => {
	test.each( [
		{ name: 'two images with line breaks', html: '<a href="/roads">\n<img src="/a.png" alt="Read more">\n<img src="/b.png" alt="about roads">\n</a>' },
		{ name: 'two images with no space', html: '<a href="/roads"><img src="/a.png" alt="Read more"><img src="/b.png" alt="about roads"></a>' },
	] )( 'does not report $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'link_ambiguous_text' ] } );

		expect( results.violations ).toHaveLength( 0 );
	} );
} );

describe( 'link_ambiguous_text: an image name that an outer image replaces', () => {
	test.each( [
		{ name: 'a vague label over a descriptive image', html: '<a href="/x">More <span role="img" aria-label="Read more"><img src="/a.png" alt="about roads"></span></a>' },
	] )( 'reports $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'link_ambiguous_text' ] } );

		expect( results.violations.length ).toBeGreaterThan( 0 );
	} );
} );

describe( 'link_ambiguous_text: an image that only warns how the link opens', () => {
	test.each( [
		{ name: 'a vague link with a new tab icon', html: '<a href="/x">More <img src="/a.png" alt="opens in a new tab"></a>' },
		{ name: 'a vague image link with a new tab icon', html: '<a href="/x"><img src="/a.png" alt="Read more"><img src="/b.png" alt="(opens in a new window)"></a>' },
	] )( 'reports $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'link_ambiguous_text' ] } );

		expect( results.violations.length ).toBeGreaterThan( 0 );
	} );
} );

describe( 'link_ambiguous_text: a configured warning that contains a standard one', () => {
	afterEach( () => {
		delete window.anww_localized;
	} );

	test( 'reports a vague link with that warning as its image', async () => {
		window.anww_localized = { localizedString: 'This link opens in a new tab' };
		document.body.innerHTML = '<a href="/x">More <img src="/a.png" alt="This link opens in a new tab"></a>';

		const results = await axe.run( document.body, { runOnly: [ 'link_ambiguous_text' ] } );

		expect( results.violations.length ).toBeGreaterThan( 0 );
	} );
} );
