/**
 * What each WordPress role can see and do, with the default capability map a fresh
 * install seeds (edac_default_capability_role_map()):
 *
 * | Role        | Dismiss own issues | Front-end highlighter |
 * |-------------|--------------------|-----------------------|
 * | Editor      | yes (edits any)    | yes                   |
 * | Author      | yes (own posts)    | yes                   |
 * | Contributor | yes (own drafts)   | no                    |
 * | Subscriber  | no                 | no                    |
 *
 * Every user is a throwaway created here and logged in through the real login form,
 * and all fixtures are seeded (see scenario-helpers.js), so nothing here waits on a scan.
 *
 * The Permissions tab tests change the site's role map, and put back exactly what they
 * found in `finally`.
 */
const { test, expect } = require( '@playwright/test' );
const {
	API,
	uid,
	rest,
	createPost,
	deletePost,
	seededFixture,
	seedScan,
	rowFor,
	dismissIssue,
	ajaxNonce,
	metaBoxAjax,
	createUser,
	deleteUser,
	loggedOutContext,
	loginAs,
} = require( './scenario-helpers' );

const SETTINGS_PAGE = '/wp-admin/admin.php?page=accessibility_checker_settings';
const WELCOME_PAGE = '/wp-admin/admin.php?page=accessibility_checker';
const PERMISSIONS_PAGE = `${ SETTINGS_PAGE }&tab=permissions`;
const HIGHLIGHTER_CAP = 'edac_view_frontend_highlighter';

