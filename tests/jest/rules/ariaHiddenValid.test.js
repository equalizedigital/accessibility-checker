import axe from 'axe-core';

// Use async/await for the test setup
beforeAll( async () => {
	// Dynamically import the modules
	const ariaHiddenRuleModule = await import( '../../../src/pageScanner/rules/aria-hidden-validation.js' );
	const ariaHiddenCheckModule = await import( '../../../src/pageScanner/checks/aria-hidden-valid-usage.js' );

	const ariaHiddenRule = ariaHiddenRuleModule.default;
	const ariaHiddenCheck = ariaHiddenCheckModule.default;

	// Configure axe with the imported rules
	axe.configure( {
		rules: [ ariaHiddenRule ],
		checks: [ ariaHiddenCheck ],
	} );
} );

// Reset the document between tests
beforeEach( () => {
	document.body.innerHTML = '';
} );

describe( 'Aria Hidden Validation', () => {
	const testCases = [
		// Passing cases
		{
			name: 'should pass for button with aria-label',
			html: '<button type="button" aria-label="Open menu"><svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false"><rect x="4" y="7.5" width="16" height="1.5"></rect></svg></button>',
			shouldPass: true,
		},
		{
			name: 'should pass for button with screen reader text',
			html: '<button type="button"><svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false"><rect x="4" y="7.5" width="16" height="1.5"></rect></svg><span class="sr-only">Open menu</span></button>',
			shouldPass: true,
		},
		{
			name: 'should pass for button with visible text',
			html: '<button type="button"><svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false"><rect x="4" y="7.5" width="16" height="1.5"></rect></svg>Menu</button>',
			shouldPass: true,
		},
		{
			name: 'should pass for button with visible text in span',
			html: '<button type="button"><svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false"><rect x="4" y="7.5" width="16" height="1.5"></rect></svg><span>Menu</span></button>',
			shouldPass: true,
		},
		{
			name: 'should pass for link with aria-label',
			html: '<a href="/about" aria-label="About Us"><svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false"><rect x="4" y="7.5" width="16" height="1.5"></rect></svg></a>',
			shouldPass: true,
		},
		{
			name: 'should pass for link with screen reader text',
			html: '<a href="/about"><svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false"><rect x="4" y="7.5" width="16" height="1.5"></rect></svg><span class="sr-only">About Us</span></a>',
			shouldPass: true,
		},
		{
			name: 'should pass for link with visible text',
			html: '<a href="/about"><svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false"><rect x="4" y="7.5" width="16" height="1.5"></rect></svg>About Us</a>',
			shouldPass: true,
		},
		{
			name: 'should pass for link with visible text in span',
			html: '<a href="/about"><span>About Us</span><svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false"><rect x="4" y="7.5" width="16" height="1.5"></rect></svg></a>',
			shouldPass: true,
		},
		{
			name: 'should pass for image with presentation role',
			html: '<img src="image.jpg" alt="" aria-hidden="true" role="presentation">',
			shouldPass: true,
		},
		{
			name: 'should pass for wp-block-spacer class',
			html: '<div class="wp-block-spacer" aria-hidden="true"></div>',
			shouldPass: true,
		},
		{
			name: 'should pass for wp-block-separator class with aria-hidden',
			html: '<hr class="wp-block-separator aligncenter has-text-color has-alpha-channel-opacity has-background ticss-54cc2426 separator-aria-hidden" style="background-color:#ff6201;color:#ff6201" aria-hidden="true">',
			shouldPass: true,
		},
		{
			name: 'should pass for wp-block-separator class with additional color classes and aria-hidden',
			html: '<hr class="wp-block-separator aligncenter has-text-color has-dark-blue-color has-alpha-channel-opacity has-dark-blue-background-color has-background ticss-54cc2426 separator-aria-hidden" aria-hidden="true">',
			shouldPass: true,
		},
		// Cover block cases (PRO-966) — these were incorrectly flagged before the
		// selector exclusion was added. The core cover block places aria-hidden="true"
		// on its background overlay and background image elements, which is correct
		// decorative usage and should not be reported as a violation.
		{
			name: 'should pass for cover block background overlay (wp-block-cover__background)',
			html: '<span class="wp-block-cover__background has-background-dim-100 has-background-dim" aria-hidden="true" style="background-color:#000000"></span>',
			shouldPass: true,
		},
		{
			name: 'should pass for cover block background image (wp-block-cover__image-background)',
			html: '<img class="wp-block-cover__image-background wp-image-123" alt="" src="/photo.jpg" aria-hidden="true">',
			shouldPass: true,
		},
		{
			name: 'should pass for element with role="presentation"',
			html: '<div role="presentation" aria-hidden="true">Content</div>',
			shouldPass: true,
		},
		{
			name: 'should pass for element with multiple roles including presentation',
			html: '<div role="presentation img" aria-hidden="true">Content</div>',
			shouldPass: true,
		},
		{
			name: 'should pass for button with aria-labelledby',
			html: '<span id="label-text">Menu</span><button aria-labelledby="label-text"><svg aria-hidden="true"></svg></button>',
			shouldPass: true,
		},
		{
			name: 'should pass with screen-reader-text class',
			html: '<a href="/about"><svg aria-hidden="true"></svg><span class="screen-reader-text">About</span></a>',
			shouldPass: true,
		},
		{
			name: 'should pass with sr-only class',
			html: '<a href="/about"><svg aria-hidden="true"></svg><span class="sr-only">About</span></a>',
			shouldPass: true,
		},
		{
			name: 'should pass with visually-hidden class',
			html: '<a href="/about"><svg aria-hidden="true"></svg><span class="visually-hidden">About</span></a>',
			shouldPass: true,
		},
		{
			name: 'should pass with partial class name match',
			html: '<a href="/about"><svg aria-hidden="true"></svg><span class="my-sr-only-text">About</span></a>',
			shouldPass: true,
		},
		// Screen reader only siblings are detected by CSS, not by class name. The parent is a
		// span so the button/anchor text branch of the check is not what makes these pass.
		{
			name: 'should pass for sibling hidden with the clip-path sr-only technique (WordPress screen-reader-text)',
			html: '<span><svg aria-hidden="true"></svg><span class="srt">About</span></span>',
			css: '.srt { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }',
			shouldPass: true,
		},
		{
			name: 'should pass for sibling hidden with the clip rect sr-only technique',
			html: '<span><svg aria-hidden="true"></svg><span class="srt">About</span></span>',
			css: '.srt { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); }',
			shouldPass: true,
		},
		{
			name: 'should pass for sibling hidden with the 1px dimension sr-only technique',
			html: '<span><svg aria-hidden="true"></svg><span class="srt">About</span></span>',
			css: '.srt { position: absolute; width: 1px; height: 1px; overflow: hidden; }',
			shouldPass: true,
		},
		{
			name: 'should pass for sr-only sibling whose name comes from image alt text',
			html: '<span><svg aria-hidden="true"></svg><span class="srt"><img src="a.png" alt="About"></span></span>',
			css: '.srt { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }',
			shouldPass: true,
		},
		{
			name: 'should pass for display:none',
			html: '<div style="display:none;" aria-hidden="true">Hidden content</div>',
			shouldPass: true,
		},
		{
			name: 'should pass for visibility:hidden',
			html: '<div style="visibility:hidden;" aria-hidden="true"></div>',
			shouldPass: true,
		},
		{
			name: 'should pass for link with visible text and display:none svg',
			html: '<a href="/about">About Us<svg style="display:none;" aria-hidden="true"></svg></a>',
			shouldPass: true,
		},
		{
			name: 'should pass for button with aria-label and mixed hidden elements',
			html: '<button aria-label="Menu"><span style="display:none;" aria-hidden="true">Icon</span><span style="visibility:hidden;" aria-hidden="true">Text</span></button>',
			shouldPass: true,
		},
		{
			name: 'should pass for element with both display:none and visibility:hidden',
			html: '<div style="display:none; visibility:hidden;" aria-hidden="true">Super hidden</div>',
			shouldPass: true,
		},
		{
			name: 'should pass for element with aria-hidden="false"',
			html: '<div aria-hidden="false">Visible content</div>',
			shouldPass: true,
		},
		{
			name: 'should pass for decorative image with aria-hidden',
			html: '<img src="decorative.jpg" alt="" role="presentation" aria-hidden="true">',
			shouldPass: true,
		},

		// Failing cases
		{
			name: 'should fail for link with only hidden SVG',
			html: '<a href="https://twitter.com/heyamberhinds" class="wp-block-social-link-anchor"><svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M13.982 10.622 L20.54 3h-1.554"></path></svg></a>',
			shouldPass: false,
		},
		{
			name: 'should fail for button with only hidden SVG',
			html: '<button type="button" class="components-button"><svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12.158,12.786L9.46,20.625c0.806"></path></svg></button>',
			shouldPass: false,
		},
		{
			name: 'should fail for div with important content',
			html: '<div aria-hidden="true">Important content</div>',
			shouldPass: false,
		},
		{
			name: 'should fail when the sibling only has an sr-only class name but no sr-only CSS',
			html: '<span><svg aria-hidden="true"></svg><span class="sr-only">About</span></span>',
			shouldPass: false,
		},
		{
			name: 'should fail when the sibling uses a class named hidden that is display:none',
			html: '<span><svg aria-hidden="true"></svg><span class="hidden">About</span></span>',
			css: '.hidden { display: none; }',
			shouldPass: false,
		},
		{
			name: 'should fail when the sibling uses a class named invisible that is visibility:hidden',
			html: '<span><svg aria-hidden="true"></svg><span class="invisible">About</span></span>',
			css: '.invisible { visibility: hidden; }',
			shouldPass: false,
		},
		{
			name: 'should fail when the sr-only sibling has no text',
			html: '<span><svg aria-hidden="true"></svg><span class="srt"></span></span>',
			css: '.srt { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }',
			shouldPass: false,
		},
		{
			name: 'should fail when the sr-only sibling only has an image with empty alt',
			html: '<span><svg aria-hidden="true"></svg><span class="srt"><img src="a.png" alt=""></span></span>',
			css: '.srt { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }',
			shouldPass: false,
		},
		{
			name: 'should fail when the sr-only sibling is itself aria-hidden',
			html: '<span><svg aria-hidden="true"></svg><span class="srt" aria-hidden="true">About</span></span>',
			css: '.srt { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }',
			shouldPass: false,
		},
		{
			name: 'should fail when the sr-only sibling is display:none',
			html: '<span><svg aria-hidden="true"></svg><span class="srt">About</span></span>',
			css: '.srt { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); display: none; }',
			shouldPass: false,
		},
		{
			name: 'should fail for link with empty aria-label',
			html: '<a href="/about" aria-label=""><svg aria-hidden="true"></svg></a>',
			shouldPass: false,
		},
		{
			name: 'should fail for nested aria-hidden elements',
			html: '<div aria-hidden="true"><button aria-hidden="true"><svg></svg></button></div>',
			shouldPass: false,
		},
		{
			name: 'should fail for aria-hidden on semantic elements',
			html: '<h2 aria-hidden="true">Important heading</h2>',
			shouldPass: false,
		},
		{
			// The outer .wp-block-cover container holds real content and is not
			// excluded by the selector — only the decorative child elements are.
			name: 'should fail for aria-hidden="true" on the outer cover block container (hides real content)',
			html: '<div class="wp-block-cover" aria-hidden="true"><div class="wp-block-cover__inner-container"><p>Visible content</p></div></div>',
			shouldPass: false,
		},
		{
			name: 'should fail for aria-hidden on form controls',
			html: '<input type="text" aria-hidden="true">',
			shouldPass: false,
		},
		{
			name: 'should handle empty elements properly',
			html: '<div aria-hidden="true"></div>',
			shouldPass: false,
		},
		{
			name: 'should fail for element with whitespace text only',
			html: '<button><svg aria-hidden="true"></svg>   </button>',
			shouldPass: false,
		},
	];

	testCases.forEach( ( testCase ) => {
		test( testCase.name, async () => {
			// Clear any previous styles
			const existingStyles = document.head.querySelectorAll( 'style[data-test-styles]' );
			existingStyles.forEach( ( el ) => el.remove() );

			// Add CSS if provided
			if ( testCase.css ) {
				const styleEl = document.createElement( 'style' );
				styleEl.setAttribute( 'data-test-styles', 'true' );
				styleEl.textContent = testCase.css;
				document.head.appendChild( styleEl );
			}

			document.body.innerHTML = testCase.html;

			const results = await axe.run( document.body, {
				runOnly: [ 'aria_hidden_validation' ],
			} );

			if ( testCase.shouldPass ) {
				expect( results.violations.length ).toBe( 0 );
			} else {
				expect( results.violations.length ).toBeGreaterThan( 0 );
			}
		} );
	} );
} );

