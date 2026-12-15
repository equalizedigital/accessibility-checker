/**
 * General settings as a site owner uses them, followed through to the front end:
 * the footer accessibility statement, the simplified summary (position, prompt,
 * shortcode, readability), the highlighter position, and the settings page's own
 * behaviour (save confirmation, dependent fields, Pro-only fields, tabs).
 *
 * The settings form is shared by every spec, so each test that saves it snapshots the
 * whole form first and restores it in `finally`.
 */
const { test, expect } = require( '@playwright/test' );
const { SETTINGS_PAGE, saveSettings } = require( './helpers' );
const {
	API,
	uid,
	rest,
	createPost,
	deletePost,
	seedScan,
	ajaxNonce,
	metaBoxAjax,
	loggedOutContext,
} = require( './scenario-helpers' );

const FORM = 'form[action="options.php"]';

/**
 * Text well above a 9th-grade reading level: long sentences, long words.
 */
const COMPLEX_TEXT = Array( 6 ).fill(
	'Comprehensive organizational accessibility considerations necessitate systematically institutionalized ' +
	'evaluation methodologies, interdisciplinary collaboration, and continuous documentation of remediation ' +
	'responsibilities throughout multidisciplinary implementation lifecycles and procurement relationships.'
).join( ' ' );

/** Text well below a 9th-grade reading level. */
const SIMPLE_TEXT = 'This page is about our shop. We sell bread and cake. You can buy them here. We are open each day.';

/**
 * Record the value, checked state and disabled state of every field in the settings
 * form.
 *
 * Disabled matters as much as the value: a disabled field is not submitted, and
 * options.php then saves that option as empty. Recording it lets restoreSettings()
 * submit exactly the fields the page would have submitted when the snapshot was taken.
 *
 * @param {Object} page Playwright page.
 * @return {Promise<Array<Object>>} Snapshot.
 */
async function snapshotSettings( page ) {
	await page.goto( SETTINGS_PAGE, { waitUntil: 'load' } );
	return page.locator( `${ FORM } :is(input, select, textarea)` ).evaluateAll( ( fields ) => fields
		.filter( ( field ) => field.name && ! [ 'hidden', 'submit' ].includes( field.type ) )
		.map( ( field ) => ( {
			name: field.name,
			type: field.type,
			value: field.value,
			checked: field.checked,
			disabled: field.disabled,
		} ) ) );
}

/**
 * Save the settings form back to a snapshot.
 *
 * Fields are set from script, so the page's dependent-field script does not run.
 * Restoring each field's disabled state directly is what stops, for example, a policy
 * link box that was enabled in the snapshot from staying disabled (and being saved
 * empty) because the test left the statement turned off.
 *
 * @param {Object} page     Playwright page.
 * @param {Array}  snapshot Result of snapshotSettings().
 */
async function restoreSettings( page, snapshot ) {
	await saveSettings( page, ( p ) => p.evaluate( ( { fields, form } ) => {
		for ( const saved of fields ) {
			const matches = Array.from( document.querySelectorAll( `${ form } [name="${ saved.name }"]` ) );
			const field = [ 'checkbox', 'radio' ].includes( saved.type )
				? matches.find( ( el ) => el.value === saved.value )
				: matches[ 0 ];
			if ( ! field ) {
				continue;
			}
			field.disabled = saved.disabled;
			if ( [ 'checkbox', 'radio' ].includes( saved.type ) ) {
				field.checked = saved.checked;
			} else {
				field.value = saved.value;
			}
		}
	}, { fields: snapshot, form: FORM } ) );
}

/**
 * Change settings, run a check, and always put the form back.
 *
 * @param {Object}   page   Playwright page.
 * @param {Function} change Edits the form (receives the page).
 * @param {Function} check  Runs after the save.
 */
async function withSettings( page, change, check ) {
	const snapshot = await snapshotSettings( page );
	try {
		await saveSettings( page, change );
		await check();
	} finally {
		await restoreSettings( page, snapshot );
	}
}

