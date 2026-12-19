/**
 * Extend the pipeline with custom remark and rehype plugins.
 *
 * - a remark plugin that prefixes every level-1 heading with "Guide: "
 * - a rehype plugin that adds class="heading" to every rendered heading
 *
 * Run: npm run build && node examples/03-custom-plugins.ts
 */
import { visit } from 'unist-util-visit';
import { markdownToHtml } from '../dist/index.js';

// remark plugin: runs on the Markdown (mdast) tree.
const prefixHeadings = (options: { prefix: string }) => (tree: any) => {
  visit(tree, 'heading', (heading: any) => {
    if (heading.depth !== 1) return;
    const first = heading.children[0];
    if (first && first.type === 'text') {
      first.value = options.prefix + first.value;
    }
  });
};

// rehype plugin: runs on the HTML (hast) tree, before it is stringified.
const addHeadingClass = () => (tree: any) => {
  visit(tree, 'element', (node: any) => {
    if (/^h[1-6]$/.test(node.tagName)) {
      node.properties = { ...(node.properties || {}), className: ['heading'] };
    }
  });
};

const markdown = `# Setup

Intro text.

## Details
`;

console.log('plain:', await markdownToHtml(markdown));

const html = await markdownToHtml(markdown, {
  remarkPlugins: [[prefixHeadings, { prefix: 'Guide: ' }]],
  rehypePlugins: [addHeadingClass],
});
console.log('plugins:', html);

console.log('03-custom-plugins ok');
