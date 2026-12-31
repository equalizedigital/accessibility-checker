import axe from 'axe-core';

// Use async/await for the test setup
beforeAll( async () => {
	// Dynamically import the modules
	const imgAltMissingRuleModule = await import( '../../../src/pageScanner/rules/img-alt-missing.js' );
	const imgAltMissingCheckModule = await import( '../../../src/pageScanner/checks/img-alt-missing-check.js' );

	const imgAltMissingRule = imgAltMissingRuleModule.default;
	const imgAltMissingCheck = imgAltMissingCheckModule.default;

	// Configure axe with the imported rules
	axe.configure( {
		rules: [ imgAltMissingRule ],
		checks: [ imgAltMissingCheck ],
	} );
} );

// Reset the document between tests
beforeEach( () => {
	document.body.innerHTML = '';
} );

describe( 'Image Alt Missing Validation', () => {
	const testCases = [
		// Failing cases - missing alt attribute
		{
			name: 'should fail for img without alt attribute',
			html: '<img src="test.jpg">',
			shouldPass: false,
		},
		{
			name: 'should fail for input type="image" without alt attribute',
			html: '<input type="image" src="button.jpg">',
			shouldPass: false,
		},
		// Passing cases
		{
			name: 'should pass for img with alt attribute not set (empty alt checks for this)',
			html: '<img src="test.jpg" alt>',
			shouldPass: true,
		},
		{
			name: 'should pass for img with empty alt text (decorative)',
			html: '<img src="test.jpg" alt="">',
			shouldPass: true,
		},
		{
			name: 'should pass for img with meaningful alt text',
			html: '<img src="test.jpg" alt="A golden retriever catching a frisbee">',
			shouldPass: true,
		},
		{
			name: 'should pass for img with role="presentation"',
			html: '<img src="test.jpg" role="presentation">',
			shouldPass: true,
		},
		{
			name: 'should pass for img with role="none"',
			html: '<img src="test.jpg" role="none">',
			shouldPass: true,
		},
		{
			name: 'should pass for img with role="none presentation" (multi-value token)',
			html: '<img src="test.jpg" role="none presentation">',
			shouldPass: true,
		},
		{
			name: 'should pass for img with aria-hidden="true"',
			html: '<img src="test.jpg" aria-hidden="true">',
			shouldPass: true,
		},
		{
			name: 'should pass for input type="image" with alt text',
			html: '<input type="image" src="button.jpg" alt="Submit">',
			shouldPass: true,
		},

		// Edge cases - images inside captions or with context
		{
			name: 'should pass for img inside figure with figcaption',
			html: '<figure><img src="test.jpg"><figcaption>A descriptive caption</figcaption></figure>',
			shouldPass: true,
		},
		{
			name: 'should pass for img inside div with wp-caption class',
			html: '<div class="wp-caption"><img src="test.jpg"><p>A descriptive caption</p></div>',
			shouldPass: true,
		},
		{
			name: 'should pass for img inside anchor with aria-label',
			html: '<a href="#" aria-label="Link description"><img src="test.jpg"></a>',
			shouldPass: true,
		},
		{
			name: 'should pass for img inside anchor with title',
			html: '<a href="#" title="Link description"><img src="test.jpg"></a>',
			shouldPass: true,
		},
		{
			name: 'should pass for img inside anchor with text',
			html: '<a href="#">Link description <img src="test.jpg"></a>',
			shouldPass: true,
		},
		{
			name: 'should fail for img inside a link with only whitespace as text',
			html: '<a href="#">  <img src="test.jpg"></a>',
			shouldPass: false,
		},
		{
			name: 'should fail for img inside a link with only whitespace as aria-label',
			html: '<a href="#" aria-label="  ">  <img src="test.jpg"></a>',
			shouldPass: false,
		},
		{
			name: 'should fail for img inside a link with only whitespace as title',
			html: '<a href="#" title="  ">  <img src="test.jpg"></a>',
			shouldPass: false,
		},
		// Additional test cases
		{
			name: 'should pass for img with aria-labelledby pointing to valid ID',
			html: '<div id="img-desc">Dog playing frisbee</div><img src="test.jpg" aria-labelledby="img-desc">',
			shouldPass: true,
		},
		{
			name: 'should pass for img inside button with text content',
			html: '<button>Submit <img src="test.jpg"></button>',
			shouldPass: true,
		},
		{
			name: 'should pass for div with wp-caption and content more than the minimum',
			html: '<div class="wp-caption"><img src="test.jpg"><p>ABCDEF</p></div>',
			shouldPass: true,
		},
		{
			name: 'should fail for div with wp-caption and minimal content',
			html: '<div class="wp-caption"><img src="test.jpg"><p>A</p></div>',
			shouldPass: false,
		},
		{
			name: 'should fail for img inside a link with mixed whitespace characters',
			html: '<a href="#">&nbsp; \n\t<img src="test.jpg">\r\n</a>',
			shouldPass: false,
		},
		{
			name: 'should pass for img inside a link with non-breaking space and text',
			html: '<a href="#">&nbsp;Text<img src="test.jpg"></a>',
			shouldPass: true,
		},
	];

	testCases.forEach( ( testCase ) => {
		test( testCase.name, async () => {
			document.body.innerHTML = testCase.html;

			const results = await axe.run( document.body, {
				runOnly: [ 'img_alt_missing' ],
			} );

			if ( testCase.shouldPass ) {
				expect( results.violations.length ).toBe( 0 );
			} else {
				expect( results.violations.length ).toBeGreaterThan( 0 );
			}
		} );
	} );
} );

