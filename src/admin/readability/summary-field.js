/**
 * The simplified summary field in the metabox's readability panel.
 */

import { mountSummaryEditor } from '../../common/simplifiedSummary/editor';

let removeEditor = null;

/**
 * Replace the readability panel's content, and set up its summary field.
 *
 * The field is the plain text field in the markup, unless another plugin adds an editor.
 *
 * @param {HTMLElement|null} panel   The readability panel.
 * @param {Function}         replace Puts the new markup in the panel.
 * @param {number}           postId  The post being edited.
 * @return {Function} Returns the summary to save.
 */
export const replaceReadabilityPanel = ( panel, replace, postId ) => {
	if ( removeEditor ) {
		removeEditor();
		removeEditor = null;
	}

	replace();

	const form = panel?.querySelector( '.edac-readability-simplified-summary' );
	const plainText = form?.querySelector( '.edac-readability-plain-text' );
	if ( ! plainText ) {
		return () => '';
	}

	const label = form.querySelector( 'label' );
	const container = document.createElement( 'div' );
	container.className = 'edac-readability-summary-editor';
	plainText.before( container );

	let summary = form.dataset.summary;
	removeEditor = mountSummaryEditor(
		container,
		{ postId, location: 'metabox' },
		{
			summary,
			isFormatted: '1' === form.dataset.formatted,
			label: label.textContent,
			onChange: ( html ) => {
				summary = html;
			},
		}
	);

	if ( ! removeEditor ) {
		container.remove();
		return () => plainText.querySelector( 'textarea' ).value;
	}

	// The editor has its own name, so the label would point to a field that is gone.
	const heading = document.createElement( 'span' );
	heading.className = 'edac-readability-summary-label';
	heading.textContent = label.textContent;
	label.replaceWith( heading );
	plainText.remove();

	return () => summary;
};
