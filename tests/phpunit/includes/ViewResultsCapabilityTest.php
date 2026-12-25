<?php
/**
 * Tests for the edac_view_results capability.
 *
 * @package accessibility-checker
 */

use EDAC\Admin\Enqueue_Admin;
use EDAC\Admin\Helpers;
use EDAC\Admin\Meta_Boxes;

/**
 * Covers the one-time grant and each place that hides results.
 */
class ViewResultsCapabilityTest extends WP_UnitTestCase {

	private const CAP             = 'edac_view_results';
	private const ROLE_MAP_OPTION = 'edac_capability_role_map';

	/**
	 * Start from a site that has never been offered the capability.
	 */
	protected function setUp(): void {
		parent::setUp();
		delete_option( self::ROLE_MAP_OPTION );
		delete_option( 'edac_capability_defaults_seeded' );
		edac_ignore_capability()->sync_matrix( [] );
		update_option( 'edac_post_types', [ 'post' ] );
	}

	/**
	 * Reset roles, options and globals.
	 */
	protected function tearDown(): void {
		remove_role( 'edac_test_role' );
		edac_ignore_capability()->sync_matrix( [] );
		delete_option( self::ROLE_MAP_OPTION );
		delete_option( 'edac_capability_defaults_seeded' );
		delete_option( 'edac_post_types' );
		unset( $GLOBALS['wp_meta_boxes'], $GLOBALS['wp_scripts'], $GLOBALS['current_screen'], $GLOBALS['pagenow'], $GLOBALS['post'] );
		wp_set_current_user( 0 );
		parent::tearDown();
	}

	/**
	 * Existing roles, custom ones included, keep seeing results after an upgrade.
	 */
	public function test_upgrade_grants_every_existing_role_and_keeps_other_grants() {
		add_role( 'edac_test_role', 'Test role', [ 'read' => true ] ); // phpcs:ignore WordPressVIPMinimum.Functions.RestrictedFunctions.custom_role_add_role -- Test-only role.
		update_option( self::ROLE_MAP_OPTION, [ 'edac_dismiss_own_issues' => [ 'author' ] ] );

		edac_grant_view_results_once();

		foreach ( [ 'editor', 'author', 'contributor', 'edac_test_role' ] as $role ) {
			$this->assertTrue( wp_roles()->get_role( $role )->has_cap( self::CAP ), $role );
		}
		$this->assertSame( [ 'author' ], get_option( self::ROLE_MAP_OPTION )['edac_dismiss_own_issues'] );
	}

	/**
	 * The user making the upgrade request sees results right away.
	 */
	public function test_upgrade_grant_applies_to_the_current_user() {
		wp_roles()->get_role( 'editor' )->remove_cap( self::CAP );
		wp_set_current_user( self::factory()->user->create( [ 'role' => 'editor' ] ) );
		$this->assertFalse( edac_user_can_view_results() );

		edac_grant_view_results_once();

		$this->assertTrue( edac_user_can_view_results() );
	}

	/**
	 * A grant already stored by another request still reaches the roles and the current user.
	 */
	public function test_upgrade_grant_applies_when_the_map_is_already_stored() {
		edac_grant_view_results_once();
		delete_option( 'edac_capability_defaults_seeded' );
		wp_roles()->get_role( 'editor' )->remove_cap( self::CAP );
		wp_set_current_user( self::factory()->user->create( [ 'role' => 'editor' ] ) );

		edac_grant_view_results_once();

		$this->assertTrue( edac_user_can_view_results() );
	}

	/**
	 * A role an admin unchecks is not granted again.
	 */
	public function test_unchecked_role_stays_unchecked() {
		edac_grant_view_results_once();
		update_option( self::ROLE_MAP_OPTION, [ self::CAP => [ 'author' ] ] );

		edac_grant_view_results_once();

		$this->assertFalse( wp_roles()->get_role( 'editor' )->has_cap( self::CAP ) );
		$this->assertTrue( wp_roles()->get_role( 'author' )->has_cap( self::CAP ) );
	}

	/**
	 * A fresh install grants the capability too.
	 */
	public function test_fresh_install_grants_it() {
		edac_seed_capability_defaults_on_install();

		$this->assertTrue( wp_roles()->get_role( 'editor' )->has_cap( self::CAP ) );
	}

	/**
	 * Which roles hold the capability, and whether results should show.
	 *
	 * @return array<string, array{array, bool}>
	 */
	public function visibility_provider(): array {
		return [
			'granted'     => [ [ 'editor' ], true ],
			'not granted' => [ [], false ],
		];
	}

	/**
	 * Metabox, sidebar, dashboard widget and admin menu follow the capability.
	 *
	 * @dataProvider visibility_provider
	 *
	 * @param array $roles   Roles holding the capability.
	 * @param bool  $visible Whether results should show for an editor.
	 */
	public function test_editor_sees_results_only_when_granted( array $roles, bool $visible ) {
		edac_ignore_capability()->sync_matrix( [ self::CAP => $roles ] );
		wp_set_current_user( self::factory()->user->create( [ 'role' => 'editor' ] ) );

		$this->assertSame( $visible, Helpers::current_user_can_see_widgets_and_notices() );
		$this->assertSame( $visible, edac_user_can_see_admin_menu() );

		( new Meta_Boxes() )->register_meta_boxes();
		$this->assertSame( $visible, isset( $GLOBALS['wp_meta_boxes']['post']['normal']['high']['edac-meta-box'] ) );

		$GLOBALS['pagenow'] = 'post.php';
		$GLOBALS['post']    = self::factory()->post->create_and_get();
		set_current_screen( 'post' );
		get_current_screen()->is_block_editor( true );
		$GLOBALS['wp_scripts'] = new WP_Scripts();

		Enqueue_Admin::maybe_enqueue_sidebar_script();
		Enqueue_Admin::maybe_enqueue_issue_modal_script();

		$this->assertSame( $visible, wp_script_is( 'edac-sidebar' ) );
		$this->assertSame( $visible, wp_script_is( 'edac-issue-modal' ) );
	}

	/**
	 * A role given the settings screen keeps the menu with results hidden.
	 */
	public function test_delegated_settings_keep_the_menu() {
		add_filter(
			'edac_filter_settings_capability',
			static function () {
				return 'publish_posts';
			}
		);
		wp_set_current_user( self::factory()->user->create( [ 'role' => 'editor' ] ) );

		$this->assertTrue( edac_user_can_see_admin_menu() );
	}
}
