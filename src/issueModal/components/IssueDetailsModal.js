/**
 * Issue Details Modal Component
 *
 * Standalone version for use outside the sidebar.
 */

import { __, sprintf } from '@wordpress/i18n';
import { decodeEntities } from '@wordpress/html-entities';
import { Modal, Button, PanelBody } from '@wordpress/components';
import { useRef, useEffect, useState, useMemo } from '@wordpress/element';
import { useSelect } from '@wordpress/data';
import IssueImage, { extractImageUrls } from './IssueImage';
import CodeMirrorViewer from './CodeMirrorViewer';
import FixPanel from './FixPanel';
import DismissPanel from './DismissPanel';
import { getExtensionPanels, ExtensionPanelBoundary } from '../extensions';
import { setPendingRescan } from '../index';
import Badge from '../../sidebar/components/Badge';
import ExternalLinkIcon from '../../sidebar/components/ExternalLinkIcon';
import { getSeverityLabel } from '../../sidebar/utils/severityHelpers';
import { getRuleTypeBadgeProps, getSeverityBadgeProps } from '../../sidebar/utils/badgeHelpers';
import { userCanDismiss, userCanDismissGlobally } from '../../sidebar/utils/dismissHelpers';
import { shouldDisplayWcagNumber } from '../../sidebar/utils/wcagHelpers';
import { encodeLandmarkSelector } from '../../common/landmarkSelector';

/**
 * Get the "View on page" URL for an issue
 *
 * @param {Object} issue    - The issue object containing id.
 * @param {string} viewLink - The permalink or preview link.
 * @return {string|null} The URL to view the issue on the frontend.
 */
const getViewOnPageUrl = ( issue, viewLink ) => {
	const { highlightNonce } = window.edac_sidebar_app || {};

	if ( ! viewLink ) {
		return null;
	}

	const url = new URL( viewLink );
	url.searchParams.set( 'edac', issue.id );
	if ( highlightNonce ) {
		url.searchParams.set( 'edac_nonce', highlightNonce );
	}

	return url.toString();
};

/**
 * One panel another plugin added. Rendered as a component, so an error in its render function
 * is caught by the boundary around it.
 *
 * @param {Object}   props         - Component props.
 * @param {Function} props.render  - The panel's render function.
 * @param {Object}   props.context - What it is rendered for.
 * @return {*} What the panel renders.
 */
const ExtensionPanel = ( { render, context } ) => render( context );

/**
 * Issue Details Modal
 *
 * @param {Object}      props              - Component props.
 * @param {Object}      props.issue        - Issue object to display (individual issue from details array).
 * @param {Object}      props.rule         - Rule object containing metadata (title, summary, wcag, etc.).
 * @param {Function}    props.onClose      - Close handler function.
 * @param {boolean}     props.isOpen       - Whether modal is open.
 * @param {string|null} props.focusSection - Section to focus on open (matches data-section attribute).
 * @param {string|null} props.autoAction   - Auto action to perform (e.g., 'restore').
 * @param {Function}    props.onIgnore     - Callback when issue is ignored.
 * @param {string}      props.viewLink     - The post's permalink or preview link, for "View on page". Read from
 *                                         the block editor when not given; without either, the link is left out.
 * @param {number}      props.postId       - The post the issue is on, for panels from other plugins. Read from
 *                                         the block editor when not given.
 */
