# Examples

Small, self-contained, runnable examples for `generator-markdown-to-html`.
Each one imports the built package from `../dist/index.js` and prints a final
`<name> ok` line when it succeeds.

Build once, then run any example with `node`:

```bash
npm run build
node examples/01-basic.ts
node examples/02-link-attributes.ts
node examples/03-custom-plugins.ts
node examples/04-batch-files.ts
```

| Example                  | Shows                                                                                 |
| ------------------------ | ------------------------------------------------------------------------------------- |
| `01-basic.ts`            | `markdownToHtml()` on headings, emphasis and lists; GFM tables; `gfm: false`          |
| `02-link-attributes.ts`  | `linkAttributes` (`target`, `rel`, `className`) on every link; `gfm: false`           |
| `03-custom-plugins.ts`   | Custom `remarkPlugins` (prefix level-1 headings) and `rehypePlugins` (add `class="heading"` to headings) |
| `04-batch-files.ts`      | Converting every `.md` file in a folder to `.html` in a temporary directory            |

The examples are TypeScript files run directly by Node, so they need a Node
version that runs TypeScript without a build step (Node.js 22.18+ or 23.6+).
The package itself supports Node.js >= 18.

`tests/examples.test.ts` runs every example after a build and checks its output,
so `npm test` fails if an example stops working.

This directory is not published. `package.json` `files` is an allowlist
(`dist`), and `tests/examples.test.ts` checks that no `examples/` file ends up
in the npm tarball.

## Earlier examples

`custom-link-plugin.ts`, `prefix-heading.ts` and `source.md` are older
experiments that build a unified/remark/rehype pipeline by hand instead of
calling `markdownToHtml()`. They are kept for reference; run them from the
repository root, e.g. `node examples/custom-link-plugin.ts`.
