# AGENTS.md

Guidance for AI coding agents (and humans) working on
`LLazyEmail/generator-markdown-to-html`. Everything below is taken from the
files in this repository; if something here disagrees with the code, the code
wins and this file should be updated in the same PR.

## What this package is

An npm library, `generator-markdown-to-html`, that converts a Markdown string
to an HTML string with the [unified](https://unifiedjs.com) ecosystem
(remark + rehype). GitHub Flavored Markdown (GFM) is on by default. It is
written in TypeScript, bundled with tsup, and tested with Vitest. The package
ships ESM, CommonJS and TypeScript declarations.

- Current version: see `version` in `package.json` (1.1.0 at the time of writing).
- License: ISC (`LICENSE`).
- Runtime support: `engines.node` is `>=18.0.0`; the README says development
  needs Node.js 22+ for the test tooling.

## Repository layout

| Path | Purpose |
| ---- | ------- |
| `src/index.ts` | The whole library: `markdownToHtml`, `MarkdownToHtmlOptions`, the internal `remarkLinkAttributes` plugin and `usePlugins` helper. |
| `tests/index.test.ts` | Vitest tests for the public API. |
| `examples/` | Standalone demo scripts for writing custom remark plugins (`custom-link-plugin.ts`, `prefix-heading.ts`) plus `source.md`. Not published, not type-checked, not tested by CI. |
| `scripts/smoke-test.sh` | Installs the packed tarball into a throwaway project and imports it from ESM and CommonJS. |
| `tsup.config.ts` | Build configuration (see below). |
| `tsconfig.json` | Type-check configuration; `include` covers only `src/**/*` and `tests/**/*`. |
| `vitest.config.ts` | Vitest configuration (`globals: true`, node environment, `tests/**/*.test.ts`). |
| `.github/workflows/ci.yml` | CI: build-and-test, package validation, smoke test. |
| `.github/workflows/publish.yml` | Publishes to npm when a GitHub release is published. |
| `.github/dependabot.yml`, `renovate.json` | Automated dependency updates. |
| `.vscode/launch.json` | "Debug Vitest" launch configuration. |

## Architecture

`markdownToHtml(markdown, options)` builds a unified processor per call:

1. `unified().use(remarkParse)`
2. `remarkGfm` unless `options.gfm === false`
3. `remarkLinkAttributes` when `options.linkAttributes` is a non-empty object
   (it merges the attributes into `data.hProperties` of every `link` node)
4. `options.remarkPlugins` (each entry is a plugin or a `[plugin, options]` tuple)
5. `remarkRehype`
6. `options.rehypePlugins` (same entry format)
7. `rehypeStringify`, then `String(file)` is returned

`markdownToHtml` is both a named and the default export.

Options (`MarkdownToHtmlOptions` in `src/index.ts`):

| Option | Type | Default |
| ------ | ---- | ------- |
| `gfm` | `boolean` | `true` |
| `linkAttributes` | `Record<string, unknown>` (hast property names, e.g. `className`) | none |
| `remarkPlugins` | `Array<plugin \| [plugin, options]>` | none |
| `rehypePlugins` | `Array<plugin \| [plugin, options]>` | none |

Note: the README options table currently documents only `gfm` and
`linkAttributes`; `remarkPlugins` and `rehypePlugins` exist in the source
and are covered by tests.

Behaviour to keep in mind (documented in the README):

- The function is pure: no file or network access, no logging.
- Raw HTML in Markdown is dropped (default `remark-rehype` behaviour), but
  link and image URLs are not sanitized.

### Build and packaging details

- `tsup.config.ts` builds `src/index.ts` to CJS and ESM with `dts: true`
  and sourcemaps, producing `dist/index.js`, `dist/index.cjs`,
  `dist/index.d.ts`, `dist/index.d.cts` and `.map` files.
- The unified/remark/rehype packages are ESM-only, so they are listed in
  `noExternal` and bundled into the output. They are `devDependencies`
  in `package.json`; consumers do not install them.
- `package.json` exposes `.` (ESM `import` and CJS `require` conditions)
  and `./package.json`. Only `dist` is listed in `files`; the published
  tarball also contains `LICENSE`, `README.md` and `package.json`.
- If you add a new unified/remark/rehype dependency, add it to `noExternal`
  in `tsup.config.ts` as well, or the CJS build can fail with
  `ERR_REQUIRE_ESM`. Then re-run the smoke test.

## Commands

```bash
npm ci               # install (CI uses this)
npm run typecheck    # tsc --noEmit
npm run build        # tsup -> dist/
npm test             # vitest run
npm run test:watch   # vitest (watch mode)
npm run smoke        # build first: bash scripts/smoke-test.sh (packs the package itself)
npm run dev          # tsup --watch
npm run clean        # rm -rf dist
```

Package validation, as run by CI (not npm scripts):

```bash
npm run build
npx --yes publint@0.3.12 --strict
npx --yes @arethetypeswrong/cli@0.18.5 --pack . --profile node16
npm pack             # inspect the tarball contents
```

### Linting

There is no lint script in `package.json` and no `eslint.config.*` file,
even though `eslint`, `@eslint/js` and `typescript-eslint` are listed as
devDependencies. Running `npx eslint .` currently fails with "ESLint couldn't
find an eslint.config.* file." CI does not run ESLint. Do not add a lint
configuration as a side effect of unrelated work; propose it separately.

## CI

`.github/workflows/ci.yml` runs on pushes and pull requests targeting
`master` or `main`:

- **build-and-test** — `npm ci`, `npm run typecheck`, `npm run build`,
  `npm test` on Node 22.x and 24.x.
- **package** — build, `publint --strict`, `attw --pack . --profile node16`,
  `npm pack`, and uploads the tarball as the `package-tarball` artifact.
- **smoke-test** — downloads the tarball and runs
  `scripts/smoke-test.sh` on Node 18.x, 20.x, 22.x and 24.x.

Before opening a PR, run locally: `npm ci && npm run typecheck && npm run build && npm test && npm run smoke`,
plus the publint and attw commands above.

## Releasing

There is no Changesets setup (no `.changeset/` directory and no changeset
scripts). Releases follow the README:

1. Bump `version` in `package.json` (`npm version patch|minor|major`) and
   push the commit and tag.
2. Publish a GitHub release for that tag (`v<version>`).
3. `.github/workflows/publish.yml` runs on `release: published`. It checks
   that the tag equals `v<version>` or `<version>`, runs `npm ci`, and runs
   `npm publish --provenance --access public`. The `prepublishOnly` script
   runs `npm run typecheck && npm test && npm run build` first. Publishing
   needs the `NPM_TOKEN` repository secret.

Do not bump the version in feature or docs PRs unless asked.

## Dependencies

- Dependabot checks npm daily and ignores `typescript >=6.1.0`, because
  `typescript-eslint` 8.x (and tsup's declaration build) requires
  `typescript <6.1`. Keep TypeScript on 5.x unless that note is removed.
- Renovate is configured with `config:recommended`.

## Conventions for changes and PRs

- Default branch: `master` (there is no `main` branch, although CI also
  lists `main`). Branch from `master` and target PRs at `master`.
- Branch names use prefixes such as `feat/`, `fix/`, `test/`, `chore/`,
  `ci/` and `docs/`.
- Commit and PR titles follow Conventional Commits style, e.g.
  `feat: add support for custom remark and rehype plugins`,
  `test: expand coverage for images, code blocks, lists and task lists`,
  `chore(deps-dev): bump eslint ...`. PRs are merged with merge commits.
- Keep PRs small and single-purpose.
- Add or update tests in `tests/index.test.ts` for any behaviour change.
- Update `README.md` when the public API or developer workflow changes.
  Extend existing README content rather than removing it.
