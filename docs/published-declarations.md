# Published TypeScript declarations

Each published package includes two self-contained declaration files:

- `dist/index.d.ts` for ESM consumers (`import`)
- `dist/index.d.cts` for CommonJS consumers (`require`)

Both export `markdownToHtml` (also as the default export) and `MarkdownToHtmlOptions`.

## Consumer tests

`tests/nodenext-types.test.ts` builds a separate copy of the project, packs it, and extracts the tarball into an isolated temporary directory. It runs the TypeScript compiler in strict mode with `skipLibCheck: false` and `--noEmit` for:

- ESM consumers using `nodenext`, `bundler`, and `node16`
- CommonJS consumers using `nodenext` and `node16`

The tests check the public function and option types, verify which declaration file each consumer resolves, and confirm that errors inside the published declarations are reported.

Run these tests with:

```bash
npx vitest run tests/nodenext-types.test.ts
```

They also run as part of `npm test` and CI.
