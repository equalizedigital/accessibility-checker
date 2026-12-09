/**
 * @jest-environment jsdom
 */
jest.mock( '@wordpress/api-fetch', () => jest.fn(), { virtual: true } );

import { CLASS_NAME, ensureSrOnlyVisibilityObserver } from '../../../src/srOnlyFormat/utils/visibility';

const flush = () => new Promise( ( resolve ) => setTimeout( resolve, 0 ) );

describe( 'iframe visibility sync', () => {
	let iframe;

	beforeEach( async () => {
		document.body.classList.add( CLASS_NAME );
		iframe = document.createElement( 'iframe' );
		document.body.appendChild( iframe );
		await ensureSrOnlyVisibilityObserver();
		await flush();
	} );

	afterEach( () => {
		iframe.remove();
		document.body.classList.remove( CLASS_NAME );
	} );

	it( 'applies the class to an iframe that already exists', () => {
		expect( iframe.contentDocument.body.classList.contains( CLASS_NAME ) ).toBe( true );
	} );

	it( 'restores the class when the iframe body class is reset', async () => {
		iframe.contentDocument.body.className = '';
		await flush();

		expect( iframe.contentDocument.body.classList.contains( CLASS_NAME ) ).toBe( true );
	} );

	it( 'restores the class when the iframe body is replaced', async () => {
		const frameDocument = iframe.contentDocument;
		frameDocument.documentElement.replaceChild( frameDocument.createElement( 'body' ), frameDocument.body );
		await flush();

		expect( frameDocument.body.classList.contains( CLASS_NAME ) ).toBe( true );
	} );
} );
