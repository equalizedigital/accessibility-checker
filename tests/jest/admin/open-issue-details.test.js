import { speak } from '@wordpress/a11y';
import { findIssue, initIssueDetailsButtons, MODAL_WAIT_MS } from '../../../src/admin/details/open-issue-details';

jest.mock( '@wordpress/a11y', () => ( { speak: jest.fn() } ), { virtual: true } );

const issue = { id: 41, object: '&lt;img src=&quot;a.png&quot;&gt;', ignre: '0' };
const rule = { slug: 'img_alt_missing', title: 'Image Missing Alternative Text', details: [ issue ] };
const details = { errors: [ rule ], warnings: [ { slug: 'link_blank', details: [ { id: 42 } ] } ], passed: [] };
const vars = { postID: '7', edacApiUrl: 'http://example.org/wp-json/accessibility-checker/v1', restNonce: 'nonce-1' };

const row = ( id = 41, slug = 'img_alt_missing', viewLink = 'http://example.org/page/' ) => `
	<div class="edac-details-rule-records-record-actions">
		<button type="button" class="edac-details-rule-records-record-actions-details" data-issue-id="${ id }" data-rule="${ slug }" data-view-link="${ viewLink }" hidden>Details</button>
	</div>`;

const panel = ( html ) => {
	const container = document.createElement( 'div' );
	container.innerHTML = html;
	document.body.appendChild( container );
	return container;
};

const flush = () => new Promise( ( resolve ) => setTimeout( resolve, 0 ) );

describe( 'findIssue', () => {
	test( 'finds an issue under its rule, by number or string ID', () => {
		expect( findIssue( details, 'img_alt_missing', 41 ) ).toEqual( { issue, rule } );
		expect( findIssue( details, 'link_blank', 42 ).issue.id ).toBe( 42 );
		// The route can give an ID as a string; the button's is a number.
		const stringIds = { errors: [ { slug: 'img_alt_missing', details: [ { id: '41' } ] } ] };
		expect( findIssue( stringIds, 'img_alt_missing', 41 ).issue.id ).toBe( '41' );
	} );

	test( 'finds nothing for an issue gone or under another rule', () => {
		expect( findIssue( details, 'img_alt_missing', 99 ) ).toBeNull();
		expect( findIssue( details, 'link_blank', 41 ) ).toBeNull();
		expect( findIssue( {}, 'img_alt_missing', 41 ) ).toBeNull();
	} );
} );