export const IssueDetailsModal = ( { issue, rule, onClose, isOpen, focusSection, autoAction, onIgnore, viewLink: givenViewLink, postId: givenPostId = 0 } ) => {
	const modalRef = useRef( null );
	const initializedIssueId = useRef( null );
	const [ isDismissPanelOpen, setIsDismissPanelOpen ] = useState( false );
	const [ isFixPanelOpen, setIsFixPanelOpen ] = useState( false );

	// Initialize state when modal opens with a NEW issue
	useEffect( () => {
		if ( isOpen && issue && initializedIssueId.current !== issue.id ) {
			initializedIssueId.current = issue.id;
			// Open dismiss panel if focusSection is 'dismiss'
			const shouldOpenDismiss = focusSection === 'dismiss';
			const shouldOpenFix = focusSection === 'fix';
			setIsDismissPanelOpen( shouldOpenDismiss );
			setIsFixPanelOpen( shouldOpenFix );
		}
	}, [ isOpen, issue?.id, focusSection ] );

	// Handle focus section changes separately
	useEffect( () => {
		if ( isOpen && focusSection === 'dismiss' ) {
			setIsDismissPanelOpen( true );
		}
		if ( isOpen && focusSection === 'fix' ) {
			setIsFixPanelOpen( true );
		}
	}, [ isOpen, focusSection ] );

	// Focus the specified section when modal opens
	useEffect( () => {
		if ( ! isOpen || ! focusSection ) {
			return;
		}

		// Use double requestAnimationFrame to ensure the DOM is fully painted and ready
		let rafId;
		const focusElement = () => {
			rafId = requestAnimationFrame( () => {
				rafId = requestAnimationFrame( () => {
					const section = modalRef.current?.querySelector( `[data-section="${ focusSection }"]` );
					if ( section ) {
						// For dismiss and fix sections, click the PanelBody toggle if it's closed
						if ( focusSection === 'dismiss' || focusSection === 'fix' ) {
							const panelButton = section.querySelector( '.components-panel__body-toggle' );
							if ( panelButton ) {
								// Check if panel is closed (aria-expanded="false")
								const isExpanded = panelButton.getAttribute( 'aria-expanded' ) === 'true';
								if ( ! isExpanded ) {
									panelButton.click();
								}
								// Delay scroll and focus until after the panel has expanded
								setTimeout( () => {
									section.scrollIntoView( { behavior: 'smooth', block: 'start' } );
									panelButton.focus();
								}, 150 );
							}
						} else if ( focusSection === 'code' ) {
							// For the code section, scroll to top and focus the heading
							section.scrollIntoView( { behavior: 'smooth', block: 'start' } );
							const heading = section.querySelector( 'h2' );
							if ( heading ) {
								heading.focus();
							}
						} else {
							// For other sections, find and focus the first focusable element
							section.scrollIntoView( { behavior: 'smooth', block: 'start' } );
							const focusable = section.querySelector( 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])' );
							if ( focusable ) {
								focusable.focus();
							}
						}
					}
				} );
			} );
		};

		focusElement();

		return () => cancelAnimationFrame( rafId );
	}, [ isOpen, focusSection ] );

	// Auto-trigger actions like restore when specified
	useEffect( () => {
		if ( ! isOpen || ! autoAction ) {
			return;
		}

		// Use triple requestAnimationFrame to ensure the panel is opened, focused, and rendered
		let rafId;
		const performAutoAction = () => {
			rafId = requestAnimationFrame( () => {
				rafId = requestAnimationFrame( () => {
					rafId = requestAnimationFrame( () => {
						if ( autoAction === 'restore' ) {
							// Find and click the restore/reopen button in the dismiss panel
							const dismissSection = modalRef.current?.querySelector( '[data-section="dismiss"]' );
							if ( dismissSection ) {
								const restoreButton = dismissSection.querySelector( '.edac-analysis__dismiss-button' );
								if ( restoreButton && ! restoreButton.disabled ) {
									restoreButton.click();
								}
							}
						}
					} );
				} );
			} );
		};

		performAutoAction();

		return () => cancelAnimationFrame( rafId );
	}, [ isOpen, autoAction ] );

	// Extract image URLs from the issue markup (must be before early return for hooks rules)
	const imageUrls = useMemo( () => extractImageUrls( issue?.object ), [ issue?.object ] );

	// Get the count of issues for this rule to determine singular/plural summary
	const issueCount = rule?.details?.length || 1;
	const summary = issueCount > 1 ? rule?.summary_plural : rule?.summary;

	// Get the appropriate view link from the editor store (must be before early return for hooks rules)
	// Use preview link for unpublished posts, permalink for published posts
	// The block editor's store, where there is one: the Classic editor (the metabox) has none, so
	// it passes the link in when it opens the modal.
	const editorViewLink = useSelect( ( select ) => {
		const editor = select( 'core/editor' );
		if ( ! editor?.getPermalink ) {
			return null;
		}
		return editor.isCurrentPostPublished() ? editor.getPermalink() : editor.getEditedPostPreviewLink();
	}, [] );
	// A rule about the page as a whole (its title, language, ...) has nothing to show on it.
	const viewLink = false === rule?.viewable ? null : givenViewLink || editorViewLink;

	// The post for panels from other plugins: the one the modal was opened with (outside the block
	// editor, the opener knows it), else the block editor's. There is no editor store elsewhere.
	const editorPostId = useSelect( ( select ) => select( 'core/editor' )?.getCurrentPostId?.() || 0, [] );
	const postId = Number( givenPostId ) || editorPostId;

	// Don't render if modal is not open or no issue data
	if ( ! isOpen || ! issue || ! rule ) {
		return null;
	}

	const viewUrl = issue ? getViewOnPageUrl( issue, viewLink ) : null;
	const severityLabel = getSeverityLabel( rule?.severity || issue?.severity );
	const showWcagNumber = shouldDisplayWcagNumber( rule?.wcag );

	return (
		<Modal
			// translators: %s is the issue ID number
			title={ sprintf( __( 'Issue #%s', 'accessibility-checker' ), issue.id ) }
			onRequestClose={ onClose }
			className="edac-analysis__issue-modal"
		>
			<div className="edac-analysis__issue-modal-content" ref={ modalRef }>

				<div className="edac-analysis__issue-modal-right">
					<div className="edac-analysis__issue-sidebar" data-section="sidebar">
						<h2 className="screen-reader-text">
							{ __( 'Issue Details', 'accessibility-checker' ) }
						</h2>
						<ul className="edac-analysis__issue-sidebar-list">
							{ rule?.rule_type && (
								<li className="edac-analysis__issue-sidebar-item">
									<h3 className="edac-analysis__issue-sidebar-label">
										{ __( 'Type', 'accessibility-checker' ) }
									</h3>
									<span className="edac-analysis__issue-sidebar-value">
										{ ( () => {
											const badgeProps = getRuleTypeBadgeProps( rule.rule_type );
											return badgeProps ? (
												<Badge
													label={ badgeProps.label }
													type={ badgeProps.type }
													icon={ badgeProps.icon }
													size="large"
												/>
											) : (
												rule.rule_type
											);
										} )() }
									</span>
								</li>
							) }
							{ severityLabel && (
								<li className="edac-analysis__issue-sidebar-item">
									<h3 className="edac-analysis__issue-sidebar-label">
										{ __( 'Severity', 'accessibility-checker' ) }
									</h3>
									<span className="edac-analysis__issue-sidebar-value">
										{ ( () => {
											const badgeProps = getSeverityBadgeProps( rule?.severity );
											return badgeProps ? (
												<Badge
													label={ badgeProps.label }
													type={ badgeProps.type }
													size="large"
												/>
											) : (
												severityLabel
											);
										} )() }
									</span>
								</li>
							) }
							{ issue?.landmark && (
								<li className="edac-analysis__issue-sidebar-item">
									<h3 className="edac-analysis__issue-sidebar-label">
										{ __( 'Landmark', 'accessibility-checker' ) }
									</h3>
									<span className="edac-analysis__issue-sidebar-value">
										{ issue.landmark_selector && viewLink ? (
											<a
												href={ ( () => {
													const url = new URL( viewLink );
													url.searchParams.set( 'edac_landmark', encodeLandmarkSelector( issue.landmark_selector ) );
													url.searchParams.set( 'edac_nonce', window.edac_sidebar_app?.highlightNonce || '' );
													return url.toString();
												} )() }
												target="_blank"
												rel="noopener noreferrer"
												aria-label={ sprintf(
													__( 'View %s landmark on website, opens a new window', 'accessibility-checker' ),
													issue.landmark,
												) }
											>
												{ issue.landmark }
												<ExternalLinkIcon showScreenReaderText={ false } />
											</a>
										) : (
											issue.landmark
										) }
									</span>
								</li>
							) }
						</ul>
						{ viewUrl && (
							<Button
								variant="secondary"
								onClick={ () => window.open( viewUrl, '_blank', 'noopener,noreferrer' ) }
								className="edac-analysis__issue-sidebar-button"
							>
								{ __( 'View on page', 'accessibility-checker' ) }
								<span style={ { marginLeft: '0.5em' } }>
									<ExternalLinkIcon showScreenReaderText={ false } />
								</span>
							</Button>
						) }
					</div>
				</div>

				<div className="edac-analysis__issue-modal-left">
					{ /* Rule Title */ }
					{ rule?.title && (
						<h2 className="edac-analysis__issue-title" data-section="title">
							{ rule.title }
						</h2>
					) }

					{ /* WCAG Reference */ }
					{ rule?.wcag && (
						<p className="edac-analysis__issue-wcag" data-section="wcag">
							<strong>{ __( 'WCAG:', 'accessibility-checker' ) }</strong>{ ' ' }
							{ rule.wcag_url ? (
								<a href={ rule.wcag_url } target="_blank" rel="noopener noreferrer">
									{ showWcagNumber && <>{ rule.wcag }{ ' ' }</> }{ rule.wcag_title }
									<ExternalLinkIcon />
								</a>
							) : (
								<>{ showWcagNumber && <>{ rule.wcag }{ ' ' }</> }{ rule.wcag_title }</>
							) }
						</p>
					) }

					{ /* Summary */ }
					{ summary && (
						<p
							className="edac-analysis__issue-summary"
							data-section="summary"
							dangerouslySetInnerHTML={ { __html: summary } }
						/>
					) }

					{ /* How to Fix - Show detailed info for Pro, or just link for Free */ }
					{ ( typeof window !== 'undefined' && ( window.edac_editor_app?.pro === '1' || window.edac_script_vars?.pro === '1' ) ) ? (
						<div className="edac-analysis__issue-help-accordion">
							<PanelBody
								title={ __( 'Show explanation', 'accessibility-checker' ) }
								initialOpen={ false }
							>
								<div className="edac-analysis__issue-help-accordion-content">
									{ rule?.why_it_matters && (
										<div className="edac-analysis__issue-why-it-matters" data-section="why-it-matters">
											<h3>{ __( 'Why It Matters', 'accessibility-checker' ) }</h3>
											<p dangerouslySetInnerHTML={ { __html: rule.why_it_matters } } />
										</div>
									) }
									{ rule?.how_to_fix && (
										<div className="edac-analysis__issue-how-to-fix" data-section="how-to-fix">
											<h3>{ __( 'How to Fix', 'accessibility-checker' ) }</h3>
											<p dangerouslySetInnerHTML={ { __html: rule.how_to_fix } } />
										</div>
									) }
									{ rule?.info_url && (
										<p className="edac-analysis__issue-help" data-section="help">
											<a href={ rule.info_url } target="_blank" rel="noopener noreferrer">
												{ __( 'More Detailed Documentation', 'accessibility-checker' ) }
												<ExternalLinkIcon />
											</a>
										</p>
									) }
								</div>
							</PanelBody>
						</div>
					) : (
						rule?.info_url && (
							<p className="edac-analysis__issue-help" data-section="help">
								<a href={ rule.info_url } target="_blank" rel="noopener noreferrer">
									{ __( 'How to Fix', 'accessibility-checker' ) }
									<ExternalLinkIcon />
								</a>
							</p>
						)
					) }

					<hr aria-hidden="true" />

					{ /* Affected Code */ }
					{ issue.object && (
						<div className="edac-analysis__code-wrapper" data-section="code">
							<h2 className="edac-analysis__issue-title" tabIndex="-1">{ __( 'Affected Code', 'accessibility-checker' ) }</h2>
							<CodeMirrorViewer value={ decodeEntities( issue.object ) } />
						</div>
					) }

					{ /* Image Preview - only show if markup contains images */ }
					{ imageUrls.length > 0 && (
						<div className="edac-analysis__image-wrapper" data-section="image">
							<h2>{ __( 'Image', 'accessibility-checker' ) }</h2>
							<IssueImage markup={ issue.object } />
						</div>
					) }

					<div className="edac-analysis__issue-panels" data-section="actions">

						{ /* Panels other plugins add (the edac.issueModal.panels filter). */ }
						{ ( () => {
							const context = { issue, rule, postId, onClose, requestRescan: () => setPendingRescan( true ) };
							return getExtensionPanels( context ).map( ( panel ) => (
								// Keyed by the issue too: the modal stays mounted between issues, and a panel
								// that failed for one issue must render afresh for the next.
								<div key={ `${ panel.name }-${ issue.id }` } className="edac-analysis__issue-extension-panel" data-section={ `ext-${ panel.name }` }>
									<ExtensionPanelBoundary name={ panel.name }>
										<ExtensionPanel render={ panel.render } context={ context } />
									</ExtensionPanelBoundary>
								</div>
							) );
						} )() }

						{ /* Fix Issue Panel - Only show if fixes are available and user has permission */ }
						{ isOpen && rule?.fixes?.length > 0 && window.edac_sidebar_app?.canManageSettings && (
							<FixPanel
								rule={ rule }
								issue={ issue }
								isOpen={ isFixPanelOpen }
								onToggle={ () => setIsFixPanelOpen( ! isFixPanelOpen ) }
							/>
						) }

						{ /* Dismiss Issue Panel */ }
						<DismissPanel
							issue={ issue }
							isOpen={ isDismissPanelOpen }
							onToggle={ () => setIsDismissPanelOpen( ! isDismissPanelOpen ) }
							onIgnore={ onIgnore }
							onCloseModal={ onClose }
							canDismiss={ userCanDismiss() }
							canDismissGlobally={ userCanDismissGlobally() }
						/>
					</div>
				</div>
			</div>
		</Modal>
	);
};

export default IssueDetailsModal;
