import ambiguousText from '../../../src/pageScanner/checks/has-ambiguous-text';
import targetBlank from '../../../src/pageScanner/checks/link-target-blank-without-informing';
import altInvalid from '../../../src/pageScanner/checks/img-alt-invalid-check';
import transcript from '../../../src/pageScanner/checks/has-transcript';

const render = ( html ) => {
	document.body.innerHTML = html;
	return document.body.firstElementChild;
};

const setStrings = ( customStrings ) => {
	window.scanOptions = { customStrings };
};

afterEach( () => {
	delete window.scanOptions;
	document.body.innerHTML = '';
} );

describe( 'custom scan strings', () => {
	test( 'ambiguousPhrases flags an added link text', () => {
		const link = render( '<a href="/x">Læs mere</a>' );
		expect( ambiguousText.evaluate( link ) ).toBe( false );
		setStrings( { ambiguousPhrases: [ 'LÆS  mere' ] } );
		expect( ambiguousText.evaluate( link ) ).toBe( true );
	} );

	test( 'behavioralPhrases is ignored around an ambiguous name', () => {
		const link = render( '<a href="/x">Read more, åbner i ny fane</a>' );
		expect( ambiguousText.evaluate( link ) ).toBe( false );
		setStrings( { behavioralPhrases: [ 'åbner i ny fane' ] } );
		expect( ambiguousText.evaluate( link ) ).toBe( true );
	} );

	test( 'a phrase without letters does not flag a symbol-only link', () => {
		setStrings( { ambiguousPhrases: [ '123' ] } );
		expect( ambiguousText.evaluate( render( '<a href="/x">→</a>' ) ) ).toBe( false );
	} );

	test( 'newWindowPhrases counts as a warning', () => {
		const link = render( '<a href="/x" target="_blank">Docs (Ny Fane)</a>' );
		expect( targetBlank.evaluate( link ) ).toBe( true );
		setStrings( { newWindowPhrases: [ 'ny fane' ] } );
		expect( targetBlank.evaluate( link ) ).toBe( false );
	} );

	test( 'newWindowPhrases matches text with irregular whitespace', () => {
		const link = render( '<a href="/x" target="_blank">Docs (ny  \n fane)</a>' );
		setStrings( { newWindowPhrases: [ 'ny fane' ] } );
		expect( targetBlank.evaluate( link ) ).toBe( false );
	} );

	test.each( [
		[ 'altStartsWith', 'billede af', 'Billede af en hund' ],
		[ 'altEndsWith', 'foto', 'Hundens foto' ],
		[ 'altExact', 'hund', 'Hund' ],
		[ 'altContains', 'dsc', 'ferie DSC0001 strand' ],
	] )( '%s marks alt text invalid', ( key, phrase, alt ) => {
		const img = render( `<img src="a" alt="${ alt }">` );
		expect( altInvalid.evaluate( img ) ).toBe( true );
		setStrings( { [ key ]: [ phrase ] } );
		expect( altInvalid.evaluate( img ) ).toBe( false );
	} );

	test( 'transcriptTerms accepts an added term nearby', () => {
		const audio = render( '<audio src="a.mp3"></audio>' );
		document.body.insertAdjacentHTML( 'beforeend', '<p>Udskrift herunder</p>' );
		expect( transcript.evaluate( audio ) ).toBe( false );
		setStrings( { transcriptTerms: [ 'UDSKRIFT' ] } );
		expect( transcript.evaluate( audio ) ).toBe( true );
	} );

	test( 'transcriptTerms applies to aria-describedby text', () => {
		const audio = render( '<audio src="a.mp3" aria-describedby="far"></audio>' );
		document.body.insertAdjacentHTML( 'beforeend', `<p>${ 'x '.repeat( 400 ) }</p><div></div><div></div><div></div><div></div><div></div><p id="far">udskrift</p>` );
		setStrings( { transcriptTerms: [ 'udskrift' ] } );
		expect( transcript.evaluate( audio ) ).toBe( true );
	} );

	test( 'transcriptTerms matches text with irregular whitespace', () => {
		const audio = render( '<audio src="a.mp3"></audio>' );
		document.body.insertAdjacentHTML( 'beforeend', '<p>Skriftlig  \n udgave</p>' );
		setStrings( { transcriptTerms: [ 'skriftlig udgave' ] } );
		expect( transcript.evaluate( audio ) ).toBe( true );
	} );

	test( 'transcriptTerms matches aria-describedby text with irregular whitespace', () => {
		const audio = render( '<audio src="a.mp3" aria-describedby="far"></audio>' );
		document.body.insertAdjacentHTML( 'beforeend', `<p>${ 'x '.repeat( 400 ) }</p><div></div><div></div><div></div><div></div><div></div><p id="far">skriftlig\n\tudgave</p>` );
		setStrings( { transcriptTerms: [ 'skriftlig udgave' ] } );
		expect( transcript.evaluate( audio ) ).toBe( true );
	} );

	test( 'ignores values that are not non-empty strings', () => {
		setStrings( { altContains: [ '', '  ', 5, null ], newWindowPhrases: 'ny fane' } );
		expect( altInvalid.evaluate( render( '<img src="a" alt="A brown dog">' ) ) ).toBe( true );
		expect( targetBlank.evaluate( render( '<a href="/x" target="_blank">Ny fane</a>' ) ) ).toBe( true );
	} );
} );
