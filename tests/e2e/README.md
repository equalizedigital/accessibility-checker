# Playwright specs — Accessibility Checker

Written from a manual test wave against `release/1.50.0` in WordPress Playground. The suite now runs against wp-env.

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
3. Build the plugin assets (wp-env mounts this checkout, `build/` included):
   `npm install && npm run build`
4. Nothing else — `global-setup.js` starts wp-env itself.

## Running

```bash
npm run test:e2e
```

or directly:

```bash
npx playwright test --config tests/e2e/playwright.config.js
```

`.wp-env.json` at the repo root defines the site: this checkout and Elementor, active, with
`e2e-helpers.php` mapped in as a mu-plugin. `global-setup.js` starts it, turns on pretty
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
The first start downloads Docker images and WordPress, so it takes several minutes. Playwright
stays on one worker: the specs share one site and some change site options. Timeouts can be
scaled with `E2E_SLOW`; Elementor's editor has its own `E2E_EDITOR_TIMEOUT` (default 240s).

## What each spec covers

| Spec | Covers | Notes |
|------|--------|-------|
| `highlighter.spec.js` | Panel renders with its controls (front end and inside the Elementor preview); description renders title / WCAG link / severity badge; the scan still reports the expected rules on a page with known issues; no `elementor-clickable` on a published page | The last one is the negative case for the clickable-links fix |
| `elementor.spec.js` | The editor↔preview wiring: `after:save` triggers a rescan; autosave does **not**; the listener detaches on `pagehide`; the listener survives a slow editor init; the scan is scoped to the page edit area | Only the scan-scope case runs — the other four are `test.fixme`, see the comments in-file. The save/rescan case is fixme'd for an environment reason, not a product bug: Elementor 4.3.1 (seen under the earlier Playground setup) crashes inside its own `beforeSave` hook under WordPress Playground. Not retried on wp-env |
| `email-opt-in.spec.js` | Modal opens with dialog semantics and an inert background, and restores on close | Mirrors the PRO-1013 / dialog-semantics changes. Resets the user's seen-modal meta first through a test-only REST route (`e2e-helpers.php`, mapped in as a mu-plugin by `.wp-env.json`). That route hands back what it found and the spec puts it back in `afterEach` (`restoreOptIn()`), so a reused instance keeps the admin's own opt-in state |
| `gutenberg.spec.js` | Block editor: the meta box Details tab lists the fixture's known rules; the sidebar opens from the header and reports problems; saving triggers a rescan and refetches sidebar data | The Meta Boxes pane starts collapsed (`expandMetaBoxes()` opens it by keyboard — the resize handle blocks a click). The panel falls back to the Summary tab when scan data arrives, so the Details test retries click + assertion together. Every editor open turns off the WordPress onboarding guide (`dismissWelcomeGuide()`): on an instance whose admin never closed it, it opens over the canvas and the editor behind it is inert, so nothing in it can be clicked |
| `settings.spec.js` | A checkbox and a radio persist across a save; "Block Editor Metabox" off and a post type unchecked each remove the meta box from the editor | Each test reads what the option was and restores it in `finally` — the site is shared. Unchecking a post type purges that post type's saved scan data site-wide, so that test is skipped unless this run booted the instance itself |
| `dismiss.spec.js` | Dismiss an issue from the Details tab with a reason and comment; it persists across a reload; undoing restores it | Posts to the REST `dismiss-issue/<id>` route, not admin-ajax |
| `admin.spec.js` | Admin pages load clean (no PHP notices/fatals); the Meetup link points at the DFW group | Cheap, catches activation-level regressions |

## Known gaps these drafts still do not close

Keyboard-only navigation and AT announcements in the modal; the standalone issues page and global-ignore flows; screenshot/visual diffs for the
style hardening; cross-browser (Chromium only); multisite; the PHP 7.4–8.2 matrix (CI
covers that); Pro plugin interactions; responsive/zoom layouts; translated-locale rendering.

## CI

A manually-triggered workflow (`.github/workflows/e2e-tests.yml`, "E2E Tests" in the
Actions tab → "Run workflow") runs this suite. It is not on the standard PR/push triggers —
the suite is slow, so it stays opt-in rather than running on every push.
