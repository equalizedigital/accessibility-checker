# Playwright specs — Accessibility Checker

Written from a manual test wave against `release/1.50.0` in WordPress Playground.

## Why a separate suite

`tests/jest` covers each changed module in isolation — mocked DOM, mocked `elementor`,
mocked Thickbox. Everything here is the integration layer those tests structurally cannot
reach: a real editor, a real published page, a real modal, a real HTTP request.

## Prerequisites

1. **Node 22 or 24.** `@wp-playground/cli` runs PHP as WASM via `--experimental-wasm-jspi`,
   which is not yet reliable on very new Node majors (Node 26 has been seen failing to
   find/build a matching native binary). If `nvm` is installed, `nvm use 22` before
   running the suite.
2. **Google Chrome installed.** `playwright.config.js` and `global-setup.js` both pin
   `channel: 'chrome'` (the system browser) rather than Playwright's own bundled
   Chromium, so there is nothing to `playwright install` — but Chrome itself has to
   already be on the machine. This also sidesteps Playwright's bundled Chromium not
   supporting some older Linux distros.
3. Build the plugin assets (the Playground mount serves `build/`):
   `npm install && npm run build`
4. Nothing else — `global-setup.js` boots WordPress Playground itself.

## Running

```bash
npm run test:e2e
```

or directly:

```bash
E2E_BASE_URL=http://127.0.0.1:9400 npx playwright test --config tests/e2e/playwright.config.js
```

`global-setup.js` starts the Playground CLI (PHP-WASM in Node) with a blueprint that
installs Elementor and mounts this working copy, waits for it to be ready, and saves a
logged-in storage state to `.auth/admin.json`.

If something already answers on the base URL, that instance is reused and the blueprint is
skipped — useful while iterating, since a boot costs 2–3 minutes. Two things follow from
reusing one:

- An instance booted before `e2e-helpers.php` existed has no `edac-e2e/v1` routes, and
  nothing here can install the mu-plugin into a running instance. Setup fails with that
  message rather than letting `resetOptIn()` fail mid-test: stop the instance and run again.
- The post-type purge test in `settings.spec.js` runs only against an instance this run
  booted itself (the `.auth/disposable-instance` marker), because unchecking a post type
  deletes that post type's saved scan data for the whole site.

## Playground tuning

`E2E_PLAYGROUND_VERSION` (default pinned in `global-setup.js`) and `E2E_PLAYGROUND_WORKERS`
(default 6, the minimum Playground recommends) control the CLI. Playwright itself stays on one
worker: the specs share one WordPress instance and some change site options.

## Timings — read this before "fixing" a timeout

Playground runs PHP as WASM in Node. On a Raspberry Pi a single admin page load takes
**5–20s**, and booting with Elementor takes **2–3 minutes**. The config therefore uses very
generous, env-tunable timeouts, `workers: 1`, and no retries (a retry would just re-pay the
boot cost). If you move this to normal CI hardware, scale `E2E_SLOW` down.

Elementor specifically needs `E2E_EDITOR_TIMEOUT` (default 240s) just to render its editor.

## What each spec covers

`COVERAGE.md` is the index for the expanded suite: per-file counts, runtime tier,
what each file proves, what is deliberately out of scope, and the selector
provenance check. Read it before adding a test — it exists so new coverage lands
instead of duplicating.

The original drafts are below; the suites added alongside them follow the same
harness and use two shared modules: `e2e-fixtures.js` (posts, seeded scan data,
options/meta with restore-in-`finally`, highlighter) and `e2e-admin.js` (settings
screen, save, read-back).

