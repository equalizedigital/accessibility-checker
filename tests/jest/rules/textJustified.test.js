import axe from 'axe-core';

const LONG_TEXT = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor.';
const SHORT_TEXT = 'Short text.';

beforeAll( async () => {
	const textJustifiedRuleModule = await import( '../../../src/pageScanner/rules/text-justified.js' );
	const textIsJustifiedCheckModule = await import( '../../../src/pageScanner/checks/text-is-justified.js' );

	axe.configure( {
		rules: [ textJustifiedRuleModule.default ],
		checks: [ textIsJustifiedCheckModule.default ],
	} );
} );

beforeEach( () => {
	document.body.innerHTML = '';
} );

describe( 'Text Justified Rule', () => {
	const testCases = [
		// Passing cases — not justified
		{
			name: 'should pass for long paragraph with left alignment',
			html: `<p style="text-align: left;">${ LONG_TEXT }</p>`,
			shouldPass: true,
		},
		{
			name: 'should pass for long paragraph with no alignment style',
			html: `<p>${ LONG_TEXT }</p>`,
			shouldPass: true,
		},
		{
			name: 'should pass for long paragraph with center alignment',
			html: `<p style="text-align: center;">${ LONG_TEXT }</p>`,
			shouldPass: true,
		},
		{
			name: 'should pass for long paragraph with right alignment',
			html: `<p style="text-align: right;">${ LONG_TEXT }</p>`,
			shouldPass: true,
		},
		{
			name: 'should pass for short justified text (under 200 character threshold)',
			html: `<p style="text-align: justify;">${ SHORT_TEXT }</p>`,
			shouldPass: true,
		},

		// Failing cases — long text with justify
		{
			name: 'should fail for long justified text in a heading',
			html: `<h2 style="text-align: justify;">${ LONG_TEXT }</h2>`,
			shouldPass: false,
		},
		{
			name: 'should fail for long paragraph with justified text',
			html: `<p style="text-align: justify;">${ LONG_TEXT }</p>`,
			shouldPass: false,
		},
		{
			name: 'should fail for long span with justified text',
			html: `<span style="text-align: justify;">${ LONG_TEXT }</span>`,
			shouldPass: false,
		},
		{
			name: 'should fail for long div with justified text',
			html: `<div style="text-align: justify;">${ LONG_TEXT }</div>`,
			shouldPass: false,
		},
	];

	testCases.forEach( ( testCase ) => {
		test( testCase.name, async () => {
			document.body.innerHTML = testCase.html;

			const results = await axe.run( document.body, {
				runOnly: [ 'text_justified' ],
			} );

			if ( testCase.shouldPass ) {
				expect( results.violations.length ).toBe( 0 );
			} else {
				expect( results.violations.length ).toBeGreaterThan( 0 );
				expect( results.violations[ 0 ].id ).toBe( 'text_justified' );
			}
		} );
	} );
} );

describe( 'text_justified: still reported', () => {
	test.each( [
		{ name: 'justified paragraph', html: '<p style="text-align: justify">' + 'Long text to read. '.repeat( 14 ) + '</p>' },
		{ name: 'text split over short spans', html: '<p style="text-align: justify"><span>' + 'Short text here. '.repeat( 6 ) + '</span><span>' + 'Short text here. '.repeat( 6 ) + '</span></p>' },
		{ name: 'long text in an element the rule does not look at', html: '<p style="text-align: justify"><code>' + 'Long text to read. '.repeat( 14 ) + '</code></p>' },
	] )( 'reports $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'text_justified' ] } );

		expect( results.violations.length ).toBeGreaterThan( 0 );
	} );
} );

describe( 'text_justified: one justified text counted again for each element around it', () => {
	test.each( [
		{ name: 'justified wrapper around a long left aligned paragraph', html: '<div style="text-align: justify"><p style="text-align: left">' + 'Long text to read. '.repeat( 14 ) + '</p></div>' },
	] )( 'does not report $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'text_justified' ] } );

		expect( results.violations ).toHaveLength( 0 );
	} );
} );

describe( 'text_justified: a justified wrapper whose text is not justified', () => {
	test.each( [
		{ name: 'justified wrapper around short left aligned paragraphs', html: '<div style="text-align: justify"><p style="text-align: left">' + 'Short text here. '.repeat( 6 ) + '</p><p style="text-align: left">' + 'Short text here. '.repeat( 6 ) + '</p></div>' },
	] )( 'does not report $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'text_justified' ] } );

		expect( results.violations ).toHaveLength( 0 );
	} );
} );

describe( 'text_justified: a justified wrapper with its own text beside a long paragraph', () => {
	test.each( [
		{ name: 'its own long justified text', html: '<div style="text-align: justify">' + 'Long text to read. '.repeat( 14 ) + '<p style="text-align: left">' + 'Long text to read. '.repeat( 14 ) + '</p></div>' },
	] )( 'reports $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'text_justified' ] } );

		expect( results.violations.length ).toBeGreaterThan( 0 );
	} );
} );
