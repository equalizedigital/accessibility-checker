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

const { setPendingRefetch, setPendingRescan } = require( '../../../src/issueModal/index' );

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

	test( 'passes the opener\'s refresh context with the rescan a saved fix asks for, and then forgets both', () => {
		const legacyRender = jest.spyOn( console, 'error' ).mockImplementation( () => {} );
		const reloads = jest.fn();
		const rescans = jest.fn();
		window.addEventListener( 'edac-ignore-updated', reloads );
		document.addEventListener( 'edac-scan-requested', rescans );
		const refreshContext = { issueId: '41', rulePanelId: 'edac-details-rule-records-img_alt_missing', focus: 'fix' };

		// A dismiss and a saved fix in one opening: the rescan reloads the list, so it goes out alone.
		act( () => window.edacIssueModal.open( { issue: { id: 41 }, rule: { slug: 'img_alt_missing' }, refreshContext } ) );
		setPendingRefetch( true );
		setPendingRescan( true );
		act( () => mockModalProps.onClose() );

		expect( rescans ).toHaveBeenCalledTimes( 1 );
		expect( rescans.mock.calls[ 0 ][ 0 ].detail ).toEqual( { success: true, refreshContext } );
		expect( reloads ).not.toHaveBeenCalled();

		// Opening and closing again with nothing changed asks for nothing.
		act( () => window.edacIssueModal.open( { issue: { id: 41 }, rule: { slug: 'img_alt_missing' }, refreshContext } ) );
		act( () => mockModalProps.onClose() );
		expect( rescans ).toHaveBeenCalledTimes( 1 );
		expect( reloads ).not.toHaveBeenCalled();

		window.removeEventListener( 'edac-ignore-updated', reloads );
		document.removeEventListener( 'edac-scan-requested', rescans );
		legacyRender.mockRestore();
	} );
} );

describe( 'the issue modal\'s script', () => {
	test( 'says when it is ready, for callers that ran before it', () => {
		const heard = jest.fn();
		window.addEventListener( 'edac-issue-modal-ready', heard );
		jest.isolateModules( () => {
			require( '../../../src/issueModal/index' );
		} );
		expect( heard ).toHaveBeenCalledTimes( 1 );
		expect( typeof window.edacIssueModal.open ).toBe( 'function' );
		window.removeEventListener( 'edac-issue-modal-ready', heard );
	} );
} );