test.describe( 'footer accessibility statement', () => {
	let fixture;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		fixture = await createPost( page, { title: `Footer ${ uid() }`, content: '<p>Footer fixture.</p>' } );
		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		const page = await browser.newPage();
		await deletePost( page, fixture );
		await page.close();
	} );

	test( 'turning the statement on prints it in the footer of every page', async ( { page } ) => {
		await withSettings( page, async ( p ) => {
			await p.locator( '#edac_add_footer_accessibility_statement' ).check();
			await p.locator( '#edac_include_accessibility_statement_link' ).uncheck();
		}, async () => {
			await page.goto( fixture.link, { waitUntil: 'domcontentloaded' } );
			const statement = page.locator( 'p.edac-accessibility-statement' );
			await expect( statement ).toHaveCount( 1 );
			await expect( statement ).toContainText( 'uses Accessibility Checker to monitor our website\'s accessibility' );
			await expect( statement.getByRole( 'link', { name: 'Accessibility Checker (opens in a new window)' } ) ).toHaveAttribute( 'target', '_blank' );
			await expect( statement ).not.toContainText( 'Accessibility Policy' );
		} );
	} );

	test( 'the policy link is added once a policy URL is set and the box is checked', async ( { page } ) => {
		await withSettings( page, async ( p ) => {
			await p.locator( '#edac_add_footer_accessibility_statement' ).check();
			await p.locator( '#edac_include_accessibility_statement_link' ).check();
			await p.locator( '#edac_accessibility_policy_page' ).fill( '/accessibility-policy/' );
		}, async () => {
			// The settings page previews the statement it will print.
			await page.goto( SETTINGS_PAGE, { waitUntil: 'load' } );
			await expect( page.locator( '.form-table' ).getByRole( 'link', { name: 'Accessibility Policy', exact: true } ) ).toHaveAttribute( 'href', /\/accessibility-policy\/$/ );

			await page.goto( fixture.link, { waitUntil: 'domcontentloaded' } );
			const policy = page.locator( 'p.edac-accessibility-statement' ).getByRole( 'link', { name: 'Accessibility Policy', exact: true } );
			await expect( policy ).toHaveAttribute( 'href', /\/accessibility-policy\/$/ );
			await expect( page.locator( 'p.edac-accessibility-statement' ) ).toContainText( 'Read our Accessibility Policy.' );
		} );
	} );

	test( 'with the statement off, nothing is printed even if a policy URL is saved', async ( { page } ) => {
		await withSettings( page, async ( p ) => {
			await p.locator( '#edac_add_footer_accessibility_statement' ).uncheck();
			await p.locator( '#edac_accessibility_policy_page' ).fill( '/accessibility-policy/' );
		}, async () => {
			await page.goto( fixture.link, { waitUntil: 'domcontentloaded' } );
			await expect( page.locator( 'p.edac-accessibility-statement' ) ).toHaveCount( 0 );
		} );
	} );

	test( 'unchecking the statement disables and clears the policy-link box', async ( { page } ) => {
		await page.goto( SETTINGS_PAGE, { waitUntil: 'load' } );
		const statement = page.locator( '#edac_add_footer_accessibility_statement' );
		const include = page.locator( '#edac_include_accessibility_statement_link' );

		await statement.check();
		await expect( include ).toBeEnabled();
		await include.check();

		await statement.uncheck();
		await expect( include ).toBeDisabled();
		await expect( include ).not.toBeChecked();
		// Nothing was saved: this is the page's own behaviour, not a stored change.
	} );

	// The field prints the stored option through esc_attr(), not esc_url(), so what it
	// shows after a reload is what was stored, not a display-time clean-up.
	test( 'a javascript: policy URL is thrown away on save', async ( { page } ) => {
		await withSettings( page, async ( p ) => {
			await p.locator( '#edac_accessibility_policy_page' ).fill( 'javascript:alert(document.cookie)' );
		}, async () => {
			await page.goto( SETTINGS_PAGE, { waitUntil: 'load' } );
			await expect( page.locator( '#edac_accessibility_policy_page' ) ).toHaveValue( '' );
		} );
	} );

	test( 'a policy URL typed without a scheme is saved as an http URL', async ( { page } ) => {
		await withSettings( page, async ( p ) => {
			await p.locator( '#edac_accessibility_policy_page' ).fill( 'example.com/accessibility' );
		}, async () => {
			await page.goto( SETTINGS_PAGE, { waitUntil: 'load' } );
			await expect( page.locator( '#edac_accessibility_policy_page' ) ).toHaveValue( 'http://example.com/accessibility' );
		} );
	} );
} );

