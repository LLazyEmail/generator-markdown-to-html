/**
 * Convert every Markdown file in a folder to HTML.
 *
 * The example writes its input files to a temporary directory, converts them,
 * and removes the directory before it exits.
 *
 * Run: npm run build && node examples/04-batch-files.ts
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { markdownToHtml } from '../dist/index.js';

const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gmh-example-batch-'));
const inDir = path.join(workDir, 'md');
const outDir = path.join(workDir, 'html');
fs.mkdirSync(inDir);
fs.mkdirSync(outDir);

fs.writeFileSync(path.join(inDir, 'welcome.md'), '# Welcome\n\nThanks for subscribing.\n');
fs.writeFileSync(path.join(inDir, 'digest.md'), '# Digest\n\n- [One](https://example.com/1)\n');
fs.writeFileSync(path.join(inDir, 'notes.txt'), 'not markdown\n');

const sources = fs
  .readdirSync(inDir)
  .filter((name) => name.endsWith('.md'))
  .sort();

for (const name of sources) {
  const markdown = fs.readFileSync(path.join(inDir, name), 'utf8');
  const html = await markdownToHtml(markdown, {
    linkAttributes: { target: '_blank', rel: 'noopener' },
  });
  const outName = name.replace(/\.md$/, '.html');
  fs.writeFileSync(path.join(outDir, outName), html + '\n');
  console.log('converted', name, '->', outName);
}

console.log('output files:', fs.readdirSync(outDir).sort().join(', '));
console.log(fs.readFileSync(path.join(outDir, 'digest.html'), 'utf8').trimEnd());

fs.rmSync(workDir, { recursive: true, force: true });
console.log('04-batch-files ok');
