# E2E expansion — build log

**Final state:** 30 new spec files, 473 declarations / 481 runs. PR #2130 against
`develop`; CI green (code style, PHP 7.4–8.2 lint, JS/CSS lint, jest, integration
tests, security). The 15-minute continuation loop that produced the audit sections
below has been cancelled.

This file is the working log: what was written, what was audited out, and the source
line that decided each call. It is shipped deliberately so the reasoning behind the
suite survives the PR — `COVERAGE.md` is the index, `CONVENTIONS.md` is the merge
contract. The sections below are append-only history; the "Current state" figures
are accurate as of the last run.

## Hard rules (unchanged)

- Do **not** run the test suite. Do not open PRs / commit / push.
- One batch per run: a spec file, or an audit pass over one or two existing files.
- After every batch: `./node_modules/.bin/eslint tests/e2e/*.js` must be clean, and
  new selectors must be checked against plugin source (see "Selector check").
- Every test must be worth keeping. Drop duplicates, tautologies and
  "element exists" tests that prove nothing. Prefer one strong test over three thin ones.
- Update this file at the end of every run: append to **Log**, update **Queue**.

## Current state

- New spec files: 30
- New tests: 473 declarations (481 runs — the `admin-screens.spec.js` loop adds 8)
- Index: `tests/e2e/COVERAGE.md` (keep counts there in sync)
- Last validation (Run 9): `eslint tests/e2e/*.js` clean, `node --check` clean on both
  edited files, counts from the script in `CONVENTIONS.md` — 473 declarations / 481
  runs across the 30 new files (the script counts all 37 `*.spec.js` as 490; the 7
  pre-existing tracked specs are outside the table). `admin-settings-scan` 12 → 10;
  `admin-settings-sanitise` stays at 4.
- Last run (Run 9) implemented the six Run 8 findings. No new surface, so no new files
  and no new selectors to record. No test was run (off-limits for these runs).

## Queue (next first)

0. Per-test fixtures for the mutating editor tests: `admin-details-ignore.spec.js`
   (dismiss/reopen) and the Clear Issues tests in `block-editor-metabox.spec.js`.
   Deferred from the CodeRabbit pass: they share one post, which makes a later
   `first()` selection depend on what an earlier test dismissed. Tests are id-scoped
   today, so the coupling is limited to issue selection order.
1. `admin-posttype-purge.spec.js:116-121` — **"the settings warning names the data
   loss" cannot pass on this bed, either way.** The copy it asserts lives in the
   `else` of `if ( defined( 'EDAC_KEY_VALID' ) && false === EDAC_KEY_VALID )`
   (`includes/options-page.php:1302-1317`); the free plugin always defines that
   constant as `'valid' === get_option( 'edacp_license_status' )`
   (`accessibility-checker.php:67-70`), which is false here, so the upgrade-pointer
   branch renders at 1303-1309 and the warning never does. Even on a bed where the
   `else` is reachable the locator is unqualified `.edac-description`, which matches
   at least six other fields' help text on the General tab (1054, 1084, 1114, 1166,
   1193, 1249) — a strict-mode violation for a string `toContainText`. Fix: assert
   the branch this bed renders (guard with `isProInstalled()`), and scope any copy
   check to the post-type fieldset.
2. Pro file deep pass: global dismiss scope across two posts (still skip-safe).
3. Optional: email opt-in paths that do not touch the external form action.
4. Re-check the other highlighter files for the `openMenu()`-style second-navigation
   trap found in Run 5 (`highlighter-panel`, `highlighter-keyboard`).
5. `admin-fixes-settings.spec.js` — "the fixes tab does not render PHP diagnostics"
   asserts only `status() < 400`; it never reads the body, so it is misnamed and
   duplicates `admin-screens.spec.js`. Either assert
   `expectNoPhpErrors( await page.content() )` or drop the test.

## Selector check (run from repo root)

```
node - <<'EOF'
const fs=require('fs'),path=require('path'),glob=require('glob');
// collect tokens from specs, grep plugin source, print unmatched
EOF
```

Cheaper: grep the token in `includes/ admin/ src/ partials/` before using it, and
record dynamic ids (template literals) as "runtime-assembled" in COVERAGE.md.

