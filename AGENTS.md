# AGENTS.md

Guidance for coding agents working in this repository. `CLAUDE.md` imports this file, so Claude Code, Codex and anything else that reads `AGENTS.md` all get the same instructions — keep this file self-contained and edit it here rather than adding a second copy.

## Project

WordPress plugin (Equalize Digital) for in-post accessibility scanning and WCAG auditing, powered by axe-core with custom rules. Free version on WordPress.org; Pro adds features.

- PHP ≥ 7.4 — no PHP 8-only syntax. WP minimum: see `readme.txt`.
- Text domain: `accessibility-checker`
- Namespaces: PSR-4 `EqualizeDigital\AccessibilityChecker\` → `includes/classes/`, `…\Admin\` → `admin/`. Legacy classmap: `admin/`, `includes/classes/`, `includes/deprecated/`. Main class: `EDAC\Inc\Plugin` (`includes/classes/class-plugin.php`).
- Prefixes: constants `EDAC_`/`EDACP_`; hooks, options, globals `edac_`/`edacp_` (pro). Never add unprefixed ones.
- Pro gating: `edac_is_pro()` — requires `EDACP_VERSION` defined and `EDAC_KEY_VALID` defined + truthy (set from the `edacp_license_status` option).

## Commands

```bash
npm run build | dev              # webpack prod / watch
npm run build:rules              # regenerate the rule data from src/rules/ (commit the result)
npm run lint                     # phpcs + eslint + stylelint (all three)
npm run lint:php[:fix]           # phpcs / phpcbf
npm run lint:js[:fix]            # wp-scripts eslint
npm run lint:css[:fix]           # wp-scripts stylelint
npm run phpstan
npm run test:jest
npm run test:php                 # set up docker WP test env (once/refresh)
npm run test:php:run             # run PHPUnit in container
npm run test:php:coverage        # PHPUnit with clover + html coverage
npm run test:php:stop
docker compose exec phpunit vendor/bin/phpunit --filter <name>   # single test
npm run dist                     # distribution zip (swaps composer to no-dev; don't run casually)
composer generate-hooks-docs     # regenerate docs/hooks.md
composer lint                    # parallel-lint syntax check
```

`npm install` runs `postinstall` → `patch-package && ./scripts/prepare.sh`.

## Architecture

- `accessibility-checker.php` — constants, composer autoload, `new Plugin()`, requires legacy procedural files in `includes/` (`helper-functions.php`, `options-page.php`, …). Admin vs frontend split via `is_admin()`. Also defines `edac_register_rules()`.
- `includes/classes/` — `Rules/`, `Fixes/`, `Blocks/`, `Capabilities/`, `Shortcodes/`, `MyDot/`, `SystemInfo/`, `WPCLI/`, plus legacy `class-*.php` at the top level (`class-plugin.php`, `class-rest-api.php`, `class-summary-generator.php`, `class-simplified-summary.php`, `class-admin-toolbar.php`, `class-enqueue-frontend.php`, `class-lazyload-filter.php`, `class-accessibility-statement.php`).
- `admin/` — legacy `class-*.php` = `EDAC\Admin`; PSR-4 CamelCase = `EqualizeDigital\…\Admin\`. Subdirectories: `AdminPage/`, `site-health/`, `opt-in/`, `css/`, `js/`.
- `partials/` — PHP templates.
- `src/` → webpack → `build/`, one bundle per entry: `admin`, `editorApp`, `pageScanner` (scan engine), `frontendHighlighterApp`, `frontendFixes`, `emailOptIn`, `sidebar`, `issueModal`, `sharedComponents`, `srOnlyFormat`, `simplifiedSummaryBlock`. `src/common/` holds shared code but is not itself an entry. `@wordpress/*` packages are externalized in `webpack.config.js`.

### Rules

Rules run client-side via a customized axe-core scan (`src/pageScanner`). Each rule has a **rule file** (`src/rules/<slug>.json`) with the user-facing metadata (title, summary, how-to-fix, WCAG mapping, severity). Custom rules also have a **JS rule definition** and one or more **JS checks**; stock axe-core rules don't.

- `edac_register_rules()` → `RuleRegistry::load_rules()` (returns the generated `includes/classes/Rules/rules.php`), filterable by `edac_filter_register_rules`.
- Fixes register on `plugins_loaded` priority 20; code adding fixes must hook below 20.
- `npm run build:rules` generates `includes/classes/Rules/rules.php` and `src/pageScanner/config/axe-rules.json` (the stock axe-core rules to run, with the impact for their severity). Commit both, never edit them; a Jest test fails when they are out of date. It is PHP with literal strings because WordPress.org finds no translatable strings in JSON.
- **A JS rule's `id` must equal its rule file's name (the `slug`), or be listed in its `combines`** — otherwise results never map to the metadata. IDs and rule files are `snake_case`; JS filenames are `kebab-case`. The JS rule's `impact` must match the severity (1 critical, 2 serious, 3 moderate, 4 minor); a Jest test checks it.

A rule file:

- Always needs `how_to_fix` and `affected_disabilities` (values from the `AffectedDisabilities` constants), and `title`, `rule_type` (`error`/`warning`), `severity` (1–4, lower = more severe), `wcag`, `summary`, `summary_plural` and `info_url` unless axe-core fills them in. Optional: `why_it_matters`, `references`, `fixes` (slugs), `viewable`, `combines` (scanner rule IDs reported as this rule).
- Put code in backticks and other text that translators must not change in braces: ``Use `lang`.``, `At most {300} characters.` They become numbered placeholders. ``{2:`lang`}`` sets the number, which only exists to keep the strings that are already translated.
- Changing a text discards its translations.

Adding a **stock axe-core rule** takes one file, `src/rules/example_rule.json`, with the axe ID in `combines`, `how_to_fix` and `affected_disabilities`. Everything else defaults to what axe-core says; write your own where that isn't good enough. `wcag` has no default for best-practice rules and must be a number from `includes/wcag.php`. Then run `npm run build:rules` and add a Jest test.

Adding a **custom rule** `example_rule` touches four places:

1. `src/pageScanner/rules/example-rule.js` — default-exports an axe rule object: `id`, `selector`, `excludeHidden`, `tags`, `all`/`any`/`none`, `metadata`.
2. `src/pageScanner/checks/example-check.js` — default-exports `{ id, evaluate( node ) }`. `evaluate` runs per matched node on every scan, so keep it fast and hoist constant lookups out of loops.
3. `src/pageScanner/config/rules.js` — import both, add the rule to `rulesArray` and the check to `checksArray`. `customRuleIdsArray` derives from `rulesArray`; stock axe-core rules come from `axe-rules.json` instead.
4. `src/rules/example_rule.json` — see above; copy an existing one (e.g. `img_alt_empty.json`). Then `npm run build:rules`.

Then: Jest tests in `tests/jest/rules/` — one file per rule, importing the rule from `../../../src/pageScanner/rules/<rule>.js` and its check file or files from `../../../src/pageScanner/checks/` by their actual paths. Do not derive the check name from the rule: most don't match (`possible-heading.js` uses `checks/paragraph-styled-as-header.js`) and one rule can use several checks. Checks have no test directory of their own; a check is covered through its rule's test. Cover both fixtures that should flag *and* ones that should pass — false-positive regressions are the common failure here. Name the file in camelCase after the rule file you changed (`src/pageScanner/rules/img-alt-empty.js` → `tests/jest/rules/imgAltEmpty.test.js`). Not every existing rule test matches its source file name, so never infer coverage from a filename match. `tests/phpunit/RegisterRulesTest.php` validates the generated rule data. `npm run build` before the rule appears on a running site.

Fixable issues are a separate system: `includes/classes/Fixes/` (`FixesManager`, `FixInterface`) plus front-end JS in `src/frontendFixes/`. A rule does not need a fix.

Other plugins add panels to the issue details modal (`src/issueModal/`, opened from the sidebar and the metabox) with the `edac.issueModal.panels` filter from `@wordpress/hooks`: each panel is `{ name, render( context ) }`, shown before the fix and dismiss panels with `data-section="ext-<name>"`, and `context` holds `issue`, `rule`, `postId` (the one `window.edacIssueModal.open()` was given, else the block editor's), `onClose` and `requestRescan` (rescans when the modal closes). `src/issueModal/extensions.js` keeps only well-formed panels, one per name, and an error boundary keeps a failing panel from taking the modal down. Changing the filter's name or the context is a breaking change for Pro, which adds its AI fix panel this way.

The issue details modal (`src/issueModal/`, `window.edacIssueModal.open()`) opens from the block editor sidebar and from the metabox's issue buttons (`src/admin/details/open-issue-details.js`, which loads the issue and its rule from `/sidebar-data/{post}`): Details opens it at the top, Dismiss and Fix at its dismiss and fix sections. The metabox has no dismiss panel or fix dialog of its own; dismissing and fix settings happen in the modal, and once the list reloads (after a dismiss, or after the rescan a saved fix setting asks for, which carries the opener's context on `edac-scan-requested`; `src/admin/details/rescan-focus.js`) focus goes back to the button that opened the modal, on the Details tab. Its buttons stay hidden until the modal is there: the modal's script dispatches `edac-issue-modal-ready` on `window` when it defines `window.edacIssueModal`, and the metabox shows them then; if it has not after `MODAL_WAIT_MS`, the Details tab says so in a `role="status"` note. `ignoreSubmit()`, `initFixButtonEventHandlers()` (the Thickbox fix dialog) and `IgnoreUI::render_ignore_panel()` (deprecated in 1.55.0) are kept only for the log and issues pages of Pro 1.x. It must work without the block editor: it reads the `core/editor` store only when that store exists, takes `viewLink` (and `postId`) when opened, and gets its settings as `edac_sidebar_app` from `Enqueue_Admin::get_issue_modal_settings()` — through the sidebar in the block editor, and localized on the modal's own script in the Classic editor.

The simplified summary is plain text unless a plugin allows formatting. `SummaryContent` (`includes/classes/SimplifiedSummary/`) cleans, scores and converts it; use it instead of reading or grading the meta yourself. Pro allows a few tags with the `edac_filter_simplified_summary_allowed_html` filter and adds its editor, in the sidebar and in the metabox, with the `edac.simplifiedSummary.editor` JS filter (`src/common/simplifiedSummary/editor.js` documents what it is passed). Changing either is a breaking change for Pro. A formatted summary outlives the plugin that allowed it: it is still displayed with its formatting, and the plain text field shows its words with a warning that saving removes the formatting.

## Standards (enforced — do not deviate)

- PHP: WPCS + WordPress-VIP-Go (`phpcs.xml`). Tabs. Full docblocks. New classes: PSR-4 CamelCase; register hooks in `init()`/`init_hooks()`, never in constructors (legacy violators exist — don't copy, don't refactor unprompted).
- JS: `@wordpress/eslint-plugin`. Tabs. React in `sidebar/`, `issueModal/`, `sharedComponents/`.
- i18n: every user-facing string translatable, `accessibility-checker` domain, escaped on output; `// translators:` comment on every sprintf placeholder. JS: `wp.i18n`.
- UI must meet WCAG 2.2 AA: focus management, keyboard nav, ARIA, semantic HTML.

## Testing & CI (required)

Which checks apply:

| Change | Run |
|---|---|
| JS in `src/` | `npm run test:jest`, `npm run lint:js` |
| CSS/SCSS | `npm run lint:css` |
| PHP anywhere | PHPUnit (docker), `npm run lint:php`, `npm run phpstan` |
| Rule files (`src/rules/`) | `npm run build:rules`, Jest, PHPUnit `RegisterRulesTest` |
| Hooks added/renamed | `composer generate-hooks-docs` — `verify-hooks-docs.yml` runs it weekly and opens a PR if `docs/hooks.md` is stale; no check fails |

- PHPUnit runs in docker against the WP test suite: `npm run test:php` once to set up, then `test:php:run`, `test:php:stop`. Tests in `tests/phpunit/`; PSR-4 helpers under `EqualizeDigital\AccessibilityChecker\Tests\TestHelpers\`.
- Jest config at `tests/jest/jest.config.js`. `@wordpress/*` imports need explicit `moduleNameMapper` entries — a missing one surfaces as "Cannot find module '@wordpress/…'", and the mapper regexes must be anchored to avoid subpath mismatches.
- Jest tests live beside their area: `tests/jest/rules/` (pageScanner rules), `tests/jest/pageScanner/` (`context.test.js` and `helpers/`), and same-named directories for the other `src/` entries — `admin`, `emailOptIn`, `frontendFixes`, `frontendHighlighterApp`, `issueModal`, `sharedComponents`, `simplifiedSummaryBlock`. Shared helpers and fixtures: `tests/jest/helpers/`, `tests/jest/utils/`, `tests/jest/__mocks__/`, `tests/jest/mock-assets/`. `testMatch` is `**/*.test.js`.
- E2E: Playwright specs in `tests/e2e/` run against WordPress Playground (`npm run test:e2e`; needs Chrome, Node 22/24, and a fresh `npm run build`). CI runs them only via the manual `e2e-tests.yml` workflow. See `tests/e2e/README.md`.
- Bug fixes need a regression test. Run the checks covering your change before pushing.
- CI mirrors local: `phpunit.yml`, `jest-tests.yml`, `lint-php.yml`, `lint-js.yml`, `cs.yml`, `code-coverage-and-coveralls.yml`, `verify-hooks-docs.yml`, `deploy-on-release-*`. If CI fails where local passed, check the PHP-version matrix first — `verify-hooks-docs.yml` only opens a PR, so it can never be the red job.

## Workflow

- Base branch for feature/fix PRs: **`develop`** (not `main`). Releases go through `release/x.y.z` branches.
- Branch names: `<firstname>/<linear-id>-<kebab-slug>` for Linear-tracked work, `<firstname>/no-issue/<slug>` otherwise. Automation uses `automation/…` or `claude/…`.
- Conventional commits (`fix:`, `feat:`, `perf:`, `refactor:`, `chore:`, `docs:`, `test:`). Imperative, lower-case after the prefix, no trailing period.
- PR title when Linear-tracked: `PRO-1234: fix: <description>`. Fill in the checklist in `.github/PULL_REQUEST_TEMPLATE.md` — link the issue and cover the change with tests.
- Wait for CI to go green, CodeRabbit's check included, before treating a PR as review-ready.
- Review comments: reply to each one you act on with the commit hash and a one-line description of the fix. Disagree in a reply with reasoning rather than silently. Never resolve a thread without a reply.
- Commit lock files only when changing dependencies.
