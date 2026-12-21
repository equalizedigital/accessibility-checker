import { IssueDetailsModal } from '../../../src/issueModal/components/IssueDetailsModal';
import { renderReact } from '../helpers/renderReact';

// The store the modal sees: none in the Classic editor, the block editor's otherwise.
let mockEditorStore;

jest.mock( '@wordpress/data', () => ( {
	useSelect: ( mapSelect ) => mapSelect( ( name ) => ( 'core/editor' === name ? mockEditorStore : undefined ) ),
} ), { virtual: true } );

jest.mock( '@wordpress/api-fetch', () => jest.fn( () => Promise.resolve( {} ) ), { virtual: true } );

jest.mock( '@wordpress/components', () => ( {
	Modal: ( { title, children } ) => (
		<div className="mock-modal">
			<h1>{ title }</h1>
			{ children }
		</div>
	),
	Panel: ( { children } ) => <div>{ children }</div>,
	PanelBody: ( { title, opened, children } ) => (
		<section>
			<h3>{ title }</h3>
			{ opened && children }
		</section>
	),
	Button: ( { children, onClick, className } ) => <button type="button" className={ className } onClick={ onClick }>{ children }</button>,
	Spinner: () => null,
	Notice: ( { children } ) => <div>{ children }</div>,
	RadioControl: () => null,
	Dropdown: () => null,
	ToggleControl: () => null,
	TextControl: () => null,
	TextareaControl: () => null,
} ) );

jest.mock( '../../../src/issueModal/index', () => ( {
	setPendingRescan: jest.fn(),
	setPendingRefetch: jest.fn(),
} ) );

jest.mock( '../../../src/issueModal/components/CodeMirrorViewer', () => () => null );

const issue = { id: 41, object: '&lt;img src=&quot;a.png&quot;&gt;', ignre: '0', ignre_global: 0 };
const rule = { slug: 'img_alt_missing', title: 'Image Missing Alternative Text', summary: 'No alt.', severity: 1, rule_type: 'error', details: [ issue ] };

const viewOnPage = ( container ) => [ ...container.querySelectorAll( 'button' ) ].find( ( button ) => button.textContent.includes( 'View on page' ) );

describe( 'the issue details modal without the block editor', () => {
	let opened;

	beforeEach( () => {
		mockEditorStore = undefined;
		opened = jest.spyOn( window, 'open' ).mockImplementation( () => null );
	} );

	afterEach( () => {
		opened.mockRestore();
	} );

	test( 'opens, and links to the page from the link it is given', () => {
		const { container, unmount } = renderReact(
			<IssueDetailsModal issue={ issue } rule={ rule } isOpen={ true } onClose={ jest.fn() } viewLink="http://example.org/page/" />,
		);

		expect( container.textContent ).toContain( 'Image Missing Alternative Text' );
		viewOnPage( container ).click();
		expect( opened ).toHaveBeenCalledWith( 'http://example.org/page/?edac=41&edac_nonce=test-highlight-nonce', '_blank', 'noopener,noreferrer' );
		unmount();
	} );

	test( 'leaves "View on page" out when it has no link', () => {
		const { container, unmount } = renderReact(
			<IssueDetailsModal issue={ issue } rule={ rule } isOpen={ true } onClose={ jest.fn() } />,
		);
		expect( container.textContent ).toContain( 'Image Missing Alternative Text' );
		expect( viewOnPage( container ) ).toBeUndefined();
		unmount();
	} );

	test( 'in the block editor, links from the editor when no link is given', () => {
		mockEditorStore = {
			getPermalink: () => 'http://example.org/published/',
			getEditedPostPreviewLink: () => 'http://example.org/?p=7&preview=true',
			isCurrentPostPublished: () => true,
		};
		const { container, unmount } = renderReact(
			<IssueDetailsModal issue={ issue } rule={ rule } isOpen={ true } onClose={ jest.fn() } />,
		);
		viewOnPage( container ).click();
		expect( opened ).toHaveBeenCalledWith( 'http://example.org/published/?edac=41&edac_nonce=test-highlight-nonce', '_blank', 'noopener,noreferrer' );
		unmount();
	} );

	test( 'a rule about the page as a whole has no "View on page", in either editor', () => {
		mockEditorStore = {
			getPermalink: () => 'http://example.org/published/',
			getEditedPostPreviewLink: () => 'http://example.org/?p=7&preview=true',
			isCurrentPostPublished: () => true,
		};
		const pageRule = { ...rule, slug: 'missing_title', viewable: false };
		const { container, unmount } = renderReact(
			<IssueDetailsModal issue={ issue } rule={ pageRule } isOpen={ true } onClose={ jest.fn() } viewLink="http://example.org/page/" />,
		);
		expect( viewOnPage( container ) ).toBeUndefined();
		unmount();
	} );

	test( 'links to a landmark whose selector has characters btoa() cannot take', () => {
		const inLandmark = { ...issue, landmark: 'main', landmark_selector: '#主要' };
		const { container, unmount } = renderReact(
			<IssueDetailsModal issue={ inLandmark } rule={ rule } isOpen={ true } onClose={ jest.fn() } viewLink="http://example.org/page/" />,
		);
		const link = container.querySelector( 'a[href*="edac_landmark"]' );
		expect( link ).not.toBeNull();
		const encoded = new URL( link.href ).searchParams.get( 'edac_landmark' );
		// base64_encode( '#主要' ) in PHP, as the metabox's own landmark link has it.
		expect( encoded ).toBe( 'I+S4u+imgQ==' );
		unmount();
	} );
} );
