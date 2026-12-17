import { act } from 'react';

// The modal itself is not under test: only what opening and closing it passes along.
let mockModalProps = null;
jest.mock( '../../../src/issueModal/components/IssueDetailsModal', () => ( {
	__esModule: true,
	IssueDetailsModal: ( props ) => {
		mockModalProps = props;
		return null;
	},
	default: () => null,
} ) );
jest.mock( '../../../src/issueModal/components/IssueImage', () => ( { __esModule: true, default: () => null, extractImageUrls: () => [] } ) );
jest.mock( '../../../src/issueModal/api', () => ( { toggleIssueDismiss: jest.fn() } ) );

const { setPendingRefetch } = require( '../../../src/issueModal/index' );

describe( 'the issue modal\'s close', () => {
	test( 'passes the opener\'s refresh context with the reload a dismiss asks for', () => {
		// The modal still mounts with the legacy render(), which React warns about: not under test.
		const legacyRender = jest.spyOn( console, 'error' ).mockImplementation( () => {} );
		const heard = jest.fn();
		window.addEventListener( 'edac-ignore-updated', heard );
		const refreshContext = { issueId: '41', rulePanelId: 'edac-details-rule-records-img_alt_missing', focus: 'details' };

		act( () => window.edacIssueModal.open( { issue: { id: 41 }, rule: { slug: 'img_alt_missing' }, postId: 7, viewLink: 'http://example.org/page/', refreshContext } ) );
		expect( mockModalProps ).toEqual( expect.objectContaining( { postId: 7, viewLink: 'http://example.org/page/', isOpen: true } ) );

		setPendingRefetch( true );
		act( () => mockModalProps.onClose() );

		expect( heard ).toHaveBeenCalledTimes( 1 );
		expect( heard.mock.calls[ 0 ][ 0 ].detail ).toEqual( { pending: true, refreshContext } );
		window.removeEventListener( 'edac-ignore-updated', heard );
		legacyRender.mockRestore();
	} );

	test( 'counts each open and close, for callers that load before opening', () => {
		const legacyRender = jest.spyOn( console, 'error' ).mockImplementation( () => {} );
		const before = window.edacIssueModal.generation();
		act( () => window.edacIssueModal.open( { issue: { id: 1 }, rule: { slug: 'x' } } ) );
		expect( window.edacIssueModal.generation() ).toBe( before + 1 );
		act( () => mockModalProps.onClose() );
		expect( window.edacIssueModal.generation() ).toBe( before + 2 );
		legacyRender.mockRestore();
	} );
} );
