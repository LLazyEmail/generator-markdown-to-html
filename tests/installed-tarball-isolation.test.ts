import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Installs a freshly built and packed copy with npm into an isolated consumer.
// All build output, archives and npm cache data stay in a temporary directory.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
type Format = 'esm' | 'cjs';
const formats: Format[] = ['esm', 'cjs'];

let temp: string;
let staged: string;
let consumer: string;
let installed: string;
let tarball: string;
let entries: string[];
let report: { filename: string; integrity: string; shasum: string };

function env(): NodeJS.ProcessEnv {
  const result = { ...process.env };
  delete result.NODE_PATH;
  result.npm_config_cache = path.join(temp, 'npm-cache');
  result.npm_config_update_notifier = 'false';
  return result;
}

function run(command: string, args: string[], cwd: string = consumer): string {
  const result = spawnSync(command, args, {
    cwd,
    env: env(),
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
    timeout: 60000,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(command + ' ' + args.join(' ') + ' failed (' + result.status + '):\n' + result.stdout + result.stderr);
  }
  return result.stdout;
}

function listFiles(dir: string, prefix = ''): string[] {
  return fs.readdirSync(path.join(dir, prefix), { withFileTypes: true })
    .flatMap((entry) => {
      const name = prefix ? prefix + '/' + entry.name : entry.name;
      return entry.isDirectory() ? listFiles(dir, name) : [name];
    })
    .sort();
}

const childScript = `
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const request = JSON.parse(fs.readFileSync(0, 'utf8'));
const require = createRequire(import.meta.url);
const name = request.name;

const scenarios = {
  async resolution() {
    const paths = {};
    for (const subpath of request.subpaths) {
      try {
        if (request.format === 'esm') {
          await import(name + subpath, subpath === '/package.json' ? { with: { type: 'json' } } : {});
        } else {
          require(name + subpath);
        }
        paths[subpath] = 'resolved';
      } catch (error) {
        paths[subpath] = error.code || String(error);
      }
    }
    return paths;
  },

  async silent() {
    const mod = await load();
    const outputs = [
      await mod.default('# Silent'),
      await mod.markdownToHtml('[x](https://example.invalid/image)'),
      await mod.markdownToHtml(''),
    ];
    return { outputs, cwdFiles: fs.readdirSync(process.cwd()).sort() };
  },

  async mixed() {
    const esm = await import(name);
    const cjs = require(name);
    assert.deepEqual(Object.keys(esm).sort(), ['default', 'markdownToHtml']);
    assert.deepEqual(Object.keys(cjs).sort(), ['default', 'markdownToHtml']);
    assert.equal(esm.default, esm.markdownToHtml);
    assert.equal(cjs.default, cjs.markdownToHtml);
    const again = await import(name);
    assert.equal(again, esm);
    assert.equal(require(name), cjs);
    const directCjs = require(require.resolve(name));
    const directEsm = await import(pathToFileURL(request.esmEntry).href);
    assert.equal(directCjs, cjs);
    assert.equal(directEsm, esm);
    const metadata = require(name + '/package.json');
    return {
      cjsEntry: require.resolve(name),
      outputs: await Promise.all([
        esm.default('**mixed**'),
        cjs.default('**mixed**'),
        esm.markdownToHtml('~~mixed~~'),
        cjs.markdownToHtml('~~mixed~~'),
      ]),
      metadata: { name: metadata.name, version: metadata.version },
    };
  },

  async isolation() {
    const { markdownToHtml: md } = await load();
    const definitionOnly = await md('[guide]: https://example.com/guide "Guide"');
    const first = await md('[guide]\\n\\n![pic][image]\\n\\n[guide]: /one\\n[image]: /one.png');
    const second = await md('[guide] ![pic][image]');
    const third = await md('[guide]\\n\\n[guide]: /three');
    const footnote = 'text[^a]\\n\\n[^a]: note';
    const notes = [await md(footnote), await md(footnote)];
    return { definitionOnly, first, second, third, notes: [notes[0], notes[1]], nul: await md('a\\u0000b') };
  },

  async pluginFailures() {
    const { markdownToHtml: md } = await load();
    const results = {};
    for (const stage of ['remarkPlugins', 'rehypePlugins']) {
      const calls = [];
      const failure = new RangeError(stage + ' failed');
      let caught;
      const pending = md('**text**', {
        [stage]: [
          () => () => {
            calls.push('first');
            return Promise.reject(failure);
          },
          () => () => { calls.push('second'); },
        ],
      });
      try {
        await pending;
      } catch (error) {
        caught = error;
      }
      results[stage] = {
        promise: pending instanceof Promise,
        sameError: caught === failure,
        calls,
        recovered: await md('**text**'),
      };
    }
    const initFailure = new TypeError('cannot initialize');
    const later = [];
    let init;
    try {
      await md('text', {
        remarkPlugins: [function () { throw initFailure; }],
        rehypePlugins: [function () { later.push('rehype'); }],
      });
    } catch (error) {
      init = error;
    }
    let nonError;
    try {
      await md('text', { rehypePlugins: [() => () => { throw 'plain failure'; }] });
    } catch (error) {
      nonError = error;
    }
    const optionFailure = new Error('cannot read option');
    let option;
    try {
      await md('text', { get gfm() { throw optionFailure; } });
    } catch (error) {
      option = error;
    }
    return {
      ...results,
      init: init === initFailure,
      later,
      nonError,
      option: option === optionFailure,
      recovered: await md('# Recovered'),
    };
  },

  async pluginHandoff() {
    const { markdownToHtml: md } = await load();
    const log = [];
    const configure = function (settings) {
      log.push('configure:' + settings.tag);
      return async (tree) => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        log.push('transform:remark');
        tree.children = [{
          type: 'paragraph',
          children: [{ type: 'link', url: '/docs', children: [{ type: 'text', value: '<docs>' }] }],
        }];
      };
    };
    const wrap = function () {
      return (tree) => {
        log.push('transform:rehype');
        tree.children.push({
          type: 'element',
          tagName: 'hr',
          properties: {},
          children: [],
        });
      };
    };
    const html = await md('[original](/original)', {
      remarkPlugins: [[configure, { tag: 'custom' }], () => undefined],
      rehypePlugins: [wrap],
    });
    return { html, log };
  },

  async pipeline() {
    const { default: md } = await load();
    const input = fs.readFileSync(request.input, 'utf8');
    const html = await md(input);
    fs.writeFileSync(request.output, html, { flag: 'wx' });
    return html;
  },
};

async function load() {
  return request.format === 'esm' ? import(name) : require(name);
}

try {
  process.stdout.write(JSON.stringify(await scenarios[request.scenario]()));
} catch (error) {
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
}
`;

type Request = Record<string, unknown>;

function consume(scenario: string, format: Format = 'esm', extra: Request = {}, cwd = consumer): any {
  const result = spawnSync(process.execPath, [path.join(consumer, 'consumer.mjs')], {
    cwd,
    env: env(),
    encoding: 'utf8',
    input: JSON.stringify({ scenario, format, name: pkg.name, ...extra }),
    timeout: 30000,
    maxBuffer: 10 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  expect(result.status, result.stderr).toBe(0);
  expect(result.stderr).toBe('');
  return JSON.parse(result.stdout);
}

function pack(): typeof report {
  return JSON.parse(run('npm', [
    'pack', '--json', '--offline', '--ignore-scripts', '--pack-destination', path.join(temp, 'archives'),
  ], staged))[0];
}

beforeAll(() => {
  temp = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'markdown tarball-ї-')));
  staged = path.join(temp, 'source');
  consumer = path.join(temp, 'consumer project');
  fs.mkdirSync(staged);
  fs.mkdirSync(consumer);
  fs.mkdirSync(path.join(temp, 'archives'));

  for (const entry of ['package.json', 'README.md', 'LICENSE', 'tsconfig.json', 'tsup.config.ts', 'src']) {
    fs.cpSync(path.join(root, entry), path.join(staged, entry), { recursive: true });
  }
  // Development-only files must not leak into the published archive.
  fs.mkdirSync(path.join(staged, 'tests'));
  fs.writeFileSync(path.join(staged, 'tests', 'private.test.ts'), '// test fixture\n');
  fs.writeFileSync(path.join(staged, '.env'), 'FIXTURE=not-a-secret\n');
  fs.writeFileSync(path.join(staged, 'local-notes.txt'), 'development only\n');

  const modules = path.join(staged, 'node_modules');
  fs.symlinkSync(path.join(root, 'node_modules'), modules, 'dir');
  try {
    run('npm', ['run', 'build'], staged);
  } finally {
    fs.unlinkSync(modules);
  }

  report = pack();
  tarball = path.join(temp, 'archives', report.filename);
  entries = run('tar', ['-tzf', tarball], temp).trim().split('\n').sort();

  fs.writeFileSync(path.join(consumer, 'package.json'), JSON.stringify({
    name: 'tarball-consumer', version: '1.0.0', private: true, type: 'commonjs',
  }));
  run('npm', [
    'install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund',
    '--no-save', '--no-package-lock', tarball,
  ]);
  installed = path.join(consumer, 'node_modules', pkg.name);
  fs.writeFileSync(path.join(consumer, 'consumer.mjs'), childScript);
}, 120000);

