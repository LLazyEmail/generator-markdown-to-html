# Next-cycle execution plan: generator-markdown-to-html

Status: proposed for Arthur's approval. Snapshot taken on 2026-12-29 (Europe/Kyiv)
against `master` at `953f907`. This file adds no code and changes no existing file.

**Two-minute review:** read [Current state](#1-current-state-snapshot), check the
[merge order](#2-open-pr-merge-order--overlap-audit), and answer the
[open decisions](#4-open-decisions-for-arthur).

## 1. Current state snapshot

| Item | Value on `master` |
| --- | --- |
| Package | `generator-markdown-to-html`, version `1.1.0` (`package.json`) |
| Published? | No. The npm registry returns 404 for the package, the repository has no GitHub releases and no git tags. |
| Default branch | `master` (no `main` branch). No rulesets and no branch protection on `master`. |
| Node | `engines.node` `>=18.0.0`; README says development needs Node 22+. |
| Public API | `src/index.ts`: `markdownToHtml` (named and default export) with options `gfm`, `linkAttributes`, `remarkPlugins`, `rehypePlugins`. |
| Tests on `master` | `tests/index.test.ts`: 12 tests. No coverage provider is installed (`vitest run --coverage` fails with "Cannot find dependency '@vitest/coverage-v8'"). |
| Lint / format | No lint or format script and no `eslint.config.*` / Prettier config, although `eslint`, `@eslint/js` and `typescript-eslint` are devDependencies. |
| `AGENTS.md` | Not on `master`; draft PR #50 adds it. |
| `CHANGELOG.md` | Not on `master`; un-PR'd branch `chore/add-changelog` adds one. |
| Dependency bots | Dependabot (`.github/dependabot.yml`, daily npm, ignores `typescript >=6.1.0`) and Renovate (`renovate.json`, `config:recommended`). |

### Workflows in `.github/workflows/`

| Workflow | Trigger | What it does |
| --- | --- | --- |
| `ci.yml` | push / PR to `master` or `main` | `build-and-test` (typecheck, build, test on Node 22 and 24); `package` (build, `publint --strict`, `attw --pack . --profile node16`, `npm pack`, upload tarball); `smoke-test` (installs the tarball and imports ESM + CJS on Node 18, 20, 22, 24). |
| `publish.yml` | `release: published` | Checks the release tag matches `package.json`, then `npm publish --provenance --access public` using `NPM_TOKEN` (`prepublishOnly` runs typecheck, tests, build). |

### Auto-rebase

LLazyEmail repositories standardize on
`LLazyEmail/pr-rebase/.github/workflows/reusable-auto-rebase.yml`. **This
repository has no auto-rebase workflow.** `LLazyEmail/markdown-regex` already
calls that workflow from its `auto-rebase-prs.yml` at `@v1`. Today all nine open
PRs happen to be 0 commits behind `master` (last `master` commit 2026-11-18), so
nothing is stale yet, but the first merge will put the others behind.

### Health

- Latest CI run on `master` (`953f907`, 2026-11-18): success.
- Local checks on Node 24.24.0: `npm ci`, `npm run typecheck`, `npm run build`,
  `npm test` (12/12), `npm run smoke` (ESM + CJS), `npx publint@0.3.12 --strict`
  and `npx @arethetypeswrong/cli@0.18.5 --pack . --profile node16` all passed.

### Open issues

| Issue | Title | Notes |
| --- | --- | --- |
| #26 | start from there | Body is only a link to a Claude chat; no comments. |
| #2 | Dependency Dashboard | Renovate dashboard; says the repository "currently has no open or pending branches". Its detected-dependency list still shows the pre-TypeScript `node ^12.20.0` / `^14.13.1` / `>=16.0.0` engine range. |

### Branches without a pull request

Five remote branches have commits not on `master` (each 1 commit ahead, 4 behind,
dated 2026-11-06) and were never opened as PRs:

| Branch | Change | Local result merged onto current `master` |
| --- | --- | --- |
| `chore/add-changelog` | Adds `CHANGELOG.md`. Its "Unreleased" section lists "Optional frontmatter stripping" and "Optional HTML sanitization", which are not on `master`. | Merges cleanly; typecheck, build, tests pass. |
| `docs/contributing` | Adds `CONTRIBUTING.md`. | Merges cleanly; checks pass. |
| `docs/sanitization-notes` | README: adds `remarkPlugins` / `rehypePlugins` rows to the options table and a "Security notes" section (replacing the two sanitization bullets under "Notes"). | Merges cleanly with `master` and with #50; checks pass. |
| `feat/frontmatter-support` | Adds `stripFrontmatter` option to `src/index.ts`; no tests. | Merges cleanly with `master` and with #52; checks pass. |
| `feat/optional-sanitize` | Adds `sanitize` option importing `rehype-sanitize`, but `rehype-sanitize` is not added to `package.json`; also downgrades `eslint` to `^10.14.0` and **deletes** the four tests #41 added (images, code blocks, lists, task lists). | Typecheck fails: `Cannot find module 'rehype-sanitize'`; build and tests fail. |

Fifteen other remote branches (`chore/add-license`, `feat/cli`, `test/edge-cases`, …)
point at `a948c23`, which is already contained in `master`, so they hold no unique work.

## 2. Open PR merge order & overlap audit

All nine open PRs are `MERGEABLE` / `CLEAN`, 0 commits behind `master`, and all 7 CI
checks pass on each. Each one was also merged locally onto current `master` and
passed `npm run typecheck` and `npm test`.

| PR | Title | Draft? | Files | CI | Local on `master` |
| --- | --- | --- | --- | --- | --- |
| [#54](https://github.com/LLazyEmail/generator-markdown-to-html/pull/54) | docs,test: add architecture guide and Markdown edge-case tests | draft | `docs/architecture.md`, `tests/markdown-edge-cases.test.ts` | 7/7 | 81/81 pass |
| [#53](https://github.com/LLazyEmail/generator-markdown-to-html/pull/53) | docs: add runnable examples with a smoke test | draft | `examples/01-basic.ts`, `examples/02-link-attributes.ts`, `examples/03-custom-plugins.ts`, `examples/04-batch-files.ts`, `examples/README.md`, `tests/examples.test.ts` | 7/7 | 18/18 pass |
| [#52](https://github.com/LLazyEmail/generator-markdown-to-html/pull/52) | fix: apply linkAttributes to reference-style links | draft | `src/index.ts`, `tests/reference-links.test.ts` | 7/7 | 23/23 pass |
| [#51](https://github.com/LLazyEmail/generator-markdown-to-html/pull/51) | test: cover gfm: false, linkAttributes and custom remark/rehype plugins | draft | `tests/options-and-plugins.test.ts` | 7/7 | 71/71 pass |
| [#50](https://github.com/LLazyEmail/generator-markdown-to-html/pull/50) | docs: add AGENTS.md guide for AI agents | draft | `AGENTS.md`, `README.md` (adds a "For AI agents" section at the end) | 7/7 | 12/12 pass |
| [#49](https://github.com/LLazyEmail/generator-markdown-to-html/pull/49) | chore(deps-dev): bump eslint from 10.15.0 to 10.16.0 | ready | `package.json`, `package-lock.json` | 7/7 | 12/12 pass |
| [#48](https://github.com/LLazyEmail/generator-markdown-to-html/pull/48) | chore(deps-dev): bump vitest from 5.1.0 to 5.1.2 | ready | `package.json`, `package-lock.json` | 7/7 | 12/12 pass |
| [#47](https://github.com/LLazyEmail/generator-markdown-to-html/pull/47) | chore(deps-dev): bump @types/node from 26.6.6 to 26.6.11 | ready | `package.json`, `package-lock.json` | 7/7 | 12/12 pass |
| [#46](https://github.com/LLazyEmail/generator-markdown-to-html/pull/46) | chore(deps-dev): bump typescript-eslint from 8.72.1 to 8.74.0 | ready | `package.json`, `package-lock.json` | 7/7 | 12/12 pass |

### Overlaps found

1. **#52 and #51 conflict in behavior, not in files.** #51 has a test
   "does not currently apply attributes to reference-style links" that pins the
   old behavior. Merging #52 and #51 together in either order merges without a
   textual conflict, but `npm test` then fails with exactly that one test
   (1 failed, 81 passed). #52's description already flags this. Fix: after #52
   lands, update that test in #51 to expect the attributes.
   Verified locally: with #52, #51, #53 and #54 merged and only
   that test (plus its comment) updated, typecheck passes, all 157 tests pass and
   the smoke test passes.
2. **Dependabot PRs share `package.json` / `package-lock.json`.** Pairwise local
   merges: #46+#47, #46+#48, #47+#48 and #48+#49 merge cleanly; #46+#49 conflicts
   in `package-lock.json`, and #47+#49 conflicts in `package.json` and
   `package-lock.json` (adjacent devDependency lines). So #49 needs a Dependabot
   rebase (`@dependabot rebase`) or a lockfile refresh after #46 or #47 merges.
3. **No other file overlap.** #50, #53 and #54 touch files no other open PR touches.
   This plan adds only `docs/plans/next-cycle-execution-plan.md`, which no open PR touches.

### Recommended merge order

1. **#52** (the only source change; unblocks #51).
2. **#51**, after its reference-style link test is updated for #52.
3. **#50** (AGENTS.md).
4. **#53** (runnable examples).
5. **#54** (architecture guide and edge-case tests).
6. **#48**, **#46**, then **#49** (after Dependabot rebases it), then **#47**.
   #48 and #46 merge cleanly in either order; #49 conflicts with #46 (and #47)
   once either is merged, so it needs a rebase before merging.

After steps 1–5 plus the Dependabot PRs (with #51's test updated), the combined
tree should hold 12 + 11 (#52) + 59 (#51) + 6 (#53) + 69 (#54) = 157 tests.

## 3. Next-cycle execution milestones

Each item is one small draft PR. "Files" lists what it would touch.

### Milestone A: clear the open PR queue

| Step | PR | Work | Files |
| --- | --- | --- | --- |
| A1 | existing #52, #50, #53, #54 | Arthur reviews and merges in the order above (drafts must be marked ready first). | none new |
| A2 | existing #51 | After #52 merges, merge `master` into #51 and change "does not currently apply attributes to reference-style links" to expect `target="_blank"` on `[docs][ref]`, `[ref][]` and `[ref]`. Also update the comment above it, which says reference links "currently render without the extra attributes". | `tests/options-and-plugins.test.ts` |
| A3 | existing #46–#49 | Merge Dependabot PRs in the order above; ask Dependabot to rebase #49 after #46. | none new |

### Milestone B: CI, auto-rebase and AGENTS.md hardening

| Step | Work | Files | Depends on |
| --- | --- | --- | --- |
| B1 | Add `.github/workflows/auto-rebase-prs.yml` calling `LLazyEmail/pr-rebase/.github/workflows/reusable-auto-rebase.yml`, targeting `master`, following the `markdown-regex` caller. | new workflow file | none |
| B2 | Add an `eslint.config.js` flat config using the already-installed `eslint`, `@eslint/js` and `typescript-eslint`, plus a `lint` script and a CI step. Only if Arthur wants linting (decision 3). | `eslint.config.js`, `package.json`, `.github/workflows/ci.yml` | after #46, #49 (same devDependencies) |
| B3 | Keep `AGENTS.md` current: document auto-rebase (B1), lint (B2) and the plan file location. | `AGENTS.md` | after #50, B1 |

### Milestone C: alignment with `markdown-regex` / `generate-template`

| Step | Work | Files | Depends on |
| --- | --- | --- | --- |
| C1 | README: add `remarkPlugins` and `rehypePlugins` to the options table (they exist in `src/index.ts` and tests but are missing from the table). Take the rows from `docs/sanitization-notes` and keep the existing "Notes" text in place. | `README.md` | after #50 (also touches README) |
| C2 | Add `CHANGELOG.md` based on `chore/add-changelog`, listing only changes that are actually on `master` (drop the frontmatter/sanitize "Unreleased" lines unless C4/C5 land). | `CHANGELOG.md` | none |
| C3 | Add `CONTRIBUTING.md` from `docs/contributing`. | `CONTRIBUTING.md` | none |
| C4 | Frontmatter: `markdown-regex` publishes `parseFrontmatter` (`markdown-regex/frontmatter`). Revive `feat/frontmatter-support` (`stripFrontmatter`, merges cleanly) as a PR with tests, or align it with `markdown-regex`'s parser. Only if Arthur wants it (decision 4). | `src/index.ts`, new test file, `README.md` | after #52 (same source file) |
| C5 | Optional sanitization: `feat/optional-sanitize` is broken (missing `rehype-sanitize` dependency, deletes #41 tests). If wanted (decision 5), rebuild it fresh from `master` with the dependency, tests, and README note. | `src/index.ts`, `package.json`, lockfile, new test file, `README.md` | after #52, C4 |

No other LLazyEmail repository depends on `generator-markdown-to-html` (GitHub code
search finds it only in this repository and in org documentation indexes), so
there is no downstream consumer to coordinate.

### Milestone D: test coverage gaps

| Step | Work | Files |
| --- | --- | --- |
| D1 | Once #51, #53 and #54 are merged, add `@vitest/coverage-v8` and a `test:coverage` script to measure coverage; no threshold at first. | `package.json`, lockfile, `vitest.config.ts` |
| D2 | Fill whatever `src/index.ts` lines the report shows uncovered, in a tests-only PR. | new test file under `tests/` |

Gaps already covered by open PRs, so no new work is needed for them: options and
plugins (#51), reference links (#52), examples (#53), edge cases such as raw HTML,
URL pass-through, Unicode and line endings (#54).

### Milestone E: release (optional)

Version `1.1.0` has never been published (no npm package, no releases, no tags).
Publishing follows the README: tag `v1.1.0`, publish a GitHub release, and
`publish.yml` publishes with `NPM_TOKEN`. This needs Arthur's go-ahead (decision 2) and is
best done after Milestone A so the reference-link fix ships in the first release.

## 4. Open decisions for Arthur

1. **Merge order:** OK to merge #52 before #51, then update #51's reference-style link test? (yes/no)
2. **Release:** Should `1.1.0` be published to npm after the open PR queue is merged? (yes/no)
3. **Lint:** Add an ESLint flat config, `lint` script and CI lint step using the ESLint packages already installed? (yes/no)
4. **Frontmatter:** Revive `feat/frontmatter-support` as a PR with tests? (yes/no)
5. **Sanitization:** Rebuild optional `rehype-sanitize` support fresh from `master` (the old branch is broken), or leave sanitization to callers as the README currently advises? (yes = rebuild / no = leave to callers)
