import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const examplesDir = path.join(root, 'examples');

const documented = [
  '01-basic.ts',
  '02-link-attributes.ts',
  '03-custom-plugins.ts',
  '04-batch-files.ts',
];

function runExample(name: string): string {
  return execFileSync(process.execPath, [path.join(examplesDir, name)], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

describe('examples', () => {
  beforeAll(() => {
    execFileSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit' });
  });

  it('ships the four documented examples and a README', () => {
    for (const name of documented) {
      expect(fs.existsSync(path.join(examplesDir, name)), name).toBe(true);
    }
    const readme = fs.readFileSync(path.join(examplesDir, 'README.md'), 'utf8');
    for (const name of documented) {
      expect(readme).toContain('node examples/' + name);
    }
  });

  it('01-basic converts Markdown, including GFM by default', () => {
    const output = runExample('01-basic.ts');
    expect(output).toContain('<h1>Newsletter</h1>');
    expect(output).toContain('<p>Hello <strong>world</strong>, this is <em>Markdown</em>.</p>');
    expect(output).toContain('<li>one</li>');
    expect(output).toContain('<table>');
    expect(output).toContain('<p>~~gone~~</p>');
    expect(output.trimEnd().endsWith('01-basic ok')).toBe(true);
  });

  it('02-link-attributes adds attributes to every link', () => {
    const output = runExample('02-link-attributes.ts');
    expect(output).toContain(
      'default: <p>Read the <a href="https://example.com/docs">docs</a> or visit <a href="/">home</a>.</p>',
    );
    expect(output).toContain(
      '<a href="https://example.com/docs" target="_blank" rel="noopener noreferrer" class="external">docs</a>',
    );
    expect(output).toContain('<a href="/" target="_blank" rel="noopener noreferrer" class="external">home</a>');
    expect(output).toContain('no gfm: <p>~~gone~~ and www.example.com</p>');
    expect(output.trimEnd().endsWith('02-link-attributes ok')).toBe(true);
  });

  it('03-custom-plugins applies remark and rehype plugins', () => {
    const output = runExample('03-custom-plugins.ts');
    const [plain, plugins] = output.split('plugins:');
    expect(plain).toContain('<h1>Setup</h1>');
    expect(plain).not.toContain('class="heading"');
    expect(plugins).toContain('<h1 class="heading">Guide: Setup</h1>');
    expect(plugins).toContain('<h2 class="heading">Details</h2>');
    expect(output.trimEnd().endsWith('03-custom-plugins ok')).toBe(true);
  });

  it('04-batch-files converts every Markdown file in a folder', () => {
    const output = runExample('04-batch-files.ts');
    expect(output).toContain('converted digest.md -> digest.html');
    expect(output).toContain('converted welcome.md -> welcome.html');
    expect(output).not.toContain('notes.txt ->');
    expect(output).toContain('output files: digest.html, welcome.html');
    expect(output).toContain('<a href="https://example.com/1" target="_blank" rel="noopener">One</a>');
    expect(output.trimEnd().endsWith('04-batch-files ok')).toBe(true);
  });

  it('keeps examples/ out of the published tarball', () => {
    const raw = execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
      cwd: root,
      encoding: 'utf8',
    });
    const packed = JSON.parse(raw.slice(raw.indexOf('['))) as Array<{
      files?: Array<{ path: string }>;
    }>;
    const paths = (packed[0]?.files ?? []).map((file) => file.path);
    expect(paths.length).toBeGreaterThan(0);
    expect(
      paths.some((file) => file.startsWith('examples/')),
      'examples leaked into the tarball:\n' + paths.join('\n'),
    ).toBe(false);
  });
});
