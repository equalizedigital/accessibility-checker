/**
 * A wider set of page edits, checked against what the person who dismissed an issue would expect.
 *
 * Each case: publish, scan, dismiss, edit, scan, scan again.
 */
const { test, expect } = require( '@playwright/test' );
const { createPage, deletePage } = require( './helpers' );
const { html, rest, scan, dismiss, dismissed } = require( './dismissal-helpers' );

const icon = ( name ) => `<i class="fa fa-${ name }" aria-hidden="true"></i>`;
const box = ( cls, inner ) => `<div class="${ cls }">${ inner }</div>`;
const img = ( name, extra = '' ) => `<img src="https://example.com/${ name }.png" width="40" height="40"${ extra }>`;
const p = ( inner ) => `<p>${ inner }</p>`;
const pdf = ( name, text = `${ name } (PDF)` ) => `<a href="https://example.com/${ name }.pdf">${ text }</a>`;

/*
 * `dismiss` lists the issues to dismiss, by text found in their markup or by position in the first scan.
 * `kept` lists, in any order, a pattern for each issue that should still be dismissed afterwards.
 * `total` is the number of issues the rule should have afterwards.
 */
const CASES = [
	// Moving and reordering.
	{ name: 'two images swap places', rule: 'img_alt_missing', before: p( img( 'one' ) ) + p( img( 'two' ) ), dismiss: [ 'one.png' ], after: p( img( 'two' ) ) + p( img( 'one' ) ), kept: [ /one\.png/ ], total: 2 },
	{ name: 'three dismissed images are shuffled', rule: 'img_alt_missing', before: p( img( 'a' ) ) + p( img( 'b' ) ) + p( img( 'c' ) ), dismiss: [ 'a.png', 'b.png', 'c.png' ], after: p( img( 'c' ) ) + p( img( 'new' ) ) + p( img( 'a' ) ) + p( img( 'b' ) ), kept: [ /a\.png/, /b\.png/, /c\.png/ ], total: 4 },
	{ name: 'an element is wrapped in new containers', rule: 'img_alt_missing', before: p( img( 'one' ) ) + p( img( 'two' ) ), dismiss: [ 'two.png' ], after: p( img( 'one' ) ) + box( 'outer', box( 'inner', p( img( 'two' ) ) ) ), kept: [ /two\.png/ ], total: 2 },
	{ name: 'a parent class is renamed', rule: 'aria_hidden', before: box( 'old', icon( 'star' ) ) + box( 'other', icon( 'check' ) ), dismiss: [ 'fa-star' ], after: box( 'renamed', icon( 'star' ) ) + box( 'other', icon( 'check' ) ), kept: [ /fa-star/ ], total: 2 },
	{ name: 'a list item is inserted above', rule: 'link_pdf', before: `<ul><li>${ pdf( 'alpha' ) }</li><li>${ pdf( 'beta' ) }</li></ul>`, dismiss: [ 'beta.pdf' ], after: `<ul><li>${ pdf( 'new' ) }</li><li>${ pdf( 'alpha' ) }</li><li>${ pdf( 'beta' ) }</li></ul>`, kept: [ /beta\.pdf/ ], total: 3 },

	// Identical elements.
	{ name: 'both identical icons dismissed, a third added between', rule: 'aria_hidden', before: box( 'a', icon( 'star' ) ) + box( 'b', icon( 'star' ) ), dismiss: [ 0, 1 ], after: box( 'a', icon( 'star' ) ) + box( 'mid', icon( 'star' ) ) + box( 'b', icon( 'star' ) ), kept: [ /\.a /, /\.b / ], total: 3 },
	{ name: 'second of two identical icons dismissed, first removed', rule: 'aria_hidden', before: box( 'a', icon( 'star' ) ) + box( 'b', icon( 'star' ) ), dismiss: [ 1 ], after: box( 'b', icon( 'star' ) ), kept: [ /fa-star/ ], total: 1 },
	{ name: 'second of two identical bare images dismissed, first removed', rule: 'img_alt_missing', before: p( img( 'same' ) ) + p( img( 'same' ) ), dismiss: [ 1 ], after: p( img( 'same' ) ), kept: [ /same\.png/ ], total: 1 },
	{ name: 'first of two identical icons dismissed, second removed', rule: 'aria_hidden', before: box( 'a', icon( 'star' ) ) + box( 'b', icon( 'star' ) ), dismiss: [ 0 ], after: box( 'a', icon( 'star' ) ), kept: [ /fa-star/ ], total: 1 },
	{ name: 'second of two identical links dismissed, text added above', rule: 'link_pdf', before: p( pdf( 'same' ) ) + p( pdf( 'same' ) ), dismiss: [ 1 ], after: p( 'Intro' ) + p( pdf( 'same' ) ) + p( pdf( 'same' ) ), kept: [ /same\.pdf/ ], total: 2 },

	// Markup that changes without the problem changing.
	{ name: 'an image asset version changes', rule: 'img_alt_missing', before: p( img( 'one.png?ver=1.0&x=' ) ), dismiss: [ 0 ], after: p( 'New' ) + p( img( 'one.png?ver=2.0&x=' ) ), kept: [ /one\.png/ ], total: 1 },
	{ name: 'lazy loading is added to an image', rule: 'img_alt_missing', before: p( img( 'one' ) ), dismiss: [ 0 ], after: p( 'New' ) + p( img( 'one', ' loading="lazy" decoding="async"' ) ), kept: [ /one\.png/ ], total: 1 },
	{ name: 'whitespace inside a link is reformatted', rule: 'link_pdf', before: p( pdf( 'one', 'event map (PDF)' ) ) + p( pdf( 'two' ) ), dismiss: [ 'one.pdf' ], after: p( 'New' ) + p( pdf( 'one', 'event   map\n(PDF)' ) ) + p( pdf( 'two' ) ), kept: [ /one\.pdf/ ], total: 2 },

	// Awkward characters.
	{ name: 'a link with a query string and ampersands moves', rule: 'link_pdf', before: p( '<a href="/f.pdf?a=1&amp;b=2">q</a>' ) + p( pdf( 'two' ) ), dismiss: [ 'f.pdf' ], after: p( pdf( 'two' ) ) + p( '<a href="/f.pdf?a=1&amp;b=2">q</a>' ), kept: [ /f\.pdf/ ], total: 2 },
	{ name: 'non-latin text and emoji move', rule: 'link_pdf', before: p( pdf( 'uno', 'Ünïcödé 地図 🗺️' ) ) + p( pdf( 'two' ) ), dismiss: [ 'uno.pdf' ], after: p( pdf( 'two' ) ) + p( pdf( 'uno', 'Ünïcödé 地図 🗺️' ) ), kept: [ /uno\.pdf/ ], total: 2 },
	{ name: 'ids with colons and dots move', rule: 'img_alt_missing', before: p( img( 'one', ' id="a:b.c"' ) ) + p( img( 'two' ) ), dismiss: [ 'one.png' ], after: p( img( 'two' ) ) + box( 'w', p( img( 'one', ' id="a:b.c"' ) ) ), kept: [ /one\.png/ ], total: 2 },
	{ name: 'classes differ only by letter case', rule: 'aria_hidden', before: box( 'Icon', icon( 'star' ) ) + box( 'icon', icon( 'check' ) ), dismiss: [ 'fa-star' ], after: p( 'New' ) + box( 'icon', icon( 'check' ) ) + box( 'Icon', icon( 'star' ) ), kept: [ /fa-star/ ], total: 2 },
	{ name: 'markup longer than 300 characters moves', rule: 'img_alt_missing', before: p( img( 'one', ` data-x="${ 'x'.repeat( 600 ) }"` ) ) + p( img( 'two' ) ), dismiss: [ 'one.png' ], after: p( img( 'two' ) ) + p( img( 'one', ` data-x="${ 'x'.repeat( 600 ) }"` ) ), kept: [ /one\.png/ ], total: 2 },

	// Identical siblings with nothing but their position to tell them apart. `kept` names the position afterwards.
	{ name: 'identical siblings: first dismissed, text added above', rule: 'aria_hidden', before: box( 'w', icon( 'star' ) + icon( 'star' ) ), dismiss: [ 0 ], after: box( 'w', '<span>t</span>' + icon( 'star' ) + icon( 'star' ) ), kept: [ /nth-child\(2\)$/ ], total: 2 },
	{ name: 'identical siblings: second dismissed, text added above', rule: 'aria_hidden', before: box( 'w', icon( 'star' ) + icon( 'star' ) ), dismiss: [ 1 ], after: box( 'w', '<span>t</span>' + icon( 'star' ) + icon( 'star' ) ), kept: [ /nth-child\(3\)$/ ], total: 2 },
	{ name: 'identical siblings: middle of three dismissed, text added above', rule: 'aria_hidden', before: box( 'w', icon( 'star' ).repeat( 3 ) ), dismiss: [ 1 ], after: box( 'w', '<span>t</span>' + icon( 'star' ).repeat( 3 ) ), kept: [ /nth-child\(3\)$/ ], total: 3 },
	{ name: 'identical siblings: first dismissed, text added between', rule: 'aria_hidden', before: box( 'w', icon( 'star' ) + icon( 'star' ) ), dismiss: [ 0 ], after: box( 'w', icon( 'star' ) + '<span>t</span>' + icon( 'star' ) ), kept: [ /nth-child\(1\)$/ ], total: 2 },
	{ name: 'identical siblings: second dismissed, text added between', rule: 'aria_hidden', before: box( 'w', icon( 'star' ) + icon( 'star' ) ), dismiss: [ 1 ], after: box( 'w', icon( 'star' ) + '<span>t</span>' + icon( 'star' ) ), kept: [ /nth-child\(3\)$/ ], total: 2 },
];