| Spec | Covers | Notes |
|------|--------|-------|
| `highlighter.spec.js` | Panel renders with its controls (front end and inside the Elementor preview); description renders title / WCAG link / severity badge; the scan still reports the expected rules on a page with known issues; no `elementor-clickable` on a published page | The last one is the negative case for the clickable-links fix |
| `elementor.spec.js` | The editor↔preview wiring: `after:save` triggers a rescan; autosave does **not**; the listener detaches on `pagehide`; the listener survives a slow editor init; the scan is scoped to the page edit area | Only the scan-scope case runs — the other four are `test.fixme`, see the comments in-file. The save/rescan case is fixme'd for an environment reason, not a product bug: Elementor 4.3.1 (the version `global-setup.js`'s blueprint installs) crashes inside its own `beforeSave` hook under WordPress Playground |
| `email-opt-in.spec.js` | Modal opens with dialog semantics and an inert background, and restores on close | Mirrors the PRO-1013 / dialog-semantics changes. Resets the user's seen-modal meta first through a test-only REST route (`e2e-helpers.php`, installed as a mu-plugin by `global-setup.js`). That route hands back what it found and the spec puts it back in `afterEach` (`restoreOptIn()`), so a reused instance keeps the admin's own opt-in state |
| `gutenberg.spec.js` | Block editor: the meta box Details tab lists the fixture's known rules; the sidebar opens from the header and reports problems; saving triggers a rescan and refetches sidebar data | The Meta Boxes pane starts collapsed (`expandMetaBoxes()` opens it by keyboard — the resize handle blocks a click). The panel falls back to the Summary tab when scan data arrives, so the Details test retries click + assertion together. Every editor open turns off the WordPress onboarding guide (`dismissWelcomeGuide()`): on an instance whose admin never closed it, it opens over the canvas and the editor behind it is inert, so nothing in it can be clicked |
| `settings.spec.js` | A checkbox and a radio persist across a save; "Block Editor Metabox" off and a post type unchecked each remove the meta box from the editor | Each test reads what the option was and restores it in `finally` — the Playground instance is shared. Unchecking a post type purges that post type's saved scan data site-wide, so that test is skipped unless this run booted the instance itself |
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

`scenario-helpers.js` stores scan results through `accessibility-checker/v1/post-scan-results/<id>`, the same route the scanner posts to, so the specs above that say "Seeded" exercise the real storage, summary, panel and dismissal code without waiting on a scan. Two rules keep that deterministic: a seeded post is never opened in the block editor (it rescans on load and replaces the rows), and the highlighter is never opened on a post with no stored rows (it starts its own scan).

Its `deletePost()` flushes a post's issues before deleting it: nothing purges on permanent deletion until the orphaned-issues cron runs, so without that every fixture would leave orphaned rows in the site-wide counts.

### Probable bugs (`test.fail`)

Some tests assert behaviour the plugin does not have yet. Each one does its setup with ordinary assertions, then calls `test.fail( true, '<reason>' )` immediately before the assertion that shows the bug, with the reasoning in a comment above that call. So a broken setup still fails the test as usual; only the bug itself is expected to fail. Once the bug is fixed, Playwright reports the test as unexpectedly passing, which is the cue to delete the `test.fail()` line.

### Environment-specific skips

`e2e-helpers.php` exposes `GET edac-e2e/v1/environment`, which reports the database engine. The dashboard widget test uses it to skip itself on SQLite (Playground): `Issues_Query::distinct_count()` uses a multi-column `COUNT( DISTINCT … )` that SQLite cannot run. On MySQL, including wp-env, the test runs.

### Shared site state

The scenario specs change site-wide state and put it back in `finally`: the General settings form (every field's value, checked and disabled state), fix options, the role map on the Permissions tab, the admin-bar display mode, and a fixture post type that `POST edac-e2e/v1/fixture-post-type` registers while a test needs one. That is only safe one test at a time, which `workers: 1` in `playwright.config.js` guarantees. Run them in parallel against one site (a wp-env config with more workers, say) and one test can see another's half-made change.

A reused Playground instance must have been booted with this checkout's `e2e-helpers.php`. Global setup checks for every route the file registers, and stops with a message when one is missing rather than letting a spec fail on a 404 halfway through.

## Known gaps these drafts still do not close

Keyboard-only navigation and AT announcements in the modal; the standalone issues page and global-ignore flows; screenshot/visual diffs for the
style hardening; cross-browser (Chromium only); multisite; the PHP 7.4–8.2 matrix (CI
covers that); Pro plugin interactions; responsive/zoom layouts; translated-locale rendering.

## CI

A manually-triggered workflow (`.github/workflows/e2e-tests.yml`, "E2E Tests" in the
Actions tab → "Run workflow") runs this suite. It is not on the standard PR/push triggers —
Elementor's editor boot alone costs 2–3 minutes, so it stays opt-in rather than on every push.
