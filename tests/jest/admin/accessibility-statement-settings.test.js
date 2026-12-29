/**
 * Tests for the accessibility statement settings conditional display.
 */

import { initAccessibilityStatementSettings } from '../../../src/admin/settings/accessibility-statement-settings';

describe( 'initAccessibilityStatementSettings', () => {
	beforeEach( () => {
		document.body.innerHTML = '';
	} );

	it( 'hides button-dependent rows until the button is enabled', () => {
		document.body.innerHTML = `
			<input type="checkbox" id="edac_accessibility_button_enabled">
			<table><tbody>
				<tr class="edac-accessibility-button-dependent"><td>Position</td></tr>
				<tr class="edac-accessibility-button-dependent"><td>Style</td></tr>
			</tbody></table>
		`;

		initAccessibilityStatementSettings();

		const rows = document.querySelectorAll( '.edac-accessibility-button-dependent' );
		const toggle = document.getElementById( 'edac_accessibility_button_enabled' );

		expect( rows[ 0 ].hidden ).toBe( true );
		expect( rows[ 1 ].hidden ).toBe( true );

		toggle.checked = true;
		toggle.dispatchEvent( new Event( 'change' ) );

		expect( rows[ 0 ].hidden ).toBe( false );
		expect( rows[ 1 ].hidden ).toBe( false );

		toggle.checked = false;
		toggle.dispatchEvent( new Event( 'change' ) );

		expect( rows[ 0 ].hidden ).toBe( true );
	} );

	it( 'hides the help link URL row until the help link is enabled', () => {
		document.body.innerHTML = `
			<input type="checkbox" id="edac_include_accessibility_help_link">
			<table><tbody><tr class="edac-help-link-dependent"><td>Help URL</td></tr></tbody></table>
		`;

		initAccessibilityStatementSettings();

		const row = document.querySelector( '.edac-help-link-dependent' );
		const toggle = document.getElementById( 'edac_include_accessibility_help_link' );

		expect( row.hidden ).toBe( true );

		toggle.checked = true;
		toggle.dispatchEvent( new Event( 'change' ) );

		expect( row.hidden ).toBe( false );
	} );

	it( 'does nothing when the toggles are absent', () => {
		document.body.innerHTML = '<table><tbody><tr class="edac-help-link-dependent"><td>Help URL</td></tr></tbody></table>';

		expect( () => initAccessibilityStatementSettings() ).not.toThrow();
	} );
} );