describe( 'aria_hidden_validation: still reported', () => {
	test.each( [
		{ name: 'hidden paragraph', html: '<div><p aria-hidden="true">The office is closed today.</p></div>' },
	] )( 'reports $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'aria_hidden_validation' ] } );

		expect( results.violations.length ).toBeGreaterThan( 0 );
	} );
} );

describe( 'aria_hidden_validation: role none not being accepted', () => {
	test.each( [
		{ name: 'role none', html: '<div><svg role="none" aria-hidden="true"></svg></div>' },
	] )( 'does not report $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'aria_hidden_validation' ] } );

		expect( results.violations ).toHaveLength( 0 );
	} );
} );

describe( 'aria_hidden_validation: an icon in a button named by its title', () => {
	test.each( [
		{ name: 'button with a title', html: '<button title="Close"><svg aria-hidden="true"></svg></button>' },
	] )( 'does not report $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'aria_hidden_validation' ] } );

		expect( results.violations ).toHaveLength( 0 );
	} );
} );

describe( 'aria_hidden_validation: an icon nested deeper in a button with text', () => {
	test.each( [
		{ name: 'nested icon beside text', html: '<button><span><svg aria-hidden="true"></svg></span> Close</button>' },
	] )( 'does not report $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'aria_hidden_validation' ] } );

		expect( results.violations ).toHaveLength( 0 );
	} );
} );