test.describe( 'simplified summary on the front end', () => {
	const SUMMARY = 'We sell bread and cake. Come and visit.';
	let post;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		post = await createPost( page, {
			title: `Summary ${ uid() }`,
			content: `<p id="e2e-content-marker">${ COMPLEX_TEXT }</p>`,
		} );
		const saved = await rest( page, 'POST', `${ API }/simplified-summary/${ post.id }`, { summary: SUMMARY } );
		expect( saved.status ).toBe( 200 );
		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		const page = await browser.newPage();
		await deletePost( page, post );
		await page.close();
	} );

	/**
	 * Load the post and say where the summary landed relative to the content.
	 *
	 * @param {Object} page Playwright page.
	 * @return {Promise<{count: number, position: string|null}>} Number of summaries, and 'before' / 'after'.
	 */
	async function summaryOnPage( page ) {
		await page.goto( post.link, { waitUntil: 'domcontentloaded' } );
		return page.evaluate( () => {
			const summaries = document.querySelectorAll( '.edac-simplified-summary' );
			const marker = document.getElementById( 'e2e-content-marker' );
			if ( ! summaries.length || ! marker ) {
				return { count: summaries.length, position: null };
			}
			// eslint-disable-next-line no-bitwise
			const before = summaries[ 0 ].compareDocumentPosition( marker ) & Node.DOCUMENT_POSITION_FOLLOWING;
			return { count: summaries.length, position: before ? 'before' : 'after' };
		} );
	}

	const promptRadio = ( value ) => `input[name="edac_simplified_summary_prompt"][value="${ value }"]`;
	const positionRadio = ( value ) => `input[name="edac_simplified_summary_position"][value="${ value }"]`;

	test( '"After the content" prints the summary once, after the content, under its heading', async ( { page } ) => {
		await withSettings( page, async ( p ) => {
			await p.locator( promptRadio( 'when required' ) ).check();
			await p.locator( positionRadio( 'after' ) ).check();
		}, async () => {
			expect( await summaryOnPage( page ) ).toEqual( { count: 1, position: 'after' } );
			await expect( page.locator( '.edac-simplified-summary h2' ) ).toHaveText( 'Simplified Summary' );
			await expect( page.locator( '.edac-simplified-summary p' ) ).toHaveText( SUMMARY );
		} );
	} );

	test( '"Before the content" prints the summary before the content', async ( { page } ) => {
		await withSettings( page, async ( p ) => {
			await p.locator( promptRadio( 'when required' ) ).check();
			await p.locator( positionRadio( 'before' ) ).check();
		}, async () => {
			expect( await summaryOnPage( page ) ).toEqual( { count: 1, position: 'before' } );
		} );
	} );

	test( '"Insert manually" prints nothing by itself', async ( { page } ) => {
		// Same prompt as the "After the content" test, so the position is the only change.
		await withSettings( page, async ( p ) => {
			await p.locator( promptRadio( 'when required' ) ).check();
			await p.locator( positionRadio( 'none' ) ).check();
		}, async () => {
			expect( ( await summaryOnPage( page ) ).count ).toBe( 0 );
		} );
	} );

	test( 'a prompt of "Never" prints nothing, wherever the position is set', async ( { page } ) => {
		await withSettings( page, async ( p ) => {
			await p.locator( promptRadio( 'none' ) ).check();
			await p.locator( positionRadio( 'after' ) ).check();
		}, async () => {
			expect( ( await summaryOnPage( page ) ).count ).toBe( 0 );
		} );
	} );

	test( 'the shortcode places the summary where it is written, and only there', async ( { page } ) => {
		const placed = await createPost( page, {
			title: `Shortcode ${ uid() }`,
			content: '<p id="e2e-before">Intro.</p>[edac_simplified_summary]<p id="e2e-after">Outro.</p>',
		} );
		try {
			expect( ( await rest( page, 'POST', `${ API }/simplified-summary/${ placed.id }`, { summary: SUMMARY } ) ).status ).toBe( 200 );
			await withSettings( page, async ( p ) => {
				await p.locator( promptRadio( 'always' ) ).check();
				await p.locator( positionRadio( 'after' ) ).check();
			}, async () => {
				await page.goto( placed.link, { waitUntil: 'domcontentloaded' } );
				await expect( page.locator( '.edac-simplified-summary' ) ).toHaveCount( 1 );
				const between = await page.evaluate( () => {
					const summary = document.querySelector( '.edac-simplified-summary' );
					const intro = document.getElementById( 'e2e-before' );
					const outro = document.getElementById( 'e2e-after' );
					// eslint-disable-next-line no-bitwise
					return Boolean( intro.compareDocumentPosition( summary ) & Node.DOCUMENT_POSITION_FOLLOWING ) && Boolean( summary.compareDocumentPosition( outro ) & Node.DOCUMENT_POSITION_FOLLOWING );
				} );
				expect( between ).toBe( true );
			} );
		} finally {
			await deletePost( page, placed );
		}
	} );

	test( 'the shortcode prints the summary of a published post it points at, but not of a draft', async ( { page } ) => {
		const published = await createPost( page, { title: `Published ${ uid() }`, content: '<p>Published.</p>' } );
		const draft = await createPost( page, { title: `Draft ${ uid() }`, content: '<p>Draft.</p>', status: 'draft' } );
		const host = await createPost( page, {
			title: `Host ${ uid() }`,
			content: `[edac_simplified_summary post_id="${ published.id }"][edac_simplified_summary post_id="${ draft.id }"]<p>Host.</p>`,
		} );
		const context = await loggedOutContext( page.context().browser() );
		try {
			expect( ( await rest( page, 'POST', `${ API }/simplified-summary/${ published.id }`, { summary: 'Public summary.' } ) ).status ).toBe( 200 );
			expect( ( await rest( page, 'POST', `${ API }/simplified-summary/${ draft.id }`, { summary: 'Secret draft summary.' } ) ).status ).toBe( 200 );

			// Logged out. The published post's summary is public, so it is printed, which
			// also shows the post_id attribute is honoured. The draft is not publicly
			// viewable, so its summary must not leak.
			const visitor = await context.newPage();
			await visitor.goto( host.link, { waitUntil: 'domcontentloaded' } );
			await expect( visitor.locator( 'body' ) ).toContainText( 'Host.' );
			await expect( visitor.locator( '.edac-simplified-summary' ) ).toHaveCount( 1 );
			await expect( visitor.locator( '.edac-simplified-summary p' ) ).toHaveText( 'Public summary.' );
			await expect( visitor.locator( 'body' ) ).not.toContainText( 'Secret draft summary.' );
		} finally {
			await context.close();
			for ( const fixture of [ host, draft, published ] ) {
				await deletePost( page, fixture );
			}
		}
	} );

	test( 'a password-protected page keeps its summary hidden until the password is entered', async ( { page } ) => {
		const locked = await createPost( page, { title: `Locked ${ uid() }`, content: '<p>Members only.</p>', password: 'letmein' } );
		// A context of its own, so the post-password cookie set below dies with it.
		const context = await page.context().browser().newContext();
		try {
			expect( ( await rest( page, 'POST', `${ API }/simplified-summary/${ locked.id }`, { summary: 'Hidden summary text.' } ) ).status ).toBe( 200 );
			await withSettings( page, async ( p ) => {
				await p.locator( promptRadio( 'always' ) ).check();
				await p.locator( positionRadio( 'after' ) ).check();
			}, async () => {
				const reader = await context.newPage();
				await reader.goto( locked.link, { waitUntil: 'domcontentloaded' } );
				const form = reader.locator( 'form.post-password-form' );
				await expect( form ).toBeVisible();
				await expect( reader.locator( 'body' ) ).not.toContainText( 'Hidden summary text.' );

				await form.locator( 'input[name="post_password"]' ).fill( 'letmein' );
				// The form posts to wp-login.php?action=postpass, which sets the cookie and
				// redirects back; the assertions below wait for the page it lands on.
				await Promise.all( [
					reader.waitForResponse( ( res ) => res.url().includes( 'action=postpass' ) ),
					form.locator( '[type="submit"]' ).click(),
				] );
				await expect( reader.locator( 'body' ) ).toContainText( 'Members only.' );
				await expect( reader.locator( '.edac-simplified-summary p' ) ).toHaveText( 'Hidden summary text.' );
			} );
		} finally {
			await context.close();
			await deletePost( page, locked );
		}
	} );

	test( 'markup in a simplified summary is stripped before it is stored', async ( { page } ) => {
		try {
			const res = await rest( page, 'POST', `${ API }/simplified-summary/${ post.id }`, {
				summary: 'Plain words.<script>alert(1)</script> <b>Bold</b>',
			} );
			expect( res.status ).toBe( 200 );
			// The response reads the summary back from post meta. sanitize_textarea_field()
			// drops the script element along with its contents, and the tags around "Bold".
			expect( res.body.simplified_summary ).toBe( 'Plain words. Bold' );
		} finally {
			// Put the fixture's summary back for the other tests.
			await rest( page, 'POST', `${ API }/simplified-summary/${ post.id }`, { summary: SUMMARY } );
		}
	} );

	test( 'saving a summary needs a summary field', async ( { page } ) => {
		const res = await rest( page, 'POST', `${ API }/simplified-summary/${ post.id }`, {} );
		expect( res.status ).toBe( 400 );
	} );
} );

