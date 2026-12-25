/**
 * The `edac_landmark` link parameter: a landmark's CSS selector, base64 encoded as UTF-8 bytes,
 * as PHP's base64_encode() does (edac_generate_landmark_link()).
 *
 * A selector can hold any character an id or class can, such as `#主要`. btoa() and atob() work
 * on one byte per character, so btoa() throws on those, and atob() alone gives back the bytes.
 */

/**
 * Encode a landmark selector for the `edac_landmark` parameter.
 *
 * @param {string} selector The landmark's CSS selector.
 * @return {string} The selector's UTF-8 bytes, base64 encoded.
 */
export const encodeLandmarkSelector = ( selector ) => {
	// A lone surrogate has no UTF-8 form; toWellFormed() replaces it, as TextEncoder would.
	const text = String( selector );
	const wellFormed = 'function' === typeof text.toWellFormed ? text.toWellFormed() : text;
	// encodeURIComponent() gives the UTF-8 bytes as %XX; each becomes one byte for btoa().
	const binary = encodeURIComponent( wellFormed ).replace(
		/%([0-9A-F]{2})/g,
		( match, hex ) => String.fromCharCode( parseInt( hex, 16 ) ),
	);
	return btoa( binary );
};

/**
 * Decode an `edac_landmark` parameter back to the selector.
 *
 * Bytes that are not UTF-8 are returned as they are, one character each, as atob() gives them.
 *
 * @param {string} encoded The parameter's value.
 * @return {string} The landmark's CSS selector.
 */
export const decodeLandmarkSelector = ( encoded ) => {
	const binary = atob( encoded );
	try {
		return decodeURIComponent(
			Array.from( binary, ( character ) => '%' + character.charCodeAt( 0 ).toString( 16 ).padStart( 2, '0' ) ).join( '' ),
		);
	} catch ( error ) {
		return binary;
	}
};
