/**
 * Tests for New Window Warning tooltip
 */

describe( 'New Window Warning Tooltip', () => {
	let NewWindowWarning;
	let anwwLinkTooltip;
	let documentListeners;

	beforeEach( async () => {
		// Reset DOM
		document.body.innerHTML = '';
		document.head.innerHTML = '';

		// Reset window size to a standard viewport
		Object.defineProperty( window, 'innerWidth', {
			writable: true,
			configurable: true,
			value: 1024,
		} );
		Object.defineProperty( window, 'innerHeight', {
			writable: true,
			configurable: true,
			value: 768,
		} );
		Object.defineProperty( window, 'scrollY', {
			writable: true,
			configurable: true,
			value: 0,
		} );
		Object.defineProperty( window, 'scrollX', {
			writable: true,
			configurable: true,
			value: 0,
		} );

		// Clear module cache to get fresh import
		jest.resetModules();
		documentListeners = jest.spyOn( document, 'addEventListener' );

		// Import the module
		const module = await import( '../../../src/frontendFixes/Fixes/newWindowWarning.js' );
		NewWindowWarning = module.default;
	} );

	afterEach( () => {
		// A previous module's rerun handler would otherwise process the next
		// test's links first and bind them to a detached tooltip.
		for ( const [ type, listener, options ] of documentListeners.mock.calls ) {
			document.removeEventListener( type, listener, options );
		}
		documentListeners.mockRestore();
		delete window.edac_frontend_fixes;
		delete window.anww_localized;
		// Clean up any tooltips
		document.querySelectorAll( '.edac-nww-tooltip' ).forEach( ( el ) => el.remove() );
	} );

	describe( 'Tooltip Initialization', () => {
		test( 'creates tooltip element when initialized', () => {
			NewWindowWarning();

			anwwLinkTooltip = document.querySelector( '.edac-nww-tooltip' );
			expect( anwwLinkTooltip ).not.toBeNull();
			expect( anwwLinkTooltip.getAttribute( 'role' ) ).toBe( 'tooltip' );
		} );

		test( 'tooltip is initially hidden', () => {
			NewWindowWarning();

			anwwLinkTooltip = document.querySelector( '.edac-nww-tooltip' );
			expect( anwwLinkTooltip.style.display ).toBe( 'none' );
		} );
	} );

	describe( 'Tooltip Positioning and Overflow Handling', () => {
		test( 'tooltip positioning logic works without errors', () => {
			document.body.innerHTML = '<a href="http://example.com" target="_blank">Link</a>';

			NewWindowWarning();

			const link = document.querySelector( 'a' );

			// Trigger mouseenter - positioning logic should run without error
			const event = new MouseEvent( 'mouseenter', { bubbles: true, pageX: 1000, pageY: 100 } );
			link.dispatchEvent( event );

			anwwLinkTooltip = document.querySelector( '.edac-nww-tooltip' );

			// Tooltip should be visible and positioned
			expect( anwwLinkTooltip.style.display ).toBe( 'block' );
			expect( anwwLinkTooltip.style.position ).toBe( 'absolute' );
		} );

		test( 'tooltip can be positioned at various coordinates', () => {
			document.body.innerHTML = '<a href="http://example.com" target="_blank">Link</a>';

			NewWindowWarning();

			const link = document.querySelector( 'a' );

			// Trigger mouseenter
			const event = new MouseEvent( 'mouseenter', { bubbles: true, pageX: 100, pageY: 100 } );
			link.dispatchEvent( event );

			anwwLinkTooltip = document.querySelector( '.edac-nww-tooltip' );

			// Tooltip should be positioned and visible
			expect( anwwLinkTooltip.style.display ).toBe( 'block' );
			expect( anwwLinkTooltip.style.position ).toBe( 'absolute' );
		} );
	} );

	describe( 'Link Processing', () => {
		test( 'processes links with target="_blank"', () => {
			document.body.innerHTML = '<a href="http://example.com" target="_blank">External Link</a>';

			NewWindowWarning();

			const link = document.querySelector( 'a' );

			// Should have aria-label updated
			expect( link.getAttribute( 'aria-label' ) ).toContain( 'opens a new window' );

			// Should have external link icon
			expect( link.querySelector( '.edac-nww-external-link-icon' ) ).not.toBeNull();

			// Should be marked as processed
			expect( link.getAttribute( 'data-nww-processed' ) ).toBe( 'true' );
		} );

		test( 'processes links inserted after an edac-fixes-rerun event', () => {
			document.body.innerHTML = '<div id="edbs-table-1"></div>';

			NewWindowWarning();

			// Simulate content added after load, like a BoardScribe table
			// re-render, then the rerun event the fixes entry fires for it.
			document.getElementById( 'edbs-table-1' ).innerHTML =
				'<a href="http://example.com/minutes.pdf" target="_blank">Minutes</a>';
			document.dispatchEvent( new CustomEvent( 'edac-fixes-rerun' ) );

			const link = document.querySelector( 'a' );
			expect( link.getAttribute( 'aria-label' ) ).toContain( 'opens a new window' );
			expect( link.querySelectorAll( '.edac-nww-external-link-icon' ) ).toHaveLength( 1 );
			expect( link.getAttribute( 'data-nww-processed' ) ).toBe( 'true' );
		} );

		test( 'does not add a second icon to links already processed when rerun', () => {
			document.body.innerHTML = '<a href="http://example.com" target="_blank">External Link</a>';

			NewWindowWarning();
			document.dispatchEvent( new CustomEvent( 'edac-fixes-rerun' ) );

			const link = document.querySelector( 'a' );
			expect( link.querySelectorAll( '.edac-nww-external-link-icon' ) ).toHaveLength( 1 );
			expect( link.getAttribute( 'aria-label' ).match( /opens a new window/g ) ).toHaveLength( 1 );
		} );

		describe( 'aria-label computation (updateAriaLabel)', () => {
			test( 'keeps a dynamically rendered BoardScribe label intact while adding the icon and focus tooltip once', () => {
				NewWindowWarning();
				const label = 'View Agenda for Monday, March 15, 2024 (opens in a new window)';
				document.body.insertAdjacentHTML( 'beforeend', `<a href="/agenda" target="_blank" aria-label="${ label }">View Agenda</a>` );
				document.dispatchEvent( new CustomEvent( 'edac-fixes-rerun' ) );
				document.dispatchEvent( new CustomEvent( 'edac-fixes-rerun' ) );

				const link = document.querySelector( 'a' );
				expect( link.getAttribute( 'aria-label' ) ).toBe( label );
				expect( link.dataset.nwwProcessed ).toBe( 'true' );
				expect( link.querySelectorAll( '.edac-nww-external-link-icon[aria-hidden="true"]' ) ).toHaveLength( 1 );
				link.focus();
				const tooltip = document.querySelector( '.edac-nww-tooltip' );
				expect( tooltip.style.display ).toBe( 'block' );
				expect( tooltip.textContent ).toBe( 'opens a new window' );
			} );

			test.each( [
				'Minutes (opens in new tab)',
				'Agenda <span class="screen-reader-text">Opens in a new window</span>',
				'<img alt="Agenda, opens a new window">',
				'Agenda <span aria-label="opens in a new tab"></span>',
				'Agenda <span>opens in</span> new window',
			] )( 'does not override a warning in link content: %s', ( contents ) => {
				document.body.innerHTML = `<a href="/" target="_blank">${ contents }</a>`;
				NewWindowWarning();
				expect( document.querySelector( 'a' ).hasAttribute( 'aria-label' ) ).toBe( false );
			} );

			test.each( [
				'Agenda (new window)',
				'Agenda (new tab)',
				'Agenda (will open in a new tab)',
				'Agenda (opens in a new browser window)',
			] )( 'preserves the existing aria-label "%s" and adds one icon', ( label ) => {
				document.body.innerHTML = `<a href="/" target="_blank" aria-label="${ label }">Agenda</a>`;
				NewWindowWarning();
				const link = document.querySelector( 'a' );
				expect( link.getAttribute( 'aria-label' ) ).toBe( label );
				expect( link.querySelectorAll( '.edac-nww-external-link-icon' ) ).toHaveLength( 1 );
			} );

			test( 'distinguishes CSS-hidden warnings from screen-reader text and referenced labels', () => {
				document.head.innerHTML = '<style>.hidden { display: none; } .sr { position: absolute; clip-path: inset(50%); }</style>';
				document.body.innerHTML = `
					<a href="/" target="_blank">Agenda<span class="hidden">opens a new tab</span></a>
					<a href="/" target="_blank">Agenda<span class="sr">opens a new tab</span></a>
					<span class="hidden" id="reference">Agenda <span>opens a new tab</span></span>
					<a href="/" target="_blank" aria-labelledby="reference">View</a>`;
				NewWindowWarning();
				const [ hidden, clipped, referenced ] = document.querySelectorAll( 'a' );
				expect( hidden.getAttribute( 'aria-label' ) ).toBe( 'Agenda, opens a new window' );
				expect( clipped.hasAttribute( 'aria-label' ) ).toBe( false );
				expect( referenced.getAttribute( 'aria-labelledby' ) ).toBe( 'reference' );
			} );

			test.each( [
				'aria-hidden="true"',
				'hidden',
				'style="display:none"',
				'style="visibility:hidden"',
				'class="decorative"',
			] )( 'ignores a warning hidden with %s even inside a closed menu', ( attributes ) => {
				document.head.innerHTML = '<style>.decorative { visibility: hidden; }</style>';
				document.body.innerHTML = `
					<nav style="visibility:hidden">
						<a href="/" target="_blank">Annual <span>report</span><span ${ attributes }>opens in a new tab</span></a>
					</nav>`;
				NewWindowWarning();
				const link = document.querySelector( 'a' );
				expect( link.getAttribute( 'aria-label' ) ).toBe( 'Annual report, opens a new window' );
				expect( link.hasAttribute( 'style' ) ).toBe( false );
				expect( window.getComputedStyle( link ).visibility ).toBe( 'hidden' );
			} );

			test( 'keeps image alt text and restores a collapsed link’s original inline styles', () => {
				const style = 'color: red; visibility: collapse !important;';
				document.body.innerHTML = `<a href="/" target="_blank" style="${ style }"><img alt="Annual report"></a>`;
				NewWindowWarning();
				const link = document.querySelector( 'a' );
				expect( link.getAttribute( 'aria-label' ) ).toBe( 'Annual report, opens a new window' );
				expect( link.getAttribute( 'style' ) ).toBe( style );
			} );

			test( 'preserves a title that names an icon link and already warns', () => {
				document.body.innerHTML = '<a href="/" target="_blank" title="Minutes (opens in a new tab)"><i aria-hidden="true"></i></a>';
				NewWindowWarning();
				expect( document.querySelector( 'a' ).hasAttribute( 'aria-label' ) ).toBe( false );
			} );

			test( 'recognizes an existing warning on window.open links', () => {
				document.body.innerHTML = '<a href="/" onclick="window.open(this.href)">Minutes (opens new tab)</a>';
				NewWindowWarning();
				const link = document.querySelector( 'a' );
				expect( link.hasAttribute( 'aria-label' ) ).toBe( false );
				expect( link.dataset.nwwProcessed ).toBe( 'true' );
			} );

			test.each( [
				[ 'aria-label="Minutes"', 'Minutes (opens a new window)', 'Minutes' ],
				[ 'aria-label="  "', 'Minutes', 'Minutes' ],
				[ 'aria-labelledby="missing"', 'Minutes', 'Minutes' ],
				[ '', 'Minutes<span aria-hidden="true">opens a new window</span>', 'Minutes' ],
				[ '', 'Minutes<span hidden>opens in a new tab</span>', 'Minutes' ],
				[ '', 'Minutes<span style="display:none">opens in a new tab</span>', 'Minutes' ],
				[ '', 'Minutes<span style="visibility:hidden">opens in a new tab</span>', 'Minutes' ],
				[ '', 'New Window Installation Guide', 'New Window Installation Guide' ],
			] )( 'adds one warning to the effective name for %s %s', ( attributes, contents, name ) => {
				document.body.innerHTML = `<a href="/" target="_blank" ${ attributes }>${ contents }</a>`;
				NewWindowWarning();
				expect( document.querySelector( 'a' ).getAttribute( 'aria-label' ) ).toBe( `${ name }, opens a new window` );
			} );

			test.each( [
				[ '<img aria-labelledby="name" alt="Agenda (opens a new window)">', 'Agenda, opens a new window' ],
				[ '<img aria-labelledby="name" aria-label="File (opens a new window)" alt="File">', 'Agenda, opens a new window' ],
				[ '<img aria-labelledby="name warning" alt="File">', null ],
				[ 'Minutes<img aria-hidden="true" aria-labelledby="warning" alt="">', 'Minutes, opens a new window' ],
				[ '<img aria-labelledby="missing" alt="Minutes">', 'Minutes, opens a new window' ],
				[ '<img aria-labelledby="empty" alt="Minutes">', 'Minutes, opens a new window' ],
				[ '<img id="self" aria-labelledby="self" alt="Minutes">', 'Minutes, opens a new window' ],
			] )( 'resolves descendant labels before fallback text for %s', ( content, expected ) => {
				document.body.innerHTML = `
					<span hidden id="warning">opens in a new tab</span>
					<span id="name">Agenda</span><span id="empty"></span>
					<a href="/" target="_blank">${ content }</a>`;
				NewWindowWarning();
				expect( document.querySelector( 'a' ).getAttribute( 'aria-label' ) ).toBe( expected );
			} );

			test( 'stops following references throughout a referenced subtree', () => {
				document.body.innerHTML = `
					<span id="name" aria-labelledby="warning"><span aria-labelledby="warning">Agenda</span></span>
					<span id="warning">opens a new window</span>
					<a href="/" target="_blank"><img aria-labelledby="name" alt="File"></a>`;
				NewWindowWarning();
				expect( document.querySelector( 'a' ).getAttribute( 'aria-label' ) ).toBe( 'Agenda, opens a new window' );
			} );

			test( 'respects a warning in a referenced name, including a self reference', () => {
				document.body.innerHTML = '<span hidden id="info">Opens in a new tab</span><a href="/" target="_blank" id="self" aria-labelledby="self info" aria-label="Minutes">View</a>';
				NewWindowWarning();
				const link = document.querySelector( 'a' );
				expect( link.getAttribute( 'aria-labelledby' ) ).toBe( 'self info' );
				expect( link.getAttribute( 'aria-label' ) ).toBe( 'Minutes' );
			} );

			test( 'adds a missing warning only to the link’s own part of a self-referenced name', () => {
				document.body.innerHTML = '<a href="/" target="_blank" id="agenda" aria-labelledby="agenda date" aria-label="Agenda">View</a><span id="date">Wednesday</span>';
				NewWindowWarning();
				const link = document.querySelector( 'a' );
				expect( link.getAttribute( 'aria-labelledby' ) ).toBe( 'agenda date' );
				expect( link.getAttribute( 'aria-label' ) ).toBe( 'Agenda, opens a new window' );
			} );

			test( 'uses link text content for text-only links', () => {
				document.body.innerHTML = '<a href="http://example.com" target="_blank">External Link</a>';

				NewWindowWarning();

				const link = document.querySelector( 'a' );

				expect( link.getAttribute( 'aria-label' ) ).toBe( 'External Link, opens a new window' );
			} );

			test( 'uses existing aria-label when link already has one', () => {
				document.body.innerHTML = '<a href="http://example.com" target="_blank" aria-label="Custom label">External Link</a>';

				NewWindowWarning();

				const link = document.querySelector( 'a' );

				expect( link.getAttribute( 'aria-label' ) ).toBe( 'Custom label, opens a new window' );
			} );

			test( 'uses image alt text for image-only links with meaningful alt', () => {
				document.body.innerHTML = '<a href="http://example.com" target="_blank"><img src="icon.png" alt="External site icon"></a>';

				NewWindowWarning();

				const link = document.querySelector( 'a' );

				expect( link.getAttribute( 'aria-label' ) ).toBe( 'External site icon, opens a new window' );
			} );

			test( 'uses only the localized string for image-only links with empty alt (decorative)', () => {
				document.body.innerHTML = '<a href="http://example.com" target="_blank"><img src="icon.png" alt=""></a>';

				NewWindowWarning();

				const link = document.querySelector( 'a' );

				expect( link.getAttribute( 'aria-label' ) ).toBe( 'opens a new window' );
			} );

			// Failure 1 from issue: decorative image (empty alt) + text → should use text only
			test( 'uses text content when link has decorative image (empty alt) and text — Failure 1', () => {
				document.body.innerHTML = '<p><a href="https://www.w3.org/TR/WCAG22/" target="_blank" rel="noreferrer noopener"><img class="wp-image-3330" style="width: 150px;" src="https://example.com/icon.png" alt=""><br>Visit the WCAG 2.2 website </a></p>';

				NewWindowWarning();

				const link = document.querySelector( 'a' );

				expect( link.getAttribute( 'aria-label' ) ).toBe( 'Visit the WCAG 2.2 website, opens a new window' );
			} );

			// Failure 2 from issue: meaningful image alt + text → should combine both
			test( 'combines image alt text and link text when link has meaningful image and text — Failure 2', () => {
				document.body.innerHTML = '<p><a href="https://www.w3.org/TR/WCAG22/" target="_blank" rel="noreferrer noopener"><img class="wp-image-3330" style="width: 150px;" src="https://example.com/icon.png" alt="meaningful image"><br>Visit the WCAG 2.2 website </a></p>';

				NewWindowWarning();

				const link = document.querySelector( 'a' );

				expect( link.getAttribute( 'aria-label' ) ).toBe( 'meaningful image Visit the WCAG 2.2 website, opens a new window' );
			} );

			test( 'skips aria-hidden elements when computing accessible name', () => {
				document.body.innerHTML = '<a href="http://example.com" target="_blank">Visible text<span aria-hidden="true">hidden</span></a>';

				NewWindowWarning();

				const link = document.querySelector( 'a' );

				expect( link.getAttribute( 'aria-label' ) ).toBe( 'Visible text, opens a new window' );
			} );

			test( 'uses only the localized string when link has no text and no accessible image alt', () => {
				document.body.innerHTML = '<a href="http://example.com" target="_blank"></a>';

				NewWindowWarning();

				const link = document.querySelector( 'a' );

				expect( link.getAttribute( 'aria-label' ) ).toBe( 'opens a new window' );
			} );
		} );

		test( 'shows tooltip on mouseenter', () => {
			document.body.innerHTML = '<a href="http://example.com" target="_blank">Link</a>';

			NewWindowWarning();

			const link = document.querySelector( 'a' );
			anwwLinkTooltip = document.querySelector( '.edac-nww-tooltip' );
			expect( anwwLinkTooltip.style.display ).toBe( 'none' );

			const event = new MouseEvent( 'mouseenter', { bubbles: true, pageX: 100, pageY: 100 } );
			link.dispatchEvent( event );

			expect( anwwLinkTooltip.style.display ).toBe( 'block' );
		} );

		test( 'hides tooltip on mouseleave after delay', ( done ) => {
			document.body.innerHTML = '<a href="http://example.com" target="_blank">Link</a>';

			NewWindowWarning();

			const link = document.querySelector( 'a' );
			anwwLinkTooltip = document.querySelector( '.edac-nww-tooltip' );

			const enterEvent = new MouseEvent( 'mouseenter', { bubbles: true, pageX: 100, pageY: 100 } );
			link.dispatchEvent( enterEvent );

			expect( anwwLinkTooltip.style.display ).toBe( 'block' );

			const leaveEvent = new MouseEvent( 'mouseleave', { bubbles: true } );
			link.dispatchEvent( leaveEvent );

			// Should hide after delay (300ms)
			setTimeout( () => {
				expect( anwwLinkTooltip.style.display ).toBe( 'none' );
				done();
			}, 350 );
		} );
	} );

	describe( 'Modifier Classes', () => {
		test( 'does not add icon when link is inside .anww-no-icon container', () => {
			document.body.innerHTML = '<div class="anww-no-icon"><a href="http://example.com" target="_blank">External Link</a></div>';

			NewWindowWarning();

			const link = document.querySelector( 'a' );

			// Should still update aria-label
			expect( link.getAttribute( 'aria-label' ) ).toContain( 'opens a new window' );

			// Should NOT have external link icon
			expect( link.querySelector( '.edac-nww-external-link-icon' ) ).toBeNull();

			// Should still be marked as processed
			expect( link.getAttribute( 'data-nww-processed' ) ).toBe( 'true' );
		} );

		test( 'does not add tooltip when link is inside .anww-no-tooltip container', () => {
			document.body.innerHTML = '<div class="anww-no-tooltip"><a href="http://example.com" target="_blank">External Link</a></div>';

			NewWindowWarning();

			const link = document.querySelector( 'a' );
			anwwLinkTooltip = document.querySelector( '.edac-nww-tooltip' );

			// Should still update aria-label
			expect( link.getAttribute( 'aria-label' ) ).toContain( 'opens a new window' );

			// Should still have icon
			expect( link.querySelector( '.edac-nww-external-link-icon' ) ).not.toBeNull();

			// Tooltip should remain hidden when link is hovered
			const event = new MouseEvent( 'mouseenter', { bubbles: true, pageX: 100, pageY: 100 } );
			link.dispatchEvent( event );

			expect( anwwLinkTooltip.style.display ).toBe( 'none' );
		} );

		test( 'does not add icon or tooltip when link is inside both modifier containers', () => {
			document.body.innerHTML = '<div class="anww-no-icon anww-no-tooltip"><a href="http://example.com" target="_blank">External Link</a></div>';

			NewWindowWarning();

			const link = document.querySelector( 'a' );
			anwwLinkTooltip = document.querySelector( '.edac-nww-tooltip' );

			// Should still update aria-label
			expect( link.getAttribute( 'aria-label' ) ).toContain( 'opens a new window' );

			// Should NOT have external link icon
			expect( link.querySelector( '.edac-nww-external-link-icon' ) ).toBeNull();

			// Tooltip should remain hidden
			const event = new MouseEvent( 'mouseenter', { bubbles: true, pageX: 100, pageY: 100 } );
			link.dispatchEvent( event );

			expect( anwwLinkTooltip.style.display ).toBe( 'none' );
		} );

		test( 'applies modifier classes to links using window.open onclick', () => {
			document.body.innerHTML = '<div class="anww-no-icon"><a href="#" onclick="window.open(\'http://example.com\', \'_blank\')">Link</a></div>';

			NewWindowWarning();

			const link = document.querySelector( 'a' );

			// Should still update aria-label
			expect( link.getAttribute( 'aria-label' ) ).toContain( 'opens a new window' );

			// Should NOT have external link icon due to modifier class
			expect( link.querySelector( '.edac-nww-external-link-icon' ) ).toBeNull();
		} );

		test( 'does not add icon when link is inside .edac-nww-no-icon container', () => {
			document.body.innerHTML = '<div class="edac-nww-no-icon"><a href="http://example.com" target="_blank">External Link</a></div>';

			NewWindowWarning();

			const link = document.querySelector( 'a' );

			// Should still update aria-label
			expect( link.getAttribute( 'aria-label' ) ).toContain( 'opens a new window' );

			// Should NOT have external link icon
			expect( link.querySelector( '.edac-nww-external-link-icon' ) ).toBeNull();

			// Should still be marked as processed
			expect( link.getAttribute( 'data-nww-processed' ) ).toBe( 'true' );
		} );

		test( 'does not add tooltip when link is inside .edac-nww-no-tooltip container', () => {
			document.body.innerHTML = '<div class="edac-nww-no-tooltip"><a href="http://example.com" target="_blank">External Link</a></div>';

			NewWindowWarning();

			const link = document.querySelector( 'a' );
			anwwLinkTooltip = document.querySelector( '.edac-nww-tooltip' );

			// Should still update aria-label
			expect( link.getAttribute( 'aria-label' ) ).toContain( 'opens a new window' );

			// Should still have icon
			expect( link.querySelector( '.edac-nww-external-link-icon' ) ).not.toBeNull();

			// Tooltip should remain hidden when link is hovered
			const event = new MouseEvent( 'mouseenter', { bubbles: true, pageX: 100, pageY: 100 } );
			link.dispatchEvent( event );

			expect( anwwLinkTooltip.style.display ).toBe( 'none' );
		} );

		test( 'does not add icon or tooltip when link is inside edac-nww- prefixed modifier containers', () => {
			document.body.innerHTML = '<div class="edac-nww-no-icon edac-nww-no-tooltip"><a href="http://example.com" target="_blank">External Link</a></div>';

			NewWindowWarning();

			const link = document.querySelector( 'a' );
			anwwLinkTooltip = document.querySelector( '.edac-nww-tooltip' );

			// Should still update aria-label
			expect( link.getAttribute( 'aria-label' ) ).toContain( 'opens a new window' );

			// Should NOT have external link icon
			expect( link.querySelector( '.edac-nww-external-link-icon' ) ).toBeNull();

			// Tooltip should remain hidden
			const event = new MouseEvent( 'mouseenter', { bubbles: true, pageX: 100, pageY: 100 } );
			link.dispatchEvent( event );

			expect( anwwLinkTooltip.style.display ).toBe( 'none' );
		} );

		test( 'applies edac-nww-no-icon modifier to links using window.open onclick', () => {
			document.body.innerHTML = '<div class="edac-nww-no-icon"><a href="#" onclick="window.open(\'http://example.com\', \'_blank\')">Link</a></div>';

			NewWindowWarning();

			const link = document.querySelector( 'a' );

			// Should still update aria-label
			expect( link.getAttribute( 'aria-label' ) ).toContain( 'opens a new window' );

			// Should NOT have external link icon due to modifier class
			expect( link.querySelector( '.edac-nww-external-link-icon' ) ).toBeNull();
		} );
	} );
} );
