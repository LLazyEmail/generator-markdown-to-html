# Architecture

This document describes how `generator-markdown-to-html` is laid out and how
it turns Markdown into HTML. Everything below was checked against the code in
`src/`, the build configuration and the observed output of the built package
(version 1.1.0 on `master`). Where behaviour is surprising, it is recorded as
it is, not as it might ideally be.

## 1. Module layout

The library is a single source file:

| Path | Role |
| ---- | ---- |
| `src/index.ts` | The whole implementation: the `MarkdownToHtmlOptions` type, the internal `remarkLinkAttributes` plugin, the internal `usePlugins` helper, and the exported `markdownToHtml` function (also the default export). |
| `tests/index.test.ts` | Vitest tests for the public behaviour. |
| `examples/` | Standalone plugin examples; not published (`package.json` `files` is `["dist"]`). |
| `scripts/smoke-test.sh` | Installs the packed tarball into a throwaway project and imports it from ESM and CommonJS. |
| `tsup.config.ts` | Build configuration (see [Build and packaging](#8-build-and-packaging)). |
| `vitest.config.ts` | Tests run in Node, with globals enabled, matching `tests/**/*.test.ts`. |
| `tsconfig.json` | `strict: false`, `noEmit: true`; type checking covers `src/**/*` and `tests/**/*`. |

### Public API

```ts
import markdownToHtml, { markdownToHtml, type MarkdownToHtmlOptions } from 'generator-markdown-to-html';

markdownToHtml(markdown: string, options?: MarkdownToHtmlOptions): Promise<string>
```

- `markdownToHtml` is exported both as a named export and as the default
  export; both refer to the same function. This holds for the ESM build
  (`dist/index.js`) and the CommonJS build (`dist/index.cjs`, where
  `require(...).default === require(...).markdownToHtml`).
- The return value is always a `Promise`, even though no I/O happens.
- The function is pure: it performs no file or network access, does not log,
  and does not mutate the `options` object or nested option objects passed
  to it. Each call builds a fresh unified processor, so concurrent calls do
  not share state.

## 2. Conversion pipeline

`markdownToHtml` builds a [unified](https://unifiedjs.com) processor on every
call and runs it with `processor.process(markdown)`. The stages, in order:

```
Markdown string
  │
  ▼
remark-parse            Markdown → mdast (Markdown syntax tree)
  │
  ▼
remark-gfm              only if gfm !== false (default: enabled)
  │                     tables, strikethrough, task lists, autolink literals, footnotes
  ▼
remarkLinkAttributes    only if linkAttributes is set and has at least one key
  │                     (internal plugin, see section 4)
  ▼
options.remarkPlugins   user remark plugins, in array order
  │
  ▼
remark-rehype           mdast → hast (HTML syntax tree); raw HTML is dropped here
  │
  ▼
options.rehypePlugins   user rehype plugins, in array order
  │
  ▼
rehype-stringify        hast → HTML string
  │
  ▼
HTML string             String(file) of the resulting VFile
```

The processor is typed as `any` internally because plugins are added
conditionally, which unified's chained generics cannot express.

Because `remark-rehype` runs with its defaults:

- No heading IDs or anchor links are generated (`# Hello World` becomes
  `<h1>Hello World</h1>`).
- `allowDangerousHtml` is not enabled, so raw HTML is dropped (section 5).

## 3. Options

`MarkdownToHtmlOptions` has four optional fields.

| Option | Type | Default | Effect |
| ------ | ---- | ------- | ------ |
| `gfm` | `boolean` | `true` | Adds `remark-gfm` right after `remark-parse`. |
| `linkAttributes` | `Record<string, unknown>` | none | Adds `remarkLinkAttributes` after `remark-gfm` (if enabled). |
| `remarkPlugins` | `Array<plugin \| [plugin, options]>` | none | Added after the built-in remark plugins and before `remark-rehype`. |
| `rehypePlugins` | `Array<plugin \| [plugin, options]>` | none | Added after `remark-rehype` and before `rehype-stringify`. |

Details verified against `src/index.ts`:

- Options are destructured with `const { gfm = true, linkAttributes, remarkPlugins, rehypePlugins } = options;`.
  The default `options = {}` only applies when the argument is omitted or
  `undefined`. Passing `null` throws
  `TypeError: Cannot read properties of null (reading 'gfm')`.
- `gfm` uses the destructuring default, so only `undefined` falls back to
  `true`. Any other falsy value (`false`, `0`, `null`) disables GFM; any
  truthy value enables it.
- Unknown option keys are ignored.
- `linkAttributes` is applied only when it is truthy **and**
  `Object.keys(linkAttributes).length > 0`. An empty object `{}` is therefore
  a no-op, and so is `null`. A string such as `'x'` has keys (`'0'`), so it
  is treated as an attribute map and produces `<a 0="x" ...>`. An array
  behaves the same way.

### `gfm`

With GFM enabled (the default), the following are recognised: tables
(including column alignment via `align`), strikethrough (`~~text~~` and, as
remark-gfm allows, `~text~`), task lists (rendered as disabled checkboxes,
with `contains-task-list` / `task-list-item` classes), autolink literals
(bare URLs and `www.` addresses) and footnotes. Footnotes render as a
`<sup>` reference plus a trailing
`<section data-footnotes class="footnotes">` with back-references.

With `gfm: false`, those constructs are parsed as plain CommonMark.

## 4. Link attributes (`remarkLinkAttributes`)

`remarkLinkAttributes(attributes)` is an internal remark plugin. It visits
mdast nodes of type `link` and merges `attributes` into
`node.data.hProperties`:

```ts
data.hProperties = { ...(data.hProperties || {}), ...attributes };
```

- `remark-rehype` copies `data.hProperties` onto the generated `<a>`
  element, so the attributes appear in the output.
- Keys are **hast property names**, not HTML attribute names: use
  `className` (rendered as `class`), not `class`. `rehype-stringify`
  then serialises them: arrays are joined with spaces (`className: ['a', 'b']`
  → `class="a b"`), `true` becomes a boolean attribute, `false`/`null`/
  `undefined` omit the attribute, and values are escaped.
- Because the merge happens after existing `hProperties`, a `linkAttributes`
  entry with the same key overrides a property that came from the Markdown,
  for example `title`, or even `href`.
- The plugin runs before user `remarkPlugins`, so a custom remark plugin can
  observe or change the `hProperties` it added. User `rehypePlugins` run
  after `remark-rehype`, so they see the attributes on the `<a>` element.
- On `master`, only `link` nodes are visited. Reference-style links
  (`[text][ref]`, `[ref][]`, `[ref]`) are mdast `linkReference` nodes and
  are not visited on `master`; draft PR #52 changes the plugin to visit both
  `link` and `linkReference`. Images (`image`, `imageReference`) and
  footnote references are never visited.

## 5. HTML handling and sanitization

There is **no sanitizer** in the pipeline. Two separate behaviours matter:

1. **Raw HTML in the Markdown is dropped.** `remark-rehype` is used with its
   defaults, so mdast `html` nodes are not carried into hast:
   - `<script>alert(1)<\/script>` as a block produces an empty string.
   - `a <b>bold</b> <img src=x onerror=alert(1)>` becomes `<p>a bold </p>`.
   - HTML comments (`<!-- c -->`) are dropped.
   - Raw HTML inside link text is dropped too: `[<b>x</b>](u)` becomes
     `<p><a href="u">x</a></p>`.
   - HTML written inside code spans or code blocks is escaped and kept as
     text (`&#x3C;b>...`).
2. **URLs are not filtered.** Link and image destinations pass through as
   written (after Markdown URL normalisation/percent-encoding):
   `[x](javascript:alert(1))` becomes
   `<a href="javascript:alert(1)">x</a>`, and `data:` URLs are kept as well.
   `linkAttributes` can also add arbitrary attributes, including event
   handlers such as `onclick`.

So dropping raw HTML is not a security boundary. For untrusted Markdown,
sanitize the returned HTML (for example with a rehype sanitizer passed via
`rehypePlugins`, or with `sanitize-html`/DOMPurify afterwards).

### Escaping

`rehype-stringify` escapes text and attribute values. In text, `&` becomes
`&#x26;` and `<` becomes `&#x3C;`; `>` is left as-is. In attribute values,
`&` and `"` are escaped (`&#x26;`, `&#x22;`). Character references in the
Markdown source are decoded by the parser (`&copy;` → `©`, `&#65;` → `A`),
while unknown named references are kept and escaped (`&unknown;` →
`&#x26;unknown;`).

## 6. Plugin composition (`usePlugins`)

`usePlugins(processor, plugins)` registers user plugins:

- If `plugins` is `undefined` (or any other falsy value), nothing is added.
- For each entry, if `Array.isArray(entry)` it calls
  `processor.use(entry[0], entry[1])` (a `[plugin, options]` tuple);
  otherwise it calls `processor.use(entry)`.
- Entries keep their array order, so plugins run in the order listed.

Because registration is delegated to unified, invalid plugin lists fail with
unified's own errors (see section 7). A one-element tuple `[plugin]` passes
`undefined` as options. A `null` entry is accepted by unified and has no
effect.

User remark plugins see the mdast after GFM parsing and after
`remarkLinkAttributes`; user rehype plugins see the hast produced by
`remark-rehype`. Asynchronous plugins (returning a promise) are supported,
because the processor is run with `process()`, which waits for async
transformers.

## 7. Input and error behaviour

### Markdown input

- An empty string, a string of only whitespace, or omitted input all return
  `''`.
- A leading UTF-8 BOM (`U+FEFF`) is ignored (`\uFEFF# T` → `<h1>T</h1>`).
- `\r\n` line endings are treated as line breaks, the same as `\n`. A lone
  `\r` is **not** treated as a line break and is kept in text
  (`a\rb` → `<p>a\rb</p>`). Inside fenced code blocks, `\r` characters from
  `\r\n` endings are preserved in the code content
  (`x\r\ny` stays `x\r\ny`), while paragraph and heading boundaries are
  normalised.
- A trailing newline in the input does not add a trailing newline to the
  output (`# T\n` → `<h1>T</h1>`).
- The input is not validated. `null` and `undefined` are treated as empty
  and return `''`. A `Buffer` or `Uint8Array` is decoded as UTF-8 and
  converted. Numbers, booleans, symbols and bigints are not supported: truthy
  ones throw a `TypeError` from unified
  (`Cannot use 'in' operator to search for 'cwd' in ...`), while falsy ones
  (`0`, `NaN`, `false`) return `''`.

### Unicode

Unicode text passes through unchanged, including Cyrillic, CJK, right-to-left
scripts, emoji (including ZWJ sequences), combining characters, non-breaking
spaces and zero-width characters. Non-ASCII characters in URLs are
percent-encoded in `href` (`https://ex.ua/шлях` →
`https://ex.ua/%D1%88%D0%BB%D1%8F%D1%85`).

### Errors

`markdownToHtml` does not catch errors; failures reject the returned promise.

| Situation | Result |
| --------- | ------ |
| `options` is `null` | `TypeError: Cannot read properties of null (reading 'gfm')` |
| `remarkPlugins`/`rehypePlugins` is a non-iterable object or number | `TypeError: plugins is not iterable` |
| A plugin entry is a string | `TypeError: Expected usable value, not \`x\`` |
| A plugin entry is a plain object | `Error: Expected usable value but received an empty preset...` |
| A remark or rehype plugin throws or rejects | The same error is propagated |
| Markdown syntax itself | Never throws; malformed Markdown is rendered as CommonMark/GFM specifies |

## 8. Build and packaging

- `tsup` builds `src/index.ts` to ESM (`dist/index.js`), CommonJS
  (`dist/index.cjs`) and declarations (`dist/index.d.ts`, `dist/index.d.cts`),
  with source maps.
- The unified/remark/rehype dependencies are ESM-only, so they are bundled
  (`noExternal` in `tsup.config.ts`). This keeps the CommonJS build working
  on Node versions that cannot `require()` ESM. They are listed as
  `devDependencies`, and the published package has no runtime dependencies.
- `package.json` `exports` maps `import` to the ESM files and `require`
  to the CommonJS files, and exposes `./package.json`.
- `engines.node` is `>=18.0.0`.

## 9. CI

`.github/workflows/ci.yml` runs on pushes and pull requests to `master`/`main`:

- **build-and-test** (Node 22, 24): `npm ci`, `npm run typecheck`,
  `npm run build`, `npm test`.
- **package**: build, `publint --strict`, `@arethetypeswrong/cli --pack . --profile node16`,
  then `npm pack` and upload the tarball.
- **smoke-test** (Node 18, 20, 22, 24): installs the tarball into a fresh
  project and imports it from ESM and CommonJS.

`.github/workflows/publish.yml` publishes to npm with provenance when a
GitHub release is published, after checking the tag matches the version.

## 10. Tests

- `tests/index.test.ts` covers the core constructs and options on `master`.
- `tests/markdown-edge-cases.test.ts` (added alongside this document) pins
  the edge-case behaviour described above: line endings, BOM, Unicode, raw
  HTML handling and URL pass-through, escaping, CommonMark block and inline
  constructs, GFM tables/footnotes/task lists, exports, purity and error
  behaviour. It deliberately does not test `linkAttributes` on
  reference-style links, which PR #52 changes.