test.describe( 'dismissals after page edits', () => {
	for ( const scenario of CASES ) {
		test( scenario.name, async ( { page } ) => {
			const fixture = await createPage( page, { title: scenario.name, content: html( scenario.before ) } );

			try {
				const first = await scan( page, fixture, scenario.rule );
				const ids = [];

				for ( const pick of scenario.dismiss ) {
					const target = typeof pick === 'number' ? first[ pick ] : first.find( ( row ) => row.object.includes( pick ) );
					expect( target, JSON.stringify( first ) ).toBeTruthy();
					await dismiss( page, target.id );
					ids.push( target.id );
				}

				await rest( page, `/wp/v2/pages/${ fixture.id }`, { content: html( scenario.after ) } );

				// The second pass checks that what the first one did is stable.
				for ( let pass = 1; pass <= 2; pass++ ) {
					const rows = await scan( page, fixture, scenario.rule );
					const summary = `pass ${ pass }: ${ JSON.stringify( rows.map( ( row ) => [ row.id, row.ignre, row.selector, row.object.slice( 0, 90 ) ] ) ) }`;
					const kept = dismissed( rows );

					expect( rows.length, summary ).toBe( scenario.total );
					expect( kept.length, summary ).toBe( scenario.kept.length );
					for ( const pattern of scenario.kept ) {
						expect( kept.some( ( row ) => pattern.test( `${ row.selector } ${ row.object } ${ row.ancestry }` ) ), `${ pattern } ${ summary }` ).toBe( true );
					}
					expect( kept.map( ( row ) => row.id ).sort(), summary ).toEqual( [ ...ids ].sort() );
				}
			} finally {
				await deletePage( page, fixture.id );
			}
		} );
	}
} );