afterAll(() => {
  if (temp) fs.rmSync(temp, { recursive: true, force: true });
});

const publishedFiles = [
  'LICENSE',
  'README.md',
  'dist/index.cjs',
  'dist/index.cjs.map',
  'dist/index.d.cts',
  'dist/index.d.ts',
  'dist/index.js',
  'dist/index.js.map',
  'package.json',
];

describe('packed tarball installed by npm', () => {
  it('contains only the published library files and excludes development files', () => {
    expect(report.filename).toBe(pkg.name + '-' + pkg.version + '.tgz');
    expect(entries).toEqual(publishedFiles.map((file) => 'package/' + file));
    expect(listFiles(installed)).toEqual(publishedFiles);
  });

  it('preserves the contents and metadata of every packed file', () => {
    for (const file of publishedFiles) {
      expect(
        fs.readFileSync(path.join(installed, file)).equals(fs.readFileSync(path.join(staged, file))),
        file,
      ).toBe(true);
    }
  });

  it('reports integrity hashes matching the archive and repacks identical content', () => {
    const bytes = fs.readFileSync(tarball);
    expect(report.integrity).toBe('sha512-' + crypto.createHash('sha512').update(bytes).digest('base64'));
    expect(report.shasum).toBe(crypto.createHash('sha1').update(bytes).digest('hex'));

    const second = path.join(temp, 'second-pack');
    fs.mkdirSync(second);
    const again = JSON.parse(run('npm', [
      'pack', '--json', '--offline', '--ignore-scripts', '--pack-destination', second,
    ], staged))[0];
    const extracted = path.join(temp, 'second-extract');
    fs.mkdirSync(extracted);
    run('tar', ['-xzf', path.join(second, again.filename), '-C', extracted], temp);
    expect(listFiles(path.join(extracted, 'package'))).toEqual(publishedFiles);
    for (const file of publishedFiles) {
      expect(
        fs.readFileSync(path.join(extracted, 'package', file)).equals(fs.readFileSync(path.join(installed, file))),
        file,
      ).toBe(true);
    }
  });

  it('installs offline without additional runtime dependencies', () => {
    const published = JSON.parse(fs.readFileSync(path.join(installed, 'package.json'), 'utf8'));
    expect(published.dependencies || {}).toEqual({});
    expect(published.peerDependencies || {}).toEqual({});
    expect(published.optionalDependencies || {}).toEqual({});
    expect(fs.readdirSync(path.join(consumer, 'node_modules')).filter((name) => name !== '.package-lock.json'))
      .toEqual([pkg.name]);
  });

  it('is a library-only package with no executable CLI', () => {
    const published = JSON.parse(fs.readFileSync(path.join(installed, 'package.json'), 'utf8'));
    expect(published).not.toHaveProperty('bin');
    expect(published.sideEffects).toBe(false);
    expect(fs.existsSync(path.join(consumer, 'node_modules', '.bin'))).toBe(false);
    if (process.platform !== 'win32') {
      for (const file of publishedFiles) {
        expect(fs.statSync(path.join(installed, file)).mode & 0o111, file).toBe(0);
      }
    }
  });

  it('mixes cached ESM and CommonJS entry points in one CommonJS consumer project', () => {
    const result = consume('mixed', 'esm', { esmEntry: path.join(installed, pkg.module) });
    expect(result.cjsEntry).toBe(path.join(installed, pkg.main));
    expect(result.outputs).toEqual([
      '<p><strong>mixed</strong></p>',
      '<p><strong>mixed</strong></p>',
      '<p><del>mixed</del></p>',
      '<p><del>mixed</del></p>',
    ]);
    expect(result.metadata).toEqual({ name: pkg.name, version: pkg.version });
  });

  for (const format of formats) {
    describe(format, () => {
      it('exports only the root module and package.json', () => {
        const subpaths = [
          '', '/package.json', '/dist/index.js', '/dist/index.cjs',
          '/dist/index.d.ts', '/src/index.ts', '/README.md', '/package.json/extra',
        ];
        const expected: Record<string, string> = {};
        for (const subpath of subpaths) {
          expected[subpath] = subpath === '' || subpath === '/package.json'
            ? 'resolved'
            : 'ERR_PACKAGE_PATH_NOT_EXPORTED';
        }
        expect(consume('resolution', format, { subpaths })).toEqual(expected);
      });

      it('loads and converts without logging or writing files', () => {
        const work = fs.mkdtempSync(path.join(temp, 'quiet-'));
        fs.writeFileSync(path.join(work, 'existing.txt'), 'keep me');
        expect(consume('silent', format, {}, work)).toEqual({
          outputs: [
            '<h1>Silent</h1>',
            '<p><a href="https://example.invalid/image">x</a></p>',
            '',
          ],
          cwdFiles: ['existing.txt'],
        });
        expect(fs.readFileSync(path.join(work, 'existing.txt'), 'utf8')).toBe('keep me');
      });

      it('does not carry link, image or footnote state between documents', () => {
        const result = consume('isolation', format);
        expect(result.definitionOnly).toBe('');
        expect(result.first).toBe('<p><a href="/one">guide</a></p>\n<p><img src="/one.png" alt="pic"></p>');
        expect(result.second).toBe('<p>[guide] ![pic][image]</p>');
        expect(result.third).toBe('<p><a href="/three">guide</a></p>');
        expect(result.notes[0]).toContain('id="user-content-fnref-a"');
        expect(result.notes[1]).toBe(result.notes[0]);
        expect(result.nul).toBe('<p>a\uFFFD' + 'b</p>');
      });

      it('propagates async plugin failures and recovers on the next conversion', () => {
        const result = consume('pluginFailures', format);
        for (const stage of ['remarkPlugins', 'rehypePlugins']) {
          expect(result[stage], stage).toEqual({
            promise: true,
            sameError: true,
            calls: ['first'],
            recovered: '<p><strong>text</strong></p>',
          });
        }
        expect(result.init).toBe(true);
        expect(result.later).toEqual([]);
        expect(result.nonError).toBe('plain failure');
        expect(result.option).toBe(true);
        expect(result.recovered).toBe('<h1>Recovered</h1>');
      });

      it('waits for an async remark transform before applying rehype plugins', () => {
        const result = consume('pluginHandoff', format);
        expect(result.html).toBe('<p><a href="/docs">&#x3C;docs></a></p><hr>');
        expect(result.log.filter((entry: string) => entry.startsWith('transform:')))
          .toEqual(['transform:remark', 'transform:rehype']);
        expect(result.log).toContain('configure:custom');
      });

      it('converts a file with spaces and Unicode in its path without changing the input', () => {
        const work = fs.mkdtempSync(path.join(temp, 'files-'));
        const input = path.join(work, '- вхідний файл.md');
        const output = path.join(work, 'output file.html');
        const markdown = '# Привіт\r\n\r\n- [x] готово\r\n';
        fs.writeFileSync(input, markdown);
        const html = consume('pipeline', format, { input, output }, work);
        expect(html).toBe(
          '<h1>Привіт</h1>\n<ul class="contains-task-list">\n' +
          '<li class="task-list-item"><input type="checkbox" checked disabled> готово</li>\n</ul>',
        );
        expect(fs.readFileSync(output, 'utf8')).toBe(html);
        expect(fs.readFileSync(input, 'utf8')).toBe(markdown);
        expect(fs.readdirSync(work).sort()).toEqual(['- вхідний файл.md', 'output file.html'].sort());
      });
    });
  }
});
