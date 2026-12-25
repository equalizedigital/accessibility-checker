import { act } from 'react';

// The modal itself is not under test: only what opening it passes along.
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

require( '../../../src/issueModal/index' );

describe( 'opening the issue modal', () => {
	test( 'passes the post it is opened with to the modal, for panels outside the block editor', () => {
		// The modal still mounts with the legacy render(), which React warns about: not under test.
		const legacyRender = jest.spyOn( console, 'error' ).mockImplementation( () => {} );

		act( () => window.edacIssueModal.open( { issue: { id: 41 }, rule: { slug: 'img_alt_missing' }, postId: 12 } ) );
		expect( mockModalProps ).toEqual( expect.objectContaining( { isOpen: true, postId: 12 } ) );

		act( () => window.edacIssueModal.open( { issue: { id: 42 }, rule: { slug: 'img_alt_missing' } } ) );
		expect( mockModalProps.postId ).toBe( 0 );

		legacyRender.mockRestore();
	} );
} );
