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
 * @param {Object}   props             Component props.
 * @param {string}   props.summary     The saved summary.
 * @param {string}   props.plainText   The saved summary without formatting.
 * @param {boolean}  props.isFormatted Whether the saved summary has formatting.
 * @param {number}   props.postId      The post being edited.
 * @param {Function} props.onChange    Called with the changed summary.
 * @return {JSX.Element} The field.
 */
const SummaryField = ( { summary, plainText, isFormatted, postId, onChange } ) => {
	const containerRef = useRef( null );
	const onChangeRef = useRef( onChange );
	const [ hasEditor, setHasEditor ] = useState( true );
	// What was typed in the plain text field, or null while it still has the saved words.
	const [ draft, setDraft ] = useState( null );
	const label = __( 'Simplified Summary', 'accessibility-checker' );

	onChangeRef.current = onChange;

	// The editor starts from the saved summary, and starts again when that changes.
	useEffect( () => {
		const unmount = mountSummaryEditor(
			containerRef.current,
			{ postId, location: 'sidebar' },
			{
				summary,
				isFormatted,
				label,
				onChange: ( html ) => onChangeRef.current( html ),
			},
		);
		setHasEditor( null !== unmount );
		setDraft( null );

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
						onChange={ ( text ) => {
							setDraft( text );
							onChange( text );
						} }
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
