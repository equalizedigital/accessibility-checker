import axe from 'axe-core';

beforeAll( async () => {
	const ruleModule = await import( '../../../src/pageScanner/rules/missing-headings.js' );
	const checkModule = await import( '../../../src/pageScanner/checks/has-subheadings-if-long-content.js' );

	axe.configure( {
		rules: [ ruleModule.default ],
		checks: [ checkModule.default ],
	} );
} );

describe( 'Missing Headings Rule', () => {
	test.each( [
		// ✅ Passing cases
		{
			name: 'Passes with short content (under 400 words)',
			html: '<p>Short content.</p>',
			shouldPass: true,
		},
		{
			name: 'Passes with long content and h2 heading',
			html: `<div>
				<h2>Section Title</h2>
				${ 'Lorem ipsum '.repeat( 500 ) }
			</div>`,
			shouldPass: true,
		},
		{
			name: 'Passes with long content and ARIA heading',
			html: `<div>
				<div role="heading" aria-level="2">Section Title</div>
				${ 'Lorem ipsum '.repeat( 500 ) }
			</div>`,
			shouldPass: true,
		},

		// ❌ Failing cases
		{
			name: 'Fails with long content and no headings',
			html: `<div>${ 'Lorem ipsum '.repeat( 500 ) }</div>`,
			shouldPass: false,
		},
	] )( '$name', async ( { html, shouldPass } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, {
			runOnly: [ 'missing_headings' ],
		} );

		if ( shouldPass ) {
			expect( results.violations.length ).toBe( 0 );
		} else {
			expect( results.violations.length ).toBeGreaterThan( 0 );
		}
	} );
} );

describe( 'missing_headings: still reported', () => {
	test.each( [
		{ name: 'long text without headings', html: '<p>' + 'word '.repeat( 500 ) + '</p>' },
	] )( 'reports $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'missing_headings' ] } );

		expect( results.violations.length ).toBeGreaterThan( 0 );
	} );
} );

describe( 'missing_headings: words of scripts and styles being counted', () => {
	test.each( [
		{ name: 'long script', html: '<p>Short page.</p><script type="text/plain">' + 'word '.repeat( 500 ) + '</script>' },
		{ name: 'long style', html: '<p>Short page.</p><style>/* ' + 'word '.repeat( 500 ) + '*/</style>' },
	] )( 'does not report $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'missing_headings' ] } );

		expect( results.violations ).toHaveLength( 0 );
	} );
} );

describe( 'missing_headings: a heading role without a level', () => {
	test.each( [
		{ name: 'role heading without a level', html: '<div role="heading">Roads</div><p>' + 'word '.repeat( 500 ) + '</p>' },
	] )( 'does not report $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'missing_headings' ] } );

		expect( results.violations ).toHaveLength( 0 );
	} );
} );

describe( 'missing_headings: words split by inline markup', () => {
	test( 'counts a word once when part of it is in its own element', async () => {
		document.body.innerHTML = '<p>' + 'foo<span>bar</span> '.repeat( 200 ) + '</p>';

		const results = await axe.run( document.body, { runOnly: [ 'missing_headings' ] } );

		expect( results.violations ).toHaveLength( 0 );
	} );
} );