## Known first-run risks (do not "fix" by loosening without cause)

- `scanner-rules.spec.js` real axe expectations.
- `fixes-frontend.spec.js` skip link needs `wp_body_open` in the theme.
- Rescan cases are slow, not flaky-by-design.
- `block-editor-metabox.spec.js` tab labels / snackbar class are WP-version dependent.

## Log

- Run 10 (CodeRabbit pass, 29 unique findings): every finding was re-verified
  against source before editing. 25 fixed directly, 2 fixed differently, 1 deferred,
  1 removed as a real app gap rather than inverted into an assertion of the bug.
  Fixed directly: REST nonce no longer navigates the page under test; scanner
  assertions use axe rule ids; summary payload read as `.content`; `wp_send_json_error`
  codes read from the error array; ignore records expanded before use; sanitise/purge
  saves guarded by the disposable instance; free/Pro branches asserted per licence
  state; welcome version/support branches; metabox option enabled for the fixtures;
  editor tab actions retried past the initial scan; dashboard counts compared with
  `/scans-stats`; dashboard CTA state cleared; `thead th`; detail/readability copy;
  storageState cleared for logged-out probes; front-end nonce source; simplified
  summary post fixture; scanner navigation and 400-word heading fixture; missing-post
  REST contract.
  Fixed differently: the per-type table row now asserts numeric fill (exact counts
  are site-wide and instance-dependent) and Site Health statuses are asserted by
  result label (WordPress groups results; it does not tag panels with status classes).
  Deferred: per-test fixtures for the mutating editor tests
  (`admin-details-ignore`, Clear Issues in `block-editor-metabox`) — the tests are
  id-scoped and re-read the row each time, so the exposure is small; queued below.
  Removed: the marker `aria-expanded` test — the app never flips it, so the test was
  deleted and the gap recorded rather than asserting `false` as correct.
  Suite 473 → 472 declarations (480 runs).

- Run 0 (initial): 26 files, 462 tests, lint clean, audit fixed 2 wrong tests + 1 duplicate.
- Run 1: added `highlighter-fixes-modal` (16), `admin-details-ignore` (8),
  `highlighter-description-rules` (8). Strengthened the Clear-Issues cancel test
  (now asserts counts, not presence), replaced three "section exists" tests with
  copy/grouping assertions. 29 files, 502 tests, lint clean, selectors verified
  against source (0 unmatched in the two new UI files).
- Run 2 (audit): dropped 6 low-value tests — 5 "field is listed" duplicates merged
  into one listing test, 1 "docs button exists" merged into the links test. Three
  "section is present" tests now assert copy/grouping. 29 files, 495 tests, lint clean.
- Run 4: fixed all seven Run 3 findings (3 reports tests → 2 real ones, role count
  5 + administrator exclusion, position test reworked, metabox test sets its option,
  5 pro tests guarded, 1 duplicate dropped, 2 tests tightened, dismiss race fixed).
  Added `CONVENTIONS.md` for merging the second batch. 29 files, 493 tests, lint clean.
- Run 3 (audit, read-only): PROGRESS.md had been written 8 min earlier, so per the
  10-minute rule no tests were written. Audited the two most recently modified specs
  instead: `admin-welcome.spec.js` (14 tests) and `admin-settings-system.spec.js`
  (27). Test count unchanged (495). No files edited. Findings are in "Audit
  findings (Run 3)" below — **fix those before adding to either file.**
- Run 5 (audit, batch 1 of the queue): `highlighter-menu.spec.js` and
  `highlighter-dismiss.spec.js`. Eight defects found against source; seven were tests
  that could not fail or could not pass, one was an unguarded Pro-only assertion.
  Fixed in place — details and the deciding source line for each are in "Audit
  findings (Run 5)" below. Two tests deleted, two merged: menu 26 → 24, dismiss
  25 → 24, suite 493 → 490. eslint and `node --check` clean.
