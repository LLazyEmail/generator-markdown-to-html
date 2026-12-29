import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import ts from 'typescript';

// Builds and packs an isolated copy, leaving the repository's dist/ untouched.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packageName: string = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).name;
const tsc = path.join(path.dirname(createRequire(import.meta.url).resolve('typescript')), 'tsc.js');

let temp: string;
let consumer: string;
let installed: string;

type Resolution = 'nodenext' | 'bundler' | 'node16';
type Kind = 'esm' | 'cjs';

interface Case {
  name: string;
  resolution: Resolution;
  kind: Kind;
  file: string;
  declaration: string;
}

const cases: Case[] = [];
for (const resolution of ['nodenext', 'bundler', 'node16'] as const) {
  cases.push({
    name: resolution + ' ESM',
    resolution,
    kind: 'esm',
    file: 'consumer.mts',
    declaration: 'index.d.ts',
  });
}
for (const resolution of ['nodenext', 'node16'] as const) {
  cases.push({
    name: resolution + ' CJS',
    resolution,
    kind: 'cjs',
    file: 'consumer.cts',
    declaration: 'index.d.cts',
  });
}

function run(command: string, args: string[], cwd: string): string {
  return execFileSync(command, args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 10 * 1024 * 1024,
    timeout: 60000,
  });
}

const assertions = [
  'type Equal<A, B> =',
  '  (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;',
  'type Expect<T extends true> = T;',
];

const usage = [
  'const plugin = () => () => undefined;',
  'const empty: MarkdownToHtmlOptions = {};',
  'const options: MarkdownToHtmlOptions = {',
  '  gfm: false,',
  "  linkAttributes: { target: '_blank', className: ['external'] },",
  '  remarkPlugins: [plugin, [plugin, { enabled: true }]],',
  '  rehypePlugins: [plugin, [plugin, { enabled: true }]],',
  '};',
  '',
  'export async function convert(): Promise<string[]> {',
  '  return [',
  "    await markdownToHtml('# Named'),",
  "    await markdownToHtml('# Options', options),",
  "    await markdownToHtml('# Empty', empty),",
  '  ];',
  '}',
  '',
  'type Checks = [',
  '  Expect<Equal<keyof MarkdownToHtmlOptions, \'gfm\' | \'linkAttributes\' | \'remarkPlugins\' | \'rehypePlugins\'>>,',
  "  Expect<Equal<ReturnType<typeof markdownToHtml>, Promise<string>>>,",
  '  Expect<Equal<Parameters<typeof markdownToHtml>, [markdown: string, options?: MarkdownToHtmlOptions]>>,',
  '];',
  'export type PublicChecks = Checks;',
  '',
  '// @ts-expect-error markdown must be a string',
  'markdownToHtml(123);',
  '// @ts-expect-error markdown is required',
  'markdownToHtml();',
  '// @ts-expect-error gfm must be a boolean',
  "const badGfm: MarkdownToHtmlOptions = { gfm: 'yes' };",
  '// @ts-expect-error unknown options are rejected',
  'const badOption: MarkdownToHtmlOptions = { unknownOption: true };',
  '// @ts-expect-error plugin entries must be an array',
  "const badPlugins: MarkdownToHtmlOptions = { remarkPlugins: 'plugin' };",
  '// @ts-expect-error the result is asynchronous',
  "const synchronous: string = markdownToHtml('# Promise');",
  'export { badGfm, badOption, badPlugins, synchronous };',
];

function consumerSource(c: Case): string {
  const specifier = JSON.stringify(packageName);
  const imports =
    c.kind === 'esm'
      ? [
          'import convertDefault, { markdownToHtml, type MarkdownToHtmlOptions } from ' + specifier + ';',
          'import * as namespace from ' + specifier + ';',
          'export type DefaultCheck = Expect<Equal<typeof convertDefault, typeof markdownToHtml>>;',
          'export type NamespaceCheck = Expect<Equal<typeof namespace.markdownToHtml, typeof markdownToHtml>>;',
          '',
        ]
      : [
          'import api = require(' + specifier + ');',
          'type MarkdownToHtmlOptions = api.MarkdownToHtmlOptions;',
          'const markdownToHtml = api.markdownToHtml;',
          'export type DefaultCheck = Expect<Equal<typeof api.default, typeof markdownToHtml>>;',
          '',
        ];
  return [imports.join('\n'), assertions.join('\n'), usage.join('\n'), ''].join('\n');
}

interface CompileResult {
  status: number | null;
  output: string;
  files: string[];
}

const results = new Map<string, CompileResult>();

function compile(c: Case, dir: string = path.join(consumer, c.resolution + '-' + c.kind)): CompileResult {
  const result = spawnSync(process.execPath, [tsc, '--project', path.join(dir, 'tsconfig.json'), '--noEmit', '--listFiles'], {
    cwd: dir,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
    timeout: 60000,
  });
  if (result.error) throw result.error;
  const lines = (result.stdout + result.stderr).split(/\r?\n/).filter(Boolean);
  const output = lines.filter((line) => /error TS\d+/.test(line)).join('\n');
  return {
    status: result.status,
    output: result.status !== 0 && !output ? lines.join('\n') : output,
    files: lines.filter((line) => !/error TS\d+/.test(line) && path.isAbsolute(line)),
  };
}

