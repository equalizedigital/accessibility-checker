/**
 * Extension point: the editor for the simplified summary.
 *
 * Summaries are edited as plain text. A plugin that allows formatting (see the PHP filter
 * `edac_filter_simplified_summary_allowed_html`) adds its editor with the
 * `edac.simplifiedSummary.editor` filter from @wordpress/hooks:
 *
 *     wp.hooks.addFilter( 'edac.simplifiedSummary.editor', 'my-plugin/editor', ( editor, context ) => ( {
 *         mount( container, options ) {
 *             // Render the editor in the container, and return a function that removes it.
 *         },
 *     } ) );
 *
 * The context has `postId` and `location` ('sidebar' or 'metabox'). `options` has:
 *
 * - `summary`: the summary as it is saved, which is HTML.
 * - `isFormatted`: false when that is a plain text summary, with its line breaks as they were typed.
 * - `label`: the field's label, which is also shown or announced outside the editor.
 * - `onChange( html )`: call it when the person changes the summary, and not before.
 *
 * If there is no editor, or it throws while mounting, the plain text field is used.
 */

import { applyFilters } from '@wordpress/hooks';

export const EDITOR_FILTER = 'edac.simplifiedSummary.editor';

/**
 * Mount the editor another plugin added, if there is one.
 *
 * @param {HTMLElement} container The empty element to put the editor in.
 * @param {Object}      context   What the filter is given: `postId` and `location`.
 * @param {Object}      options   What the editor is given.
 * @return {Function|null} Removes the editor. Null when there is no editor.
 */
export const mountSummaryEditor = ( container, context, options ) => {
	try {
		const editor = applyFilters( EDITOR_FILTER, null, context );
		if ( ! editor || 'function' !== typeof editor.mount ) {
			return null;
		}

		const unmount = editor.mount( container, options );
		return () => {
			if ( 'function' === typeof unmount ) {
				unmount();
			}
		};
	} catch ( error ) {
		// eslint-disable-next-line no-console
		console.error( 'Accessibility Checker: the simplified summary editor failed.', error );
		container.replaceChildren();
		return null;
	}
};
