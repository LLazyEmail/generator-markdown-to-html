/**
 * Basic Markdown to HTML conversion with markdownToHtml().
 *
 * Run: npm run build && node examples/01-basic.ts
 */
import { markdownToHtml } from '../dist/index.js';

const markdown = `# Newsletter

Hello **world**, this is *Markdown*.

- one
- two
`;

const html = await markdownToHtml(markdown);
console.log(html);

// GitHub Flavored Markdown is on by default: tables, strikethrough, task lists.
console.log(await markdownToHtml('| a | b |\n| - | - |\n| 1 | 2 |'));
console.log(await markdownToHtml('~~gone~~', { gfm: false }));

console.log('01-basic ok');
