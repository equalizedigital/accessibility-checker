import axe from 'axe-core';

beforeAll( async () => {
	// Dynamically import the custom rule
	const emptyButtonRuleModule = await import( '../../../src/pageScanner/rules/empty-button.js' );
	const emptyButtonCheckModule = await import( '../../../src/pageScanner/checks/button-is-empty.js' );
	const emptyButtonRule = emptyButtonRuleModule.default;
	const emptyButtonCheck = emptyButtonCheckModule.default;

	// Configure axe with the custom rule
	axe.configure( {
		rules: [ emptyButtonRule ],
		checks: [ emptyButtonCheck ],
	} );
} );

beforeEach( () => {
	document.body.innerHTML = '';
} );

describe( 'Empty Button Validation', () => {
	const testCases = [
		// Passing cases
		{
			name: 'should pass for button with visible text',
			html: '<button>Click Me</button>',
			shouldPass: true,
		},
		{
			name: 'should pass for button with aria-label',
			html: '<button aria-label="Submit"></button>',
			shouldPass: true,
		},
		{
			name: 'should pass for button with title attribute',
			html: '<button title="Submit"></button>',
			shouldPass: true,
		},
		// Screen reader only text is a valid accessible name, so it must not count as hidden.
		{
			name: 'should pass for button with only screen reader only text (clip-path technique)',
			html: '<button><span style="position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%);">Menu</span><i class="fas fa-bars"></i></button>',
			shouldPass: true,
		},
		{
			name: 'should pass for button with only screen reader only text (clip rect technique)',
			html: '<button><span style="position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0px, 0px, 0px, 0px);">Menu</span></button>',
			shouldPass: true,
		},
		{
			name: 'should pass for button with an image and alt text',
			html: '<button><img src="icon.png" alt="Submit"></button>',
			shouldPass: true,
		},
		{
			name: 'should pass for img with role="button" and alt text',
			html: '<img role="button" alt="Submit" src="submit.png" tabindex="0">',
			shouldPass: true,
		},
		{
			name: 'should pass for image input with role="button" and alt text',
			html: '<input type="image" role="button" alt="Submit" src="submit.png">',
			shouldPass: true,
		},
		// Additional passing cases - Edge cases
		{
			name: 'should pass for button with nested span containing text',
			html: '<button><span>Click Me</span></button>',
			shouldPass: true,
		},
		{
			name: 'should pass for button with deeply nested content',
			html: '<button><div><span><strong>Submit</strong></span></div></button>',
			shouldPass: true,
		},
		{
			name: 'should pass for button with HTML entities',
			html: '<button>&hearts; Like</button>',
			shouldPass: true,
		},
		{
			name: 'should pass for button with aria-labelledby',
			html: '<span id="label-text">Submit Form</span><button aria-labelledby="label-text"></button>',
			shouldPass: true,
		},
		{
			name: 'should pass for div with role="button" and text',
			html: '<div role="button">Click Me</div>',
			shouldPass: true,
		},
		{
			name: 'should pass for input button with value="0"',
			html: '<input type="button" value="0">',
			shouldPass: true,
		},
		{
			name: 'should pass for button with SVG that has title',
			html: '<button><svg><title>Submit</title></svg></button>',
			shouldPass: true,
		},
		{
			name: 'should pass for button with SVG that has aria-label',
			html: '<button><svg aria-label="Submit form"></svg></button>',
			shouldPass: true,
		},
		{
			name: 'should pass for button with font icon that has aria-label',
			html: '<button><i class="fa fa-search" aria-label="Search"></i></button>',
			shouldPass: true,
		},
		{
			name: 'should pass for button with mixed content (text and image)',
			html: '<button><img src="icon.png" alt=""> Submit</button>',
			shouldPass: true,
		},
		{
			name: 'should pass for button with aria-description',
			html: '<button aria-description="This button submits the form"></button>',
			shouldPass: true,
		},
		{
			name: 'should pass for button with aria-describedby',
			html: '<span id="desc-text">This button submits the form</span><button aria-describedby="desc-text"></button>',
			shouldPass: true,
		},
		{
			name: 'should pass for button with emoji only',
			html: '<button>👍</button>',
			shouldPass: true,
		},
		{
			name: 'should pass for div with role="button", aria-hidden="true", and tabindex="-1"',
			html: '<div role="button" aria-hidden="true" tabindex="-1"></div>',
			shouldPass: true,
		},
		{
			name: 'should pass for button with aria-hidden="true" and tabindex="-1"',
			html: '<button aria-hidden="true" tabindex="-1"></button>',
			shouldPass: true,
		},
		{
			name: 'should pass for the Google Maps marker pattern (role="button" with aria-hidden="true" and tabindex="-1")',
			html: '<div role="button" style="width: 26px; height: 37px; overflow: hidden; position: absolute;" tabindex="-1" aria-hidden="true"><img alt="" src="transparent.png"></div>',
			shouldPass: true,
		},

		// Failing cases
		{
			name: 'should fail for button with no text, aria-label, or title',
			html: '<button></button>',
			shouldPass: false,
		},
		{
			name: 'should fail for button with only whitespace text',
			html: '<button>   </button>',
			shouldPass: false,
		},
		{
			name: 'should fail for button with an image but no alt text',
			html: '<button><img src="icon.png" alt=""></button>',
			shouldPass: false,
		},
		{
			name: 'should fail for img with role="button" and empty alt',
			html: '<img role="button" alt="" src="submit.png" tabindex="0">',
			shouldPass: false,
		},
		{
			name: 'should fail for img with role="button" and whitespace-only alt',
			html: '<img role="button" alt="   " src="submit.png">',
			shouldPass: false,
		},
		{
			name: 'should fail for img with role="button" and no alt',
			html: '<img role="button" src="submit.png">',
			shouldPass: false,
		},
		{
			name: 'should fail for image input with role="button" and empty alt',
			html: '<input type="image" role="button" alt="" src="submit.png">',
			shouldPass: false,
		},
		{
			name: 'should fail for div with role="button" and only an alt attribute',
			html: '<div role="button" alt="Submit"></div>',
			shouldPass: false,
		},
		{
			name: 'should fail for input button with no value attribute',
			html: '<input type="button">',
			shouldPass: false,
		},
		// Additional failing cases - Edge cases
		{
			name: 'should fail for button with nested empty elements',
			html: '<button><span></span><div></div></button>',
			shouldPass: false,
		},
		{
			name: 'should fail for button with only whitespace in nested elements',
			html: '<button><span>   </span></button>',
			shouldPass: false,
		},
		{
			name: 'should fail for div with role="button" but no accessible name',
			html: '<div role="button"></div>',
			shouldPass: false,
		},
		{
			name: 'should fail for button with SVG that has no accessible name',
			html: '<button><svg viewBox="0 0 100 100"></svg></button>',
			shouldPass: false,
		},
		{
			name: 'should fail for button with SVG that has empty title',
			html: '<button><svg><title></title></svg></button>',
			shouldPass: false,
		},
		{
			name: 'should fail for button with SVG that has whitespace-only title',
			html: '<button><svg><title>   </title></svg></button>',
			shouldPass: false,
		},
		{
			name: 'should fail for button with font icon without accessibility attributes',
			html: '<button><i class="fa fa-search"></i></button>',
			shouldPass: false,
		},
		{
			name: 'should fail for anchor with role="button" and no text or accessible attributes',
			html: '<a href="#" role="button"></a>',
			shouldPass: false,
		},
		{
			name: 'should fail for input button with empty value attribute',
			html: '<input type="button" value="">',
			shouldPass: false,
		},
		{
			name: 'should fail for button with only non-breaking spaces',
			html: '<button>&nbsp;&nbsp;&nbsp;</button>',
			shouldPass: false,
		},
		{
			name: 'should fail for complex button with multiple empty elements',
			html: '<button><span></span><div><i class="icon"></i><img src="img.jpg" alt=""></div></button>',
			shouldPass: false,
		},
		{
			name: 'should fail for button with aria-hidden="true" as interactive elements with aria hidden should still be checked',
			html: '<button aria-hidden="true"></button>',
			shouldPass: false,
		},
		{
			name: 'should fail for button with tabindex="-1" but no aria-hidden (still reachable by screen readers)',
			html: '<button tabindex="-1"></button>',
			shouldPass: false,
		},
		{
			name: 'should fail for div with role="button" with only tabindex="-1" but no aria-hidden',
			html: '<div role="button" tabindex="-1"></div>',
			shouldPass: false,
		},
		{
			name: 'should fail for button with empty aria-description',
			html: '<button aria-description=""></button>',
			shouldPass: false,
		},
		{
			name: 'should fail for button with aria-describedby referencing non-existent element',
			html: '<button aria-describedby="non-existent-id"></button>',
			shouldPass: false,
		},
		{
			name: 'should fail for button with aria-describedby referencing empty elements',
			html: '<span id="empty-desc1"></span><span id="empty-desc2">   </span><button aria-describedby="empty-desc1 empty-desc2"></button>',
			shouldPass: false,
		},
		{
			name: 'should fail for button with only aria-hidden content',
			html: '<button><span aria-hidden="true">X</span></button>',
			shouldPass: false,
		},
		{
			name: 'should fail for button with only visually hidden content and unlabeled icon',
			html: '<button><span style="display: none;">Menu</span><i class="fas fa-bars"></i></button>',
			shouldPass: false,
		},
		{
			name: 'should fail for button with only visibility:hidden content and unlabeled icon',
			html: '<button><span style="visibility: hidden;">Close</span><i class="fas fa-times"></i></button>',
			shouldPass: false,
		},
		{
			name: 'should fail for empty button with only an aria-hidden svg inside a visibility:hidden container',
			html: '<div style="visibility: hidden;"><button><svg aria-hidden="true"><path d="M0 0"></path></svg></button></div>',
			shouldPass: false,
		},
		{
			name: 'should fail for button with only explicitly hidden text inside a visibility:hidden container',
			html: '<div style="visibility: hidden;"><button><span style="visibility: hidden;">Close</span><i class="fas fa-times"></i></button></div>',
			shouldPass: false,
		},
		{
			name: 'should fail for button with text hidden by a stylesheet class inside a visibility:hidden container',
			html: '<style>.is-hidden { visibility: hidden; }</style><div style="visibility: hidden;"><button><span class="is-hidden">Close</span></button></div>',
			shouldPass: false,
		},
		// Buttons inside closed tabs or accordions inherit visibility:hidden from the panel.
		{
			name: 'should pass for button with text inside a visibility:hidden container',
			html: '<div style="visibility: hidden;"><button>Click Me</button></div>',
			shouldPass: true,
		},
		{
			name: 'should pass for link with role="button", text and aria-hidden svg inside a hidden tab panel',
			html: '<div class="wpb_tab wpb_ui-tabs-hide" style="visibility: hidden; opacity: 0;"><h6><span class="link_wrap"><a class="link_text" role="button" href="/charter-schools"><span class="text">Discover more...</span><svg aria-hidden="true" width="20" height="20" viewBox="0 0 22 22"><g><path class="arrow" d="M -2.5 5 C -2.5 5 2.5 0 2.5 0"></path></g></svg></a></span></h6></div>',
			shouldPass: true,
		},
		// A button that is itself visibility:hidden still counts its own text. Only children hidden on their own are skipped.
		{
			name: 'should pass for button with text that is itself visibility:hidden',
			html: '<button style="visibility: hidden;">Click Me</button>',
			shouldPass: true,
		},
	];

	testCases.forEach( ( testCase ) => {
		test( testCase.name, async () => {
			document.body.innerHTML = testCase.html;

			const results = await axe.run( document.body, {
				runOnly: [ 'empty_button' ],
			} );

			if ( testCase.shouldPass ) {
				expect( results.violations.length ).toBe( 0 );
			} else {
				expect( results.violations.length ).toBeGreaterThan( 0 );
			}
		} );
	} );

	test( 'should not write to the style attribute of a visible button', async () => {
		document.body.innerHTML = '<button id="no-style">Go</button><button id="with-style" style="color: red;">Go</button>';

		const records = [];
		const observer = new window.MutationObserver( ( list ) => records.push( ...list ) );
		observer.observe( document.body, { attributes: true, subtree: true } );

		await axe.run( document.body, {
			runOnly: [ 'empty_button' ],
		} );

		records.push( ...observer.takeRecords() );
		observer.disconnect();
		const styleMutations = records.filter( ( record ) => record.attributeName === 'style' );

		expect( styleMutations ).toHaveLength( 0 );
		expect( document.getElementById( 'no-style' ).hasAttribute( 'style' ) ).toBe( false );
		expect( document.getElementById( 'with-style' ).getAttribute( 'style' ) ).toBe( 'color: red;' );
	} );

	test( 'should restore the button style attribute inside a visibility:hidden container', async () => {
		document.body.innerHTML = '<div style="visibility: hidden;"><button id="no-style">Go</button><button id="with-style" style="color: red;">Go</button></div>';

		await axe.run( document.body, {
			runOnly: [ 'empty_button' ],
		} );

		expect( document.getElementById( 'no-style' ).hasAttribute( 'style' ) ).toBe( false );
		expect( document.getElementById( 'with-style' ).getAttribute( 'style' ) ).toBe( 'color: red;' );
	} );

	// jsdom does not run CSS transitions, so copy what browsers do: a visibility change starts
	// at the old value, and the element and its children still compute as hidden.
	describe( 'with a CSS transition inside a visibility:hidden container', () => {
		const realGetComputedStyle = window.getComputedStyle;

		const isTransitioning = ( el ) => {
			for ( let current = el; current; current = current.parentElement ) {
				if ( current.classList.contains( 'has-transition' ) && current.style.transition !== 'none' ) {
					return true;
				}
			}
			return false;
		};

		beforeEach( () => {
			jest.spyOn( window, 'getComputedStyle' ).mockImplementation( ( el, pseudo ) => {
				const style = realGetComputedStyle.call( window, el, pseudo );
				if ( ! isTransitioning( el ) ) {
					return style;
				}
				return new Proxy( style, {
					get( target, prop ) {
						if ( prop === 'visibility' ) {
							return 'hidden';
						}
						const value = target[ prop ];
						return typeof value === 'function' ? value.bind( target ) : value;
					},
				} );
			} );
		} );

		afterEach( () => {
			jest.restoreAllMocks();
		} );

		const transitionCases = [
			{
				name: 'should pass for an Elementor submit button with a transition on the button',
				html: '<button class="elementor-button has-transition" type="submit"><span class="elementor-button-content-wrapper"><span class="elementor-button-text">Send us your question</span></span></button>',
				shouldPass: true,
			},
			{
				name: 'should pass for a button with a transition on its child',
				html: '<button><span class="has-transition">Send</span></button>',
				shouldPass: true,
			},
			{
				name: 'should fail for a button with a transition and no text',
				html: '<button class="has-transition"><svg aria-hidden="true"><path d="M0 0"></path></svg></button>',
				shouldPass: false,
			},
			{
				name: 'should fail for a button with a transition and only text hidden on its own',
				html: '<button class="has-transition"><span style="visibility: hidden;">Close</span></button>',
				shouldPass: false,
			},
		];

		test.each( transitionCases )( '$name', async ( { html, shouldPass } ) => {
			document.body.innerHTML = `<div style="visibility: hidden;">${ html }</div>`;

			const results = await axe.run( document.body, {
				runOnly: [ 'empty_button' ],
			} );

			expect( results.violations ).toHaveLength( shouldPass ? 0 : 1 );
		} );

		test( 'should restore the style attributes of the button and its children', async () => {
			const html = '<div style="visibility: hidden;"><button class="has-transition" style="color: red; transition: all 0.3s;"><span>Go</span><span style="color: blue;">now</span></button></div>';
			document.body.innerHTML = html;

			await axe.run( document.body, {
				runOnly: [ 'empty_button' ],
			} );

			expect( document.body.innerHTML ).toBe( html );
		} );

		test( 'should read the button as hidden again before transitions are restored', async () => {
			document.body.innerHTML = '<div style="visibility: hidden;"><button class="has-transition"><span>Go</span></button></div>';
			const button = document.querySelector( 'button' );
			const getStyle = window.getComputedStyle.getMockImplementation();
			let hiddenReads = 0;
			window.getComputedStyle.mockImplementation( ( el, pseudo ) => {
				if ( el === button && el.style.visibility === 'hidden' && el.style.transition === 'none' ) {
					hiddenReads++;
				}
				return getStyle( el, pseudo );
			} );

			await axe.run( document.body, {
				runOnly: [ 'empty_button' ],
			} );

			expect( hiddenReads ).toBeGreaterThan( 0 );
		} );
	} );
} );
