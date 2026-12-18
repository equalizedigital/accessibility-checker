import { __ } from '@wordpress/i18n';

// Keep the string literals extractable for both WordPress script catalogs.
const behavioralPhrases = [
	__( 'opens a new window', 'accessibility-checker' ),
	__( 'opens in a new window', 'accessibility-checker' ),
	__( 'opens a new tab', 'accessibility-checker' ),
	__( 'opens in a new tab', 'accessibility-checker' ),
	__( 'opens new window', 'accessibility-checker' ),
	__( 'opens new tab', 'accessibility-checker' ),
	__( 'opens in new window', 'accessibility-checker' ),
	__( 'opens in new tab', 'accessibility-checker' ),
];

// Read custom strings when the fix or scanner runs.
export const getNewWindowPhrases = () => [
	...behavioralPhrases,
	window.edac_frontend_fixes?.new_window_warning?.localizedString,
	window.anww_localized?.localizedString,
].filter( ( phrase ) => typeof phrase === 'string' );

// Only normalize separators used around warnings. Keep the scanner's broader
// Unicode character-class normalization out of the frontend bundle.
const normalizeWarning = ( text ) => text.normalize( 'NFC' ).toLowerCase()
	.replace( /[\s.,:;!?()\[\]{}"'“”‘’…–\u2014\-，。！？（）「」]+/g, ' ' ).trim();

// Themes can still output English on a translated site. Require the full
// behavioral phrase so titles such as "New Window Installation" don't match.
export const hasNewWindowWarning = ( name ) => {
	const text = ' ' + normalizeWarning( name ) + ' ';
	if ( / opens (?:in )?(?:a )?new (?:window|tab) /.test( text ) ) {
		return true;
	}
	return getNewWindowPhrases().some( ( value ) => {
		const phrase = normalizeWarning( value );
		// Chinese, Japanese and Thai warnings can directly follow the name.
		const unspaced = /[\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF]/.test( phrase );
		return phrase && text.includes( unspaced ? phrase : ' ' + phrase + ' ' );
	} );
};
