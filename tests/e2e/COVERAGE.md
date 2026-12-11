# E2E coverage index

What the Playwright suite under `tests/e2e/` proves, what it deliberately does not,
and which files cost real time to run. Written to be read before adding a test, so
new coverage lands in the right file instead of duplicating an existing one.

Counts are `test()` declarations and were last verified by script, not by eye.

## Harness contract

Two shared modules carry every new spec:

- **`e2e-fixtures.js`** — repository access. Creates/deletes posts over core REST,
  seeds scan data through the plugin's own `post-scan-results` endpoint, writes
  options and user meta through the test-only routes in `e2e-helpers.php`, and
  opens the highlighter. Every mutating helper has a restoring counterpart:
  `withOptions()` / `withUserMeta()` snapshot the previous value — including "not
  set" — and put it back in `finally`.
- **`e2e-admin.js`** — settings-screen helpers: navigate to a tab, submit the
  Settings API form, read an option back, assert the page carries no PHP
  diagnostics.

Rules the specs follow, because the test site is shared between tests and
between runs:

1. No `waitForTimeout()`. Every wait is on a real signal: a REST response, an
   element state, a mutation the app performs, or a Playwright auto-waiting
   assertion. (Verified: zero occurrences in the new files.)
2. Prefer **seeded** scan data over a real scan. A real scan makes the test depend
   on axe-core, the theme's CSS and page timing; `post-scan-results` writes the same
   rows and summary meta in milliseconds.
3. Use the scanner for real only in `scanner-rules.spec.js` and the three rescan
   tests, where detection is the thing under test.
4. Mutating tests take a per-test fixture. Dismiss, clear and purge change stored
   rows, so a shared fixture would make the file order-dependent.
5. Issue ids come from the REST rows, never from list position.

`tests/e2e/e2e-helpers.php` also gained an options/meta allowlist and an issue-row
reader/reset. The allowlist is intentional: a test-only route that writes any
option is a remote option-write primitive. Add keys there deliberately.

## New files

