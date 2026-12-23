import { act } from 'react';
import { addFilter, removeAllFilters } from '@wordpress/hooks';
import SummaryField from '../../../src/sidebar/components/SummaryField';
import { EDITOR_FILTER } from '../../../src/common/simplifiedSummary/editor';
import { renderReact } from '../helpers/renderReact';

jest.mock( '@wordpress/components', () => ( {
	Notice: ( { children } ) => <div className="notice">{ children }</div>,
	TextareaControl: ( { value, onChange } ) => <textarea value={ value } onChange={ ( event ) => onChange( event.target.value ) } />,
} ) );

const formatted = {
	summary: '<p>One <strong>word</strong></p>',
	plainText: 'One word',
	isFormatted: true,
	draft: null,
	postId: 7,
	onEditorChange: () => {},
};

const type = ( textarea, value ) => act( () => {
	Object.getOwnPropertyDescriptor( window.HTMLTextAreaElement.prototype, 'value' ).set.call( textarea, value );
	textarea.dispatchEvent( new window.Event( 'input', { bubbles: true } ) );
} );

describe( 'SummaryField', () => {
	afterEach( () => {
		removeAllFilters( EDITOR_FILTER );
		document.body.innerHTML = '';
	} );

	it( 'shows the words of a formatted summary, and warns, when there is no editor', () => {
		const onChange = jest.fn();
		const onEditorChange = jest.fn();
		const { container, render, unmount } = renderReact( <SummaryField { ...formatted } onChange={ onChange } onEditorChange={ onEditorChange } /> );

		expect( onEditorChange ).toHaveBeenCalledWith( false );
		expect( container.querySelector( 'textarea' ).value ).toBe( 'One word' );
		expect( container.querySelector( '.notice' ).textContent ).toContain( 'remove the formatting' );
		expect( onChange ).not.toHaveBeenCalled();

		type( container.querySelector( 'textarea' ), 'Two words' );
		expect( onChange ).toHaveBeenCalledWith( { text: 'Two words', isFormatted: false } );
		render( <SummaryField { ...formatted } draft={ { text: 'Two words', isFormatted: false } } onChange={ onChange } /> );
		expect( container.querySelector( 'textarea' ).value ).toBe( 'Two words' );
		unmount();
	} );

	it( 'does not warn about a plain text summary', () => {
		const { container, unmount } = renderReact( <SummaryField { ...formatted } summary="One" plainText="One" isFormatted={ false } onChange={ () => {} } /> );
		expect( container.querySelector( '.notice' ) ).toBeNull();
		unmount();
	} );

	it( 'uses the editor another plugin adds, and mounts it again for another saved summary', () => {
		const remove = jest.fn();
		const mount = jest.fn( () => remove );
		const onChange = jest.fn();
		addFilter( EDITOR_FILTER, 'test/editor', () => ( { mount } ) );

		const { container, render, unmount } = renderReact( <SummaryField { ...formatted } onChange={ onChange } /> );
		expect( container.querySelector( 'textarea' ) ).toBeNull();
		expect( mount ).toHaveBeenCalledTimes( 1 );
		expect( mount.mock.calls[ 0 ][ 1 ] ).toMatchObject( { summary: formatted.summary, isFormatted: true } );

		mount.mock.calls[ 0 ][ 1 ].onChange( '<p>Two</p>' );
		expect( onChange ).toHaveBeenCalledWith( { text: '<p>Two</p>', isFormatted: true } );

		render( <SummaryField { ...formatted } summary="<p>Two</p>" onChange={ onChange } /> );
		expect( remove ).toHaveBeenCalledTimes( 1 );
		expect( mount ).toHaveBeenCalledTimes( 2 );
		unmount();
	} );

	it.each( [
		[ 'the editor', { text: '<p>New</p>', isFormatted: true }, false ],
		[ 'the plain text field', { text: 'New\nline', isFormatted: false }, true ],
	] )( 'starts the editor from unsaved changes made in %s', ( name, draft, isFormatted ) => {
		const mount = jest.fn();
		addFilter( EDITOR_FILTER, 'test/editor', () => ( { mount } ) );

		const { unmount } = renderReact( <SummaryField { ...formatted } isFormatted={ isFormatted } draft={ draft } onChange={ () => {} } /> );
		expect( mount.mock.calls[ 0 ][ 1 ] ).toMatchObject( { summary: draft.text, isFormatted: draft.isFormatted } );
		unmount();
	} );

	it( 'falls back to plain text when the editor fails', () => {
		const error = jest.spyOn( console, 'error' ).mockImplementation( () => {} );
		addFilter( EDITOR_FILTER, 'test/editor', () => ( {
			mount() {
				throw new Error( 'broken' );
			},
		} ) );

		const { container, unmount } = renderReact( <SummaryField { ...formatted } onChange={ () => {} } /> );
		expect( container.querySelector( 'textarea' ).value ).toBe( 'One word' );
		expect( error ).toHaveBeenCalled();
		error.mockRestore();
		unmount();
	} );
} );
