# Playwright specs — Accessibility Checker

Written from a manual test wave against `release/1.50.0`. The suite runs against wp-env.

## Why a separate suite

`tests/jest` covers each changed module in isolation — mocked DOM, mocked `elementor`,
mocked Thickbox. Everything here is the integration layer those tests structurally cannot
reach: a real editor, a real published page, a real modal, a real HTTP request.

## Prerequisites

1. **Docker, running.** The site is a [wp-env](https://www.npmjs.com/package/@wordpress/env)
   environment. It exists for these tests only; it is not a development environment for the plugin.
2. **Google Chrome installed.** `playwright.config.js` and `global-setup.js` both pin
   `channel: 'chrome'` (the system browser) rather than Playwright's own bundled
   Chromium, so there is nothing to `playwright install` — but Chrome itself has to
   already be on the machine. This also sidesteps Playwright's bundled Chromium not
   supporting some older Linux distros.
3. Install PHP dependencies and build the plugin assets (wp-env mounts this checkout, `vendor/`
   and `build/` included): `composer install --no-dev && npm install && npm run build`
4. Nothing else — `global-setup.js` starts wp-env itself.

## Running

```bash
npm run test:e2e
```

or directly:

```bash
npx playwright test --config tests/e2e/playwright.config.js
```

`.wp-env.json` at the repo root defines the site: this checkout, mapped to
`wp-content/plugins/accessibility-checker` whatever the checkout directory is called, and
activated after start, plus Elementor, with `e2e-helpers.php` mapped in as a mu-plugin. `global-setup.js` starts it, turns on pretty
permalinks, and saves a logged-in storage state to `.auth/admin.json`. The tests use wp-env's
tests site on `http://localhost:8889`.

The site keeps running after the tests. Stop it with `npx @wordpress/env@10.39.0 stop`.

If something already answers on the base URL, it is reused. Two things follow:

- A site without the `edac-e2e/v1` routes is not this checkout's wp-env site. Setup stops and
  says so.
- The post-type purge test in `settings.spec.js` runs only against a site this run started
  (the `.auth/disposable-instance` marker), because unchecking a post type deletes that post
  type's saved scan data for the whole site.

`E2E_WP_ENV_VERSION` (default pinned in `global-setup.js`) controls the wp-env release.
`E2E_PORT` (default `8889`) moves both the wp-env tests listener (passed through as
`WP_ENV_TESTS_PORT`) and the Playwright `baseURL` together — it is the one setting to
change for a port clash. `E2E_BASE_URL` points the suite at a site that is already up.
The first start downloads Docker images and WordPress, so it takes several minutes. Playwright
stays on one worker: the specs share one site and some change site options. Timeouts can be
scaled with `E2E_SLOW`; Elementor's editor has its own `E2E_EDITOR_TIMEOUT` (default 240s).

## Running chunks

The suite is grouped into feature chunks so a PR only runs what its changed files touch:

```bash
# Show every chunk and its spec files
node tests/e2e/chunks.js --list

# Check which chunks a set of changed files selects
node tests/e2e/chunks.js --changed-file admin/class-settings.php

# Run one or more chunks locally
npx playwright test --config tests/e2e/playwright.config.js \
  tests/e2e/settings.spec.js tests/e2e/site-settings.spec.js \
  tests/e2e/simplified-summary.spec.js tests/e2e/admin-settings-content.spec.js \
  tests/e2e/admin-settings-sanitise.spec.js tests/e2e/admin-settings-scan.spec.js \
  tests/e2e/admin-settings-system.spec.js tests/e2e/admin-posttype-purge.spec.js
```

Chunks: `settings`, `scan-rules`, `scan-results`, `editor`, `highlighter`, `fixes`, `admin`,
`roles`, `pro`. The map and path triggers live in `tests/e2e/chunks.js`; every spec belongs
to exactly one chunk, multi-surface source files can select more than one chunk, shared
harness/bootstrap changes select all, and unknown paths default to all. A new spec needs an
entry in `CHUNKS` (`node tests/e2e/chunks.js --check` fails if one is missing).

## What each spec covers

`COVERAGE.md` is the index for the expanded suite: per-file counts, runtime tier,
what each file proves, what is deliberately out of scope, and the selector
provenance check. Read it before adding a test — it exists so new coverage lands
instead of duplicating.

The original drafts are below; the suites added alongside them follow the same
harness and use two shared modules: `e2e-fixtures.js` (REST calls, posts and users, seeded scan data,
options/meta with restore-in-`finally`, fix settings, highlighter) and `e2e-admin.js` (settings
screen, save, read-back).

| Spec | Covers | Notes |
|------|--------|-------|
| `site-editor.spec.js` | Finds the enabled “Always show screen reader text” item in the Site Editor | Opens Options > Panels on WordPress 7.2 and later, or Options on earlier versions. Leaves the preference unchanged. |
| `highlighter.spec.js` | Panel renders with its controls (front end and inside the Elementor preview); description renders title / WCAG link / severity badge; the scan still reports the expected rules on a page with known issues; no `elementor-clickable` on a published page | The last one is the negative case for the clickable-links fix |
| `elementor.spec.js` | The editor↔preview wiring: `after:save` triggers a rescan; autosave does **not**; the listener detaches on `pagehide`; the listener survives a slow editor init; the scan is scoped to the page edit area | Only the scan-scope case runs — the other four are `test.fixme`, see the comments in-file. The save/rescan case is fixme'd for an environment reason, not a product bug: Elementor 4.3.1 (seen under the earlier Playground setup) crashes inside its own `beforeSave` hook under wp-env. Not retried on wp-env |
| `email-opt-in.spec.js` | Modal opens with dialog semantics and an inert background, and restores on close | Mirrors the PRO-1013 / dialog-semantics changes. Resets the user's seen-modal meta first through a test-only REST route (`e2e-helpers.php`, mapped in as a mu-plugin by `.wp-env.json`). That route hands back what it found and the spec puts it back in `afterEach` (`restoreOptIn()`), so a reused instance keeps the admin's own opt-in state |
| `gutenberg.spec.js` | Block editor: the meta box Details tab lists the fixture's known rules; the sidebar opens from the header and reports problems; saving triggers a rescan and refetches sidebar data | The Meta Boxes pane starts collapsed (`expandMetaBoxes()` opens it by keyboard — the resize handle blocks a click). The panel falls back to the Summary tab when scan data arrives, so the Details test retries click + assertion together. Every editor open turns off the WordPress onboarding guide (`dismissWelcomeGuide()`): on an instance whose admin never closed it, it opens over the canvas and the editor behind it is inert, so nothing in it can be clicked |
| `settings.spec.js` | A checkbox and a radio persist across a save; "Block Editor Metabox" off and a post type unchecked each remove the meta box from the editor | Each test reads what the option was and restores it in `finally` — the site is shared. Unchecking a post type purges that post type's saved scan data site-wide, so that test is skipped unless this run booted the instance itself |
| `dismiss.spec.js` | Dismiss an issue from the Details tab with a reason and comment; it persists across a reload; undoing restores it | Posts to the REST `dismiss-issue/<id>` route, not admin-ajax |
| `admin.spec.js` | Admin pages load clean (no PHP notices/fatals); the Meetup link points at the DFW group | Cheap, catches activation-level regressions |
| `scan-results-api.spec.js` | Storing scan results: grouping into errors/warnings, contrast counted apart, passed-checks %, PHP rule type overriding the scanner's impact, WCAG data; rescans keep ids, drop fixed issues, keep dismissals; rejected input (failed scan, no violations, missing post, unscanned post type, no nonce); clear-issues; trashing | Seeded (see below) |
| `dismiss-api.spec.js` | The dismiss-issue REST contract: stored who/when/why/comment, reopening clears them, legacy action names, invalid input, comment sanitising and how the meta box shows it, summary counts after a dismissal, largeBatch refused in free | Seeded |
| `roles.spec.js` | Editor / Author / Contributor / Subscriber / logged-out: admin menu and pages, admin bar, dashboard widget, highlighter visibility and `canDismiss`, dismiss permissions per post, REST and meta-box data access; the Permissions tab (floors, defaults, grant/revoke, stale-save conflict) | Creates throwaway users and logs in through the real form. Restores the role map in `finally` |
| `highlighter-panel.spec.js` | Panel listing in page order, markers, Next/Previous wrapping, deep links (including to a missing or dismissed issue), the free "How to Fix" link and the affected-code toggle, Escape and close, More options menu keyboard, Disable Styles, docking, dismiss/reopen from the panel, Clear Issues (cancel and confirm) | Seeded; never presses Rescan |
| `site-settings.spec.js` | Footer statement and policy link on the front end, policy URL sanitising, simplified summary position / prompt / shortcode / password / draft leakage, readability grading, save notice focus, Pro-only fields, post-type locks, tabs, highlighter position | Snapshots the whole settings form and restores it in `finally` |
| `fixes.spec.js` | Fixes tab (free vs locked fixes, dependent/required skip-link fields, native validation, save notice), the fixes REST routes (shape, sanitising, unknown fix, unrelated option keys), and front-end effects of the tabindex, title, focus-outline, lang/dir and skip-link fixes | Snapshots each fix through `GET /fixes` and restores it |
| `admin-ui.spec.js` | Admin-bar display modes from the profile screen and keyboard flyouts; dashboard widget counts; meta box tabs by keyboard (arrows wrap, Home/End) | The meta box test waits for the on-load scan to save before pressing keys. The widget test is skipped on SQLite (Playground): see below |

### Seeded specs

`e2e-fixtures.js` stores scan results through `accessibility-checker/v1/post-scan-results/<id>`, the same route the scanner posts to, so the specs above that say "Seeded" exercise the real storage, summary, panel and dismissal code without waiting on a scan. Two rules keep that deterministic: a seeded post is never opened in the block editor (it rescans on load and replaces the rows), and the highlighter is never opened on a post with no stored rows (it starts its own scan).

Its `deletePost()` flushes a post's issues before deleting it: nothing purges on permanent deletion until the orphaned-issues cron runs, so without that every fixture would leave orphaned rows in the site-wide counts.

### Probable bugs (`test.fail`)

Some tests assert behaviour the plugin does not have yet. Each one does its setup with ordinary assertions, then calls `test.fail( true, '<reason>' )` immediately before the assertion that shows the bug, with the reasoning in a comment above that call. So a broken setup still fails the test as usual; only the bug itself is expected to fail. Once the bug is fixed, Playwright reports the test as unexpectedly passing, which is the cue to delete the `test.fail()` line.

### Environment-specific skips

`e2e-helpers.php` exposes `GET edac-e2e/v1/environment`, which reports the database engine. The dashboard widget test uses it to skip itself on SQLite: `Issues_Query::distinct_count()` uses a multi-column `COUNT( DISTINCT … )` that SQLite cannot run. On MySQL, including wp-env, the test runs.

### Shared site state

The scenario specs change site-wide state and put it back in `finally`: the General settings form (every field's value, checked and disabled state), fix options, the role map on the Permissions tab, the admin-bar display mode, and a fixture post type that `POST edac-e2e/v1/fixture-post-type` registers while a test needs one. That is only safe one test at a time, which `workers: 1` in `playwright.config.js` guarantees. Run them in parallel against one site (a wp-env config with more workers, say) and one test can see another's half-made change.

A reused wp-env site must have been booted with this checkout's `e2e-helpers.php`. Global setup checks for every route the file registers, and stops with a message when one is missing rather than letting a spec fail on a 404 halfway through.

## Known gaps these drafts still do not close

Keyboard-only navigation and AT announcements in the modal; the standalone issues page and global-ignore flows; screenshot/visual diffs for the
style hardening; cross-browser (Chromium only); multisite; the PHP 7.4–8.2 matrix (CI
covers that); Pro plugin interactions; responsive/zoom layouts; translated-locale rendering.

## CI

`.github/workflows/e2e-tests.yml` ("E2E Tests") runs the chunks selected from a PR's changed
files via `tests/e2e/chunks.js`, starting one wp-env site per run. Manual dispatch is still
available: set `chunk` to `all`, `auto` (diff against `base_ref`), or a comma-separated list
such as `settings,fixes`. PRs whose changes are ignored by the map (docs, translations only)
skip the job.