test.describe( 'readability', () => {
	let post;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		post = await createPost( page, { title: `Readability ${ uid() }`, content: `<p>${ COMPLEX_TEXT }</p>` } );
		// Storing scan results is what computes and caches the content's reading grade.
		await seedScan( page, post.id, [] );
		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		const page = await browser.newPage();
		await deletePost( page, post );
		await page.close();
	} );

	test( 'complex content fails the 9th-grade check', async ( { page } ) => {
		const { body } = await rest( page, 'GET', `${ API }/sidebar-data/${ post.id }` );
		expect( body.data.readability.post_grade ).toBeGreaterThan( 9 );
		expect( body.data.readability.post_grade_failed ).toBe( true );
		expect( body.data.summary.readability ).toMatch( /^\d+(st|nd|rd|th)$/ );
	} );

	test( 'a plain-language summary passes and a complex one fails', async ( { page } ) => {
		const simple = await rest( page, 'POST', `${ API }/simplified-summary/${ post.id }`, { summary: SIMPLE_TEXT } );
		expect( simple.body.simplified_summary_grade_failed ).toBe( false );
		expect( simple.body.post_grade_failed ).toBe( true );

		const complex = await rest( page, 'POST', `${ API }/simplified-summary/${ post.id }`, { summary: COMPLEX_TEXT } );
		expect( complex.body.simplified_summary_grade ).toBeGreaterThan( 9 );
		expect( complex.body.simplified_summary_grade_failed ).toBe( true );
	} );

	test( 'the meta box Readability panel asks for a summary on complex content', async ( { page } ) => {
		const nonce = await ajaxNonce( page );
		const readability = await metaBoxAjax( page, 'edac_readability_ajax', post.id, nonce );
		expect( readability.success ).toBe( true );
		expect( readability.html ).toContain( 'reading level higher than 9th grade' );
	} );

	test( 'short content is reported as too short to grade', async ( { page } ) => {
		const short = await createPost( page, { title: `Short ${ uid() }`, content: '<p>Hi.</p>' } );
		try {
			await seedScan( page, short.id, [] );
			const { body } = await rest( page, 'GET', `${ API }/sidebar-data/${ short.id }` );
			expect( body.data.readability.post_grade ).toBe( 0 );
			expect( body.data.summary.readability ).toBe( 'N/A' );

			const nonce = await ajaxNonce( page );
			const readability = await metaBoxAjax( page, 'edac_readability_ajax', short.id, nonce );
			expect( readability.html ).toContain( 'does not contain enough content to calculate its reading level' );
		} finally {
			await deletePost( page, short );
		}
	} );
} );

