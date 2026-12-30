/**
 * Dismiss Panel Component
 *
 * Handles dismissing and restoring issues with comments and reasons.
 */

import { __, sprintf } from '@wordpress/i18n';
import { speak } from '@wordpress/a11y';
import { decodeEntities } from '@wordpress/html-entities';
import { Panel, PanelBody, Button, Spinner, Notice, RadioControl, Dropdown } from '@wordpress/components';
import { chevronDown } from '@wordpress/icons';
import { useState, useRef, useEffect } from '@wordpress/element';
import RichTextarea from './RichTextarea';
import { toggleIssueDismiss } from '../api';
import { setPendingRefetch } from '../index';
import { getDismissReasonOptions } from '../../sidebar/utils/dismissHelpers';

/**
 * Dismiss Panel Component
 *
 * @param {Object}   props                    - Component props.
 * @param {Object}   props.issue              - The issue object.
 * @param {boolean}  props.isOpen             - Whether the panel is open.
 * @param {Function} props.onToggle           - Callback when panel is toggled.
 * @param {Function} props.onIgnore           - Callback when issue is dismissed/restored.
 * @param {Function} props.onCloseModal       - Callback to close the parent modal.
 * @param {boolean}  props.forceGlobal        - When true, the primary dismiss action targets all pages (global dismiss).
 * @param {boolean}  props.isPro              - Whether the current UI is running in Pro.
 * @param {boolean}  props.canDismiss         - Whether the current user is allowed to dismiss/reopen issues.
 * @param {boolean}  props.canDismissGlobally - Whether the current user is allowed to dismiss/reopen an issue across every
 *                                            page it appears on. Must come from a real capability check (edac_user_can_ignore_globally()),
 *                                            not just isPro - showing this control to a user who lacks the capability
 *                                            only leads to the underlying REST call being rejected server-side.
 */
