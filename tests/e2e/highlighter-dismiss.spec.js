/**
 * Front-end highlighter — dismiss / reopen.
 *
 * These specs assert the stored result as well as the rendered one. A dismiss
 * that updates the panel but not the row (or the other way round) is exactly the
 * class of bug a UI-only assertion misses, so each mutating test reads the row
 * back through the test-only REST route using the page's own REST nonce — no
 * navigation, which would throw away the state under test.
 */
const { test, expect } = require( '@playwright/test' );
const {
	createPost,
	deletePost,
	seedIssues,
	standardViolations,
	standardMarkup,
	openHighlighter,
	openHighlighterPanel,
	ensureScannablePostTypes,
	restoreOptionSnapshot,
} = require( './e2e-fixtures' );
const { isProInstalled } = require( './e2e-admin' );

const PREFIX = 'edac-dismiss';

/**
 * Read the stored rows for a post from inside the front-end page.
 *
 * @param {Object} page   Playwright page.
 * @param {number} postId Post id.
 * @return {Promise<Array>} Rows.
 */
async function storedRows( page, postId ) {
	const nonce = await page.evaluate( () => window.edacFrontendHighlighterApp?.restNonce );
	expect( nonce ).toBeTruthy();

	const result = await page.evaluate(
		async ( args ) => {
			const res = await fetch( `/wp-json/edac-e2e/v1/issues?post_id=${ args.postId }`, {
				headers: { 'X-WP-Nonce': args.nonce },
				credentials: 'same-origin',
			} );
			return res.json();
		},
		{ postId, nonce }
	);

	return result.issues || [];
}

/**
 * Select the issue whose stored selector is `selector`.
 *
 * @param {Object} page     Playwright page.
 * @param {number} postId   Post id.
 * @param {string} selector Seeded selector.
 * @return {Promise<Object>} The stored row.
 */
async function selectIssueBySelector( page, postId, selector ) {
	const rows = await storedRows( page, postId );
	const row = rows.find( ( item ) => item.selector === selector );
	expect( row, `stored row for ${ selector }` ).toBeTruthy();

	const tooltip = page.locator( `.edac-highlight-btn[data-id="${ row.id }"]` );
	await tooltip.waitFor( { state: 'attached', timeout: 120_000 } );
	await tooltip.dispatchEvent( 'click' );
	await expect( page.locator( '.edac-highlight-panel-description-title-text' ) ).not.toBeEmpty();
	return row;
}