/*
 * Real blocks, whose generated ids and classes can depend on what else is on the page. Everything
 * flagged is dismissed, something is added above, and every dismissal should still be there.
 */
const search = ( label ) => `<!-- wp:search {"label":"${ label }","showLabel":false,"buttonText":"Go","buttonPosition":"button-only","buttonUseIcon":true} /-->`;
const image = ( name, attrs = '' ) => `<!-- wp:image ${ attrs } --><figure class="wp-block-image"><img src="https://example.com/${ name }.png" alt=""/></figure><!-- /wp:image -->`;
const lightbox = ( name ) => image( name, '{"lightbox":{"enabled":true}}' );
const gallery = ( names ) => `<!-- wp:gallery {"linkTo":"none"} --><figure class="wp-block-gallery has-nested-images columns-default is-cropped">${ names.map( ( name ) => image( name ) ).join( '' ) }</figure><!-- /wp:gallery -->`;
const columns = ( inner ) => `<!-- wp:columns --><div class="wp-block-columns"><!-- wp:column --><div class="wp-block-column">${ inner }</div><!-- /wp:column --></div><!-- /wp:columns -->`;
const buttons = ( href ) => `<!-- wp:buttons --><div class="wp-block-buttons"><!-- wp:button --><div class="wp-block-button"><a class="wp-block-button__link wp-element-button" href="${ href }">click here</a></div><!-- /wp:button --></div><!-- /wp:buttons -->`;
const details = ( inner ) => `<!-- wp:details --><details class="wp-block-details" open><summary>More</summary>${ inner }</details><!-- /wp:details -->`;

const BLOCKS = [
	{ name: 'search block, another search added above', before: search( 'Second' ), added: search( 'First' ) },
	{ name: 'image block, another image added above', before: image( 'one' ), added: image( 'zero' ) },
	{ name: 'lightbox image, another lightbox image added above', before: lightbox( 'one' ), added: lightbox( 'zero' ) },
	{ name: 'gallery, another gallery added above', before: gallery( [ 'one', 'two' ] ), added: gallery( [ 'three', 'four' ] ) },
	{ name: 'columns, another columns block added above', before: columns( image( 'one' ) ), added: columns( image( 'zero' ) ) },
	{ name: 'button link, paragraph added above', before: buttons( '/a' ), added: '<!-- wp:paragraph --><p>Intro</p><!-- /wp:paragraph -->' },
	{ name: 'details block, another details block added above', before: details( image( 'one' ) ), added: details( image( 'zero' ) ) },
];

