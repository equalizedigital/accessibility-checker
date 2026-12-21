import { decodeLandmarkSelector, encodeLandmarkSelector } from '../../../src/common/landmarkSelector';

// What PHP's base64_encode( '#主要' ) gives: the selector's UTF-8 bytes, base64 encoded.
const PHP_ENCODED = 'I+S4u+imgQ==';

describe( 'landmark selector encoding', () => {
	test( 'an ASCII selector encodes as btoa() does', () => {
		expect( encodeLandmarkSelector( 'main#content > nav' ) ).toBe( btoa( 'main#content > nav' ) );
	} );

	test( 'a selector with characters btoa() cannot take encodes as PHP does, and back', () => {
		expect( () => btoa( '#主要' ) ).toThrow();
		expect( encodeLandmarkSelector( '#主要' ) ).toBe( PHP_ENCODED );
		expect( decodeLandmarkSelector( PHP_ENCODED ) ).toBe( '#主要' );
		expect( decodeLandmarkSelector( encodeLandmarkSelector( 'nav.menü' ) ) ).toBe( 'nav.menü' );
	} );

	test( 'an ASCII parameter decodes as atob() does', () => {
		expect( decodeLandmarkSelector( btoa( 'main#content' ) ) ).toBe( 'main#content' );
	} );

	test( 'bytes that are not UTF-8 come back as atob() gives them', () => {
		const latin1 = btoa( 'nav.\xE9' );
		expect( decodeLandmarkSelector( latin1 ) ).toBe( 'nav.\xE9' );
	} );
} );
