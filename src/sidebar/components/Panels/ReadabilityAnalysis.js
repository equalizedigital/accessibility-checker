/**
 * Readability Analysis Component
 */

import { __, sprintf } from '@wordpress/i18n';
import { PanelRow, Button, Notice, Spinner } from '@wordpress/components';
import { useAccessibilityCheckerData } from '../../hooks/useAccessibilityCheckerData';
import { useSelect, useDispatch } from '@wordpress/data';
import { useState, useEffect, useRef } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import SidebarPanelBody from '../SidebarPanelBody';
import { STORE_NAME } from '../../store/accessibility-checker-store';
import ExternalLinkIcon from '../../components/ExternalLinkIcon';
import Icon from '../Icon';
import SummaryField from '../SummaryField';
import { renderPanelTitleWithIcon } from '../../utils/panelHelpers';
import '../../sass/components/readability-analysis.scss';

/**
 * Readability Analysis component
 *
 * @return {JSX.Element} The readability analysis panel
 */
const ReadabilityAnalysis = () => {
	const { data, updateReadabilityData } = useAccessibilityCheckerData();
	const postId = useSelect( ( select ) => select( 'core/editor' ).getCurrentPostId(), [] );
	const { settingsUrl, readabilityHelpUrl } = window?.edac_sidebar_app || {};
	const [ isSaving, setIsSaving ] = useState( false );
	// The changed summary, with the saved one it was changed from.
	const [ edited, setEdited ] = useState( null );
	const hasSummaryEditor = useRef( false );
	const [ summaryGrade, setSummaryGrade ] = useState( 0 );
	const [ summaryGradeFailed, setSummaryGradeFailed ] = useState( false );
	const [ notice, setNotice ] = useState( null );

	// Panel ID for state persistence
	const panelId = 'readability-analysis';

	// Get panel expanded state from store
	const isPanelExpanded = useSelect( ( select ) => select( STORE_NAME ).isExpandedPanel( panelId ), [ panelId ] );
	const { setExpandedPanel } = useDispatch( STORE_NAME );

	// Handle panel toggle
	const handlePanelToggle = () => {
		setExpandedPanel( panelId, ! isPanelExpanded );
	};

	// Extract readability data from the accessibility data.
	const readabilityData = data?.readability || null;
	const postGrade = readabilityData?.post_grade;
	const postGradeReadable = readabilityData?.post_grade_readability;
	const contentLength = Number( readabilityData?.content_length || 0 );
	const hasContent = contentLength > 20;

	// Initialize summary text from readability data
	const initialSummary = readabilityData?.simplified_summary || '';
	const initialSummaryText = readabilityData?.simplified_summary_text ?? initialSummary;
	const isSummaryFormatted = Boolean( readabilityData?.simplified_summary_is_formatted );
	// The latest saved summary, for a save that ends after it was replaced.
	const shownSummary = useRef( initialSummary );
	shownSummary.current = initialSummary;
	// Changes to a summary that has since been replaced don't count.
	const draft = edited?.from === initialSummary ? edited : null;
	const summaryText = draft?.text ?? initialSummary;
	const handleSummaryChange = ( changed ) => setEdited( { ...changed, from: initialSummary } );
	const handleSummaryEditorChange = ( hasEditor ) => {
		hasSummaryEditor.current = hasEditor;
	};
	const initialSummaryGrade = readabilityData?.simplified_summary_grade || 0;
	const initialSummaryGradeFailed = Boolean( readabilityData?.simplified_summary_grade_failed );
	const rawPostGradeFailed = readabilityData?.post_grade_failed;
	const isPostGradeFailed = rawPostGradeFailed === true || rawPostGradeFailed === 1 || rawPostGradeFailed === '1' || rawPostGradeFailed === 'true';

	// Respect setting-driven prompt mode from localized sidebar config.
	const rawPromptSetting = window?.edac_sidebar_app?.simplifiedSummaryPrompt ?? '';
	const promptSetting = String( rawPromptSetting ).toLowerCase();
	const alwaysPromptSummary = promptSetting === 'always';

	// Show summary input when setting is "always", otherwise use grade-based requirement.
	const requiresSummary = alwaysPromptSummary || isPostGradeFailed;

	// Update the grade when the saved summary changes
	useEffect( () => {
		setSummaryGrade( initialSummaryGrade );
		setSummaryGradeFailed( initialSummaryGradeFailed );
	}, [ initialSummary, initialSummaryGrade, initialSummaryGradeFailed ] );

	// Handle summary save
	const handleSaveSummary = async () => {
		// Save what the field shows, which is only the words of a formatted summary when there is no editor for it.
		const isPlainField = isSummaryFormatted && ! hasSummaryEditor.current;
		const summary = draft?.text ?? ( isPlainField ? initialSummaryText : initialSummary );
		setIsSaving( true );
		try {
			const response = await apiFetch( {
				path: `/accessibility-checker/v1/simplified-summary/${ postId }`,
				method: 'POST',
				data: {
					summary,
				},
			} );

			// Update the grade state with the complete response data
			if ( response.success ) {
				setSummaryGrade( response.simplified_summary_grade || 0 );
				setSummaryGradeFailed( response.simplified_summary_grade_failed || false );

				// Keep what was typed while saving, as a change to the summary that is saved now
				const shown = shownSummary.current;
				setEdited( ( current ) => (
					current?.from !== shown || current.text === summary ? null : { ...current, from: response.simplified_summary || '' }
				) );

				// Update the data store with the complete readability data
				updateReadabilityData( {
					post_grade: response.post_grade,
					post_grade_readability: response.post_grade_readability,
					post_grade_failed: response.post_grade_failed,
					simplified_summary: response.simplified_summary,
					simplified_summary_text: response.simplified_summary_text,
					simplified_summary_is_formatted: response.simplified_summary_is_formatted,
					simplified_summary_grade: response.simplified_summary_grade,
					simplified_summary_grade_readability: response.simplified_summary_grade_readability,
					simplified_summary_grade_failed: response.simplified_summary_grade_failed,
					simplified_summary_prompt: response.simplified_summary_prompt,
					simplified_summary_position: response.simplified_summary_position,
					content_length: response.content_length,
				} );

				setNotice( {
					type: 'success',
					message: __( 'Simplified summary saved successfully.', 'accessibility-checker' ),
				} );

				// Dispatch custom event to trigger old metabox refresh
				const event = new CustomEvent( 'edac-simplified-summary-saved', {
					detail: {
						postId,
						summary,
						readabilityData: response,
					},
				} );
				window.dispatchEvent( event );
			} else {
				setNotice( {
					type: 'error',
					message: __( 'Failed to save summary. Please try again.', 'accessibility-checker' ),
				} );
			}
		} catch ( error ) {
			// eslint-disable-next-line no-console
			console.error( 'Error saving summary:', error );
			setNotice( {
				type: 'error',
				message: __( 'An error occurred while saving the summary.', 'accessibility-checker' ),
			} );
		} finally {
			setIsSaving( false );
		}
	};

	// Determine reading level status
	const getReadingLevelStatus = () => {
		if ( postGrade === undefined || postGrade === null ) {
			return null;
		}

		if ( readabilityData?.post_grade_failed ) {
			return 'above';
		}

		return 'below';
	};

	const getGradeLabel = () => {
		if ( postGradeReadable ) {
			return sprintf( __( '%s grade', 'accessibility-checker' ), postGradeReadable );
		}
		if ( postGrade ) {
			return sprintf( __( '%dth grade', 'accessibility-checker' ), postGrade );
		}
		return __( 'Not available', 'accessibility-checker' );
	};

	const getSummaryGradeLabel = () => {
		if ( readabilityData?.simplified_summary_grade_readability ) {
			return sprintf( __( '%s grade', 'accessibility-checker' ), readabilityData.simplified_summary_grade_readability );
		}
		if ( summaryGrade ) {
			return sprintf( __( '%dth grade', 'accessibility-checker' ), summaryGrade );
		}
		return __( 'Not available', 'accessibility-checker' );
	};

	const readingLevelStatus = getReadingLevelStatus();
	const gradeLabel = getGradeLabel();
	const summaryGradeLabel = getSummaryGradeLabel();

	// Build screen reader text for accordion title (grade only when available)
	let srOnlyTitle = '';
	if ( hasContent && postGrade > 0 && readingLevelStatus ) {
		srOnlyTitle = gradeLabel;
	}

	// Determine the correct icon for the PanelBody title based on the overall status
	const getPanelIcon = () => {
		if ( ! hasContent || postGrade === 0 || postGrade === undefined || postGrade === null ) {
			return 'warning';
		}
		if ( readingLevelStatus === 'below' ) {
			return 'check';
		}
		if ( readingLevelStatus !== 'below' ) {
			if ( ! summaryText ) {
				return 'warning';
			}
			if ( summaryGrade > 0 && ! summaryGradeFailed ) {
				return 'check';
			}
			if ( summaryGradeFailed ) {
				return 'warning';
			}
		}
		return 'warning';
	};

	// Determine the correct icon for the reading level display
	const getReadingLevelIcon = () => {
		if ( readingLevelStatus === 'below' ) {
			return 'check';
		}
		if ( summaryText && summaryGrade > 0 && ! summaryGradeFailed ) {
			return 'info';
		}
		return 'warning';
	};

	// Determine the correct icon for the simplified summary reading level
	const getSummaryGradeIcon = () => {
		if ( summaryGrade > 0 && ! summaryGradeFailed ) {
			return 'check';
		}
		return 'warning';
	};

	// Don't render if no data
	if ( ! readabilityData ) {
		return null;
	}

	return (
		<SidebarPanelBody
			title={ renderPanelTitleWithIcon(
				getPanelIcon(),
				__( 'Readability Analysis', 'accessibility-checker' ),
				hasContent && postGrade > 0 ? ` (${ postGradeReadable })` : '',
				srOnlyTitle,
			) }
			className="edac-panel-body edac-readability-analysis-panel edac-readability-analysis"
			initialOpen={ false }
			opened={ isPanelExpanded }
			onToggle={ handlePanelToggle }
		>
			{ notice && (
				<div style={ { marginTop: '16px' } }>
					<Notice
						status={ notice.type }
						isDismissible={ true }
						onRemove={ () => setNotice( null ) }
					>
						{ notice.message }
					</Notice>
				</div>
			) }

			{/* No Content Panel */}
			{ ! hasContent && (
				<PanelRow className="edac-panel-row">
					<div className="edac-panel-section">
						<div className="edac-panel-section__header">
							<Icon
								name="warning"
								type="warning"
								ariaLabel={ __( 'Warning', 'accessibility-checker' ) }
							/>
							<h4 className="edac-panel-section__title">
								{ __( 'Not available', 'accessibility-checker' ) }
							</h4>
						</div>
						<p className="edac-panel-section__message">
							{ __( 'This post does not contain enough content to calculate a reading level.', 'accessibility-checker' ) }
						</p>
						<a href={ settingsUrl || '#' } className="edac-panel-section__link">
							{ __( 'Adjust summary prompts in settings.', 'accessibility-checker' ) }
						</a>
					</div>
				</PanelRow>
			) }

			{/* Not Enough Content Panel - when postGrade is 0 */}
			{ hasContent && postGrade === 0 && (
				<PanelRow className="edac-panel-row">
					<div className="edac-panel-section">
						<div className="edac-panel-section__header">
							<Icon
								name="warning"
								type="warning"
								ariaLabel={ __( 'Warning', 'accessibility-checker' ) }
							/>
							<h4 className="edac-panel-section__title">
								{ __( 'Not available', 'accessibility-checker' ) }
							</h4>
						</div>
						<p className="edac-panel-section__message">
							{ __( 'Not enough content to determine an accurate reading level.', 'accessibility-checker' ) }
						</p>
						<a href={ settingsUrl || '#' } className="edac-panel-section__link">
							{ __( 'Adjust summary prompts in settings.', 'accessibility-checker' ) }
						</a>
					</div>
				</PanelRow>
			) }

			{/* Reading Level Panel */}
			{ hasContent && postGrade > 0 && readingLevelStatus && (
				<PanelRow className="edac-panel-row">
					<div className="edac-panel-section">
						<div className="edac-panel-section__header">
							<h4 className="edac-panel-section__title">{ __( 'Reading Level', 'accessibility-checker' ) }</h4>
						</div>
						<p className="post-grade-display">
							<Icon name={ getReadingLevelIcon() } />
							{ gradeLabel }
						</p>

						<p className="edac-panel-section__message">
							{ readingLevelStatus === 'below'
								? __( 'Content at or below a 9th-grade reading level does not require a simplified summary.', 'accessibility-checker' )
								: __( 'Content above a 9th-grade reading level requires a simplified summary to meet WCAG AAA guidance.', 'accessibility-checker' )
							}
						</p>
						{ readingLevelStatus === 'below' && (
							<a href={ settingsUrl || '#' } className="edac-panel-section__link">
								{ __( 'Adjust summary prompts in settings.', 'accessibility-checker' ) }
							</a>
						) }
						{ readingLevelStatus !== 'below' && (
							<a href={ readabilityHelpUrl || '#' } target="_blank" className="edac-panel-section__link">
								{ __( 'Learn more about readability requirements.', 'accessibility-checker' ) }
								<ExternalLinkIcon />
							</a>
						) }

						{ ( readingLevelStatus !== 'below' || requiresSummary ) && (
							<>
								<div className="edac-panel-section__subsection">
									<h5 className="edac-panel-section__subheading">
										{ __( 'Simplified Summary Reading Level', 'accessibility-checker' ) }
									</h5>
									{ ! summaryText && (
										<p className="edac-panel-section__message">
											{ __( 'Summary required', 'accessibility-checker' ) }
										</p>
									) }
									{ summaryText && summaryGrade === 0 && (
										<p className="edac-panel-section__message">
											{ __( 'Not enough content to determine an accurate reading level.', 'accessibility-checker' ) }
										</p>
									) }
									{ summaryText && summaryGrade > 0 && (
										<>
											<p className="post-grade-display">
												<Icon name={ getSummaryGradeIcon() } />
												{ summaryGradeLabel }
											</p>
											<p className="edac-panel-section__message">
												{ summaryGradeFailed
													? __( 'Needs improvement, summary is above the 9th-grade reading level.', 'accessibility-checker' )
													: __( 'Below the recommended 9th-grade reading level.', 'accessibility-checker' )
												}
											</p>
										</>
									) }
								</div>

								<div className="edac-panel-section__subsection">
									<h5 className="edac-panel-section__subheading">
										{ __( 'Simplified Summary', 'accessibility-checker' ) }
									</h5>
									<SummaryField
										summary={ initialSummary }
										plainText={ initialSummaryText }
										isFormatted={ isSummaryFormatted }
										postId={ postId }
										draft={ draft }
										onChange={ handleSummaryChange }
										onEditorChange={ handleSummaryEditorChange }
									/>
									<Button
										variant="primary"
										onClick={ handleSaveSummary }
										className="edac-panel-section__save-button"
									>
										{ isSaving && <Spinner /> }
										{ __( 'Save Summary', 'accessibility-checker' ) }
									</Button>
								</div>
							</>
						) }
					</div>
				</PanelRow>
			) }

			{/* Fallback summary panel when requiresSummary is true but no reading level panel */}
			{ requiresSummary && ! ( hasContent && postGrade > 0 && readingLevelStatus ) && (
				<PanelRow className="edac-panel-row">
					<div className="edac-panel-section">
						<div className="edac-panel-section__header">
							<h4 className="edac-panel-section__title">{ __( 'Simplified Summary', 'accessibility-checker' ) }</h4>
						</div>
						<p className="edac-panel-section__message">
							{ __( 'A simplified summary is required for this content.', 'accessibility-checker' ) }
						</p>
						<a href={ readabilityHelpUrl || '#' } target="_blank" className="edac-panel-section__link">
							{ __( 'Learn more about readability requirements.', 'accessibility-checker' ) }
							<ExternalLinkIcon />
						</a>

						<div className="edac-panel-section__subsection">
							<h5 className="edac-panel-section__subheading">
								{ __( 'Simplified Summary', 'accessibility-checker' ) }
							</h5>
							<SummaryField
								summary={ initialSummary }
								plainText={ initialSummaryText }
								isFormatted={ isSummaryFormatted }
								postId={ postId }
								draft={ draft }
								onChange={ handleSummaryChange }
								onEditorChange={ handleSummaryEditorChange }
							/>
							<Button
								variant="primary"
								onClick={ handleSaveSummary }
								className="edac-panel-section__save-button"
							>
								{ isSaving && <Spinner /> }
								{ __( 'Save Summary', 'accessibility-checker' ) }
							</Button>
						</div>
					</div>
				</PanelRow>
			) }
		</SidebarPanelBody>
	);
};

export default ReadabilityAnalysis;

