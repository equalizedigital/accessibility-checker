import { hasNewWindowWarning } from '../../../src/common/newWindowWarningPhrases';

jest.mock( '@wordpress/i18n', () => ( {
	__: ( text ) => ( {
		'opens in a new window': 'se abre en una ventana nueva',
		'opens a new tab': 'öffnet einen neuen Tab',
		'opens new window': '在新窗口中打开',
	}[ text ] ?? text ),
} ) );

describe( 'New window warning recognition', () => {
	afterEach( () => {
		delete window.edac_frontend_fixes;
		delete window.anww_localized;
	} );

	test.each( [
		'opens a new window',
		'Agenda (opens in a new window)',
		'Agenda (new window)',
		'Agenda (new tab)',
		'Agenda [NEW WINDOW]',
		'Agenda [ new\u00a0tab ]',
		'Agenda (will open in a new tab)',
		'Agenda (opens in a new browser window)',
		'Agenda will open a new browser tab',
		'Agenda, opens a new tab',
		'(opens in a new tab) Agenda',
		'Agenda opens new window',
		'Agenda opens new tab',
		'Agenda: OPENS IN NEW WINDOW!',
		'Agenda (opens in  new\u00a0tab) PDF',
		'Informe (se abre en una ventana nueva)',
		'查看议程将在新窗口中打开',
		'Bericht (öffnet einen neuen Tab)'.normalize( 'NFD' ),
	] )( 'recognizes %s', ( name ) => {
		expect( hasNewWindowWarning( name ) ).toBe( true );
	} );

	test.each( [
		'New Window Installation Guide',
		'New Tab Settings',
		'Agenda (new window installation guide)',
		'Agenda [new tab settings]',
		'Agenda (new window]',
		'Agenda new tab',
		'Will open a new browser table',
		'Reopens a new window',
		'Opens a new table',
		'',
	] )( 'does not suppress a warning for "%s"', ( name ) => {
		expect( hasNewWindowWarning( name ) ).toBe( false );
	} );

	test( 'accepts both customized and standalone plugin warnings', () => {
		window.edac_frontend_fixes = { new_window_warning: { localizedString: 'Launches a popup' } };
		window.anww_localized = { localizedString: 'Separate browser window' };
		expect( hasNewWindowWarning( 'Agenda (launches a popup)' ) ).toBe( true );
		expect( hasNewWindowWarning( 'Minutes: separate browser window' ) ).toBe( true );
	} );
} );
