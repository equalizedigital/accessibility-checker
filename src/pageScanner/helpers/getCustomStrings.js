/**
 * Get the extra strings added to a rule list with the edac_scan_custom_strings filter.
 *
 * @param {string} key List name.
 * @return {string[]} Lowercased strings with collapsed whitespace.
 */
export const getCustomStrings = ( key ) => {
	const strings = window.scanOptions?.customStrings?.[ key ];

	if ( ! Array.isArray( strings ) ) {
		return [];
	}

	return strings
		.filter( ( string ) => typeof string === 'string' )
		.map( ( string ) => string.toLowerCase().replace( /\s+/g, ' ' ).trim() )
		.filter( Boolean );
};