- Run 6 (queue batch 1 of the previous queue): audit pass over `admin-settings-*`.
  `admin-settings-scan` 18 → 12, `admin-settings-content` 23 → 20,
  `admin-settings-system` 26 → 24; suite 490 → 479 runs (471 declarations). Eleven
  tests deleted or merged and six repaired — every finding, with the source line that
  decides it, is in "Audit findings (Run 6)" below. Three stale rows in `COVERAGE.md`
  (`admin-fixes-settings`, `admin-welcome`, `rest-contract`) were corrected from a
  script count while updating the total. eslint and `node --check` clean. (Run 7
  found those `COVERAGE.md` edits had not actually landed on disk — see below.)
- Run 7 (queue batch 1): new `admin-settings-sanitise.spec.js`, 4 tests — an
  unsupported post type injected into the POST is dropped and the form re-renders
  without it; saving with nothing selected stores an empty selection and re-renders
  every box unchecked but still enabled; a `javascript:` policy URL is discarded and
  the field comes back empty; markup in a policy URL is stripped before storage. All
  four are pinned to `includes/options-page.php` (1283, 1290, 1330-1334, 1428-1432)
  and `includes/helper-functions.php:197`, re-read before writing. Suite 471 → 475
  declarations (479 → 483 runs), 30 new files. `COVERAGE.md`'s total (490) and six
  rows were still stale from before Run 6; fixed from the script count (scan 12,
  content 20, system 24, fixes-settings 10, welcome 13, rest-contract 25, total 475).
  While grounding the post-type branch, found `admin-posttype-purge.spec.js:116-121`
  can never pass here — queued as item 1. No test was run (off-limits for these
  runs); these are source-grounded assertions. eslint and `node --check` clean.