| File | Tests | Runtime | Proves |
|---|---|---|---|
| `highlighter-panel.spec.js` | 20 | fast | Panel chrome, dialog semantics, focus in/out, Escape, summary counts, pagination, description, code toggle, empty state, live region |
| `highlighter-matching.spec.js` | 25 | fast | Selector → ancestry → normalised-HTML match order, unmatched/hidden notices, selected classes, min-width/height helpers, next/prev wrap, duplicate elements, landmark highlighting |
| `highlighter-dismiss.spec.js` | 18 | medium | Dismiss disclosure, reasons, comment, stored-row effect, dismissed state, reopen, comment sanitising, failure path, focus and announcements |
| `highlighter-menu.spec.js` | 16 | medium | `role="menu"` keyboard contract, move/dock/disable-styles, Clear Issues confirmation + stored effect, Rescan announcements |
| `highlighter-keyboard.spec.js` | 15 | medium | Keyboard-only reachability and activation of every panel control, focus trap, radio arrow keys |
| `highlighter-interactions.spec.js` | 10 | **slow** | Stacked markers on one element, panel drag/reset, docking margins, dismissed issue by URL, rescan after content change |
| `highlighter-security.spec.js` | 8 | medium | Password-protected posts, non-scannable types, logged-out visitors, scanner iframe mode, unauthenticated REST refusal |
| `highlighter-description-rules.spec.js` | 8 | fast | Warning rules: Needs Review badge, marker style, severity badges (medium/low), WCAG criterion text, warning breakdown |
| `highlighter-fixes-modal.spec.js` | 16 | medium | Fix settings dialog: open from description, fields, background aria-hidden, focus trap/return, Escape, save payload, success/error states |
| `scanner-rules.spec.js` | 25 | **slow** | Real axe detections across images, links, structure, forms/ARIA — plus clean-control cases that must not flag |
| `admin-settings-scan.spec.js` | 6 | fast | Post-type selection and persistence, scan-speed/archive/taxonomy controls locked on free, upsell wrappers, save notice |
| `admin-settings-content.spec.js` | 14 | fast | Simplified summary prompt/position/manual snippet; footer statement enablement, preview, and real `wp_footer` output |
| `admin-settings-system.spec.js` | 21 | medium | Delete-data, metabox toggle, highlighter position, tab shell, Fixes/Permissions/Reports tabs, permissions picker behaviour |
| `admin-settings-sanitise.spec.js` | 4 | fast | Save-time sanitising on the General tab: unsupported post types dropped from a tampered POST, an empty selection purges every scannable type's rows (this spec's own page and post fixtures) and re-renders unchecked, a `javascript:` policy URL discarded, markup stripped from a policy URL |
| `admin-posttype-purge.spec.js` | 6 | medium | Deselecting a post type deletes only that type's scan data and summary meta; re-selecting does not restore it |
| `admin-fixes-settings.spec.js` | 2 | fast | Fixes tab fields contributed by fifteen classes, saving a fix, rescan warning, pro-only fix disabled |
| `fixes-frontend.spec.js` | 13 | medium | Eight front-end fixes on and off: skip link, new-window warning, target removal, tabindex, lang/dir, viewport, underline, empty search |
| `simplified-summary.spec.js` | 3 | fast | Summary inserted before/after, suppressed by `none` prompt and manual placement, heading/text, sanitising |
| `admin-welcome.spec.js` | 13 | fast | Version matches the plugin header, quick start/docs/support links, pro callout, dismissible upsell banner |
| `admin-dashboard-widget.spec.js` | 16 | medium | Widget fills from `/scans-stats`; URL/error/warning counts from a seeded fixture; per-post-type table; upgrade modal dismissal |
| `admin-notices-toolbar-plugins.spec.js` | 23 | fast | Review notice actions and stored option, seasonal notices suppressed, admin-bar menu/items/modes, plugins row links and version |
| `admin-site-health.spec.js` | 12 | medium | Three direct tests' statuses derived from actual stats, badge, debug section values |
| `admin-ajax-panels.spec.js` | 14 | fast | `details`/`summary`/`readability` payloads, grouped markup, highlight links, ignore controls, error codes `-1`/`-2`, dismissed comment |
| `admin-screens.spec.js` | 9 | fast | Every plugin screen (incl. tabs, Site Health, profile) loads 200 with no PHP diagnostics |
| `admin-notice-suppression.spec.js` | 6 | fast | Third-party notices removed on plugin screens, the plugin's own review notice survives |
| `admin-keyboard.spec.js` | 14 | medium | Tab/Enter/Space/arrows on tabs, fields, save button, notices, banner, widget modal, permissions picker, Site Health accordion, label audit |
| `admin-details-ignore.spec.js` | 6 | **slow** | Server-rendered ignore panel in the Details tab: expand, reasons, comment, dismiss/reopen, stored flag |
| `block-editor-metabox.spec.js` | 17 | **slow** | Tab widget semantics and arrows/Home/End, readability panel, Details rule list and highlight links, Clear Issues confirmation + stored effect |
| `rest-contract.spec.js` | 14 | medium | Auth matrix, scan payload validation, failure refusal (422), stale-row purge, dismiss/undismiss storage, clear-issues scoping |
| `admin-ui.spec.js` | 7 | medium | Admin-bar display modes and flyout keyboard, dashboard widget per-post-type counts, meta box tabs by keyboard |
| `dismiss-api.spec.js` | 17 | fast | Dismiss endpoint: who/when/why/comment storage, reopen, invalid action and reason handling, comment sanitising, large-batch capability |
| `fixes.spec.js` | 24 | medium | Fixes REST route and tab: free vs locked fixes, saving, rescan reminder, skip link and fix-field behaviour |
| `highlighter-panel-flows.spec.js` | 18 | medium | Panel as an administrator uses it: stored issues, markers, Next/Previous, deep links, menu, Disable Styles, docking, dismiss/reopen, Clear Issues |
| `roles.spec.js` | 27 | medium | Per-role visibility and permissions: admin menu, meta box, dismiss by role, logged-out visitors |
| `scan-results-api.spec.js` | 25 | fast | post-scan-results contract: grouping, stored selector/markup, failed and unknown inputs, stale-row purge, clear-issues |
| `site-settings.spec.js` | 25 | medium | Settings behaviour: tabs, statement and policy link, simplified summary position/prompt/shortcode, highlighter side |
| `pro-paths.spec.js` | 17 | skipped on free | Pro-only surfaces, each skipped cleanly when Pro is absent |

Total: **472** `test()` declarations across the 30 files above, **480** runs — the
`admin-screens.spec.js` loop declaration runs nine times and the counter sees it once.

## Slow files

