import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import ts from 'typescript';
import * as api from '../src/index';
import defaultExport, { markdownToHtml, type MarkdownToHtmlOptions } from '../src/index';

// Build and install a separate copy so parallel test files using dist/ are unaffected.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

type Format = 'esm' | 'cjs';

let temp: string;
let staged: string;
let consumer: string;
let installed: string;
let dryPaths: string[];
let archivedPaths: string[];

function run(command: string, args: string[], cwd: string): string {
  return execFileSync(command, args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 10 * 1024 * 1024,
    timeout: 60000,
  });
}

function collectTargets(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (value && typeof value === 'object') return Object.values(value).flatMap(collectTargets);
  throw new Error('Unsupported package export target: ' + JSON.stringify(value));
}

const relative = (target: string) => target.replace(/^\.\//, '');

// Each consumer process uses only the extracted package, without repository dependencies.
const consumerScript = [
  "import fs from 'node:fs';",
  "import { createRequire } from 'node:module';",
  "const request = JSON.parse(fs.readFileSync(0, 'utf8'));",
  "const require = createRequire(process.cwd() + '/consumer.cjs');",
  "const mod = request.format === 'esm' ? await import(request.name) : require(request.name);",
  "const outputs = [];",
  "for (const input of request.inputs) outputs.push(await mod.markdownToHtml(...input));",
  "const pending = mod.markdownToHtml('async');",
  "await pending;",
  "const metadata = request.format === 'esm'",
  "  ? (await import(request.name + '/package.json', { with: { type: 'json' } })).default",
  "  : require(request.name + '/package.json');",
  "console.log(JSON.stringify({",
  "  keys: Object.keys(mod).sort(),",
  "  types: [typeof mod.markdownToHtml, typeof mod.default],",
  "  sameDefault: mod.default === mod.markdownToHtml,",
  "  returnsPromise: pending instanceof Promise,",
  "  metadata: { name: metadata.name, version: metadata.version },",
  "  outputs,",
  "}));",
].join('\n');

const tick = String.fromCharCode(96);
const fence = tick.repeat(3);

type Case = { name: string; input: string; options?: MarkdownToHtmlOptions; html: string };
const cases: Case[] = [
  { name: 'empty input', input: '', html: '' },
  { name: 'whitespace-only input', input: ' \t\n\r\n  ', html: '' },
  ...[1, 2, 3, 4, 5, 6].map((level) => ({
    name: 'level ' + level + ' ATX heading',
    input: '#'.repeat(level) + ' Heading',
    html: '<h' + level + '>Heading</h' + level + '>',
  })),
  {
    name: 'invalid heading markers',
    input: '####### Seven\n\n#NoSpace',
    html: '<p>####### Seven</p>\n<p>#NoSpace</p>',
  },
  { name: 'Setext heading', input: 'Title\n===', html: '<h1>Title</h1>' },
  {
    name: 'inline link with title',
    input: '[Guide](/guide "Documentation")',
    html: '<p><a href="/guide" title="Documentation">Guide</a></p>',
  },
  {
    name: 'reference link',
    input: '[Docs][id]\n\n[id]: https://example.com "Reference"',
    html: '<p><a href="https://example.com" title="Reference">Docs</a></p>',
  },
  {
    name: 'unresolved reference link',
    input: '[missing][unknown]',
    html: '<p>[missing][unknown]</p>',
  },
  {
    name: 'nested unordered list',
    input: '- a\n  - b\n- c',
    html: '<ul>\n<li>a\n<ul>\n<li>b</li>\n</ul>\n</li>\n<li>c</li>\n</ul>',
  },
  {
    name: 'ordered list starting above one',
    input: '3. a\n4. b',
    html: '<ol start="3">\n<li>a</li>\n<li>b</li>\n</ol>',
  },
  {
    name: 'task list',
    input: '- [x] done\n- [ ] todo',
    html: '<ul class="contains-task-list">\n<li class="task-list-item"><input type="checkbox" checked disabled> done</li>\n<li class="task-list-item"><input type="checkbox" disabled> todo</li>\n</ul>',
  },
  {
    name: 'fenced code with language',
    input: fence + 'js\nconst x = "<b>" & y;\n' + fence,
    html: '<pre><code class="language-js">const x = "&#x3C;b>" &#x26; y;\n</code></pre>',
  },
  {
    name: 'unterminated code fence',
    input: '~~~text\n**literal**\n# also literal',
    html: '<pre><code class="language-text">**literal**\n# also literal\n</code></pre>',
  },
  {
    name: 'indented code',
    input: '    <b>literal</b>',
    html: '<pre><code>&#x3C;b>literal&#x3C;/b>\n</code></pre>',
  },
  {
    name: 'escaped text',
    input: 'A & B < C > D',
    html: '<p>A &#x26; B &#x3C; C > D</p>',
  },
  {
    name: 'raw HTML script block',
    input: '<script>alert(1)</script>\n\nAfter',
    html: '<p>After</p>',
  },
  {
    name: 'raw inline HTML',
    input: 'Before <span onclick="run()">text</span> after<img src="x" onerror="run()">',
    html: '<p>Before text after</p>',
  },
  { name: 'HTML comment', input: '<!-- hidden -->', html: '' },
  {
    name: 'escaped HTML characters in attributes',
    input: '[link](https://example.com/?a=1&b=2 "A & B")',
    html: '<p><a href="https://example.com/?a=1&#x26;b=2" title="A &#x26; B">link</a></p>',
  },
  {
    // Raw HTML is dropped, but Markdown link protocols are not sanitized.
    name: 'unsanitized Markdown link protocol',
    input: '[link](javascript:alert)',
    html: '<p><a href="javascript:alert">link</a></p>',
  },
  {
    name: 'default options',
    input: '~~old~~',
    options: {},
    html: '<p><del>old</del></p>',
  },
  {
    name: 'disabled GitHub Flavored Markdown',
    input: '~~old~~',
    options: { gfm: false },
    html: '<p>~~old~~</p>',
  },
];

const results = {} as Record<Format, {
  keys: string[];
  types: string[];
  sameDefault: boolean;
  returnsPromise: boolean;
  metadata: { name: string; version: string };
  outputs: string[];
}>;

beforeAll(() => {
  temp = fs.mkdtempSync(path.join(tmpdir(), 'markdown-contract-'));
  staged = path.join(temp, 'staged');
  consumer = path.join(temp, 'consumer');
  installed = path.join(consumer, 'node_modules', pkg.name);
  fs.mkdirSync(staged, { recursive: true });
  fs.mkdirSync(installed, { recursive: true });

  // Copy publishable project content, omitting existing build output to ensure a fresh build.
  for (const entry of fs.readdirSync(root)) {
    if (['.git', 'node_modules', 'dist', 'coverage'].includes(entry) || entry.endsWith('.tgz')) {
      continue;
    }
    fs.cpSync(path.join(root, entry), path.join(staged, entry), { recursive: true });
  }
  const modules = path.join(staged, 'node_modules');
  fs.symlinkSync(path.join(root, 'node_modules'), modules, 'dir');
  try {
    run('npm', ['run', 'build'], staged);
  } finally {
    fs.unlinkSync(modules);
  }

  const dry = JSON.parse(run('npm', ['pack', '--dry-run', '--json', '--offline', '--ignore-scripts'], staged));
  dryPaths = dry[0].files.map((file: { path: string }) => file.path).sort();

  const packed = JSON.parse(run('npm', ['pack', '--json', '--offline', '--ignore-scripts', '--pack-destination', temp], staged));
  const tarball = path.join(temp, packed[0].filename);
  archivedPaths = run('tar', ['-tzf', tarball], temp)
    .trim()
    .split('\n')
    .map((entry) => entry.replace(/^package\//, ''))
    .sort();
  run('tar', ['-xzf', tarball, '--strip-components=1', '-C', installed], temp);

  fs.writeFileSync(path.join(consumer, 'package.json'), '{"type":"module"}');
  const script = path.join(consumer, 'consumer.mjs');
  fs.writeFileSync(script, consumerScript);
  for (const format of ['esm', 'cjs'] as const) {
    const output = execFileSync(process.execPath, [script], {
      cwd: consumer,
      encoding: 'utf8',
      timeout: 30000,
      input: JSON.stringify({
        format,
        name: pkg.name,
        inputs: cases.map((test) => test.options ? [test.input, test.options] : [test.input]),
      }),
    });
    results[format] = JSON.parse(output);
  }
}, 120000);

afterAll(() => {
  if (temp) fs.rmSync(temp, { recursive: true, force: true });
});

describe('public API', () => {
  it('exposes only markdownToHtml and the same function as default', () => {
    expect(Object.keys(api).sort()).toEqual(['default', 'markdownToHtml']);
    expect(defaultExport).toBe(markdownToHtml);
    expect(api.default).toBe(api.markdownToHtml);
  });

  it('returns a Promise resolving to an HTML string', async () => {
    const pending = markdownToHtml('**Hello**');
    expect(pending).toBeInstanceOf(Promise);
    await expect(pending).resolves.toBe('<p><strong>Hello</strong></p>');
  });

  it('keeps concurrent conversions with different options independent', async () => {
    const input = '[link](https://example.com)';
    const output = await Promise.all([
      markdownToHtml(input, { linkAttributes: { rel: 'noopener' } }),
      markdownToHtml(input),
    ]);
    expect(output).toEqual([
      '<p><a href="https://example.com" rel="noopener">link</a></p>',
      '<p><a href="https://example.com">link</a></p>',
    ]);
  });

  for (const format of ['esm', 'cjs'] as const) {
    it('exposes the same public API from the installed ' + format + ' build', () => {
      expect(results[format].keys).toEqual(['default', 'markdownToHtml']);
      expect(results[format].types).toEqual(['function', 'function']);
      expect(results[format].sameDefault).toBe(true);
      expect(results[format].returnsPromise).toBe(true);
      expect(results[format].metadata).toEqual({ name: pkg.name, version: pkg.version });
    });
  }
});

describe('published rendering contract', () => {
  cases.forEach((test, index) => {
    it('renders ' + test.name + ' in ESM and CommonJS', () => {
      expect(results.esm.outputs[index]).toBe(test.html);
      expect(results.cjs.outputs[index]).toBe(test.html);
    });
  });
});

describe('published package', () => {
  it('packs exactly the files reported by npm pack --dry-run', () => {
    expect(archivedPaths).toEqual(dryPaths);
    expect(pkg.files).toEqual(['dist']);
    const unexpected = dryPaths.filter(
      (file) => !file.startsWith('dist/') && !['package.json', 'README.md', 'LICENSE'].includes(file),
    );
    expect(unexpected).toEqual([]);
    expect(dryPaths).toEqual(expect.arrayContaining(['package.json', 'README.md', 'LICENSE']));
    for (const file of dryPaths) {
      expect(fs.statSync(path.join(installed, file)).size, file).toBeGreaterThan(0);
    }
  });

  it('includes every entry point and keeps legacy fields aligned with exports', () => {
    const published = JSON.parse(fs.readFileSync(path.join(installed, 'package.json'), 'utf8'));
    expect(published).toEqual(pkg);
    expect(published.type).toBe('module');
    expect(Object.keys(published.exports).sort()).toEqual(['.', './package.json']);

    const entry = published.exports['.'];
    expect(Object.keys(entry.import)).toEqual(['types', 'default']);
    expect(Object.keys(entry.require)).toEqual(['types', 'default']);
    expect(published.main).toBe(entry.require.default);
    expect(published.module).toBe(entry.import.default);
    expect(published.types).toBe(entry.import.types);
    expect(published.exports['./package.json']).toBe('./package.json');

    const targets = collectTargets(published.exports);
    for (const target of [...targets, published.main, published.module, published.types]) {
      expect(target.startsWith('./'), target).toBe(true);
      expect(dryPaths, target).toContain(relative(target));
      expect(fs.existsSync(path.join(installed, relative(target))), target).toBe(true);
    }
  });

  it('ships source maps for both runtime bundles', () => {
    for (const file of ['dist/index.js', 'dist/index.cjs']) {
      const content = fs.readFileSync(path.join(installed, file), 'utf8');
      const match = content.match(/\/\/# sourceMappingURL=(\S+)\s*$/);
      expect(match, file).not.toBeNull();
      const mapPath = path.posix.join(path.posix.dirname(file), match![1]);
      expect(dryPaths).toContain(mapPath);
      const map = JSON.parse(fs.readFileSync(path.join(installed, mapPath), 'utf8'));
      expect(map.version).toBe(3);
      expect(map.sources.length).toBeGreaterThan(0);
      expect(map.mappings.length).toBeGreaterThan(0);
    }
  });

  it('resolves and type-checks the declarations for Node16 ESM and CommonJS consumers', () => {
    const esm = path.join(consumer, 'types.mts');
    const cjs = path.join(consumer, 'types.cts');
    const usage = [
      "const options: Options = { gfm: false, linkAttributes: { target: '_blank' } };",
      'const result: Promise<string> = convert("# Title", options);',
      'void result;',
      '// @ts-expect-error Markdown input must be a string',
      'void convert(123);',
      '',
    ];
    fs.writeFileSync(esm, [
      'import convert, { type MarkdownToHtmlOptions as Options } from "' + pkg.name + '";',
      ...usage,
    ].join('\n'));
    fs.writeFileSync(cjs, [
      'import api = require("' + pkg.name + '");',
      'type Options = import("' + pkg.name + '").MarkdownToHtmlOptions;',
      'const convert = api.markdownToHtml;',
      ...usage,
    ].join('\n'));

    const options: ts.CompilerOptions = {
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.Node16,
      moduleResolution: ts.ModuleResolutionKind.Node16,
      strict: true,
      noEmit: true,
      types: [],
    };
    for (const [file, mode] of [
      [esm, ts.ModuleKind.ESNext],
      [cjs, ts.ModuleKind.CommonJS],
    ] as const) {
      const resolved = ts.resolveModuleName(pkg.name, file, options, ts.sys, undefined, undefined, mode);
      const condition = mode === ts.ModuleKind.CommonJS ? 'require' : 'import';
      expect(resolved.resolvedModule?.resolvedFileName).toBe(
        fs.realpathSync(path.join(installed, relative(pkg.exports['.'][condition].types))),
      );
    }
    const program = ts.createProgram([esm, cjs], options);
    const diagnostics = ts.getPreEmitDiagnostics(program);
    expect(
      diagnostics.map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')),
    ).toEqual([]);
  }, 30000);
});