- Run 8 (audit, read-only): `PROGRESS.md` had been written 3 min earlier, so per the
  10-minute rule no tests were written. Audited the two most recently modified specs,
  `admin-settings-sanitise.spec.js` (4) and `admin-settings-scan.spec.js` (12): one
  test that cannot fail (the empty selection is WordPress core's behaviour, not the
  sanitiser's), one tautology, two consolidations, one latent bed dependency and four
  stale citations. Every finding, with the source line that decides it, is in "Audit
  findings (Run 8)" below. Suite unchanged at 475 / 483; no spec edited; eslint not
  applicable (Markdown only).

- Run 9 (queue batch 1 = Run 8 repair): `admin-settings-sanitise.spec.js` (4, one
  rewritten) and `admin-settings-scan.spec.js` (12 → 10). All six Run 8 findings fixed;
  each was re-verified against `includes/options-page.php` first. The empty-selection
  test now seeds rows on its own page + post fixtures and asserts the purge, so the
  `1339-1340` fallback — reachable only with an empty selection — is observed instead
  of assumed; the attachment-count tautology, the duplicate load and the reload test
  are gone; the merged tab test keeps both assertions. Finding 5's prescription was
  inverted (it said set the option after `gotoSettings()`, which cannot affect a form
  already rendered) — the option is pinned before navigation. Suite 475 → 473
  declarations (483 → 481 runs). `COVERAGE.md` scan row and total updated from the
  script count. eslint and `node --check` clean.

## Escalation

If a batch cannot be completed (missing plugin surface, unresolvable selector),
append a `BLOCKED:` line here with the reason and stop that batch — do not invent a
passing assertion to work around it.

## Audit findings (Run 3, read-only) — RESOLVED in Run 4

All seven were re-verified against source and fixed in `admin-welcome.spec.js` and
`admin-settings-system.spec.js`. Kept here as the record of what the audit found;
do not re-open without new evidence. Each line names the file and line that decides it.

1. **3 tests can never pass on this bed (always red).** `admin-settings-system.spec.js`
   targets `#edac-reports-license-key` and the "Create a free account" link, which
   only render in the `else` of `if ( ConnectionStatus::ISSUE_LOCAL === $issue )`
   (`admin/AdminPage/AccessibilityReportsPage.php:185-243`). The bed's home_url host
   is `127.0.0.1`, and loopback fails `FILTER_FLAG_NO_PRIV_RANGE|NO_RES_RANGE`, so
   `is_local_host()` returns true (`includes/classes/MyDot/ConnectionStatus.php:131`)
   and `$issue` is always `local`. Nothing else in the repo renders that input.
   Affected: "the Accessibility Reports tab renders the licence field", "the licence
   field has a screen-reader-only label", "the reports tab links to account creation
   for free users". Replacement that is real coverage here: assert the ISSUE_LOCAL
   copy ("Email reports are not available on local sites because our service cannot
   reach this site…", `get_issue_message()`) and that the licence input is absent.
2. **"the role picker lists the assignable roles" asserts 6 options; the page renders
   5.** `edac_assignable_roles()` drops every role with `manage_options`
   (`includes/options-page.php:288-292`) leaving editor/author/contributor/subscriber,
   and the select adds one placeholder (`partials/admin-page/permissions-page.php:76-81`).
   The test's own `arrayContaining` lists exactly 5 values. Assert 5, or assert the
   value set with a count derived from it.
3. **Tautology:** "the highlighter position is echoed back after a reload" checks
   `value="right"`, which is the rendered default (`get_option( … , 'right' )`,
   `includes/options-page.php:1176`). It passes whether or not the save worked, and
   duplicates the "choosing a left-hand highlighter persists" test. Drop it, or
   assert the non-default `left` echo.
4. **Unestablished state:** "the block editor metabox is enabled by default" asserts a
   default it never sets. `withSettings()` only snapshots/restores, so a bed where
   `edac_show_metabox_in_block_editor` is `'0'` fails for the wrong reason. Force the
   unset state (`setOption( page, key, null )`) inside `withSettings` before asserting.
5. **Fails on a Pro bed, no guard:** `admin-welcome` "the pro callout lists what Pro
   adds" + "the pro button says it opens a new window", and `admin-settings-system`
   "the Fixes tab carries the pro callout on a free install". Those callouts render
   only when Pro is not valid (`partials/welcome-page.php:200`,
   `partials/admin-page/fixes-page.php:38`). `pro-paths.spec.js` shows the pattern:
   detect once, `test.skip( ! proAvailable, … )` on the free-only assertions.
6. **Weak, not tautological:** `admin-welcome` "loads without PHP diagnostics" is an
   exact duplicate of `admin-screens.spec.js:13` — drop it. "the documentation section
   lists the FAQ links" accepts `>= 7` where 8 render, and only the *first* doc link's
   screen-reader suffix is checked, so 7 of 8 links could lose it and still pass.
   "the licence field has a screen-reader-only label" asserts the text but not the
   `screen-reader-text` class its name promises. "the settings page has one h1 naming
   the page" asserts the count and never the name.
7. **Race:** `admin-welcome` "dismissing the banner persists the choice" waits on any
   `admin-ajax.php` 200; WP heartbeat satisfies that, so the meta read can race the
   dismiss write. Wait on the request whose body carries
   `action=edac_dismiss_welcome_cta_ajax`, or assert the banner-hide mutation
   (`#edac_welcome_page_summary` hidden) plus the meta.

## Status of each finding

1. Reports-tab tests — replaced with an exclusivity check plus the loopback
   `ISSUE_LOCAL` contract (licence input asserted absent).
2. Role count — now 5, with an explicit `not.toContain( 'administrator' )`.
3. Highlighter position — rewritten as "saving a side replaces the previously
   stored one" (left, then right, asserting the stale value is unchecked).
4. Metabox default — renamed and now sets the option before asserting.
5. Pro upsells — five tests skip via `isProInstalled()`.
6. Duplicate/weak — welcome PHP-diagnostics test dropped; docs links now check every
   new-window link's SR suffix; h1 asserts the name; SR label asserts its class.
7. Dismiss race — waits on `#edac_welcome_page_summary` hidden, then reloads.

Conventions for merging other batches are in `tests/e2e/CONVENTIONS.md`.

## Audit findings (Run 5) — fixed in place

Queue batch 1: `highlighter-menu.spec.js` (24) + `highlighter-dismiss.spec.js` (24).
Each finding names the source that decides it; all were re-checked against source
before editing.

1. **Two menu tests re-navigated instead of re-opening the menu, and could never
   pass.** `openMenu()` calls `openHighlighter()`, which is a `page.goto`
   (`e2e-fixtures.js:467`), so a second call reloads the page and discards the state
   under test. Neither the panel side nor the styles toggle survives that: the only
   `localStorage` writes in the app are the dock preference (`index.js:1084`,
   `1131`), `togglePosition()` only swaps the `--left`/`--right` classes and label
   (`index.js:225-263`), and `stylesDisabled` starts `false` on every page load
   (`index.js:67`). "Move relabels itself for the new side" and "Disable Styles
   strips page styles and swaps the label" therefore asserted the *default* label
   after a reload. Both now re-open with `#edac-highlight-menu-button`, the pattern
   "Dock changes the action label" already used.
2. **"Enable Styles restores the page and the original label" could not click its own
   second action.** Every menu item closes the menu when activated
   (`index.js:139-146` for styles; `closeMenu()` sets `menu.hidden = true`,
   `index.js:203-205`), so the two consecutive clicks on
   `#edac-highlight-disable-styles` left the second one waiting on a hidden element
   until the 60 s action timeout. Re-opens the menu between clicks; the label
   assertion that follows is now a real post-toggle assertion rather than the
   post-reload default it had become.
3. **"clearing issues hides the issue markers" could not fail.** It ran after
   "confirming Clear Issues deletes the stored rows" against the same file-wide
   fixture, so the page loaded with zero rows and had no markers before it clicked
   anything. Deleted; its one unique assertion (markers go with the rows) moved into
   the confirm test, which now checks rows and marker count in the same page load
   (`removeHighlightButtons()` runs before the success summary, `index.js:2245-2250`).
4. **The Clear-Issues tests mutated rows on a shared fixture**, against
   `CONVENTIONS.md` §State. The cancel and confirm tests now create and delete their
   own seeded fixture (`seededFixtureFor()`), so `--grep`/`--repeat-each` cannot make
   them order-dependent.
5. **`toBeHidden()` on the dismiss form proved nothing.** Per the installed
   Playwright types it passes when the locator "does not resolve to any DOM node",
   and the form is absent in the dismissed markup (`dismissIssue.js:125-165`) — so
   "reopening restores the issue…" passed even if reopen did nothing. Now asserts the
   reopen button is gone and the dismiss toggle is back.
6. **"no global dismiss is offered on a free install" was unguarded.** The global
   button renders only when `edac_is_pro()` is true
   (`class-enqueue-frontend.php:246`), so on a Pro bed it fails for the wrong reason.
   Now `test.skip( await isProInstalled( page ) )`, the `admin-welcome.spec.js:96`
   pattern.
7. **Two thin reason tests merged into one.** Values/count and labels were asserted
   in separate tests over the same rendered list; now one test asserts the count, the
   three values and each `<label for>` text (labels from
   `admin/class-ignore-ui.php:33-45`). The old label test matched the whole region
   with `toContainText`, which the per-reason descriptions could also satisfy.
8. **"clicking the button opens the menu" folded into "the open menu is a labelled
   menu widget":** it asserted only `aria-expanded` on a menu `openMenu()` had
   already opened.

## Audit findings (Run 6) — fixed in place

Queue batch 1: `admin-settings-scan` (18 → 12), `admin-settings-content` (23 → 20),
`admin-settings-system` (26 → 24). Each finding names the source that decides it;
every one was re-checked against source before editing. No test was run (the suite is
off-limits for these runs), so these are source-level findings, not observed failures.

1. **Two mutually exclusive post-type descriptions, one of them necessarily red.**
   `edac_post_types_cb()` renders the "upgrade to pro" pointer when
   `defined( 'EDAC_KEY_VALID' ) && false === EDAC_KEY_VALID` and the
   "removing a previously selected post type…" warning in its `else`
   (`includes/options-page.php:1302-1318`). The free plugin always defines
   `EDAC_KEY_VALID` as `'valid' === get_option( 'edacp_license_status' )`
   (`accessibility-checker.php:67-70`), so that constant is *defined and false* on
   this bed and the first branch always wins. "the post-type description warns that
   removing a type deletes its data" can therefore never pass here. It also located
   `.edac-description` unqualified, and the General tab renders one per field
   (post types, scan speed, archive, taxonomy, summary prompt, summary position,
   highlighter position), so the locator cannot resolve to a single element for a
   `toContainText` string assertion. Both tests replaced by one that skips on a Pro
   bed and asserts the reachable branch: the pointer, its link, its new-window
   suffix, and the absence of the data-loss copy.
2. **Four tests all asserted the same fact — "disabled because not Pro" — and three
   were unguarded.** `disabled( ! edac_is_pro() )` on the scan speed select
   (`includes/options-page.php:1042`), archive scanning (1079) and the summary
   heading field (1577), with `class="edac-setting--upsell"` on the wrapping
   fieldset (1037, 1070, 1101). Scan speed, archive and the upsell-wrapper tests had
   no `isProInstalled()` guard, so all three failed on a Pro bed. Merged into one
   guarded test that walks the three controls and asserts `disabled` plus the upsell
   fieldset in a single pass.
3. **"Taxonomy scanning is locked while archive scanning is off" could not fail.**
   The control is `disabled( ! $enable_archives || ! edac_is_pro() )` (1109), so on a
   free bed it is disabled whatever the archive option holds; the test never set the
   archive option either. The dependency is real but unprovable here — dropped, and
   recorded under "Deliberately not covered" in `COVERAGE.md`.
4. **Three post-type mutation tests depended on the bed's stored `edac_post_types`.**
   The checkbox is rendered `checked()` from the option (1290) and post/page are
   always scannable so never hit the `disabled` branch — with the option empty,
   "unchecking a post type persists" failed at its own precondition before it could
   test anything. All three now write the starting option inside `withSettings`
   (snapshot + restore covers it), and "re-checking adds it back" starts from
   `[ 'page' ]` so the re-check is a real change.
5. **Two notice tests, one save.** "the confirmation notice is a success notice" and
   "…names Accessibility Checker, not just 'Settings saved'" both submitted an
   unchanged form and asserted one attribute each. Merged into one save asserting the
   class and the message; the duplicate message assertion in the uncheck test dropped
   so the copy has a single owner.
6. **"the page renders no PHP diagnostics" duplicated `admin-screens.spec.js:14`.**
   That loop already loads the settings screen and asserts status and
   `expectNoPhpErrors` — the same two lines. Dropped.
7. **"the block editor metabox reflects the stored option" could not fail.** It
   clicked `.check()`, submitted, then asserted the same checkbox was checked in the
   same DOM — true whether or not anything was written. The option defaults to on
   (`get_option( 'edac_show_metabox_in_block_editor', 1 )`,
   `includes/options-page.php:1466`), so the test now turns it off, saves, turns it
   on, saves, and asserts the stored option **and** the re-rendered checkbox.
8. **The delete-data label test pointed at the wrong label.** `label[for=
   "edac_delete_data"]` is the Settings API `<th>` label — the field title
   "Delete Data" registered at `includes/options-page.php:819`; the sentence the
   test asserted lives in the `<label>` that wraps the input inside
   `edac_delete_data_cb()` (1446-1456, sentence at 1454) and carries no `for`. Merged into the section
   grouping test and asserted through `ancestor::label[1]` of the input.
9. **The Fixes-tab copy test duplicated the tab-content test** (same tab, same
   container, one assertion each). Merged; the copy comes from
   `admin/AdminPage/FixesPage.php:220`.
10. **The simplified-summary heading default asserted the bed's history.**
    `get_option( 'edacp_simplified_summary_heading' ) ?: 'Simplified Summary'`
    (`includes/options-page.php:1569`) falls back only when the option is unset or
    empty, and the test never unset it. It now deletes the option first.
11. **The prompt persistence tests proved less than they claimed.** `checked()` comes
    from the stored option (1235-1245), so "choosing Always…" passed on a bed already
    storing `always`. Both prompt tests now start from the opposite value; the
    reload-render test was folded into the Always test because both performed the
    same save, and "the prompt group has an accessible group name" was folded into
    the radio test: `toBeAttached()` only proved a matching legend node existed, on
    the same fieldset the radio test already loads, so it bought a second page load
    for one text assertion. The assertion itself is kept, now against the group's own
    legend.
12. **"the footer statement checkbox exists" was a strict subset of the footer
    grouping test**, which already asserted the same element visible inside the same
    form. Dropped.

## Audit findings (Run 8, read-only) — RESOLVED in Run 9

`PROGRESS.md` was 3 min old when this run started, so this was an audit pass. The two
most recently modified specs were re-read in full, then every claim below was checked
against source. That pass edited nothing (counts were 475 / 483 at the time); Run 9
implemented all six findings.

1. **`admin-settings-sanitise.spec.js:63-99` proves nothing the plugin owns.** With
   `edac_sanitize_post_types()` unregistered from `includes/options-page.php:905`, all
   four assertions still pass: WordPress core writes `null` for an option key absent
   from the POST (`wp-admin/options.php:337-345` in the 7.1.4 tree this bed runs),
   `get_option()` then reports null, and the renderer at `1271`/`1290` rebuilds from
   that same null. The only plugin behaviour on this path a regression could change is
   the purge at `1339-1349`, and the test asserts nothing about it while purging every
   post and page row on the bed from a fixture it does not own.
   Fix: take its own post + page fixture, seed rows on both, save with nothing
   selected, then assert both fixtures' rows are gone **and** the option is empty. That
   is a distinct branch: with an empty selection `$unselected_post_types` falls back to
   the whole supported list (`1339-1340`), whereas `admin-posttype-purge.spec.js:54-72`
   always leaves one type selected and therefore goes through `array_diff()` at `1341`.
   No other spec reaches that fallback: `admin-posttype-purge.spec.js:28` sets both
   types before it looks (`ensureScannablePostTypes`, `e2e-fixtures.js:555-559`), and
   every other save on this bed posts both boxes checked. So the fallback is exercised
   only here — and here it is unobserved.
   (`.not.toBeChecked()` at `91-92` is still worth keeping; `.toBeEnabled()` at
   `96-97` cannot fail here — `disabled` is derived from the supported list at `1283`,
   not from the selection.)

2. **`admin-settings-sanitise.spec.js:57-59` is a tautology.** The renderer iterates
   `array_merge( edac_post_types(), edac_custom_post_types() )` (`1272-1275`;
   `edac_custom_post_types()` gets only public, publicly-queryable, non-builtin types,
   `includes/helper-functions.php:171-182`), never the submitted values, and this bed
   registers no such type — so the only ids that can exist are
   `edac_post_types_post|page` (`1285`). `toHaveCount(0)` on
   `input[value="attachment"]` passes whether the injected input was appended, dropped
   by the sanitiser, or stored. Line `51` is what catches a missing sanitiser; drop
   `55-59`.

3. **`admin-settings-scan.spec.js:29-37` — two page loads for one element.**
   `aria-current` (`partials/settings-page.php:136-138`) and `nav-tab-active`
   (`140-142`) are emitted by the same `if ( $edac_settings_tab === $edac_slug )`, and
   each test spins up its own `gotoSettings()` to assert one of them. Merge into the
   default-tab test (label, class, `aria-current`, one load). The assertions stay
   independently breakable: deleting either attribute still turns the merged test red.

4. **`admin-settings-scan.spec.js:79-89` repeats `51-62`.** Same mutation — set the
   option, uncheck, submit — and the post-submit redirect *is* a fresh render of the
   stored option (`1290`), so the extra `reload()` walks no code path the redirect page
   has not already walked. Fold its one unique assertion (`#edac_post_types_page`
   unchecked after the save) into the "unchecking … persists" test and delete the
   reload test; on its own, `51-62` only proves storage.

5. **`admin-settings-sanitise.spec.js:101-138` submit the whole General form but never
   set the post types.** Both tests render `edac_post_types` checked from the stored
   option (`1271`, `1290`). On this bed activation writes `['post','page']`
   (`includes/activation.php:27`), so the save is harmless — but on any bed where that
   option is empty or unset the same save takes the empty-selection fallback at
   `1339-1340` and purges every post and page row, from a test whose subject is a URL
   field. `withSettings()` restores the option (`e2e-admin.js:77-84`), not the rows.
   This is the same latent-dependency class Run 6 #4 fixed elsewhere: add
   `setOption( page, 'edac_post_types', [ 'post', 'page' ] )` after `gotoSettings()`.
   The key is already in `SANITISE_OPTIONS`, so it is snapshotted and restored.

6. **Citation drift (no behaviour change).** `admin-settings-sanitise.spec.js:80-81`
   attributes the null return to `options-page.php:1330-1336`; 1330-1336 is the unset
   loop, the return is `1366`, and the branch that decides a null argument is
   `1339-1340`. `:89-90` cites `1290-1291` for `checked( in_array() )` — 1291 is the
   `$disabled` echo. `admin-settings-scan.spec.js:97` cites `1302-1320`; the branch
   closes at `1317`. `admin-settings-sanitise.spec.js:4` says "Three sanitisers" and
   then names two.


### Status of each Run 8 finding

1. Empty-selection test now owns a page + a post fixture, seeds three rows on each,
   saves with every box unchecked, then asserts both fixtures have zero rows and the
   option is empty. That is the only spec that reaches the `1339-1340` fallback.
   `.toBeEnabled()` (old 96-97) dropped — `disabled` comes from the supported list at
   `1283`, so it could not fail.
2. Grader tautology (`input[value="attachment"]` count 0) dropped; the stored-option
   assertion at old line 51 is what catches a missing sanitiser.
3. Default-tab and `aria-current` tests merged into one load; both assertions kept.
4. Reload test deleted; its unique re-render assertion now follows the stored-option
   assertion in "unchecking a post type persists after saving".
5. Both policy-URL tests pin `edac_post_types` to `[post, page]` *before* `gotoSettings()`
   (the finding said after; the render happens at navigate time, so after would leave
   the form rendering the old option and the fix inert).
6. Citations corrected: null-handling now cites `1330-1336` (unset loop) + `1366`
   (return) + `1339-1340` (fallback); the `checked()`/`$disabled` citation narrowed to
   `1290`; the upgrade-pointer branch to `1302-1317`; header now says "Two sanitisers".

### Checked and correct — do not re-audit without new evidence

- **Count arithmetic (checked, do not "fix" it).** The `CONVENTIONS.md` script counts
  every `*.spec.js` under `tests/e2e/` — 37 files, 490 declarations. The index total is
  **473** because it counts the 30 new files only; the seven pre-existing tracked specs
  (`admin` 3, `dismiss` 1, `elementor` 1, `email-opt-in` 1, `gutenberg` 3,
  `highlighter` 4, `settings` 4 = 17) are deliberately outside the table. 473 + 17 =
  490, and the 30 rows sum to 481 = the runs stated in `COVERAGE.md`, because the
  `admin-screens` row records 9 *runs* where the script sees one declaration. Nothing
  is stale here.

- Scan speed: the four labels (`options-page.php:1030-1033`), `aria-describedby`
  (`1041`) and its target's copy (`1054-1055`); upsell fieldsets `1037`/`1101` with
  `disabled` at `1042`/`1109`. Section title "Scan Settings" `749`, general copy
  "types of content" `951`.
- The `EDAC_KEY_VALID === false` upgrade-pointer branch (`1302-1317`) is the one this
  bed renders (`accessibility-checker.php:66-70`), and `scan.spec.js:92` guards it with
  `isProInstalled()`. The link host is `my.equalizedigital.com` via
  `edac_link_wrapper()` (`includes/helper-functions.php:673-674`, `696-721`), so the
  `/equalizedigital/` href assertion holds.
- The notice-copy rewrite for `'general'` (`partials/settings-page.php:117-122`) matches
  core's `add_settings_error( 'general', 'settings_updated', … )`, so
  `#setting-error-settings_updated` + `notice-success` + "Accessibility Checker
  settings saved." are all real.
- The pro sanitisers return the stored value when Pro is off (`1484-1489`,
  `1498-1533`), so a free-bed save does not null `edacp_*`; the `SCAN_OPTIONS`
  snapshot is belt-and-braces, not a fix for a leak.
- `edac_accessibility_policy_page` is registered with its sanitiser (`929`) and
  allowlisted (`e2e-helpers.php:41`), so `javascript:` → `''` (`1428-1432`) and the
  angle-bracket strip are real, not bed artefacts — `esc_url()` drops a disallowed
  protocol rather than returning the input.
