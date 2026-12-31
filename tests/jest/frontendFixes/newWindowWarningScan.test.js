import axe from 'axe-core';
import newWindowWarning from '../../../src/frontendFixes/Fixes/newWindowWarning';
import ambiguousRule from '../../../src/pageScanner/rules/link-ambiguous-text';
import blankRule from '../../../src/pageScanner/rules/link_target_blank';
import ambiguousCheck from '../../../src/pageScanner/checks/has-ambiguous-text';
import blankCheck from '../../../src/pageScanner/checks/link-target-blank-without-informing';

beforeAll( () => {
	axe.configure( { rules: [ ambiguousRule, blankRule ], checks: [ ambiguousCheck, blankCheck ] } );
} );

test( 'scans the whole name when the fix preserves existing warnings', async () => {
	document.body.innerHTML = `
		<a id="ambiguous" href="/" target="_blank"><img alt="Read more"> <span class="screen-reader-text">opens in a new tab</span></a>
		<a id="descriptive" href="/" target="_blank"><img alt="Annual report"> <span class="screen-reader-text">opens a new window</span></a>
		<a id="icon" href="/" target="_blank" title="Minutes (opens in a new tab)"><i aria-hidden="true"></i></a>
		<a id="nested" href="/" target="_blank">Agenda <img alt="" aria-label="opens in a new tab"></a>
		<span id="label">Read more</span><span hidden id="warning">opens in a new tab</span>
		<a id="referenced" href="/" target="_blank" aria-labelledby="label warning">View</a>
	`;
	newWindowWarning();
	expect( document.querySelectorAll( 'a[data-nww-processed]' ) ).toHaveLength( 5 );
	expect( document.querySelector( 'a[aria-label]' ) ).toBeNull();

	const results = await axe.run( document.body, { runOnly: [ 'link_ambiguous_text', 'link_blank' ] } );
	expect( results.incomplete ).toHaveLength( 0 );
	expect( results.violations.map( ( rule ) => rule.id ) ).toEqual( [ 'link_ambiguous_text' ] );
	expect( results.violations[ 0 ].nodes.map( ( node ) => node.target[ 0 ] ) ).toEqual( [ '#ambiguous', '#referenced' ] );
} );

test( 'only ambiguous destinations fail before and after opening a hidden menu', async () => {
	document.body.innerHTML = `
		<nav style="visibility:hidden">
			<a id="report" href="/" target="_blank"><span>Annual report</span></a>
			<a id="agenda" href="/" target="_blank"><span>Agenda (opens in a new tab)</span></a>
			<a id="ambiguous" href="/" target="_blank"><span>Read more</span></a>
		</nav>`;
	newWindowWarning();
	for ( const visibility of [ 'hidden', 'visible' ] ) {
		document.querySelector( 'nav' ).style.visibility = visibility;
		const results = await axe.run( document.body, { runOnly: [ 'link_ambiguous_text', 'link_blank' ] } );
		expect( results.incomplete ).toHaveLength( 0 );
		expect( results.violations.map( ( rule ) => rule.id ) ).toEqual( [ 'link_ambiguous_text' ] );
		expect( results.violations[ 0 ].nodes.map( ( node ) => node.target[ 0 ] ) ).toEqual( [ '#ambiguous' ] );
		expect( document.getElementById( 'agenda' ).hasAttribute( 'aria-label' ) ).toBe( false );
	}
} );

test( 'both checks use the current image reference even when alt text includes a warning', async () => {
	document.body.innerHTML = `
		<span id="name">Agenda (opens in a new tab)</span>
		<a href="/" target="_blank"><img aria-labelledby="name" alt="File (opens a new window)"></a>`;
	newWindowWarning();
	// A later change to the referenced text leaves the processed link without a warning.
	document.getElementById( 'name' ).textContent = 'Read more';
	const results = await axe.run( document.body, { runOnly: [ 'link_ambiguous_text', 'link_blank' ] } );
	expect( results.incomplete ).toHaveLength( 0 );
	expect( results.violations.map( ( rule ) => rule.id ).sort() ).toEqual( [ 'link_ambiguous_text', 'link_blank' ] );
} );

test( 'an existing label reference without a warning remains detectable', async () => {
	document.body.innerHTML = '<span id="title">Minutes</span><a href="/" target="_blank" aria-labelledby="title" aria-label="Minutes (opens a new window)">View</a>';
	newWindowWarning();
	expect( document.querySelector( 'a' ).getAttribute( 'aria-labelledby' ) ).toBe( 'title' );
	expect( document.querySelectorAll( 'span' ) ).toHaveLength( 1 );

	const results = await axe.run( document.body, { runOnly: [ 'link_blank' ] } );
	expect( results.violations ).toHaveLength( 1 );
} );