test.describe( 'highlighter dismiss', () => {
	let snapshot;

	test.beforeAll( async ( { browser } ) => {
		const page = await browser.newPage();
		snapshot = await ensureScannablePostTypes( page );
		await page.close();
	} );

	test.afterAll( async ( { browser } ) => {
		const page = await browser.newPage();
		await restoreOptionSnapshot( page, snapshot );
		await page.close();
	} );

	/**
	 * Create a seeded fixture for one test and delete it afterwards.
	 *
	 * Dismissing changes stored rows, so a shared fixture would make these tests
	 * order-dependent. One post per mutating test is the cheap way out.
	 *
	 * @param {Object} page Playwright page.
	 * @return {Promise<Object>} Fixture.
	 */
	async function fixtureFor( page ) {
		const fixture = await createPost( page, {
			title: `Dismiss fixture ${ Date.now() }-${ Math.random().toString( 36 ).slice( 2, 8 ) }`,
			content: standardMarkup( { prefix: PREFIX } ),
		} );
		const seeded = await seedIssues( page, fixture.id, standardViolations( { prefix: PREFIX } ) );
		expect( seeded.body?.success ).toBe( true );
		return fixture;
	}

	async function openFixture( page, fixture ) {
		await openHighlighter( page, fixture.link );
		await openHighlighterPanel( page );
	}

	test( 'the dismiss control is a collapsed disclosure', async ( { page } ) => {
		const fixture = await fixtureFor( page );
		try {
			await openFixture( page, fixture );
			await selectIssueBySelector( page, fixture.id, `#${ PREFIX }-button` );

			const toggle = page.locator( '.edac-highlight-panel-description-dismiss-toggle' );
			await expect( toggle ).toHaveAttribute( 'aria-expanded', 'false' );
			await expect( toggle ).toHaveAttribute( 'aria-controls', 'edac-highlight-dismiss-form' );
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'expanding the dismiss control reveals the form', async ( { page } ) => {
		const fixture = await fixtureFor( page );
		try {
			await openFixture( page, fixture );
			await selectIssueBySelector( page, fixture.id, `#${ PREFIX }-button` );

			await page.locator( '.edac-highlight-panel-description-dismiss-toggle' ).click();
			await expect( page.locator( '#edac-highlight-dismiss-form' ) ).toBeVisible();
			await expect( page.locator( '.edac-highlight-panel-description-dismiss-toggle' ) ).toHaveAttribute(
				'aria-expanded',
				'true'
			);
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'the three canonical reasons are listed with their labels', async ( { page } ) => {
		const fixture = await fixtureFor( page );
		try {
			await openFixture( page, fixture );
			await selectIssueBySelector( page, fixture.id, `#${ PREFIX }-button` );
			await page.locator( '.edac-highlight-panel-description-dismiss-toggle' ).click();

			// Values are what the request sends; labels are what the user reads.
			const radios = page.locator( 'input[name="edac-highlight-dismiss-reason"]' );
			await expect( radios ).toHaveCount( 3 );
			await expect( radios.nth( 0 ) ).toHaveValue( 'accessible' );
			await expect( radios.nth( 1 ) ).toHaveValue( 'false_positive' );
			await expect( radios.nth( 2 ) ).toHaveValue( 'remediated' );
			await expect( page.locator( 'label[for="edac-highlight-dismiss-reason-0"]' ) ).toHaveText(
				'Confirmed accessible'
			);
			await expect( page.locator( 'label[for="edac-highlight-dismiss-reason-1"]' ) ).toHaveText(
				'False positive'
			);
			await expect( page.locator( 'label[for="edac-highlight-dismiss-reason-2"]' ) ).toHaveText(
				'Remediated'
			);
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'the first reason is selected by default', async ( { page } ) => {
		const fixture = await fixtureFor( page );
		try {
			await openFixture( page, fixture );
			await selectIssueBySelector( page, fixture.id, `#${ PREFIX }-button` );
			await page.locator( '.edac-highlight-panel-description-dismiss-toggle' ).click();

			await expect( page.locator( 'input[name="edac-highlight-dismiss-reason"]:checked' ) ).toHaveValue(
				'accessible'
			);
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'each reason explains itself and points at that description', async ( { page } ) => {
		const fixture = await fixtureFor( page );
		try {
			await openFixture( page, fixture );
			await selectIssueBySelector( page, fixture.id, `#${ PREFIX }-button` );
			await page.locator( '.edac-highlight-panel-description-dismiss-toggle' ).click();

			const radio = page.locator( '#edac-highlight-dismiss-reason-1' );
			const describedBy = await radio.getAttribute( 'aria-describedby' );
			expect( describedBy ).toBeTruthy();
			await expect( page.locator( `#${ describedBy }` ) ).toContainText( 'does not apply to this content' );
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'the comment field is labelled and has help text', async ( { page } ) => {
		const fixture = await fixtureFor( page );
		try {
			await openFixture( page, fixture );
			await selectIssueBySelector( page, fixture.id, `#${ PREFIX }-button` );
			await page.locator( '.edac-highlight-panel-description-dismiss-toggle' ).click();

			const comment = page.locator( '#edac-highlight-dismiss-comment' );
			await expect( comment ).toHaveAttribute( 'aria-describedby', 'edac-highlight-dismiss-comment-help' );
			await expect( page.locator( '#edac-highlight-dismiss-comment-help' ) ).toContainText(
				'Add a note explaining why'
			);
			await expect( page.locator( 'label[for="edac-highlight-dismiss-comment"]' ) ).toHaveText(
				'Comment (optional)'
			);
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'there is a single Dismiss Issue submit button', async ( { page } ) => {
		const fixture = await fixtureFor( page );
		try {
			await openFixture( page, fixture );
			await selectIssueBySelector( page, fixture.id, `#${ PREFIX }-button` );
			await page.locator( '.edac-highlight-panel-description-dismiss-toggle' ).click();

			await expect( page.locator( '.edac-highlight-dismiss-submit[data-scope="single"]' ) ).toHaveCount( 1 );
			await expect( page.locator( '.edac-highlight-dismiss-submit[data-scope="single"]' ) ).toHaveText(
				'Dismiss Issue'
			);
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'no global dismiss is offered on a free install', async ( { page } ) => {
		// The global button renders only when `edac_is_pro()` and the capability are both
		// true (class-enqueue-frontend.php:246), so on a Pro bed its absence is not the
		// contract under test.
		test.skip( await isProInstalled( page ), 'Global dismissal is Pro-only.' );

		const fixture = await fixtureFor( page );
		try {
			await openFixture( page, fixture );
			await selectIssueBySelector( page, fixture.id, `#${ PREFIX }-button` );
			await page.locator( '.edac-highlight-panel-description-dismiss-toggle' ).click();

			await expect( page.locator( '.edac-highlight-dismiss-submit--global' ) ).toHaveCount( 0 );
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'dismissing marks the stored row as ignored with the chosen reason', async ( { page } ) => {
		const fixture = await fixtureFor( page );
		try {
			await openFixture( page, fixture );
			await selectIssueBySelector( page, fixture.id, `#${ PREFIX }-button` );
			await page.locator( '.edac-highlight-panel-description-dismiss-toggle' ).click();
			await page.locator( '#edac-highlight-dismiss-reason-1' ).check();
			await page.locator( '.edac-highlight-dismiss-submit[data-scope="single"]' ).click();

			await expect( page.locator( '.edac-highlight-dismiss-reopen' ) ).toBeVisible( { timeout: 120_000 } );

			const rows = await storedRows( page, fixture.id );
			const row = rows.find( ( item ) => item.selector === `#${ PREFIX }-button` );
			expect( String( row.ignre ) ).toBe( '1' );
			expect( row.ignre_reason ).toBe( 'false_positive' );
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'the dismissed state names the reason', async ( { page } ) => {
		const fixture = await fixtureFor( page );
		try {
			await openFixture( page, fixture );
			await selectIssueBySelector( page, fixture.id, `#${ PREFIX }-button` );
			await page.locator( '.edac-highlight-panel-description-dismiss-toggle' ).click();
			await page.locator( '#edac-highlight-dismiss-reason-1' ).check();
			await page.locator( '.edac-highlight-dismiss-submit[data-scope="single"]' ).click();

			await expect( page.locator( '.edac-highlight-dismissed-heading' ) ).toHaveText(
				'Issue Dismissed — False positive',
				{ timeout: 120_000 }
			);
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'the dismissed state records who dismissed it and when', async ( { page } ) => {
		const fixture = await fixtureFor( page );
		try {
			await openFixture( page, fixture );
			await selectIssueBySelector( page, fixture.id, `#${ PREFIX }-button` );
			await page.locator( '.edac-highlight-panel-description-dismiss-toggle' ).click();
			await page.locator( '.edac-highlight-dismiss-submit[data-scope="single"]' ).click();

			await expect( page.locator( '.edac-highlight-dismissed-meta' ) ).toContainText( 'By:', {
				timeout: 120_000,
			} );
			await expect( page.locator( '.edac-highlight-dismissed-meta' ) ).toContainText( 'On:' );
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'a dismissal comment is shown in the dismissed state', async ( { page } ) => {
		const fixture = await fixtureFor( page );
		try {
			await openFixture( page, fixture );
			await selectIssueBySelector( page, fixture.id, `#${ PREFIX }-button` );
			await page.locator( '.edac-highlight-panel-description-dismiss-toggle' ).click();
			await page.locator( '#edac-highlight-dismiss-comment' ).fill( 'Checked by hand in the browser.' );
			await page.locator( '.edac-highlight-dismiss-submit[data-scope="single"]' ).click();

			await expect( page.locator( '.edac-highlight-dismissed-comment-body' ) ).toHaveText(
				'Checked by hand in the browser.',
				{ timeout: 120_000 }
			);
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'a comment containing markup is displayed as text', async ( { page } ) => {
		const fixture = await fixtureFor( page );
		try {
			await openFixture( page, fixture );
			await selectIssueBySelector( page, fixture.id, `#${ PREFIX }-button` );
			await page.locator( '.edac-highlight-panel-description-dismiss-toggle' ).click();
			await page.locator( '#edac-highlight-dismiss-comment' ).fill( 'Looks <strong>fine</strong>' );
			await page.locator( '.edac-highlight-dismiss-submit[data-scope="single"]' ).click();

			const body = page.locator( '.edac-highlight-dismissed-comment-body' );
			await expect( body ).toBeVisible( { timeout: 120_000 } );
			await expect( body ).toContainText( '<strong>fine</strong>' );
			await expect( body.locator( 'strong' ) ).toHaveCount( 0 );
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'the reopen control replaces the dismiss form', async ( { page } ) => {
		const fixture = await fixtureFor( page );
		try {
			await openFixture( page, fixture );
			await selectIssueBySelector( page, fixture.id, `#${ PREFIX }-button` );
			await page.locator( '.edac-highlight-panel-description-dismiss-toggle' ).click();
			await page.locator( '.edac-highlight-dismiss-submit[data-scope="single"]' ).click();

			await expect( page.locator( '.edac-highlight-dismiss-reopen' ) ).toBeVisible( { timeout: 120_000 } );
			await expect( page.locator( '#edac-highlight-dismiss-form' ) ).toHaveCount( 0 );
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'dismissing changes the tooltip to the ignored style', async ( { page } ) => {
		const fixture = await fixtureFor( page );
		try {
			await openFixture( page, fixture );
			const row = await selectIssueBySelector( page, fixture.id, `#${ PREFIX }-button` );
			await page.locator( '.edac-highlight-panel-description-dismiss-toggle' ).click();
			await page.locator( '.edac-highlight-dismiss-submit[data-scope="single"]' ).click();

			await expect( page.locator( `.edac-highlight-btn[data-id="${ row.id }"]` ) ).toHaveClass(
				/edac-highlight-btn-ignored/,
				{ timeout: 120_000 }
			);
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'the summary counts the dismissed issue while it stays selected', async ( { page } ) => {
		const fixture = await fixtureFor( page );
		try {
			await openFixture( page, fixture );
			await selectIssueBySelector( page, fixture.id, `#${ PREFIX }-button` );
			await page.locator( '.edac-highlight-panel-description-dismiss-toggle' ).click();
			await page.locator( '.edac-highlight-dismiss-submit[data-scope="single"]' ).click();

			await expect( page.locator( '.edac-highlight-summary-breakdown' ) ).toContainText( '1 Dismissed', {
				timeout: 120_000,
			} );
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'the count drops by one for the dismissed issue', async ( { page } ) => {
		const fixture = await fixtureFor( page );
		try {
			await openFixture( page, fixture );
			await expect( page.locator( '.edac-highlight-panel-controls-summary' ) ).toContainText( '3 issues found' );
			await selectIssueBySelector( page, fixture.id, `#${ PREFIX }-button` );
			await page.locator( '.edac-highlight-panel-description-dismiss-toggle' ).click();
			await page.locator( '.edac-highlight-dismiss-submit[data-scope="single"]' ).click();

			await expect( page.locator( '.edac-highlight-summary-total' ) ).toContainText( '2 issues found', {
				timeout: 120_000,
			} );
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'reopening restores the issue and clears the stored ignore flag', async ( { page } ) => {
		const fixture = await fixtureFor( page );
		try {
			await openFixture( page, fixture );
			await selectIssueBySelector( page, fixture.id, `#${ PREFIX }-button` );
			await page.locator( '.edac-highlight-panel-description-dismiss-toggle' ).click();
			await page.locator( '.edac-highlight-dismiss-submit[data-scope="single"]' ).click();
			await page.locator( '.edac-highlight-dismiss-reopen' ).click();

			// `toBeHidden()` also passes when the element is absent, and the form is absent
			// in the dismissed markup — assert the swap instead.
			await expect( page.locator( '.edac-highlight-dismiss-reopen' ) ).toHaveCount( 0, { timeout: 120_000 } );
			await expect( page.locator( '.edac-highlight-panel-description-dismiss-toggle' ) ).toBeVisible();
			const rows = await storedRows( page, fixture.id );
			const row = rows.find( ( item ) => item.selector === `#${ PREFIX }-button` );
			expect( String( row.ignre ) ).toBe( '0' );
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'the reason and comment are kept for a re-dismiss', async ( { page } ) => {
		const fixture = await fixtureFor( page );
		try {
			await openFixture( page, fixture );
			await selectIssueBySelector( page, fixture.id, `#${ PREFIX }-button` );
			await page.locator( '.edac-highlight-panel-description-dismiss-toggle' ).click();
			await page.locator( '#edac-highlight-dismiss-reason-2' ).check();
			await page.locator( '#edac-highlight-dismiss-comment' ).fill( 'Fixed in the template.' );
			await page.locator( '.edac-highlight-dismiss-submit[data-scope="single"]' ).click();
			await page.locator( '.edac-highlight-dismiss-reopen' ).click();

			await page.locator( '.edac-highlight-panel-description-dismiss-toggle' ).click();
			await expect( page.locator( 'input[name="edac-highlight-dismiss-reason"]:checked' ) ).toHaveValue(
				'remediated',
				{ timeout: 120_000 }
			);
			await expect( page.locator( '#edac-highlight-dismiss-comment' ) ).toHaveValue( 'Fixed in the template.' );
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'a failed request reports the error in the form', async ( { page } ) => {
		const fixture = await fixtureFor( page );
		try {
			await page.route( '**/dismiss-issue/**', ( route ) =>
				route.fulfill( {
					status: 500,
					contentType: 'application/json',
					body: JSON.stringify( { success: false, message: 'Server said no.' } ),
				} )
			);

			await openFixture( page, fixture );
			await selectIssueBySelector( page, fixture.id, `#${ PREFIX }-button` );
			await page.locator( '.edac-highlight-panel-description-dismiss-toggle' ).click();
			await page.locator( '.edac-highlight-dismiss-submit[data-scope="single"]' ).click();

			await expect( page.locator( '.edac-highlight-dismiss-error' ) ).toHaveText( 'Server said no.', {
				timeout: 120_000,
			} );
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'a failed request re-enables the form controls', async ( { page } ) => {
		const fixture = await fixtureFor( page );
		try {
			await page.route( '**/dismiss-issue/**', ( route ) =>
				route.fulfill( {
					status: 500,
					contentType: 'application/json',
					body: JSON.stringify( { success: false, message: 'Server said no.' } ),
				} )
			);

			await openFixture( page, fixture );
			await selectIssueBySelector( page, fixture.id, `#${ PREFIX }-button` );
			await page.locator( '.edac-highlight-panel-description-dismiss-toggle' ).click();
			const submit = page.locator( '.edac-highlight-dismiss-submit[data-scope="single"]' );
			await submit.click();

			await expect( page.locator( '.edac-highlight-dismiss-error' ) ).toHaveText( 'Server said no.', {
				timeout: 120_000,
			} );
			await expect( submit ).toBeEnabled();
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'dismissing is announced through the live region', async ( { page } ) => {
		const fixture = await fixtureFor( page );
		try {
			await openFixture( page, fixture );
			await selectIssueBySelector( page, fixture.id, `#${ PREFIX }-button` );
			await page.locator( '.edac-highlight-panel-description-dismiss-toggle' ).click();

			await page.evaluate( () => {
				window.__edacAnnouncements = [];
				const announcer = document.getElementById( 'edac-highlight-announcer' );
				new MutationObserver( () => {
					const text = announcer.textContent.trim();
					if ( text ) {
						window.__edacAnnouncements.push( text );
					}
				} ).observe( announcer, { childList: true, characterData: true, subtree: true } );
			} );

			await page.locator( '.edac-highlight-dismiss-submit[data-scope="single"]' ).click();
			await expect( page.locator( '.edac-highlight-dismiss-reopen' ) ).toBeVisible( { timeout: 120_000 } );

			const announcements = await page.evaluate( () => window.__edacAnnouncements );
			expect( announcements ).toContain( 'Dismissing...' );
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'focus moves to the reopen control after dismissing', async ( { page } ) => {
		const fixture = await fixtureFor( page );
		try {
			await openFixture( page, fixture );
			await selectIssueBySelector( page, fixture.id, `#${ PREFIX }-button` );
			await page.locator( '.edac-highlight-panel-description-dismiss-toggle' ).click();
			await page.locator( '.edac-highlight-dismiss-submit[data-scope="single"]' ).click();

			await expect( page.locator( '.edac-highlight-dismiss-reopen' ) ).toBeFocused( { timeout: 120_000 } );
		} finally {
			await deletePost( page, fixture.id );
		}
	} );

	test( 'expanding the form moves focus to the first reason', async ( { page } ) => {
		const fixture = await fixtureFor( page );
		try {
			await openFixture( page, fixture );
			await selectIssueBySelector( page, fixture.id, `#${ PREFIX }-button` );
			await page.locator( '.edac-highlight-panel-description-dismiss-toggle' ).click();
			await expect( page.locator( 'input[name="edac-highlight-dismiss-reason"]' ).first() ).toBeFocused();
		} finally {
			await deletePost( page, fixture.id );
		}
	} );
} );