test.describe( 'dismissals on real blocks', () => {
	for ( const scenario of BLOCKS ) {
		test( scenario.name, async ( { page } ) => {
			const fixture = await createPage( page, { title: scenario.name, content: scenario.before } );
			const describe = ( rows ) => JSON.stringify( rows.map( ( row ) => [ row.id, row.rule, row.ignre, row.selector, row.object.slice( 0, 400 ) ] ), null, 1 );

			try {
				const first = await scan( page, fixture, null );
				expect( first.length, 'the block should flag something' ).toBeGreaterThan( 0 );
				for ( const row of first ) {
					await dismiss( page, row.id );
				}

				await rest( page, `/wp/v2/pages/${ fixture.id }`, { content: scenario.added + scenario.before } );
				const rows = await scan( page, fixture, null );
				const lost = first.filter( ( row ) => ! dismissed( rows ).some( ( item ) => item.id === row.id ) );

				expect( lost.length, `lost:\n${ describe( lost ) }\nnow:\n${ describe( rows ) }` ).toBe( 0 );
			} finally {
				await deletePage( page, fixture.id );
			}
		} );
	}
} );

test.describe( 'dismissals through longer sequences', () => {
	const withPage = async ( page, title, content, run ) => {
		const fixture = await createPage( page, { title, content } );
		try {
			await run( fixture, ( next ) => rest( page, `/wp/v2/pages/${ fixture.id }`, next ) );
		} finally {
			await deletePage( page, fixture.id );
		}
	};
	const ids = ( rows ) => dismissed( rows ).map( ( row ) => row.id );

	test( 'a dismissal follows its element through five successive edits', async ( { page } ) => {
		const target = box( 't', icon( 'star' ) );
		const other = box( 'o', icon( 'check' ) );

		await withPage( page, 'Successive edits', html( target + other ), async ( fixture, update ) => {
			const row = ( await scan( page, fixture, 'aria_hidden' ) ).find( ( item ) => item.object.includes( 'fa-star' ) );
			await dismiss( page, row.id );

			for ( const after of [
				p( 'one' ) + target + other,
				other + target,
				other + box( 'section', target ),
				box( 'n', icon( 'bell' ) ) + other + box( 'section', target ),
				target,
			] ) {
				await update( { content: html( after ) } );
				expect( ids( await scan( page, fixture, 'aria_hidden' ) ), after ).toEqual( [ row.id ] );
			}
		} );
	} );

	test( 'only the dismissed one of two rules on a link stays dismissed', async ( { page } ) => {
		const link = '<a href="/a" target="_blank">click here</a>';

		await withPage( page, 'Two rules', html( p( link ) ), async ( fixture, update ) => {
			const first = await scan( page, fixture, null );
			expect( first.length, JSON.stringify( first ) ).toBeGreaterThan( 1 );
			await dismiss( page, first[ 0 ].id );

			await update( { content: html( p( 'Intro' ) + p( '<a href="/b">read the second report</a>' ) + p( link ) ) } );
			const rows = await scan( page, fixture, null );
			expect( ids( rows ), JSON.stringify( rows ) ).toEqual( [ first[ 0 ].id ] );
			expect( rows.map( ( row ) => row.id ) ).toEqual( expect.arrayContaining( first.map( ( row ) => row.id ) ) );
		} );
	} );

	test( 'a dismissal made on a draft preview survives publishing', async ( { page } ) => {
		const content = html( box( 't', icon( 'star' ) ) + p( '<a href="/f.pdf">f</a>' ) );
		const fixture = await createPage( page, { title: 'Draft first', content, status: 'draft' } );

		try {
			const draft = { id: fixture.id, link: `/?page_id=${ fixture.id }&preview=true` };
			const first = await scan( page, draft, null );
			expect( first.length ).toBeGreaterThan( 0 );
			for ( const row of first ) {
				await dismiss( page, row.id );
			}

			const published = await rest( page, `/wp/v2/pages/${ fixture.id }`, { status: 'publish' } );
			const rows = await scan( page, { id: fixture.id, link: published.link }, null );
			expect( ids( rows ).sort(), JSON.stringify( rows ) ).toEqual( first.map( ( row ) => row.id ).sort() );
		} finally {
			await deletePage( page, fixture.id );
		}
	} );
} );