test.describe( 'settings page behaviour', () => {
	test( 'saving confirms with a notice that takes focus', async ( { page } ) => {
		const snapshot = await snapshotSettings( page );
		await restoreSettings( page, snapshot );

		const notice = page.locator( '#setting-error-settings_updated' );
		await expect( notice ).toContainText( 'Accessibility Checker settings saved.' );
		await expect( notice.locator( 'p' ) ).toBeFocused();
	} );

	test( 'the template-function snippet shows on load when "Insert manually" is saved', async ( { page } ) => {
		await withSettings( page, ( p ) => p.locator( 'input[name="edac_simplified_summary_position"][value="none"]' ).check(), async () => {
			await page.goto( SETTINGS_PAGE, { waitUntil: 'load' } );
			await expect( page.locator( '#ac-simplified-summary-option-code' ) ).toBeVisible();
			await expect( page.locator( '#ac-simplified-summary-option-code' ) ).toContainText( 'edac_get_simplified_summary();' );
		} );
	} );

	test( 'choosing "Insert manually" reveals the template-function snippet straight away', async ( { page } ) => {
		await page.goto( SETTINGS_PAGE, { waitUntil: 'load' } );
		const manual = page.locator( 'input[name="edac_simplified_summary_position"][value="none"]' );
		const after = page.locator( 'input[name="edac_simplified_summary_position"][value="after"]' );

		await after.check();
		await expect( page.locator( '#ac-simplified-summary-option-code' ) ).toBeHidden();

		// Probable bug. src/admin/index.js binds the radios with `.on( 'load', ... )`, and
		// inputs never fire `load`, so picking "Insert manually" does not reveal the snippet
		// that tells you what to put in your theme (nor does picking another option hide
		// it) until the page is saved and reloaded. It should be `change`.
		test.fail( true, 'Probable bug: the radios listen for load instead of change' );
		await manual.check();
		await expect( page.locator( '#ac-simplified-summary-option-code' ) ).toBeVisible( { timeout: 5_000 } );
	} );

	test( 'the Pro-only scan settings are shown but cannot be changed', async ( { page } ) => {
		await page.goto( SETTINGS_PAGE, { waitUntil: 'load' } );
		await expect( page.locator( '#edacp_full_site_scan_speed' ) ).toBeDisabled();
		await expect( page.locator( '#edacp_enable_archive_scanning' ) ).toBeDisabled();
		await expect( page.locator( '#edacp_scan_all_taxonomies' ) ).toBeDisabled();
		await expect( page.locator( '#edacp_simplified_summary_heading' ) ).toBeDisabled();
	} );

	test( 'post types other than posts and pages are offered but locked', async ( { page } ) => {
		// A clean install has no public custom post types, so register one for this test
		// (see e2e-helpers.php). Without it the loop below would check nothing.
		expect( ( await rest( page, 'POST', '/edac-e2e/v1/fixture-post-type', { registered: true } ) ).status ).toBe( 200 );
		try {
			await page.goto( SETTINGS_PAGE, { waitUntil: 'load' } );
			await expect( page.locator( '#edac_post_types_post' ) ).toBeEnabled();
			await expect( page.locator( '#edac_post_types_page' ) ).toBeEnabled();
			await expect( page.locator( '#edac_post_types_edac_e2e_book' ) ).toBeDisabled();

			const others = page.locator( 'input[name="edac_post_types[]"]:not([value="post"]):not([value="page"])' );
			const count = await others.count();
			expect( count ).toBeGreaterThan( 0 );
			for ( let i = 0; i < count; i++ ) {
				await expect( others.nth( i ) ).toBeDisabled();
			}
		} finally {
			await rest( page, 'POST', '/edac-e2e/v1/fixture-post-type', { registered: false } );
		}
	} );

	test( 'the General tab is current by default and for an unknown tab', async ( { page } ) => {
		const nav = page.getByRole( 'navigation', { name: 'Accessibility Checker Settings' } );

		await page.goto( SETTINGS_PAGE, { waitUntil: 'domcontentloaded' } );
		await expect( nav.locator( '[aria-current="true"]' ) ).toHaveText( /General/ );

		await page.goto( `${ SETTINGS_PAGE }&tab=not-a-tab`, { waitUntil: 'domcontentloaded' } );
		await expect( nav.locator( '[aria-current="true"]' ) ).toHaveText( /General/ );
		await expect( page.locator( FORM ) ).toHaveCount( 1 );

		await page.goto( `${ SETTINGS_PAGE }&tab=fixes`, { waitUntil: 'domcontentloaded' } );
		await expect( nav.locator( '[aria-current="true"]' ) ).toHaveText( /Fixes/ );
	} );

	test( 'the highlighter can be moved to the bottom-left corner', async ( { page } ) => {
		// The panel is only rendered, never opened, so the page needs no stored results.
		const fixture = await createPost( page, { title: `Position ${ uid() }`, content: '<p>Position.</p>' } );
		try {
			await withSettings( page, ( p ) => p.locator( 'input[name="edac_frontend_highlighter_position"][value="left"]' ).check(), async () => {
				await page.goto( fixture.link, { waitUntil: 'load' } );
				await expect( page.locator( '#edac-highlight-panel' ) ).toHaveClass( /edac-highlight-panel--left/ );
				await expect( page.locator( '#edac-highlight-panel' ) ).not.toHaveClass( /edac-highlight-panel--right/ );
			} );
		} finally {
			await deletePost( page, fixture );
		}
	} );
} );
