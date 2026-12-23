import { addFilter, removeAllFilters } from '@wordpress/hooks';
import { EDITOR_FILTER } from '../../../src/common/simplifiedSummary/editor';
import { replaceReadabilityPanel } from '../../../src/admin/readability/summary-field';

const markup = `
	<form class="edac-readability-simplified-summary" data-summary="&lt;p&gt;Use &lt;code&gt;&amp;lt;main&amp;gt;&lt;/code&gt;&lt;/p&gt;" data-formatted="1">
		<label for="edac-readability-text">Simplified Summary</label>
		<div class="edac-readability-plain-text"><p>Warning</p><textarea id="edac-readability-text">Use &lt;main&gt;</textarea></div>
	</form>`;

const replace = ( html = markup ) => {
	const panel = document.getElementById( 'panel' );
	return replaceReadabilityPanel( panel, () => {
		panel.innerHTML = html;
	}, 7 );
};

describe( 'the metabox summary field', () => {
	beforeEach( () => {
		document.body.innerHTML = '<div id="panel"></div>';
	} );

	afterEach( () => {
		removeAllFilters( EDITOR_FILTER );
		replace( '' );
	} );

	it( 'saves what is in the plain text field when there is no editor', () => {
		const getSummary = replace();
		expect( document.body.textContent ).toContain( 'Warning' );
		document.querySelector( 'textarea' ).value = 'New words';
		expect( getSummary() ).toBe( 'New words' );
	} );

	it( 'gives the saved HTML to the editor, and saves what the editor reports', () => {
		const remove = jest.fn();
		const mount = jest.fn( () => remove );
		addFilter( EDITOR_FILTER, 'test/editor', ( editor, context ) => ( 'metabox' === context.location && 7 === context.postId ? { mount } : null ) );

		const getSummary = replace();
		expect( document.querySelector( 'textarea' ) ).toBeNull();
		expect( document.querySelector( 'label' ) ).toBeNull();

		const options = mount.mock.calls[ 0 ][ 1 ];
		expect( options ).toMatchObject( { summary: '<p>Use <code>&lt;main&gt;</code></p>', isFormatted: true, label: 'Simplified Summary' } );
		expect( getSummary() ).toBe( options.summary );
		options.onChange( '<p>New</p>' );
		expect( getSummary() ).toBe( '<p>New</p>' );

		replace();
		expect( remove ).toHaveBeenCalledTimes( 1 );
	} );

	it( 'does nothing in a panel without the field', () => {
		expect( replace( '<p>No field</p>' )() ).toBe( '' );
	} );
} );
