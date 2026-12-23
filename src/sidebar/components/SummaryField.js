/**
 * The simplified summary field.
 */

import { __ } from '@wordpress/i18n';
import { Notice, TextareaControl } from '@wordpress/components';
import { useEffect, useRef, useState } from '@wordpress/element';
import { mountSummaryEditor } from '../../common/simplifiedSummary/editor';

/**
 * A plain text field, or the formatting editor another plugin added.
 *
 * @param {Object}      props                Component props.
 * @param {string}      props.summary        The saved summary.
 * @param {string}      props.plainText      The saved summary without formatting.
 * @param {boolean}     props.isFormatted    Whether the saved summary has formatting.
 * @param {string|null} props.draft          The changed summary that isn't saved yet, or null.
 * @param {number}      props.postId         The post being edited.
 * @param {Function}    props.onChange       Called with the changed summary.
 * @param {Function}    props.onEditorChange Called with whether there is a formatting editor.
 * @return {JSX.Element} The field.
 */
const SummaryField = ( { summary, plainText, isFormatted, draft, postId, onChange, onEditorChange } ) => {
	const containerRef = useRef( null );
	// The latest props, for the effect that must not run again when they change.
	const latest = useRef( {} );
	const [ hasEditor, setHasEditor ] = useState( true );
	const label = __( 'Simplified Summary', 'accessibility-checker' );

	latest.current = { draft, onChange, onEditorChange };

	// The editor starts from the saved summary, or from changes made before the panel was drawn again,
	// and starts again when the saved summary changes.
	useEffect( () => {
		const unsaved = latest.current.draft;
		const unmount = mountSummaryEditor(
			containerRef.current,
			{ postId, location: 'sidebar' },
			{
				summary: unsaved ?? summary,
				isFormatted: isFormatted || null !== unsaved,
				label,
				onChange: ( html ) => latest.current.onChange( html ),
			},
		);
		setHasEditor( null !== unmount );
		latest.current.onEditorChange( null !== unmount );

		return unmount ?? undefined;
	}, [ summary, isFormatted, postId, label ] );

	return (
		<>
			<div ref={ containerRef } className="edac-summary-editor" hidden={ ! hasEditor } />
			{ ! hasEditor && (
				<>
					{ isFormatted && (
						<Notice
							status="warning"
							isDismissible={ false }
							className="edac-summary-formatting-warning"
						>
							<span id="edac-summary-formatting-warning">
								{ __( 'This summary has formatting that can\'t be edited here. Saving it will remove the formatting.', 'accessibility-checker' ) }
							</span>
						</Notice>
					) }
					<TextareaControl
						label={ label }
						aria-describedby={ isFormatted ? 'edac-summary-formatting-warning' : undefined }
						hideLabelFromVision={ true }
						value={ draft ?? plainText }
						onChange={ onChange }
						placeholder={ __( 'Enter simplified summary...', 'accessibility-checker' ) }
						rows={ 4 }
						className="summary-textarea"
					/>
				</>
			) }
		</>
	);
};

export default SummaryField;
