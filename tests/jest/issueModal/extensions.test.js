import { addFilter, removeAllFilters } from '@wordpress/hooks';
import { act } from 'react';
import { IssueDetailsModal } from '../../../src/issueModal/components/IssueDetailsModal';
import { getExtensionPanels, PANELS_FILTER } from '../../../src/issueModal/extensions';
import { setPendingRescan } from '../../../src/issueModal/index';
import { renderReact } from '../helpers/renderReact';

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
	Button: ( { children, onClick } ) => <button type="button" onClick={ onClick }>{ children }</button>,
	Spinner: () => null,
	Notice: ( { children } ) => <div>{ children }</div>,
	RadioControl: () => null,
	Dropdown: () => null,
} ) );

// The block editor's store, as the modal sees it. Without one (the Classic editor), only the
// selectors the modal reads for "View on page" are left, so the post must come from the opener.
const mockBlockEditorStore = {
	getEditedPostPreviewLink: () => 'http://example.org/?p=7&preview=true',
	getPermalink: () => 'http://example.org/page/',
	isCurrentPostPublished: () => true,
	getCurrentPostId: () => 7,
};
let mockEditorStore = mockBlockEditorStore;

jest.mock( '@wordpress/data', () => ( {
	useSelect: ( mapSelect ) => mapSelect( () => mockEditorStore ),
} ), { virtual: true } );

jest.mock( '@wordpress/api-fetch', () => jest.fn( () => Promise.resolve( {} ) ), { virtual: true } );

jest.mock( '@wordpress/editor', () => ( { store: 'core/editor' } ), { virtual: true } );

jest.mock( '../../../src/issueModal/index', () => ( {
	setPendingRescan: jest.fn(),
	setPendingRefetch: jest.fn(),
} ) );

jest.mock( '../../../src/issueModal/components/CodeMirrorViewer', () => () => null );

const issue = { id: 41, object: '&lt;a href=&quot;/a&quot;&gt;Click here&lt;/a&gt;', ignre: '0', ignre_global: 0 };
const rule = { slug: 'link_ambiguous_text', title: 'Ambiguous Anchor Text', summary: 'Vague link text.', severity: 3, rule_type: 'error', details: [ issue ] };

const renderModal = ( props = {} ) => renderReact(
	<IssueDetailsModal issue={ issue } rule={ rule } isOpen={ true } onClose={ jest.fn() } { ...props } />,
);