describe( 'img_alt_missing: still reported', () => {
	test.each( [
		{ name: 'no name', html: '<img src="/a.png">' },
	] )( 'reports $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'img_alt_missing' ] } );

		expect( results.violations.length ).toBeGreaterThan( 0 );
	} );
} );

describe( 'img_alt_missing: an image named by aria-label', () => {
	test.each( [
		{ name: 'aria-label', html: '<img src="/a.png" aria-label="Town hall at night">' },
	] )( 'does not report $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'img_alt_missing' ] } );

		expect( results.violations ).toHaveLength( 0 );
	} );
} );

describe( 'img_alt_missing: an image named by title', () => {
	test.each( [
		{ name: 'title', html: '<img src="/a.png" title="Town hall at night">' },
		{ name: 'title on an image button', html: '<input type="image" src="/a.png" title="Search">' },
	] )( 'does not report $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'img_alt_missing' ] } );

		expect( results.violations ).toHaveLength( 0 );
	} );
} );

describe( 'img_alt_missing: an image named by several ids', () => {
	test.each( [
		{ name: 'two ids', html: '<img src="/a.png" aria-labelledby="i1 i2"><b id="i1">Town hall</b> <b id="i2">at night</b>' },
	] )( 'does not report $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'img_alt_missing' ] } );

		expect( results.violations ).toHaveLength( 0 );
	} );
} );

describe( 'img_alt_missing: aria-labelledby text that is hidden', () => {
	test.each( [
		{ name: 'a list of ids whose only text is hidden', html: '<img src="/a.png" aria-labelledby="i1 i2"><span id="i1"><span hidden>Not a label</span></span><span id="i2"></span>' },
		{ name: 'one id whose only text is aria-hidden', html: '<img src="/a.png" aria-labelledby="i1"><span id="i1"><span aria-hidden="true">Not a label</span></span>' },
	] )( 'reports $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'img_alt_missing' ] } );

		expect( results.violations.length ).toBeGreaterThan( 0 );
	} );
} );

describe( 'img_alt_missing: names that aria-labelledby still gives', () => {
	test.each( [
		{ name: 'a list where only a later id has text', html: '<img src="/a.png" aria-labelledby="missing i2"><b id="i2">Town hall at night</b>' },
		{ name: 'a hidden element that is referred to itself', html: '<img src="/a.png" aria-labelledby="i1"><span id="i1" hidden>Town hall at night</span>' },
	] )( 'does not report $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'img_alt_missing' ] } );

		expect( results.violations ).toHaveLength( 0 );
	} );
} );
