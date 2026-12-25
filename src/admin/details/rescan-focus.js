/**
 * Where the metabox puts focus once a rescan asked for by the issue details modal (after a fix
 * setting is saved there) has reloaded the issue list: the button that opened the modal.
 *
 * The modal sends its opener's context with `edac-scan-requested`; the list reloads when the
 * scan's results are saved. The context is kept for a while only, since a rescan can fail.
 */

export const RESCAN_FOCUS_TTL = 120000;

/**
 * Track the focus context of the latest rescan the modal asked for.
 *
 * @param {Document} root The document the modal sends `edac-scan-requested` on.
 * @param {Function} now  The clock, in milliseconds.
 * @return {Function} Takes the context once, for the list reload: null when there is none,
 *                    it was taken already, or it is too old.
 */
export const trackRescanFocus = ( root = document, now = () => Date.now() ) => {
	let pending = null;
	root.addEventListener( 'edac-scan-requested', ( event ) => {
		const refreshContext = event.detail?.refreshContext || null;
		pending = refreshContext ? { refreshContext, at: now() } : null;
	} );
	return () => {
		const taken = pending;
		pending = null;
		return taken && now() - taken.at < RESCAN_FOCUS_TTL ? taken.refreshContext : null;
	};
};
