import { RESCAN_FOCUS_TTL, trackRescanFocus } from '../../../src/admin/details/rescan-focus';

const context = { issueId: '41', rulePanelId: 'edac-details-rule-records-img_alt_missing', focus: 'fix' };
const requestRescan = ( detail ) => document.dispatchEvent( new CustomEvent( 'edac-scan-requested', { detail } ) );

describe( 'trackRescanFocus', () => {
	test( 'gives the modal\'s context once, for the reload its rescan causes', () => {
		const take = trackRescanFocus( document );
		requestRescan( { success: true, refreshContext: context } );
		expect( take() ).toEqual( context );
		expect( take() ).toBeNull();
	} );

	test( 'gives nothing for a rescan asked for elsewhere', () => {
		const take = trackRescanFocus( document );
		requestRescan( { success: true, refreshContext: context } );
		requestRescan( { success: true } );
		expect( take() ).toBeNull();
	} );

	test( 'gives nothing once the rescan has taken too long', () => {
		let time = 1000;
		const take = trackRescanFocus( document, () => time );
		requestRescan( { success: true, refreshContext: context } );
		time += RESCAN_FOCUS_TTL;
		expect( take() ).toBeNull();
	} );
} );
