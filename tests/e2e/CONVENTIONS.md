# Spec conventions

The suite is being assembled from more than one batch. These are the rules a spec
must follow to merge cleanly; `COVERAGE.md` is the index and `PROGRESS.md` is the
working state. If a new test breaks one of these, fix the test — not the convention.

## File layout and naming

- One file per surface and area: `<surface>-<area>.spec.js`
  (`highlighter-dismiss`, `admin-settings-scan`, `fixes-frontend`).
- Pro-only assertions live in `pro-paths.spec.js`. Nothing else may assume Pro.
- Shared code lives in exactly three modules; a spec may not import from another spec:
  - `e2e-fixtures.js` — posts, seeded scan data, options/meta with restore, highlighter.
  - `e2e-admin.js` — settings navigation/save/read-back, Pro detection.
  - `helpers.js` — the pre-existing harness (REST nonce, block editor, scan runner).
- One top-level `describe` per file. Nested `describe`s only when a second fixture set
  is genuinely needed; they make the count in `COVERAGE.md` harder to keep honest.

## State

- Options and user meta change through `withOptions()` / `withUserMeta()`. They
  snapshot the real previous value — including "not set" — and restore in `finally`.
  A raw `setOption()` in a test body must be paired with an explicit restore.
- Every mutating spec owns its fixture: create in `beforeAll`, delete in `afterAll`.
  Dismiss/clear/purge change rows, so tests that do those take a per-test fixture.
- Never depend on another file having run, or on row order. Issue ids come from REST.

## Determinism

- No `waitForTimeout()`. Wait on a REST response, an element state, or a mutation the
  app performs (a class, an attribute, a live-region write).
- Prefer `seedIssues()` over a real scan. Real scans belong only in `scanner-rules`
  and the rescan cases, where detection is the subject.
- When waiting for an AJAX effect, wait on the effect (element hidden, class added),
  not on "any `admin-ajax.php` 200" — WP heartbeat satisfies that one.
- If an option has a default in code, set it explicitly before asserting on it, or the
  test is asserting the bed's history rather than the behaviour.

## Assertions

- Assert the effect, not existence. "The field is visible" is only acceptable when
  the field's presence is the contract (a contributed settings field, for example) —
  and even then, one listing test per screen, not one per field.
- Every test must fail if the behaviour is removed. If you cannot name the change that
  would turn it red, it is not a test.
- Prefer one strong test over three thin ones. Consolidate.
- Assert what the user gets: stored rows for persistence, rendered markup for output,
  the mutation for AJAX.

## Selectors

- Grep the token in `includes/`, `admin/`, `src/`, `partials/` before using it.
- Runtime-assembled ids (`edac-perm-${role}-${cap}`, `${post_type}-errors`,
  `edac_fix_${slug}`) are acceptable — record them in `COVERAGE.md` so the next
  selector audit does not flag them.
- WordPress core selectors (`#submit`, `.nav-tab`, `.components-snackbar`,
  `#wp-admin-bar-*`, `.health-check-*`) are fine; note them the same way.
- Never match on a menu id that belongs to Pro; match its `href` slug instead.

## Environment assumptions

- Single site. No multisite, no WP-CLI, no second user/role, no external plugins.
- Free plugin unless the test is in `pro-paths.spec.js` and skips cleanly.
- Beds on a loopback host take the `ISSUE_LOCAL` branch of the Reports tab; assert
  that branch, or skip explicitly when the host is not loopback.

## Keeping the index honest

- After a batch, update the row count for each touched file in `COVERAGE.md` and the
  total. Count with a script, not by eye:

  ```bash
  node -e "const fs=require('fs'),g=require('fs').readdirSync('tests/e2e');let t=0;
  for(const f of g.filter(f=>f.endsWith('.spec.js')))t+=(fs.readFileSync('tests/e2e/'+f,'utf8')
  .match(/^\s*test\(\s*['\"\`]/gm)||[]).length;console.log(t)"
  ```

  The loop-generated tests in `admin-screens.spec.js` count once in that script but
  run nine times; the total in `COVERAGE.md` states both numbers.
- Duplicate titles inside a file are a merge smell; rename.
- A test that is skipped on the target bed is not coverage. Say why in the title or
  the comment, and record it under "Deliberately not covered" if it can never run here.

## Merge checklist for an incoming batch

1. `./node_modules/.bin/eslint tests/e2e/*.js` — clean.
2. Imports resolve: every name destructured from the three shared modules exists.
3. Selector check: no unknown id/class; runtime ids recorded.
4. No `waitForTimeout`; mutating tests restore state.
5. Pro-only tests skip when Pro is not installed (`isProInstalled()`).
6. `COVERAGE.md` rows and total updated; slow tests listed.
7. Audit pass on the new file: would each test fail on a broken build?
