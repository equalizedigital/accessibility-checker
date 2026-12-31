import axe from 'axe-core';

beforeAll( async () => {
	const textSmallRuleModule = await import( '../../../src/pageScanner/rules/text-small.js' );
	const textSizeTooSmallCheckModule = await import( '../../../src/pageScanner/checks/text-size-too-small.js' );
	const textSmallRule = textSmallRuleModule.default;
	const textSizeTooSmallCheck = textSizeTooSmallCheckModule.default;

	axe.configure( {
		rules: [ textSmallRule ],
		checks: [ textSizeTooSmallCheck ],
	} );
} );

beforeEach( () => {
	document.body.innerHTML = '';
} );

describe( 'Text Small Validation', () => {
	const testCases = [
		// PASSING CASES
		{
			name: 'should pass for text above the size threshold',
			html: '<p style="font-size: 14px;">Normal sized text</p>',
			shouldPass: true,
		},
		{
			name: 'should pass for text exactly above the threshold',
			html: '<span style="font-size: 11px;">Slightly above threshold</span>',
			shouldPass: true,
		},
		{
			name: 'should pass for element with no text content',
			html: '<p style="font-size: 8px;"></p>',
			shouldPass: true,
		},
		{
			name: 'should pass for container element with no direct text children',
			html: '<div style="font-size: 8px;"><span>Child text</span></div>',
			shouldPass: true,
		},
		{
			name: 'should pass for screen-reader-only text using classic clip pattern',
			html: '<span style="position: absolute; width: 1px; height: 1px; clip: rect(0px, 0px, 0px, 0px); overflow: hidden; font-size: 8px;">Screen reader only</span>',
			shouldPass: true,
		},
		{
			name: 'should pass for screen-reader-only text using clip-path pattern',
			html: '<span style="clip-path: inset(50%); font-size: 8px;">Screen reader only</span>',
			shouldPass: true,
		},
		{
			name: 'should pass for screen-reader-only text using dimension-based pattern (no clip)',
			html: '<span style="position: absolute; width: 1px; height: 1px; overflow: hidden; font-size: 8px;">Screen reader only</span>',
			shouldPass: true,
		},
		{
			name: 'should pass for screen-reader-only text nested inside a visible element (Elementor social icon pattern)',
			html: '<a href="#" style="font-size: 8px;"><span style="position: absolute; width: 1px; height: 1px; overflow: hidden;">Facebook</span><svg aria-hidden="true"></svg></a>',
			shouldPass: true,
		},
		{
			name: 'should pass for text with font-size: 0 inherited from a layout container (Elementor social icons pattern)',
			html: '<div style="font-size: 0;"><span>Screen reader label</span></div>',
			shouldPass: true,
		},

		// FAILING CASES
		{
			name: 'should fail for clip without absolute/fixed position (clip has no visual effect)',
			html: '<span style="position: static; clip: rect(0px, 0px, 0px, 0px); font-size: 8px;">Clip but not positioned</span>',
			shouldPass: false,
		},
		{
			name: 'should fail for text at the threshold boundary (10px)',
			html: '<span style="font-size: 10px;">Threshold text</span>',
			shouldPass: false,
		},
		{
			name: 'should fail for text below the threshold',
			html: '<p style="font-size: 8px;">Small text</p>',
			shouldPass: false,
		},
		{
			name: 'should fail for small text in a heading',
			html: '<h2 style="font-size: 9px;">Small heading</h2>',
			shouldPass: false,
		},
		{
			name: 'should fail for small text in a link',
			html: '<a href="#" style="font-size: 7px;">Tiny link</a>',
			shouldPass: false,
		},
		{
			name: 'should fail for small text in a list item',
			html: '<ul><li style="font-size: 8px;">Small list item</li></ul>',
			shouldPass: false,
		},
	];

	testCases.forEach( ( testCase ) => {
		it( testCase.name, async () => {
			document.body.innerHTML = testCase.html;

			const results = await axe.run( document, {
				runOnly: [ 'text_small' ],
			} );

			if ( testCase.shouldPass ) {
				expect( results.violations.length ).toBe( 0 );
			} else {
				expect( results.violations.length ).toBeGreaterThan( 0 );
				expect( results.violations[ 0 ].id ).toBe( 'text_small' );
			}
		} );
	} );
} );

describe( 'text_small: still reported', () => {
	test.each( [
		{ name: 'small paragraph', html: '<p style="font-size: 9px">Terms apply to all offers here.</p>' },
	] )( 'reports $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document, { runOnly: [ 'text_small' ] } );

		expect( results.violations.length ).toBeGreaterThan( 0 );
	} );
} );

describe( 'text_small: the spaces between elements counting as text', () => {
	test.each( [
		{ name: 'small wrapper around large text', html: '<div style="font-size: 10px">\n  <p style="font-size: 16px">Terms apply to all offers here.</p>\n</div>' },
	] )( 'does not report $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document, { runOnly: [ 'text_small' ] } );

		expect( results.violations ).toHaveLength( 0 );
	} );
} );

describe( 'text_small: text in an element the rule does not look at', () => {
	test.each( [
		{ name: 'small text in a mark between spaces', html: '<div style="font-size: 9px"> <mark style="font-size: 9px">Terms apply.</mark> </div>' },
		{ name: 'a small mark next to normal text', html: '<p style="font-size: 16px">Offers: <mark style="font-size: 9px">terms apply.</mark></p>' },
	] )( 'reports $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document, { runOnly: [ 'text_small' ] } );

		expect( results.violations.length ).toBeGreaterThan( 0 );
	} );

	test.each( [
		{ name: 'large text in a mark inside a small wrapper', html: '<div style="font-size: 9px"> <mark style="font-size: 16px">Terms apply.</mark> </div>' },
		{ name: 'a script inside a small wrapper', html: '<div style="font-size: 9px"><script type="text/plain">var terms;</script></div>' },
		{ name: 'a hidden element inside a small wrapper', html: '<div style="font-size: 9px"><mark style="display: none">Terms apply.</mark></div>' },
	] )( 'does not report $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document, { runOnly: [ 'text_small' ] } );

		expect( results.violations ).toHaveLength( 0 );
	} );
} );
