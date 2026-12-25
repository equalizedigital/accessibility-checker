import { restoreDismissIssueFocus } from '../../../src/admin/details/dismiss-issue-focus';

const details = `
	<h3 class="edac-details-rule-title"><button class="edac-details-rule-title-arrow" aria-expanded="false" aria-controls="edac-details-rule-records-empty_link"></button></h3>
	<div id="edac-details-rule-records-empty_link" class="edac-details-rule-records" style="display: none">
		<div id="edac-details-rule-records-record-12" class="edac-details-rule-records-record">
			<div class="edac-details-rule-records-record-actions">
				<button type="button" class="edac-details-rule-records-record-actions-details" data-issue-id="12">Details</button>
				<button class="edac-details-rule-records-record-actions-ignore" data-issue-id="12" aria-expanded="false">Dismiss</button>
				<button class="edac-details-rule-records-record-actions-fix" data-issue-id="12">Fix</button>
			</div>
			<div id="edac-details-rule-records-record-ignore-12" class="edac-details-rule-records-record-ignore" style="display: none">
				<button class="edac-details-rule-records-record-ignore-submit" data-id="12">Dismiss</button>
			</div>
		</div>
	</div>`;

describe( 'restoreDismissIssueFocus after a dismiss in the issue details modal', () => {
	beforeEach( () => {
		document.body.innerHTML = details;
	} );

	test( 'opens the rule again and focuses the issue\'s Details button, leaving the inline dismiss closed', () => {
		const focused = restoreDismissIssueFocus( { issueId: '12', rulePanelId: 'edac-details-rule-records-empty_link', focus: 'details' } );

		const detailsButton = document.querySelector( '.edac-details-rule-records-record-actions-details' );
		expect( focused ).toBe( detailsButton );
		expect( document.activeElement ).toBe( detailsButton );
		expect( document.getElementById( 'edac-details-rule-records-empty_link' ).style.display ).toBe( 'block' );
		expect( document.querySelector( '.edac-details-rule-title-arrow' ).getAttribute( 'aria-expanded' ) ).toBe( 'true' );
		expect( document.querySelector( '.edac-details-rule-title' ).classList.contains( 'active' ) ).toBe( true );
		expect( document.getElementById( 'edac-details-rule-records-record-ignore-12' ).style.display ).toBe( 'none' );
	} );

	test( 'finds nothing when the issue is gone, so the rule button takes focus', () => {
		expect( restoreDismissIssueFocus( { issueId: '99', rulePanelId: 'edac-details-rule-records-empty_link', focus: 'details' } ) ).toBeNull();
	} );

	test( 'an inline dismiss still goes back to its dismiss button', () => {
		const focused = restoreDismissIssueFocus( { issueId: '12', rulePanelId: 'edac-details-rule-records-empty_link' } );
		expect( focused ).toBe( document.querySelector( '.edac-details-rule-records-record-ignore-submit' ) );
		expect( document.getElementById( 'edac-details-rule-records-record-ignore-12' ).style.display ).toBe( 'block' );
	} );

	test( 'after the modal was opened from Dismiss or Fix, focus goes back to that button', () => {
		expect( restoreDismissIssueFocus( { issueId: '12', rulePanelId: 'edac-details-rule-records-empty_link', focus: 'dismiss' } ) )
			.toBe( document.querySelector( '.edac-details-rule-records-record-actions-ignore' ) );
		expect( document.activeElement ).toBe( document.querySelector( '.edac-details-rule-records-record-actions-ignore' ) );
		expect( document.getElementById( 'edac-details-rule-records-empty_link' ).style.display ).toBe( 'block' );

		expect( restoreDismissIssueFocus( { issueId: '12', rulePanelId: 'edac-details-rule-records-empty_link', focus: 'fix' } ) )
			.toBe( document.querySelector( '.edac-details-rule-records-record-actions-fix' ) );
	} );

	test( 'falls back to the Details button when the one that opened the modal is gone', () => {
		document.querySelector( '.edac-details-rule-records-record-actions-fix' ).remove();
		expect( restoreDismissIssueFocus( { issueId: '12', rulePanelId: 'edac-details-rule-records-empty_link', focus: 'fix' } ) )
			.toBe( document.querySelector( '.edac-details-rule-records-record-actions-details' ) );
	} );
} );
