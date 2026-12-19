/**
 * Add HTML attributes to every rendered link with the linkAttributes option,
 * and optionally turn GitHub Flavored Markdown off.
 *
 * Run: npm run build && node examples/02-link-attributes.ts
 */
import { markdownToHtml } from '../dist/index.js';

const markdown = 'Read the [docs](https://example.com/docs) or visit [home](/).';

console.log('default:', await markdownToHtml(markdown));

console.log(
  'external:',
  await markdownToHtml(markdown, {
    linkAttributes: { target: '_blank', rel: 'noopener noreferrer', className: 'external' },
  }),
);

// gfm: false leaves tables and strikethrough as plain text.
console.log('no gfm:', await markdownToHtml('~~gone~~ and www.example.com', { gfm: false }));

console.log('02-link-attributes ok');