function writeConsumer(
  dir: string,
  c: Case,
  source: string,
  packageDir: string = installed,
): void {
  fs.mkdirSync(path.join(dir, 'node_modules'), { recursive: true });
  fs.cpSync(packageDir, path.join(dir, 'node_modules', packageName), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify({ name: 'consumer', private: true, type: c.kind === 'esm' ? 'module' : 'commonjs' }),
  );
  fs.writeFileSync(path.join(dir, c.file), source);
  fs.writeFileSync(
    path.join(dir, 'tsconfig.json'),
    JSON.stringify(
      {
        compilerOptions: {
          target: 'ES2020',
          lib: ['ES2020'],
          module: c.resolution === 'bundler' ? 'ESNext' : c.resolution,
          moduleResolution: c.resolution,
          strict: true,
          noUncheckedIndexedAccess: true,
          exactOptionalPropertyTypes: true,
          esModuleInterop: true,
          skipLibCheck: false,
          noEmit: true,
          types: [],
        },
        files: [c.file],
      },
      null,
      2,
    ),
  );
}

beforeAll(() => {
  temp = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'markdown-nodenext-')));
  const staged = path.join(temp, 'source');
  consumer = path.join(temp, 'consumer');
  installed = path.join(temp, 'installed', packageName);
  fs.mkdirSync(staged);
  fs.mkdirSync(installed, { recursive: true });

  for (const entry of ['package.json', 'README.md', 'LICENSE', 'tsconfig.json', 'tsup.config.ts', 'src']) {
    fs.cpSync(path.join(root, entry), path.join(staged, entry), { recursive: true });
  }
  const modules = path.join(staged, 'node_modules');
  fs.symlinkSync(path.join(root, 'node_modules'), modules, 'dir');
  try {
    run('npm', ['run', 'build'], staged);
  } finally {
    fs.unlinkSync(modules);
  }

  const packed = JSON.parse(
    run('npm', ['pack', '--json', '--offline', '--ignore-scripts', '--pack-destination', temp], staged),
  );
  run('tar', ['-xzf', path.join(temp, packed[0].filename), '--strip-components=1', '-C', installed], temp);

  for (const c of cases) {
    writeConsumer(path.join(consumer, c.resolution + '-' + c.kind), c, consumerSource(c));
  }
}, 120000);

afterAll(() => {
  if (temp) fs.rmSync(temp, { recursive: true, force: true });
});

describe('published declarations', () => {
  it('publishes self-contained ESM and CommonJS declaration files', () => {
    for (const file of ['index.d.ts', 'index.d.cts']) {
      const filename = path.join(installed, 'dist', file);
      expect(fs.existsSync(filename), file).toBe(true);
      const imports = ts.preProcessFile(fs.readFileSync(filename, 'utf8')).importedFiles;
      expect(imports.map((entry) => entry.fileName), file).toEqual([]);
    }
  });

  for (const c of cases) {
    describe(c.name, () => {
      function result(): CompileResult {
        let cached = results.get(c.name);
        if (!cached) {
          cached = compile(c);
          results.set(c.name, cached);
        }
        return cached;
      }

      it('compiles a strict consumer with skipLibCheck disabled', () => {
        const compiled = result();
        expect(compiled.output).toBe('');
        expect(compiled.status).toBe(0);
      }, 60000);

      it('resolves only the corresponding published declaration', () => {
        const dir = path.join(consumer, c.resolution + '-' + c.kind);
        const expected = path.normalize(path.join(dir, 'node_modules', packageName, 'dist', c.declaration));
        const included = result()
          .files.map((file) => path.normalize(file))
          .filter((file) => file.includes(path.sep + packageName + path.sep));
        expect(included).toEqual([expected]);
        expect(result().files.some((file) => path.normalize(file).startsWith(path.join(root, 'src') + path.sep))).toBe(
          false,
        );
      }, 60000);
    });
  }

  for (const resolution of ['nodenext', 'bundler', 'node16'] as const) {
    it('detects errors inside published declarations under ' + resolution, () => {
      for (const c of cases.filter((entry) => entry.resolution === resolution)) {
        const dir = path.join(consumer, 'broken-' + resolution + '-' + c.kind);
        writeConsumer(dir, c, consumerSource(c));
        const declaration = path.join(dir, 'node_modules', packageName, 'dist', c.declaration);
        fs.appendFileSync(declaration, "\nexport { missing as brokenExport } from './missing-module';\n");
        const compiled = compile(c, dir);
        expect(compiled.status).not.toBe(0);
        expect(compiled.output).toContain(c.declaration);
        expect(compiled.output).toMatch(/TS2307|TS2834|TS2835|TS2836/);
      }
    }, 60000);
  }
});