describe( 'issue modal panels from other plugins', () => {
	afterEach( () => {
		mockEditorStore = mockBlockEditorStore;
		removeAllFilters( PANELS_FILTER );
		jest.clearAllMocks();
	} );

	test( 'adds nothing when no plugin adds a panel', () => {
		expect( getExtensionPanels( { issue, rule } ) ).toEqual( [] );
		const { container, unmount } = renderModal();
		expect( container.querySelector( '.edac-analysis__issue-extension-panel' ) ).toBeNull();
		unmount();
	} );

	test( 'renders an added panel with the issue, rule, post and the ways to close and rescan', () => {
		const render = jest.fn( ( { issue: shown, rule: of, postId } ) => (
			<p className="my-panel">{ `Fix #${ shown.id } (${ of.slug }) on post ${ postId }` }</p>
		) );
		addFilter( PANELS_FILTER, 'test/my-panel', ( panels ) => [ ...panels, { name: 'my-panel', render } ] );
		const onClose = jest.fn();

		const { container, unmount } = renderModal( { onClose } );

		const wrapper = container.querySelector( '[data-section="ext-my-panel"]' );
		expect( wrapper ).not.toBeNull();
		expect( wrapper.textContent ).toBe( 'Fix #41 (link_ambiguous_text) on post 7' );
		// Before the modal's own panels.
		const actions = container.querySelector( '[data-section="actions"]' );
		expect( actions.firstElementChild ).toBe( wrapper );

		const context = render.mock.calls[ 0 ][ 0 ];
		expect( context.onClose ).toBe( onClose );
		act( () => context.requestRescan() );
		expect( setPendingRescan ).toHaveBeenCalledWith( true );
		unmount();
	} );

	test( 'outside the block editor, an added panel gets the post the modal was opened with', () => {
		// The Classic editor has no editor store to read the post from.
		const { getCurrentPostId, ...classic } = mockBlockEditorStore;
		mockEditorStore = classic;
		const render = jest.fn( () => null );
		addFilter( PANELS_FILTER, 'test/my-panel', ( panels ) => [ ...panels, { name: 'my-panel', render } ] );

		const { unmount } = renderModal( { postId: 12 } );
		expect( render.mock.calls[ 0 ][ 0 ].postId ).toBe( 12 );
		unmount();
	} );

	test( 'the post the modal was opened with comes before the block editor\'s', () => {
		const render = jest.fn( () => null );
		addFilter( PANELS_FILTER, 'test/my-panel', ( panels ) => [ ...panels, { name: 'my-panel', render } ] );

		const { unmount } = renderModal( { postId: 12 } );
		expect( render.mock.calls[ 0 ][ 0 ].postId ).toBe( 12 );
		unmount();
	} );

	test( 'a panel that throws is left out, and the modal and other panels still show', () => {
		const error = jest.spyOn( console, 'error' ).mockImplementation( () => {} );
		addFilter( PANELS_FILTER, 'test/broken', ( panels ) => [ ...panels, { name: 'broken', render: () => {
			throw new Error( 'Broken panel' );
		} } ] );
		addFilter( PANELS_FILTER, 'test/fine', ( panels ) => [ ...panels, { name: 'fine', render: () => <p>Still here</p> } ] );

		const { container, unmount } = renderModal();

		expect( container.querySelector( '[data-section="ext-broken"]' ).textContent ).toBe( '' );
		expect( container.querySelector( '[data-section="ext-fine"]' ).textContent ).toBe( 'Still here' );
		expect( container.textContent ).toContain( 'Ambiguous Anchor Text' );
		error.mockRestore();
		unmount();
	} );

	test( 'a panel that failed for one issue renders afresh for the next', () => {
		const error = jest.spyOn( console, 'error' ).mockImplementation( () => {} );
		addFilter( PANELS_FILTER, 'test/picky', ( panels ) => [ ...panels, { name: 'picky', render: ( { issue: shown } ) => {
			if ( 41 === shown.id ) {
				throw new Error( 'Not this one' );
			}
			return <p>{ `Panel for #${ shown.id }` }</p>;
		} } ] );

		// The modal stays mounted when another issue is opened in it.
		const { container, render, unmount } = renderModal();
		expect( container.querySelector( '[data-section="ext-picky"]' ).textContent ).toBe( '' );
		render( <IssueDetailsModal issue={ { ...issue, id: 42 } } rule={ rule } isOpen={ true } onClose={ jest.fn() } /> );
		expect( container.querySelector( '[data-section="ext-picky"]' ).textContent ).toBe( 'Panel for #42' );
		error.mockRestore();
		unmount();
	} );

	test( 'only well-formed panels are used, each name once', () => {
		addFilter( PANELS_FILTER, 'test/mixed', ( panels ) => [
			...panels,
			null,
			{ name: '', render: () => null },
			{ name: 'no-render' },
			{ name: 'one', render: () => null },
			{ name: 'one', render: () => null },
		] );
		expect( getExtensionPanels( {} ).map( ( panel ) => panel.name ) ).toEqual( [ 'one' ] );

		removeAllFilters( PANELS_FILTER );
		addFilter( PANELS_FILTER, 'test/not-a-list', () => 'nope' );
		expect( getExtensionPanels( {} ) ).toEqual( [] );

		removeAllFilters( PANELS_FILTER );
		addFilter( PANELS_FILTER, 'test/throws', () => {
			throw new Error( 'Filter failed' );
		} );
		expect( getExtensionPanels( {} ) ).toEqual( [] );
	} );
} );