These boot a real editor or run a real scan; they are the ones to `--grep-invert`
while iterating:

```bash
npx playwright test --config tests/e2e/playwright.config.js --grep-invert "block editor|Rescan|rescan|scanner"
```

- `block-editor-metabox.spec.js` and `admin-details-ignore.spec.js` — editor boot per test.
- `scanner-rules.spec.js` — one axe run per test.
- Rescan cases in `highlighter-menu.spec.js` and `highlighter-interactions.spec.js`.

## Deliberately not covered

Confirmed with the maintainer as out of scope for this bed:

- **Multisite** — no second site in the instance.
- **WP-CLI** — not available.
- **Non-admin roles** (contributor/editor/author capability paths) — no second
  users; capability enforcement is tested at the REST permission layer instead.
- **External plugins** — no Elementor/WooCommerce installs. (The pre-existing
  `elementor.spec.js` still covers that integration where it exists.)
- **Visual regression, cross-browser, responsive/zoom, translations** — excluded by
  request; keyboard and ARIA are in scope instead.

Also not covered because it needs infrastructure this bed does not have: uninstall
behaviour (`uninstall.php`), email deliverability, remote meetup/opt-in HTTP calls
(the UI is tested; the network payload is not), and the PHP 7.4–8.2 matrix (CI's job).

## Selector provenance

Every selector in the new specs was checked against the plugin source by script:
179 distinct id/class tokens, with 37 not found literally. Those 37 are accounted
for as:

- fixture markup defined in the spec itself;
- ids assembled at runtime (`edac-perm-${role}-${cap}`,
  `edac-highlight-dismiss-reason-${index}`, `edac_post_types_${type}`,
  `edac_fix_${slug}`, `${post_type}-errors`, `edac-badge--${rule_type}`,
  `${classPrefix}-tooltip`, `edac-admin-toolbar-display-${value}`);
- WordPress core markup (`#submit`, `.nav-tab`, `.notice-success`,
  `.components-snackbar`, `#wp-admin-bar-*`, `.health-check-accordion-*`,
  `.post-password-form`).

One selector was changed because of this check: the Pro admin-bar shortcut is now
matched by `href` rather than by menu id, since the id belongs to Pro.

## Audit of the first pass

Reviewing the first batch before adding more found two tests that would have been
worse than useless:

- A "does not flag an image with alt text" case asserted the *page-wide* rule set
  did not contain `img_alt_empty` on a page that deliberately contains an
  empty-alt image. It would have failed for the wrong reason. Now scoped to the
  specific element's findings.
- A Site Health case asserted a regex matching both possible labels — a tautology.
  Now derived from `/scans-stats`.

Also replaced: a duplicated HTML-fallback case (now a genuinely different input —
attribute order and whitespace), and a redundant third "settings saved" test.

Third pass (scheduled audit, findings verified against source): three reports-tab
tests could never pass on a loopback bed — the licence form only renders outside the
`ISSUE_LOCAL` branch — and were replaced with the local-site contract and an
exclusivity check; the permissions role count was 6 where the page renders 5
(administrators are filtered out); the "default" metabox test now sets the option
first; the welcome page's duplicate PHP-diagnostics test was dropped; pro upsell
tests now skip on a Pro bed; and the banner-dismiss test waits on the UI mutation
instead of any admin-ajax 200 (heartbeat satisfied that).

Second pass, same rule applied: seven separate "the X field is listed" tests in the
Fixes tab collapsed into one listing test (they could not fail independently), the
welcome page's standalone "documentation button exists" merged into the links test,
three "section is present" tests now assert the section's copy or control grouping,
and the Clear-Issues **cancel** test now asserts the issue counts rather than the
presence of a marker (which was true whether or not the clear ran).

Fourth pass (scheduled audit of `highlighter-menu` + `highlighter-dismiss`): two menu
tests re-navigated with `openMenu()` after changing panel state, so they asserted the
post-reload default and could never pass; one could not click its own second action
because each menu item closes the menu; "clearing issues hides the issue markers" ran
after the clear test had already emptied the shared fixture, so it could not fail (its
marker assertion moved into the confirm test); the Clear-Issues tests now own a
fixture each; the dismiss-reopen test stopped relying on `toBeHidden()` (true for an
absent element) and asserts the state swap; the free-only global-dismiss test now
skips on a Pro bed; two thin reason tests merged into one. Menu 26 → 24, dismiss
25 → 24.
