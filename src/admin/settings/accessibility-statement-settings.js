/**
 * Conditional visibility for accessibility statement and button settings.
 */

/**
 * Toggle dependent table rows based on a checkbox.
 *
 * @param {string} toggleId ID of the checkbox input.
 * @param {string} rowClass Class applied to the rows that depend on the checkbox.
 * @return {void}
 */
function toggleDependentRows( toggleId, rowClass ) {
	const toggle = document.getElementById( toggleId );

	if ( ! toggle ) {
		return;
	}

	const rows = document.querySelectorAll( '.' + rowClass );
	const update = () => {
		rows.forEach( ( row ) => {
			row.hidden = ! toggle.checked;
		} );
	};

	toggle.addEventListener( 'change', update );
	update();
}

/**
 * Initialize the conditional visibility behavior on the settings screen.
 *
 * @return {void}
 */
export function initAccessibilityStatementSettings() {
	toggleDependentRows(
		'edac_accessibility_button_enabled',
		'edac-accessibility-button-dependent'
	);
	toggleDependentRows(
		'edac_include_accessibility_help_link',
		'edac-help-link-dependent'
	);
}
