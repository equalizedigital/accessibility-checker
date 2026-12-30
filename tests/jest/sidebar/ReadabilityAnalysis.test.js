import { act } from 'react';
import apiFetch from '@wordpress/api-fetch';
import { addFilter, removeAllFilters } from '@wordpress/hooks';
import ReadabilityAnalysis from '../../../src/sidebar/components/Panels/ReadabilityAnalysis';
import { EDITOR_FILTER } from '../../../src/common/simplifiedSummary/editor';
import { useAccessibilityCheckerData } from '../../../src/sidebar/hooks/useAccessibilityCheckerData';
import { renderReact } from '../helpers/renderReact';

jest.mock( '@wordpress/api-fetch', () => ( { __esModule: true, default: jest.fn() } ), { virtual: true } );
jest.mock( '@wordpress/data', () => ( {
	useSelect: ( callback ) => callback( () => ( { getCurrentPostId: () => 7, isExpandedPanel: () => true } ) ),
	useDispatch: () => ( { setExpandedPanel: () => {} } ),
} ), { virtual: true } );
jest.mock( '@wordpress/components', () => ( {
	PanelRow: ( { children } ) => <div>{ children }</div>,
	Button: ( { children, onClick } ) => <button onClick={ onClick }>{ children }</button>,
	Notice: ( { children } ) => <div>{ children }</div>,
	Spinner: () => null,
	TextareaControl: ( { value, onChange } ) => <textarea value={ value } onChange={ ( event ) => onChange( event.target.value ) } />,
} ) );
jest.mock( '../../../src/sidebar/hooks/useAccessibilityCheckerData', () => ( { useAccessibilityCheckerData: jest.fn() } ) );
jest.mock( '../../../src/sidebar/store/accessibility-checker-store', () => ( { STORE_NAME: 'test' } ) );
jest.mock( '../../../src/sidebar/components/SidebarPanelBody', () => ( { __esModule: true, default: ( { children } ) => <div>{ children }</div> } ) );
jest.mock( '../../../src/sidebar/components/Icon', () => ( { __esModule: true, default: () => null } ) );
jest.mock( '../../../src/sidebar/components/ExternalLinkIcon', () => ( { __esModule: true, default: () => null } ) );
jest.mock( '../../../src/sidebar/utils/panelHelpers', () => ( { renderPanelTitleWithIcon: ( title ) => title } ) );

const formatted = {
	simplified_summary: '<p>One</p>',
	simplified_summary_text: 'One',
	simplified_summary_is_formatted: true,
	simplified_summary_grade: 5,
};

const withReadability = ( readability ) => useAccessibilityCheckerData.mockReturnValue( {
	data: { readability },
	updateReadabilityData: () => {},
} );

const save = async ( container ) => {
	const button = [ ...container.querySelectorAll( 'button' ) ].find( ( { textContent } ) => textContent.includes( 'Save Summary' ) );
	await act( async () => button.click() );
	return apiFetch.mock.calls.at( -1 )[ 0 ].data.summary;
};

const type = ( textarea, value ) => act( () => {
	Object.getOwnPropertyDescriptor( window.HTMLTextAreaElement.prototype, 'value' ).set.call( textarea, value );
	textarea.dispatchEvent( new window.Event( 'input', { bubbles: true } ) );
} );

describe( 'ReadabilityAnalysis summary', () => {
	beforeEach( () => {
		window.edac_sidebar_app = { simplifiedSummaryPrompt: 'always' };
		apiFetch.mockReset();
		apiFetch.mockResolvedValue( { success: true } );
	} );

	afterEach( () => {
		removeAllFilters( EDITOR_FILTER );
		delete window.edac_sidebar_app;
		document.body.innerHTML = '';
	} );

	it( 'saves the words that the plain text field shows', async () => {
		withReadability( formatted );
		const { container, unmount } = renderReact( <ReadabilityAnalysis /> );
		expect( container.querySelector( 'textarea' ).value ).toBe( 'One' );
		expect( await save( container ) ).toBe( 'One' );
		unmount();
	} );

	it( 'saves the formatting when there is an editor', async () => {
		addFilter( EDITOR_FILTER, 'test/editor', () => ( { mount: () => {} } ) );
		withReadability( formatted );
		const { container, unmount } = renderReact( <ReadabilityAnalysis /> );
		expect( await save( container ) ).toBe( '<p>One</p>' );
		unmount();
	} );

	it( 'keeps showing unsaved text when the reading level panel replaces the field', async () => {
		withReadability( formatted );
		const { container, render, unmount } = renderReact( <ReadabilityAnalysis /> );
		const field = container.querySelector( 'textarea' );
		type( field, 'New' );

		withReadability( { ...formatted, content_length: 500, post_grade: 11, post_grade_failed: true } );
		render( <ReadabilityAnalysis /> );
		expect( container.querySelector( 'textarea' ) ).not.toBe( field );
		expect( container.querySelector( 'textarea' ).value ).toBe( 'New' );
		expect( await save( container ) ).toBe( 'New' );
		unmount();
	} );

	it.each( [
		[ 'over the summary being saved', false ],
		[ 'over one that replaced it meanwhile', true ],
	] )( 'keeps what is typed while saving, %s', async ( name, isReplaced ) => {
		withReadability( formatted );
		const { container, render, unmount } = renderReact( <ReadabilityAnalysis /> );
		type( container.querySelector( 'textarea' ), 'Two' );

		let respond;
		apiFetch.mockReturnValueOnce( new Promise( ( resolve ) => {
			respond = resolve;
		} ) );
		expect( await save( container ) ).toBe( 'Two' );
		if ( isReplaced ) {
			withReadability( { ...formatted, simplified_summary: 'Three', simplified_summary_text: 'Three', simplified_summary_is_formatted: false } );
			render( <ReadabilityAnalysis /> );
		}
		type( container.querySelector( 'textarea' ), 'Two and more' );

		const saved = { simplified_summary: 'Two', simplified_summary_text: 'Two', simplified_summary_is_formatted: false };
		withReadability( { ...formatted, ...saved } );
		await act( async () => respond( { success: true, ...saved } ) );
		render( <ReadabilityAnalysis /> );
		expect( container.querySelector( 'textarea' ).value ).toBe( 'Two and more' );
		expect( await save( container ) ).toBe( 'Two and more' );
		unmount();
	} );

	it( 'shows the saved summary when another one replaces it', async () => {
		withReadability( formatted );
		const { container, render, unmount } = renderReact( <ReadabilityAnalysis /> );
		type( container.querySelector( 'textarea' ), 'New' );

		withReadability( { ...formatted, simplified_summary: 'Two', simplified_summary_text: 'Two', simplified_summary_is_formatted: false } );
		render( <ReadabilityAnalysis /> );
		expect( container.querySelector( 'textarea' ).value ).toBe( 'Two' );

		apiFetch.mockResolvedValue( { success: true, simplified_summary: 'Two' } );
		expect( await save( container ) ).toBe( 'Two' );
		expect( container.querySelector( 'textarea' ).value ).toBe( 'Two' );
		unmount();
	} );
} );
