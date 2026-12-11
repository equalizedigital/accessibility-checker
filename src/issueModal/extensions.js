/**
 * Extension point: panels other plugins add to the issue details modal.
 *
 * A plugin adds a panel with the `edac.issueModal.panels` filter from @wordpress/hooks:
 *
 *     wp.hooks.addFilter( 'edac.issueModal.panels', 'my-plugin/my-panel', ( panels, context ) => [
 *         ...panels,
 *         { name: 'my-panel', render: ( ctx ) => wp.element.createElement( MyPanel, ctx ) },
 *     ] );
 *
 * Each panel is shown in the modal's actions area, before the fix and dismiss panels, with
 * `data-section="ext-<name>"` around it. `render` is called with the context: `issue` and `rule`
 * (as the modal has them), `postId` (the post being edited, or 0), `onClose` (closes the modal)
 * and `requestRescan` (rescans the post when the modal closes, as the modal's own fix panel does
 * after a setting changes). A panel that throws is left out: it never takes the modal down.
 */

import { applyFilters } from '@wordpress/hooks';
import { Component } from '@wordpress/element';

export const PANELS_FILTER = 'edac.issueModal.panels';

/**
 * The panels added for an issue: those with a name and a render function.
 *
 * @param {Object} context The context passed to the filter and to each panel's render.
 * @return {Array<{name: string, render: Function}>} The panels, in the order they were added.
 */
export const getExtensionPanels = ( context ) => {
	let panels;
	try {
		panels = applyFilters( PANELS_FILTER, [], context );
	} catch ( error ) {
		// A filter that throws adds nothing.
		return [];
	}
	if ( ! Array.isArray( panels ) ) {
		return [];
	}
	const seen = new Set();
	return panels.filter( ( panel ) => {
		const valid = panel && 'string' === typeof panel.name && '' !== panel.name && 'function' === typeof panel.render && ! seen.has( panel.name );
		if ( valid ) {
			seen.add( panel.name );
		}
		return valid;
	} );
};

/**
 * Keeps a panel's error inside the panel.
 */
export class ExtensionPanelBoundary extends Component {
	constructor( props ) {
		super( props );
		this.state = { failed: false };
	}

	static getDerivedStateFromError() {
		return { failed: true };
	}

	componentDidCatch( error ) {
		// eslint-disable-next-line no-console
		console.error( `Accessibility Checker: the "${ this.props.name }" issue panel failed.`, error );
	}

	render() {
		return this.state.failed ? null : this.props.children;
	}
}
