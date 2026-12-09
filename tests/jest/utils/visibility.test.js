/**
 * @jest-environment jsdom
 */
jest.mock( '@wordpress/api-fetch', () => jest.fn(), { virtual: true } );

import { applySrOnlyVisibility, getAppliedSrOnlyVisibility } from '../../../src/srOnlyFormat/utils/visibility';

describe( 'getAppliedSrOnlyVisibility', () => {
	it( 'is null until a value has been applied, then tracks the last applied value', () => {
		expect( getAppliedSrOnlyVisibility() ).toBeNull();

		applySrOnlyVisibility( true );
		expect( getAppliedSrOnlyVisibility() ).toBe( true );

		applySrOnlyVisibility( false );
		expect( getAppliedSrOnlyVisibility() ).toBe( false );
	} );
} );