const DismissPanel = ( {
	issue,
	isOpen,
	onToggle,
	onIgnore,
	onCloseModal,
	forceGlobal = false,
	isPro = typeof window !== 'undefined' && ( window.edac_editor_app?.pro === '1' || window.edac_script_vars?.pro === '1' ),
	canDismiss = true,
	canDismissGlobally = false,
} ) => {
	const panelRef = useRef( null );
	const restoreFocusRef = useRef( false );
	const [ comment, setComment ] = useState( issue?.ignre_comment ? decodeEntities( issue.ignre_comment ) : '' );
	const [ dismissReason, setDismissReason ] = useState( issue?.ignre_reason || 'accessible' );
	const [ isSubmitting, setIsSubmitting ] = useState( false );
	const [ error, setError ] = useState( null );
	const [ successNotice, setSuccessNotice ] = useState( null );
	const [ noticeStatus, setNoticeStatus ] = useState( 'success' );
	const [ isIgnored, setIsIgnored ] = useState( issue?.ignre === '1' || issue?.ignre === 1 );
	const isGloballyDismissed = issue?.ignre_global === 1 || issue?.ignre_global === '1';
	const canUseGlobalDismiss = isPro && canDismissGlobally;
	const dismissGlobally = canUseGlobalDismiss && forceGlobal;
	const dismissReasonOptions = getDismissReasonOptions();
	const dismissReasonLabel = dismissReasonOptions.find( ( option ) => option.value === issue?.ignre_reason )?.label;
	useEffect( () => {
		if ( restoreFocusRef.current ) {
			restoreFocusRef.current = false;
			panelRef.current?.querySelector( '.components-panel__body-toggle' )?.focus();
		}
	}, [ isIgnored ] );

	const handleToggleIgnore = async ( ignore, isGlobal = false ) => {
		setIsSubmitting( true );
		setError( null );
		setSuccessNotice( null );

		try {
			const response = await toggleIssueDismiss( issue.id, ignore, ignore ? dismissReason : '', ignore ? comment : '', ignore ? isGlobal : isGloballyDismissed );
			restoreFocusRef.current = true;
			setIsIgnored( ignore );
			const successMessage = ignore
				? __( 'Issue dismissed successfully.', 'accessibility-checker' )
				: __( 'Issue reopened successfully.', 'accessibility-checker' );
			// The change worked, but an add-on can attach a warning to the response (Pro does when it
			// could not save a global dismissal). Show that instead of plain success.
			const warning = 'string' === typeof response?.warning ? response.warning : '';
			setNoticeStatus( warning ? 'warning' : 'success' );
			setSuccessNotice( warning || successMessage );
			speak( warning || successMessage, warning ? 'assertive' : 'polite' );
			// Keep local issue fields in sync so UI reflects reason/comment immediately.
			// Use the same keys as both the details processor and dismiss response.
			if ( ignore && response && response.success ) {
				issue.ignre = '1';
				issue.user = response.user || response.ignre_user_name || '';
				issue.ignre_user_name = response.ignre_user_name || response.user || '';
				issue.ignre_date = response.ignre_date || '';
				issue.ignre_reason = response.ignre_reason || response.reason || dismissReason;
				issue.ignre_comment = response.ignre_comment || response.comment || comment;
				issue.ignre_global = response.ignre_global ?? ( isGlobal ? 1 : 0 );
			} else if ( ! ignore ) {
				issue.ignre = '0';
				issue.ignre_global = 0;
				issue.user = '';
				issue.ignre_user_name = '';
				issue.ignre_date = '';
				// Update the reason and comment states from the issue before clearing them.
				// This preserves the values in the form so users can easily re-dismiss.
				setDismissReason( issue.ignre_reason || dismissReason );
				setComment( issue.ignre_comment ? decodeEntities( issue.ignre_comment ) : comment );
				issue.ignre_reason = '';
				issue.ignre_comment = '';
			}
			setPendingRefetch( true );

			if ( onIgnore ) {
				onIgnore( issue, ignore );
			}

			// True only for a clean success. A warning is something the user has to read, so callers
			// that would close the modal afterwards keep it open, as they do for an error.
			return ! warning;
		} catch ( err ) {
			setError( err.message );
			return false;
		} finally {
			setIsSubmitting( false );
		}
	};

	const dismissIdleLabel = dismissGlobally
		? __( 'Dismiss Globally', 'accessibility-checker' )
		: __( 'Dismiss Issue', 'accessibility-checker' );
	const dismissBusyLabel = dismissGlobally
		? __( 'Dismissing globally...', 'accessibility-checker' )
		: __( 'Dismissing...', 'accessibility-checker' );
	const dismissButtonLabel = isSubmitting ? (
		<>
			<Spinner />
			{ dismissBusyLabel }
		</>
	) : dismissIdleLabel;

	let panelTitle;
	if ( isIgnored ) {
		// translators: %s: dismiss reason label e.g. "False Positive"
		panelTitle = dismissReasonLabel
			? sprintf( __( 'Issue Dismissed — %s', 'accessibility-checker' ), dismissReasonLabel )
			: __( 'Issue Dismissed', 'accessibility-checker' );
	} else {
		panelTitle = __( 'Dismiss Issue', 'accessibility-checker' );
	}

	let dismissBody;
	if ( isIgnored ) {
		dismissBody = (
			<>
				{ ( issue?.user || issue?.ignre_user_name || issue?.ignre_date || isGloballyDismissed ) && (
					<dl className="edac-analysis__dismissed-meta">

						{ ( issue?.ignre_global === 1 || issue?.ignre_global === '1' ) && (
							<>
								<dt>{ __( 'Scope:', 'accessibility-checker' ) }</dt>
								<dd>{ __( 'All pages', 'accessibility-checker' ) }</dd>
							</>
						) }
						{ ( issue?.ignre_user_name || issue?.user ) && (
							<>
								<dt>{ __( 'By:', 'accessibility-checker' ) }</dt>
								<dd>{ decodeEntities( issue.ignre_user_name || issue.user ) }</dd>
							</>
						) }
						{ issue?.ignre_date && (
							<>
								<dt>{ __( 'On:', 'accessibility-checker' ) }</dt>
								<dd>{ decodeEntities( issue.ignre_date ) }</dd>
							</>
						) }
					</dl>
				) }
				{ issue?.ignre_comment && (
					<div className="edac-analysis__dismissed-comment">
						<p className="edac-analysis__dismissed-comment-label">
							{ __( 'Reason for dismissal:', 'accessibility-checker' ) }
						</p>
						<div className="edac-analysis__dismissed-comment-body">
							{ decodeEntities( issue.ignre_comment ) }
						</div>
					</div>
				) }
				{ canUseGlobalDismiss && isGloballyDismissed && (
					<div className="edac-analysis__dismissed-actions">
						<Button
							variant="secondary"
							onClick={ () => handleToggleIgnore( false ) }
							disabled={ isSubmitting }
							className="edac-analysis__dismiss-button"
						>
							{ isSubmitting ? (
								<>
									<Spinner />
									{ __( 'Removing...', 'accessibility-checker' ) }
								</>
							) : (
								__( 'Remove Global Dismissal', 'accessibility-checker' )
							) }
						</Button>
					</div>
				) }
				{ canDismiss && ! isGloballyDismissed && (
					<div className="edac-analysis__dismissed-actions">
						<Button
							variant="secondary"
							onClick={ () => handleToggleIgnore( false ) }
							disabled={ isSubmitting }
							className="edac-analysis__dismiss-button"
						>
							{ isSubmitting ? (
								<>
									<Spinner />
									{ __( 'Reopening...', 'accessibility-checker' ) }
								</>
							) : (
								__( 'Reopen Issue', 'accessibility-checker' )
							) }
						</Button>
					</div>
				) }
			</>
		);
	} else if ( canDismiss ) {
		dismissBody = (
			<form
				onSubmit={ ( e ) => {
					e.preventDefault();
					handleToggleIgnore( true, dismissGlobally );
				} }
			>
				<RadioControl
					label={ __( 'Dismiss issue as:', 'accessibility-checker' ) }
					selected={ dismissReason }
					options={ getDismissReasonOptions() }
					onChange={ setDismissReason }
				/>
				<RichTextarea
					label={ __( 'Comment (optional)', 'accessibility-checker' ) }
					labelId="edac-dismiss-comment-label"
					help={ __(
						'Add a note explaining why this issue is being dismissed.',
						'accessibility-checker',
					) }
					helpId="edac-dismiss-comment-helptext"
					value={ comment }
					onChange={ setComment }
					rows={ 3 }
					disabled={ isSubmitting }
				/>
				<div className="edac-analysis__dismiss-split-button">
					<Button
						variant="primary"
						type="submit"
						disabled={ isSubmitting }
						className="edac-analysis__dismiss-button"
					>
						{ dismissButtonLabel }
					</Button>
					{ canUseGlobalDismiss && (
						<Dropdown
							renderToggle={ ( { isOpen: isDropdownOpen, onToggle: onDropdownToggle } ) => (
								<Button
									variant="primary"
									type="button"
									icon={ chevronDown }
									onClick={ onDropdownToggle }
									aria-expanded={ isDropdownOpen }
									aria-label={ __( 'More dismiss options', 'accessibility-checker' ) }
									disabled={ isSubmitting }
									className="edac-analysis__dismiss-dropdown-toggle"
								/>
							) }
							renderContent={ ( { onClose } ) => (
								<div className="edac-analysis__dismiss-dropdown-content">
									<Button
										variant="tertiary"
										type="button"
										disabled={ isSubmitting }
										onClick={ () => {
											onClose();
											handleToggleIgnore( true, dismissGlobally ).then( ( succeeded ) => {
												// close the entire modal after dismissing, unless there is an error or warning to read.
												if ( succeeded && onCloseModal ) {
													onCloseModal();
												}
											} );
										} }
									>
										{ __( 'Dismiss & Close Modal', 'accessibility-checker' ) }
									</Button>
									<Button
										variant="tertiary"
										type="button"
										disabled={ isSubmitting }
										onClick={ () => {
											onClose();
											handleToggleIgnore( true, true );
										} }
									>
										{ __( 'Dismiss Globally', 'accessibility-checker' ) }
									</Button>
								</div>
							) }
						/>
					) }
				</div>
			</form>
		);
	} else {
		dismissBody = (
			<Notice status="info" isDismissible={ false }>
				{ __( 'You do not have permission to dismiss issues.', 'accessibility-checker' ) }
			</Notice>
		);
	}

	return (
		<div className="edac-analysis__dismiss-panel" data-section="dismiss" ref={ panelRef }>
			<Panel>
				<PanelBody
					title={ panelTitle }
					opened={ isOpen }
					onToggle={ onToggle }
				>
					<div className="edac-analysis__panel-content">
						{ successNotice && (
							<Notice
								status={ noticeStatus }
								// The warning is announced assertively by speak() above, so the notice's own polite announcement would repeat it.
								spokenMessage={ 'warning' === noticeStatus ? '' : undefined }
								isDismissible={ true }
								onRemove={ () => {
									panelRef.current?.querySelector( '.components-panel__body-toggle, button' )?.focus();
									setSuccessNotice( null );
								} }
							>
								{ successNotice }
							</Notice>
						) }
						{ error && (
							<Notice status="error" isDismissible={ true } onRemove={ () => setError( null ) }>
								{ error }
							</Notice>
						) }
						{ dismissBody }
					</div>
				</PanelBody>
			</Panel>
		</div>
	);
};

export default DismissPanel;