describe( 'aria_hidden_validation: a role none that is not the first role', () => {
	test.each( [
		{ name: 'a heading with none as a later role', html: '<div><h2 role="heading none" aria-hidden="true">Important heading</h2></div>' },
	] )( 'reports $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'aria_hidden_validation' ] } );

		expect( results.violations.length ).toBeGreaterThan( 0 );
	} );
} );

describe( 'aria_hidden_validation: a focusable element with role none', () => {
	test.each( [
		{ name: 'a text input', html: '<div><input type="text" role="none" aria-hidden="true"></div>' },
		{ name: 'an element in the tab order', html: '<div><div tabindex="0" role="presentation" aria-hidden="true">Menu</div></div>' },
	] )( 'reports $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'aria_hidden_validation' ] } );

		expect( results.violations.length ).toBeGreaterThan( 0 );
	} );
} );

describe( 'aria_hidden_validation: a nested icon in a control with a fallback role', () => {
	test.each( [
		{ name: 'role button link', html: '<div><div role="button link" aria-label="Close"><span><svg aria-hidden="true"></svg></span></div></div>' },
	] )( 'does not report $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'aria_hidden_validation' ] } );

		expect( results.violations ).toHaveLength( 0 );
	} );
} );

describe( 'aria_hidden_validation: focusable hidden content in a named control', () => {
	test.each( [
		{ name: 'a hidden element in the tab order', html: '<button title="Close"><span><span tabindex="0" role="none" aria-hidden="true">Close</span></span></button>' },
		{ name: 'a hidden wrapper of a focusable element', html: '<button title="Close"><span><span aria-hidden="true"><span tabindex="0">Close</span></span></span></button>' },
	] )( 'reports $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'aria_hidden_validation' ] } );

		expect( results.violations.length ).toBeGreaterThan( 0 );
	} );
} );

describe( 'aria_hidden_validation: focusable content that another exception lets through', () => {
	test.each( [
		{ name: 'a focusable child of a named button', html: '<button aria-label="Close"><span tabindex="0" aria-hidden="true">Close</span></button>' },
		{ name: 'a focusable element inside a wrapper with role none', html: '<div><div role="none" aria-hidden="true"><a href="/x">Read the report</a></div></div>' },
	] )( 'reports $name', async ( { html } ) => {
		document.body.innerHTML = html;

		const results = await axe.run( document.body, { runOnly: [ 'aria_hidden_validation' ] } );

		expect( results.violations.length ).toBeGreaterThan( 0 );
	} );
} );