test.describe( 'roles', () => {
	const users = {};
	const sessions = {};
	let adminPage;
	let authorPost;
	let contributorDraft;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();

		for ( const role of [ 'editor', 'author', 'contributor', 'subscriber' ] ) {
			users[ role ] = await createUser( page, role );
		}

		// A published page by the administrator, one published post by the author, and
		// one draft by the contributor, each with the same seeded issues.
		const adminFixture = seededFixture( uid() );
		adminPage = await createPost( page, { title: `Admin page ${ uid() }`, content: adminFixture.content } );
		await seedScan( page, adminPage.id, adminFixture.violations );

		const authorFixture = seededFixture( uid() );
		authorPost = await createPost( page, {
			type: 'posts',
			title: `Author post ${ uid() }`,
			content: authorFixture.content,
			author: users.author.id,
		} );
		await seedScan( page, authorPost.id, authorFixture.violations );

		const draftFixture = seededFixture( uid() );
		contributorDraft = await createPost( page, {
			type: 'posts',
			status: 'draft',
			title: `Contributor draft ${ uid() }`,
			content: draftFixture.content,
			author: users.contributor.id,
		} );
		await seedScan( page, contributorDraft.id, draftFixture.violations );

		await page.close();

		for ( const role of Object.keys( users ) ) {
			sessions[ role ] = await loginAs( browser, users[ role ] );
		}
	} );

	test.afterAll( async ( { browser } ) => {
		for ( const session of Object.values( sessions ) ) {
			await session.context.close().catch( () => null );
		}
		const page = await browser.newPage();
		for ( const post of [ adminPage, authorPost, contributorDraft ] ) {
			await deletePost( page, post );
		}
		for ( const user of Object.values( users ) ) {
			await deleteUser( page, user );
		}
		await page.close();
	} );

	test.describe( 'admin menu and pages', () => {
		test( 'an editor gets the plugin menu but not its Settings page', async () => {
			const { page } = sessions.editor;
			await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );

			await expect( page.locator( '#toplevel_page_accessibility_checker' ) ).toHaveCount( 1 );
			await expect( page.locator( '#adminmenu a[href="admin.php?page=accessibility_checker_settings"]' ) ).toHaveCount( 0 );

			const response = await page.goto( SETTINGS_PAGE, { waitUntil: 'domcontentloaded' } );
			expect( response.status() ).toBe( 403 );
		} );

		test( 'a contributor can open the welcome page', async () => {
			const { page } = sessions.contributor;
			const response = await page.goto( WELCOME_PAGE, { waitUntil: 'domcontentloaded' } );
			expect( response.status() ).toBe( 200 );
			await expect( page.locator( 'h1.edac-welcome-title' ) ).toBeVisible();
		} );

		test( 'a subscriber gets no plugin menu and no plugin pages', async () => {
			const { page } = sessions.subscriber;
			await page.goto( '/wp-admin/profile.php', { waitUntil: 'domcontentloaded' } );
			await expect( page.locator( '#toplevel_page_accessibility_checker' ) ).toHaveCount( 0 );

			// The menu is never registered for them, so WordPress answers with its own
			// "not allowed" / "cannot load" error page rather than rendering the plugin's.
			for ( const url of [ WELCOME_PAGE, SETTINGS_PAGE ] ) {
				const response = await page.goto( url, { waitUntil: 'domcontentloaded' } );
				expect( response.status(), url ).toBeGreaterThanOrEqual( 400 );
				await expect( page.locator( '.edac-settings, h1.edac-welcome-title' ) ).toHaveCount( 0 );
			}
		} );

		test( 'the admin-bar menu is for administrators only', async ( { page } ) => {
			await page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
			await expect( page.locator( '#wp-admin-bar-accessibility-checker' ) ).toHaveCount( 1 );

			await sessions.editor.page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
			await expect( sessions.editor.page.locator( '#wp-admin-bar-accessibility-checker' ) ).toHaveCount( 0 );
		} );

		test( 'the dashboard widget is shown to roles that can edit posts, not to subscribers', async () => {
			await sessions.contributor.page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
			await expect( sessions.contributor.page.locator( '#edac_dashboard_scan_summary' ) ).toHaveCount( 1 );

			await sessions.subscriber.page.goto( '/wp-admin/index.php', { waitUntil: 'domcontentloaded' } );
			await expect( sessions.subscriber.page.locator( '#edac_dashboard_scan_summary' ) ).toHaveCount( 0 );
		} );
	} );

	test.describe( 'front-end highlighter visibility', () => {
		/**
		 * Load a page and return the highlighter's settings global, or null when the
		 * highlighter was not enqueued for this user.
		 *
		 * The global is printed inline by wp_localize_script, so it is there as soon as
		 * the page is; the panel itself is added later by the app. Its flags come through
		 * wp_localize_script too, which turns booleans into "1" and "", so compare them as
		 * booleans.
		 *
		 * @param {Object} page Playwright page.
		 * @param {string} url  URL.
		 * @return {Promise<Object|null>} Settings.
		 */
		async function highlighterSettings( page, url ) {
			await page.goto( url, { waitUntil: 'load' } );
			return page.evaluate( () => window.edacFrontendHighlighterApp ?? null );
		}

		/**
		 * Assert the highlighter was loaded: its settings are printed and its panel mounts.
		 *
		 * @param {Object} page Playwright page.
		 * @param {string} url  URL.
		 * @return {Promise<Object>} Settings.
		 */
		async function expectHighlighter( page, url ) {
			const settings = await highlighterSettings( page, url );
			expect( settings ).not.toBeNull();
			await expect( page.locator( '#edac-highlight-panel' ) ).toHaveCount( 1 );
			return settings;
		}

		/**
		 * Assert the highlighter was not loaded. The missing settings global is the proof:
		 * the panel count on its own would also be 0 for a panel that has not mounted yet.
		 *
		 * @param {Object} page Playwright page.
		 * @param {string} url  URL.
		 */
		async function expectNoHighlighter( page, url ) {
			expect( await highlighterSettings( page, url ) ).toBeNull();
			await expect( page.locator( '#edac-highlight-panel' ) ).toHaveCount( 0 );
		}

		test( 'an editor gets the highlighter on someone else\'s page and may dismiss there', async () => {
			const settings = await expectHighlighter( sessions.editor.page, adminPage.link );
			expect( Boolean( settings.canDismiss ) ).toBe( true );
			expect( Boolean( settings.userCanFix ) ).toBe( false );
		} );

		test( 'an author gets the highlighter on their own post and may dismiss there', async () => {
			const settings = await expectHighlighter( sessions.author.page, authorPost.link );
			expect( Boolean( settings.canDismiss ) ).toBe( true );
		} );

		test( 'an author gets the highlighter on someone else\'s page but may not dismiss there', async () => {
			const settings = await expectHighlighter( sessions.author.page, adminPage.link );
			expect( Boolean( settings.canDismiss ) ).toBe( false );
		} );

		test( 'a contributor does not get the highlighter by default', async () => {
			await expectNoHighlighter( sessions.contributor.page, adminPage.link );
		} );

		test( 'a subscriber does not get the highlighter', async () => {
			await expectNoHighlighter( sessions.subscriber.page, adminPage.link );
		} );

		test( 'a logged-out visitor does not get the highlighter', async ( { browser } ) => {
			const context = await loggedOutContext( browser );
			try {
				await expectNoHighlighter( await context.newPage(), adminPage.link );
			} finally {
				await context.close();
			}
		} );
	} );

	test.describe( 'dismissing by role', () => {
		test( 'an author can dismiss an issue on their own post', async ( { page } ) => {
			const row = await rowFor( page, authorPost.id, 'empty_button' );
			try {
				const res = await dismissIssue( sessions.author.page, row.id, { action: 'dismiss', reason: 'accessible' } );
				expect( res.status ).toBe( 200 );
				expect( res.body.ignre_user_name ).toBe( users.author.username );
			} finally {
				await dismissIssue( page, row.id, { action: 'undismiss' } );
			}
		} );

		test( 'an author cannot dismiss an issue on someone else\'s page', async ( { page } ) => {
			const row = await rowFor( page, adminPage.id, 'empty_button' );
			const res = await dismissIssue( sessions.author.page, row.id, { action: 'dismiss' } );
			expect( res.status ).toBe( 403 );
			expect( String( ( await rowFor( page, adminPage.id, 'empty_button' ) ).ignre ) ).toBe( '0' );
		} );

		test( 'an editor can dismiss an issue on someone else\'s page', async ( { page } ) => {
			const row = await rowFor( page, adminPage.id, 'empty_link' );
			try {
				const res = await dismissIssue( sessions.editor.page, row.id, { action: 'dismiss', reason: 'false_positive' } );
				expect( res.status ).toBe( 200 );
			} finally {
				await dismissIssue( page, row.id, { action: 'undismiss' } );
			}
		} );

		test( 'a contributor can dismiss an issue on their own draft', async ( { page } ) => {
			const row = await rowFor( page, contributorDraft.id, 'empty_link' );
			try {
				const res = await dismissIssue( sessions.contributor.page, row.id, { action: 'dismiss', reason: 'remediated' } );
				expect( res.status ).toBe( 200 );
			} finally {
				await dismissIssue( page, row.id, { action: 'undismiss' } );
			}
		} );

		test( 'a contributor cannot dismiss an issue on a published page', async ( { page } ) => {
			const row = await rowFor( page, adminPage.id, 'incorrect_heading_order' );
			const res = await dismissIssue( sessions.contributor.page, row.id, { action: 'dismiss' } );
			expect( res.status ).toBe( 403 );
		} );

		test( 'a subscriber cannot dismiss anything', async ( { page } ) => {
			const row = await rowFor( page, adminPage.id, 'empty_button' );
			const res = await dismissIssue( sessions.subscriber.page, row.id, { action: 'dismiss' } );
			expect( res.status ).toBe( 403 );
		} );
	} );

	test.describe( 'reading scan data by role', () => {
		test( 'an author can read the sidebar data for their own post, not for someone else\'s page', async () => {
			const own = await rest( sessions.author.page, 'GET', `${ API }/sidebar-data/${ authorPost.id }` );
			expect( own.status ).toBe( 200 );
			expect( own.body.data.summary.errors ).toBe( 3 );

			const other = await rest( sessions.author.page, 'GET', `${ API }/sidebar-data/${ adminPage.id }` );
			expect( other.status ).toBe( 403 );
		} );

		test( 'a subscriber can read neither the sidebar data nor the site summary', async () => {
			const sidebar = await rest( sessions.subscriber.page, 'GET', `${ API }/sidebar-data/${ adminPage.id }` );
			expect( sidebar.status ).toBe( 403 );

			const summary = await rest( sessions.subscriber.page, 'GET', `${ API }/site-summary` );
			expect( summary.status ).toBe( 403 );
		} );

		test( 'a contributor can read the site summary', async () => {
			const summary = await rest( sessions.contributor.page, 'GET', `${ API }/site-summary` );
			expect( summary.status ).toBe( 200 );
			expect( summary.body.success ).toBe( true );
		} );

		test( 'the meta box panels refuse a contributor on a page they cannot edit', async () => {
			const { page } = sessions.contributor;
			const nonce = await ajaxNonce( page );

			for ( const action of [ 'edac_summary_ajax', 'edac_details_ajax', 'edac_readability_ajax' ] ) {
				const result = await metaBoxAjax( page, action, adminPage.id, nonce );
				expect( result.success, action ).toBe( false );
			}

			const own = await metaBoxAjax( page, 'edac_details_ajax', contributorDraft.id, nonce );
			expect( own.success ).toBe( true );
			expect( own.html ).toContain( 'Empty Button' );
		} );

		test( 'the meta box panels refuse a request without the nonce', async () => {
			const { page } = sessions.editor;
			const result = await metaBoxAjax( page, 'edac_summary_ajax', adminPage.id, 'not-a-nonce' );
			expect( result.success ).toBe( false );
		} );

		test( 'only administrators can change fixes', async () => {
			const read = await rest( sessions.editor.page, 'GET', `${ API }/fixes` );
			expect( read.status ).toBe( 403 );

			const write = await rest( sessions.editor.page, 'POST', `${ API }/fixes/update`, { skip_link: { edac_fix_add_skip_link: 1 } } );
			expect( write.status ).toBe( 403 );
		} );
	} );

	test.describe( 'the Permissions tab', () => {
		/**
		 * Open the Permissions tab and pick a role.
		 *
		 * @param {Object} page Playwright page.
		 * @param {string} role Role slug.
		 */
		async function openRole( page, role ) {
			await page.goto( PERMISSIONS_PAGE, { waitUntil: 'load' } );
			await page.locator( '#edac-perm-role' ).selectOption( role );
		}

		/**
		 * Set one capability for one role through the Permissions tab and save.
		 *
		 * @param {Object}  page    Playwright page.
		 * @param {string}  role    Role slug.
		 * @param {string}  cap     Capability slug.
		 * @param {boolean} granted Whether to grant it.
		 */
		async function setCapability( page, role, cap, granted ) {
			await openRole( page, role );
			await page.locator( `#edac-perm-${ role }-${ cap }` ).setChecked( granted );
			await Promise.all( [
				page.waitForURL( /updated=/ ),
				page.getByRole( 'button', { name: 'Save Permissions' } ).click(),
			] );
		}

		/**
		 * Whether a role currently holds a capability, as the Permissions tab shows it.
		 *
		 * @param {Object} page Playwright page.
		 * @param {string} role Role slug.
		 * @param {string} cap  Capability slug.
		 * @return {Promise<boolean>} Granted.
		 */
		async function hasCapability( page, role, cap ) {
			await openRole( page, role );
			return page.locator( `#edac-perm-${ role }-${ cap }` ).isChecked();
		}

		test( 'the capabilities a role cannot hold are shown but disabled', async ( { page } ) => {
			await openRole( page, 'subscriber' );

			// Dismissing needs edit_posts, which subscribers lack; the highlighter has no floor.
			await expect( page.locator( '#edac-perm-subscriber-edac_dismiss_own_issues' ) ).toBeDisabled();
			await expect( page.locator( '#edac-perm-subscriber-edac_dismiss_issues' ) ).toBeDisabled();
			await expect( page.locator( `#edac-perm-subscriber-${ HIGHLIGHTER_CAP }` ) ).toBeEnabled();
		} );

		// Install defaults (edac_default_capability_role_map()), so this expects a site whose
		// role map nobody has edited; the other tests here always put back what they found.
		test( 'the defaults are checked for each role', async ( { page } ) => {
			await openRole( page, 'author' );
			await expect( page.locator( '#edac-perm-author-edac_dismiss_own_issues' ) ).toBeChecked();
			await expect( page.locator( `#edac-perm-author-${ HIGHLIGHTER_CAP }` ) ).toBeChecked();
			await expect( page.locator( '#edac-perm-author-edac_dismiss_issues' ) ).not.toBeChecked();

			await page.locator( '#edac-perm-role' ).selectOption( 'contributor' );
			await expect( page.locator( `#edac-perm-contributor-${ HIGHLIGHTER_CAP }` ) ).not.toBeChecked();
		} );

		test( 'granting a contributor the highlighter shows it to them, and revoking hides it', async ( { page } ) => {
			const contributor = sessions.contributor.page;
			const original = await hasCapability( page, 'contributor', HIGHLIGHTER_CAP );
			try {
				await setCapability( page, 'contributor', HIGHLIGHTER_CAP, true );
				await expect( page.locator( '.notice-success' ) ).toContainText( 'Permissions saved.' );
				await contributor.goto( adminPage.link, { waitUntil: 'load' } );
				expect( await contributor.evaluate( () => window.edacFrontendHighlighterApp ?? null ) ).not.toBeNull();
				await expect( contributor.locator( '#edac-highlight-panel' ) ).toHaveCount( 1 );

				await setCapability( page, 'contributor', HIGHLIGHTER_CAP, false );
				await contributor.goto( adminPage.link, { waitUntil: 'load' } );
				// The missing settings global is the proof; a panel count of 0 alone would
				// also pass for a panel that had not mounted yet.
				expect( await contributor.evaluate( () => window.edacFrontendHighlighterApp ?? null ) ).toBeNull();
				await expect( contributor.locator( '#edac-highlight-panel' ) ).toHaveCount( 0 );
			} finally {
				await setCapability( page, 'contributor', HIGHLIGHTER_CAP, original );
			}
		} );

		test( 'a save from a stale copy of the tab is refused instead of overwriting', async ( { page, browser } ) => {
			const original = {
				highlighter: await hasCapability( page, 'contributor', HIGHLIGHTER_CAP ),
				dismissAny: await hasCapability( page, 'contributor', 'edac_dismiss_issues' ),
			};
			// The test needs both boxes to start unchecked, so that each save is a change.
			await setCapability( page, 'contributor', HIGHLIGHTER_CAP, false );
			await setCapability( page, 'contributor', 'edac_dismiss_issues', false );

			const second = await browser.newPage();
			try {
				// Both copies are opened on the same revision of the role map.
				await openRole( page, 'contributor' );
				await openRole( second, 'contributor' );

				await page.locator( `#edac-perm-contributor-${ HIGHLIGHTER_CAP }` ).check();
				await Promise.all( [ page.waitForURL( /updated=true/ ), page.getByRole( 'button', { name: 'Save Permissions' } ).click() ] );

				await second.locator( '#edac-perm-contributor-edac_dismiss_issues' ).check();
				await Promise.all( [ second.waitForURL( /updated=conflict/ ), second.getByRole( 'button', { name: 'Save Permissions' } ).click() ] );
				await expect( second.locator( '.notice-error' ) ).toContainText( 'changed by someone else' );

				// The first save stands and the stale one was not applied.
				await openRole( second, 'contributor' );
				await expect( second.locator( `#edac-perm-contributor-${ HIGHLIGHTER_CAP }` ) ).toBeChecked();
				await expect( second.locator( '#edac-perm-contributor-edac_dismiss_issues' ) ).not.toBeChecked();
			} finally {
				await second.close();
				await setCapability( page, 'contributor', HIGHLIGHTER_CAP, original.highlighter );
				await setCapability( page, 'contributor', 'edac_dismiss_issues', original.dismissAny );
			}
		} );
	} );
} );