describe( 'initIssueDetailsButtons', () => {
	let open;

	beforeEach( () => {
		open = jest.fn();
		window.edacIssueModal = { open };
		window.fetch = jest.fn( () => Promise.resolve( {
			ok: true,
			json: () => Promise.resolve( { success: true, data: { details } } ),
		} ) );
		speak.mockClear();
	} );

	afterEach( () => {
		delete window.edacIssueModal;
		document.body.innerHTML = '';
	} );

	test( 'leaves the buttons hidden where the modal is not loaded', () => {
		delete window.edacIssueModal;
		const container = panel( row() );
		initIssueDetailsButtons( container, vars );
		expect( container.querySelector( 'button' ).hidden ).toBe( true );
	} );

	test( 'opens the modal with the issue, its rule, the post and its link', async () => {
		const container = panel( row() );
		initIssueDetailsButtons( container, vars );
		const button = container.querySelector( 'button' );
		expect( button.hidden ).toBe( false );

		button.click();
		await flush();

		expect( window.fetch ).toHaveBeenCalledWith(
			'http://example.org/wp-json/accessibility-checker/v1/sidebar-data/7',
			expect.objectContaining( { headers: { 'X-WP-Nonce': 'nonce-1' } } ),
		);
		expect( open ).toHaveBeenCalledWith( {
			issue,
			rule,
			focusSection: null,
			postId: 7,
			viewLink: 'http://example.org/page/',
			refreshContext: { issueId: '41', rulePanelId: '', focus: 'details' },
		} );
		expect( button.hasAttribute( 'aria-busy' ) ).toBe( false );
	} );

	test( 'a rule that is not viewable opens without a link', async () => {
		const container = panel( row( 41, 'img_alt_missing', '' ) );
		initIssueDetailsButtons( container, vars );
		container.querySelector( 'button' ).click();
		await flush();
		expect( open ).toHaveBeenCalledWith( expect.objectContaining( { viewLink: null } ) );
	} );

	test( 'says so when the issue is no longer reported', async () => {
		const container = panel( row( 99 ) );
		initIssueDetailsButtons( container, vars );
		container.querySelector( 'button' ).click();
		await flush();
		expect( open ).not.toHaveBeenCalled();
		expect( speak ).toHaveBeenCalledWith( expect.stringContaining( 'no longer reported' ), 'assertive' );
	} );

	test( 'says so when the issues cannot be loaded, and can be tried again', async () => {
		window.fetch = jest.fn( () => Promise.resolve( { ok: false, statusText: 'Forbidden', json: () => Promise.resolve( { message: 'Sorry' } ) } ) );
		const container = panel( row() );
		initIssueDetailsButtons( container, vars );
		const button = container.querySelector( 'button' );
		button.click();
		await flush();
		expect( open ).not.toHaveBeenCalled();
		expect( speak ).toHaveBeenCalledWith( expect.stringContaining( 'could not be loaded' ), 'assertive' );
		expect( button.hasAttribute( 'aria-busy' ) ).toBe( false );
	} );

	test( 'a second press while loading asks once', async () => {
		let answer;
		window.fetch = jest.fn( () => new Promise( ( resolve ) => {
			answer = resolve;
		} ) );
		const container = panel( row() );
		initIssueDetailsButtons( container, vars );
		const button = container.querySelector( 'button' );
		button.click();
		button.click();
		expect( window.fetch ).toHaveBeenCalledTimes( 1 );
		answer( { ok: true, json: () => Promise.resolve( { success: true, data: { details } } ) } );
		await flush();
		expect( open ).toHaveBeenCalledTimes( 1 );
	} );

	test( 'tells the modal where the issue sits, so the metabox can put focus back after a dismiss', async () => {
		const container = panel( `<div id="edac-details-rule-records-img_alt_missing" class="edac-details-rule-records">${ row() }</div>` );
		initIssueDetailsButtons( container, vars );
		container.querySelector( 'button' ).click();
		await flush();
		expect( open ).toHaveBeenCalledWith( expect.objectContaining( {
			refreshContext: { issueId: '41', rulePanelId: 'edac-details-rule-records-img_alt_missing', focus: 'details' },
		} ) );
	} );

	test( 'only the issue pressed last opens, whichever answer comes first', async () => {
		const answers = [];
		window.fetch = jest.fn( () => new Promise( ( resolve ) => {
			answers.push( () => resolve( { ok: true, json: () => Promise.resolve( { success: true, data: { details } } ) } ) );
		} ) );
		const container = panel( row( 41 ) + row( 42, 'link_blank' ) );
		initIssueDetailsButtons( container, vars );
		const [ first, second ] = container.querySelectorAll( 'button' );

		first.click();
		second.click();
		answers[ 1 ]();
		await flush();
		answers[ 0 ]();
		await flush();

		expect( open ).toHaveBeenCalledTimes( 1 );
		expect( open.mock.calls[ 0 ][ 0 ].issue.id ).toBe( 42 );
		expect( first.hasAttribute( 'aria-busy' ) ).toBe( false );
	} );

	test( 'an answer that comes after the modal was opened or closed elsewhere does not open it', async () => {
		let generation = 0;
		window.edacIssueModal.generation = () => generation;
		let answer;
		window.fetch = jest.fn( () => new Promise( ( resolve ) => {
			answer = resolve;
		} ) );
		const container = panel( row() );
		initIssueDetailsButtons( container, vars );
		const button = container.querySelector( 'button' );

		button.click();
		// The block editor sidebar opens another issue meanwhile.
		generation = 1;
		answer( { ok: true, json: () => Promise.resolve( { success: true, data: { details } } ) } );
		await flush();

		expect( open ).not.toHaveBeenCalled();
		expect( button.hasAttribute( 'aria-busy' ) ).toBe( false );

		// Pressed again with nothing else happening, it opens.
		window.fetch = jest.fn( () => Promise.resolve( { ok: true, json: () => Promise.resolve( { success: true, data: { details } } ) } ) );
		button.click();
		await flush();
		expect( open ).toHaveBeenCalledTimes( 1 );
	} );

	test( 'Dismiss and Fix open the modal at their sections, and focus comes back to the same button', async () => {
		const container = panel( `<div id="edac-details-rule-records-img_alt_missing" class="edac-details-rule-records">
			<div class="edac-details-rule-records-record-actions">
				<button type="button" class="edac-details-rule-records-record-actions-details" data-issue-id="41" data-rule="img_alt_missing" hidden>Details</button>
				<button type="button" class="edac-details-rule-records-record-actions-ignore active" data-section="dismiss" data-issue-id="41" data-rule="img_alt_missing" hidden>Dismissed</button>
				<button type="button" class="edac-details-rule-records-record-actions-fix" data-section="fix" data-issue-id="41" data-rule="img_alt_missing" hidden>Fix</button>
			</div>
		</div>` );
		initIssueDetailsButtons( container, vars );
		const buttons = container.querySelectorAll( 'button' );
		buttons.forEach( ( button ) => expect( button.hidden ).toBe( false ) );

		container.querySelector( '.edac-details-rule-records-record-actions-ignore' ).click();
		await flush();
		expect( open ).toHaveBeenLastCalledWith( expect.objectContaining( {
			issue,
			focusSection: 'dismiss',
			refreshContext: { issueId: '41', rulePanelId: 'edac-details-rule-records-img_alt_missing', focus: 'dismiss' },
		} ) );

		container.querySelector( '.edac-details-rule-records-record-actions-fix' ).click();
		await flush();
		expect( open ).toHaveBeenLastCalledWith( expect.objectContaining( {
			issue,
			focusSection: 'fix',
			refreshContext: { issueId: '41', rulePanelId: 'edac-details-rule-records-img_alt_missing', focus: 'fix' },
		} ) );
		expect( open ).toHaveBeenCalledTimes( 2 );
	} );

	test( 'leaves Dismiss and Fix hidden too where the modal is not loaded', () => {
		delete window.edacIssueModal;
		const container = panel( `<button class="edac-details-rule-records-record-actions-ignore" data-issue-id="41" hidden>Dismiss</button>
			<button class="edac-details-rule-records-record-actions-fix" data-issue-id="41" hidden>Fix</button>` );
		initIssueDetailsButtons( container, vars );
		container.querySelectorAll( 'button' ).forEach( ( button ) => expect( button.hidden ).toBe( true ) );
	} );

	test( 'shows the buttons when the modal\'s script runs after the list', async () => {
		delete window.edacIssueModal;
		const container = panel( row() );
		initIssueDetailsButtons( container, vars );
		const button = container.querySelector( 'button' );
		expect( button.hidden ).toBe( true );

		window.edacIssueModal = { open };
		window.dispatchEvent( new CustomEvent( 'edac-issue-modal-ready' ) );
		expect( button.hidden ).toBe( false );

		button.click();
		await flush();
		expect( open ).toHaveBeenCalledTimes( 1 );
	} );

	test( 'says so when the modal has not loaded after a while, and stops saying so once it has', () => {
		jest.useFakeTimers();
		delete window.edacIssueModal;
		const container = panel( row() );
		initIssueDetailsButtons( container, vars );
		// A second load of the same tab before the modal comes.
		initIssueDetailsButtons( container, vars );

		jest.advanceTimersByTime( MODAL_WAIT_MS );
		const notes = container.querySelectorAll( '.edac-details-modal-missing' );
		expect( notes ).toHaveLength( 1 );
		expect( notes[ 0 ].getAttribute( 'role' ) ).toBe( 'status' );
		expect( notes[ 0 ].textContent ).toContain( 'did not load' );

		window.edacIssueModal = { open };
		window.dispatchEvent( new CustomEvent( 'edac-issue-modal-ready' ) );
		expect( container.querySelector( '.edac-details-modal-missing' ) ).toBeNull();
		expect( container.querySelector( 'button' ).hidden ).toBe( false );
		jest.useRealTimers();
	} );

	test( 'a button set up by two loads opens the modal once per press', async () => {
		const container = panel( row() );
		initIssueDetailsButtons( container, vars );
		initIssueDetailsButtons( container, vars );
		container.querySelector( 'button' ).click();
		await flush();
		expect( window.fetch ).toHaveBeenCalledTimes( 1 );
		expect( open ).toHaveBeenCalledTimes( 1 );
	} );
} );
