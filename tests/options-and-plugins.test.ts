import { describe, it, expect } from 'vitest';
import { markdownToHtml } from '../src/index';
import { visit } from 'unist-util-visit';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const TABLE = '| a | b |\n| - | - |\n| 1 | 2 |';
const TASK_LIST = '- [ ] todo\n- [x] done';
const AUTOLINKS = 'https://example.com and www.example.org';
const FOOTNOTE = 'a[^1]\n\n[^1]: note';

/** remark plugin: appends a suffix to every mdast text node. */
const appendText = (suffix: string) => () => (tree: any) => {
  visit(tree, 'text', (node: any) => {
    node.value += suffix;
  });
};

/** remark plugin configured through a tuple: appends `options.suffix`. */
const appendTextFromOptions = (options: { suffix?: string } = {}) => (tree: any) => {
  visit(tree, 'text', (node: any) => {
    node.value += options.suffix ?? '';
  });
};

/** rehype plugin: marks every `<p>` with the given attribute. */
const markParagraphs = (name: string, value: string) => () => (tree: any) => {
  visit(tree, 'element', (node: any) => {
    if (node.tagName === 'p') {
      node.properties = { ...(node.properties || {}), [name]: value };
    }
  });
};

/** rehype plugin configured through a tuple: sets `data-class` from options. */
const addParagraphClass = (options: { className?: string } = {}) => (tree: any) => {
  visit(tree, 'element', (node: any) => {
    if (node.tagName === 'p') {
      node.properties = { ...(node.properties || {}), className: options.className };
    }
  });
};

/** rehype plugin: appends a suffix to the `data-order` attribute of every `<p>`. */
const recordOrder = (suffix: string) => () => (tree: any) => {
  visit(tree, 'element', (node: any) => {
    if (node.tagName === 'p') {
      node.properties = node.properties || {};
      node.properties['data-order'] = (node.properties['data-order'] || '') + suffix;
    }
  });
};

// ---------------------------------------------------------------------------
// gfm option
// ---------------------------------------------------------------------------

describe('gfm option', () => {
  describe('enabled (default)', () => {
    it('is enabled when no options are passed', async () => {
      const html = await markdownToHtml(TABLE);

      expect(html).toContain('<table>');
      expect(html).toContain('<td>1</td>');
    });

    it('is enabled when gfm is explicitly true', async () => {
      const html = await markdownToHtml(`${TABLE}\n\n~~gone~~`, { gfm: true });

      expect(html).toContain('<table>');
      expect(html).toContain('<del>gone</del>');
    });

    it('renders task lists with checkboxes', async () => {
      const html = await markdownToHtml(TASK_LIST);

      expect(html).toContain('<ul class="contains-task-list">');
      expect(html).toContain('<li class="task-list-item"><input type="checkbox" disabled> todo</li>');
      expect(html).toContain('<li class="task-list-item"><input type="checkbox" checked disabled> done</li>');
    });

    it('turns bare URLs and www addresses into links', async () => {
      const html = await markdownToHtml(AUTOLINKS);

      expect(html).toContain('<a href="https://example.com">https://example.com</a>');
      expect(html).toContain('<a href="http://www.example.org">www.example.org</a>');
    });

    it('renders footnotes', async () => {
      const html = await markdownToHtml(FOOTNOTE);

      expect(html).toContain('data-footnote-ref');
      expect(html).toContain('<section data-footnotes');
    });
  });

  describe('disabled with gfm: false', () => {
    it('does not render tables', async () => {
      const html = await markdownToHtml(TABLE, { gfm: false });

      expect(html).not.toContain('<table>');
      expect(html).toContain('| a | b |');
    });

    it('does not render strikethrough', async () => {
      const html = await markdownToHtml('~~gone~~', { gfm: false });

      expect(html).toBe('<p>~~gone~~</p>');
      expect(html).not.toContain('<del>');
    });

    it('does not autolink bare URLs', async () => {
      const html = await markdownToHtml(AUTOLINKS, { gfm: false });

      expect(html).toBe('<p>https://example.com and www.example.org</p>');
      expect(html).not.toContain('<a ');
    });

    it('keeps task list markers as plain list text', async () => {
      const html = await markdownToHtml(TASK_LIST, { gfm: false });

      expect(html).toContain('<ul>');
      expect(html).toContain('<li>[ ] todo</li>');
      expect(html).toContain('<li>[x] done</li>');
      expect(html).not.toContain('checkbox');
      expect(html).not.toContain('task-list-item');
    });

    it('treats footnote syntax as a regular reference link', async () => {
      const html = await markdownToHtml(FOOTNOTE, { gfm: false });

      expect(html).toBe('<p>a<a href="note">^1</a></p>');
      expect(html).not.toContain('data-footnote');
    });

    it('still renders standard CommonMark constructs', async () => {
      const html = await markdownToHtml(
        '# Title\n\nSome *text* and **bold**.\n\n[docs](https://example.com)\n\n<https://example.org>\n\n- one\n- two',
        { gfm: false },
      );

      expect(html).toContain('<h1>Title</h1>');
      expect(html).toContain('<p>Some <em>text</em> and <strong>bold</strong>.</p>');
      expect(html).toContain('<a href="https://example.com">docs</a>');
      // Angle-bracket autolinks are CommonMark, not GFM.
      expect(html).toContain('<a href="https://example.org">https://example.org</a>');
      expect(html).toContain('<li>one</li>');
    });
  });
});

// ---------------------------------------------------------------------------
// linkAttributes option
// ---------------------------------------------------------------------------

describe('linkAttributes option', () => {
  it('adds a single custom attribute', async () => {
    const html = await markdownToHtml('[docs](https://example.com)', {
      linkAttributes: { target: '_blank' },
    });

    expect(html).toBe('<p><a href="https://example.com" target="_blank">docs</a></p>');
  });

  it('adds several attributes to the same link', async () => {
    const html = await markdownToHtml('[docs](https://example.com)', {
      linkAttributes: { target: '_blank', rel: 'noopener noreferrer' },
    });

    expect(html).toBe(
      '<p><a href="https://example.com" target="_blank" rel="noopener noreferrer">docs</a></p>',
    );
  });

  it('applies attributes to every link in the document', async () => {
    const html = await markdownToHtml(
      '[one](https://example.com), [two](https://example.org) and [three](/local)',
      { linkAttributes: { className: 'external' } },
    );

    expect(html.match(/class="external"/g)).toHaveLength(3);
  });

  it('applies attributes to links nested in other blocks', async () => {
    const html = await markdownToHtml(
      '> [quote](https://example.com)\n\n- [item](https://example.com)\n\n| [cell](https://example.com) |\n| - |',
      { linkAttributes: { rel: 'nofollow' } },
    );

    expect(html).toContain('<blockquote>');
    expect(html).toContain('<table>');
    expect(html.match(/rel="nofollow"/g)).toHaveLength(3);
  });

  // NOTE: linkAttributes are merged by visiting mdast 'link' nodes only.
  // Reference-style links are 'linkReference' nodes, so they currently render
  // without the extra attributes. This test pins the current behavior; if
  // reference links are supported later, update it to expect the attributes.
  it('does not currently apply attributes to reference-style links', async () => {
    const options = { linkAttributes: { target: '_blank' } };

    expect(await markdownToHtml('[docs][ref]\n\n[ref]: https://example.com', options)).toBe(
      '<p><a href="https://example.com">docs</a></p>',
    );
    expect(await markdownToHtml('[ref][]\n\n[ref]: https://example.com', options)).toBe(
      '<p><a href="https://example.com">ref</a></p>',
    );
    expect(await markdownToHtml('[ref]\n\n[ref]: https://example.com', options)).toBe(
      '<p><a href="https://example.com">ref</a></p>',
    );
  });

  it('applies attributes to GFM autolinks', async () => {
    const html = await markdownToHtml('Visit https://example.com', {
      linkAttributes: { rel: 'nofollow' },
    });

    expect(html).toBe('<p>Visit <a href="https://example.com" rel="nofollow">https://example.com</a></p>');
  });

  it('applies attributes to CommonMark angle-bracket autolinks', async () => {
    const html = await markdownToHtml('<https://example.com> and <me@example.com>', {
      gfm: false,
      linkAttributes: { target: '_blank' },
    });

    expect(html).toBe(
      '<p><a href="https://example.com" target="_blank">https://example.com</a> and ' +
        '<a href="mailto:me@example.com" target="_blank">me@example.com</a></p>',
    );
  });

  it('applies attributes to a link that wraps an image', async () => {
    const html = await markdownToHtml('[![logo](logo.png)](https://example.com)', {
      linkAttributes: { rel: 'noopener' },
    });

    expect(html).toBe(
      '<p><a href="https://example.com" rel="noopener"><img src="logo.png" alt="logo"></a></p>',
    );
  });

  it('does not touch standalone images', async () => {
    const html = await markdownToHtml('![logo](logo.png)', {
      linkAttributes: { target: '_blank' },
    });

    expect(html).toBe('<p><img src="logo.png" alt="logo"></p>');
  });

  it('does not touch link syntax inside inline code', async () => {
    const html = await markdownToHtml('`[docs](https://example.com)`', {
      linkAttributes: { target: '_blank' },
    });

    expect(html).toBe('<p><code>[docs](https://example.com)</code></p>');
  });

  it('preserves the original href', async () => {
    const html = await markdownToHtml('[docs](https://example.com/path?q=1#frag)', {
      linkAttributes: { target: '_blank', rel: 'noopener' },
    });

    expect(html).toContain('href="https://example.com/path?q=1#frag"');
  });

  it('preserves an existing link title when adding other attributes', async () => {
    const html = await markdownToHtml('[docs](https://example.com "Docs")', {
      linkAttributes: { target: '_blank' },
    });

    expect(html).toBe('<p><a href="https://example.com" title="Docs" target="_blank">docs</a></p>');
  });

  it('overrides an existing link title when the same attribute is given', async () => {
    const html = await markdownToHtml('[docs](https://example.com "Docs")', {
      linkAttributes: { title: 'Custom' },
    });

    expect(html).toBe('<p><a href="https://example.com" title="Custom">docs</a></p>');
  });

  it('overrides href when linkAttributes contains href', async () => {
    const html = await markdownToHtml('[docs](https://example.com)', {
      linkAttributes: { href: 'https://other.example' },
    });

    expect(html).toBe('<p><a href="https://other.example">docs</a></p>');
  });

  it('maps hast property names such as className to HTML attributes', async () => {
    const html = await markdownToHtml('[docs](https://example.com)', {
      linkAttributes: { className: 'external', id: 'docs-link', hreflang: 'en' },
    });

    expect(html).toBe(
      '<p><a href="https://example.com" class="external" id="docs-link" hreflang="en">docs</a></p>',
    );
  });

  it('joins array values for className', async () => {
    const html = await markdownToHtml('[docs](https://example.com)', {
      linkAttributes: { className: ['external', 'tracked'] },
    });

    expect(html).toContain('class="external tracked"');
  });

  it('renders data-* attributes and numeric values', async () => {
    const html = await markdownToHtml('[docs](https://example.com)', {
      linkAttributes: { 'data-track': 'docs', tabindex: 0 },
    });

    expect(html).toContain('data-track="docs"');
    expect(html).toContain('tabindex="0"');
  });

  it('renders true booleans as boolean attributes and omits false ones', async () => {
    const html = await markdownToHtml('[file](https://example.com/file.pdf)', {
      linkAttributes: { download: true, hidden: false },
    });

    expect(html).toBe('<p><a href="https://example.com/file.pdf" download>file</a></p>');
  });

  it('escapes attribute values', async () => {
    const html = await markdownToHtml('[docs](https://example.com)', {
      linkAttributes: { title: 'a"b<c' },
    });

    expect(html).toBe('<p><a href="https://example.com" title="a&#x22;b<c">docs</a></p>');
  });

  it('leaves links unchanged when linkAttributes is an empty object', async () => {
    const html = await markdownToHtml('[docs](https://example.com)', { linkAttributes: {} });

    expect(html).toBe('<p><a href="https://example.com">docs</a></p>');
  });

  it('leaves links unchanged when linkAttributes is undefined', async () => {
    const html = await markdownToHtml('[docs](https://example.com)', {
      linkAttributes: undefined,
    });

    expect(html).toBe('<p><a href="https://example.com">docs</a></p>');
  });

  it('works together with gfm: false', async () => {
    const html = await markdownToHtml('[docs](https://example.com) https://bare.example', {
      gfm: false,
      linkAttributes: { target: '_blank' },
    });

    expect(html).toBe(
      '<p><a href="https://example.com" target="_blank">docs</a> https://bare.example</p>',
    );
  });
});

// ---------------------------------------------------------------------------
// remarkPlugins / rehypePlugins options
// ---------------------------------------------------------------------------

describe('remarkPlugins option', () => {
  it('applies a single remark plugin', async () => {
    const html = await markdownToHtml('hello', { remarkPlugins: [appendText('!')] });

    expect(html).toBe('<p>hello!</p>');
  });

  it('applies multiple remark plugins in the order they are listed', async () => {
    const ab = await markdownToHtml('x', {
      remarkPlugins: [appendText(' A'), appendText(' B')],
    });
    const ba = await markdownToHtml('x', {
      remarkPlugins: [appendText(' B'), appendText(' A')],
    });

    expect(ab).toBe('<p>x A B</p>');
    expect(ba).toBe('<p>x B A</p>');
  });

  it('supports [plugin, options] tuples and passes the options through', async () => {
    const html = await markdownToHtml('hello', {
      remarkPlugins: [[appendTextFromOptions, { suffix: ' (tuple)' }]],
    });

    expect(html).toBe('<p>hello (tuple)</p>');
  });

  it('supports a tuple whose plugin does not use its options', async () => {
    const html = await markdownToHtml('hello', {
      remarkPlugins: [[appendText('!'), {}]],
    });

    expect(html).toBe('<p>hello!</p>');
  });

  it('mixes plain plugins and tuples', async () => {
    const html = await markdownToHtml('x', {
      remarkPlugins: [appendText(' A'), [appendTextFromOptions, { suffix: ' B' }]],
    });

    expect(html).toBe('<p>x A B</p>');
  });

  it('supports async remark plugins', async () => {
    const asyncPlugin = () => async (tree: any) => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      visit(tree, 'text', (node: any) => {
        node.value += ' async';
      });
    };

    const html = await markdownToHtml('x', { remarkPlugins: [asyncPlugin] });

    expect(html).toBe('<p>x async</p>');
  });

  it('can transform headings', async () => {
    const prefixHeading = () => (tree: any) => {
      visit(tree, 'heading', (node: any) => {
        if (node.children?.[0]?.type === 'text') {
          node.children[0].value = '# ' + node.children[0].value;
        }
      });
    };

    const html = await markdownToHtml('# Hello\n\n## World', {
      remarkPlugins: [prefixHeading],
    });

    expect(html).toContain('<h1># Hello</h1>');
    expect(html).toContain('<h2># World</h2>');
  });

  it('treats an empty remarkPlugins array like no plugins', async () => {
    const html = await markdownToHtml('x', { remarkPlugins: [] });

    expect(html).toBe('<p>x</p>');
  });

  it('propagates errors thrown by a remark plugin', async () => {
    const failing = () => () => {
      throw new Error('remark plugin failed');
    };

    await expect(markdownToHtml('x', { remarkPlugins: [failing] })).rejects.toThrow(
      'remark plugin failed',
    );
  });

  it('runs after the built-in linkAttributes plugin', async () => {
    const setRel = () => (tree: any) => {
      visit(tree, 'link', (node: any) => {
        node.data = node.data || {};
        node.data.hProperties = { ...(node.data.hProperties || {}), rel: 'from-plugin' };
      });
    };

    const html = await markdownToHtml('[docs](https://example.com)', {
      linkAttributes: { rel: 'from-attrs', target: '_blank' },
      remarkPlugins: [setRel],
    });

    // The plugin keeps target from linkAttributes and overrides rel.
    expect(html).toBe(
      '<p><a href="https://example.com" rel="from-plugin" target="_blank">docs</a></p>',
    );
  });

  it('works when gfm is disabled', async () => {
    const html = await markdownToHtml('~~x~~', {
      gfm: false,
      remarkPlugins: [appendText('!')],
    });

    expect(html).toBe('<p>~~x~~!</p>');
  });
});

describe('rehypePlugins option', () => {
  it('applies a single rehype plugin', async () => {
    const html = await markdownToHtml('hello', {
      rehypePlugins: [markParagraphs('data-plugin', 'yes')],
    });

    expect(html).toBe('<p data-plugin="yes">hello</p>');
  });

  it('applies multiple rehype plugins in the order they are listed', async () => {
    const html = await markdownToHtml('x', {
      rehypePlugins: [recordOrder('1'), recordOrder('2'), recordOrder('3')],
    });

    expect(html).toBe('<p data-order="123">x</p>');
  });

  it('supports [plugin, options] tuples and passes the options through', async () => {
    const html = await markdownToHtml('hello', {
      rehypePlugins: [[addParagraphClass, { className: 'lead' }]],
    });

    expect(html).toBe('<p class="lead">hello</p>');
  });

  it('supports a tuple whose plugin does not use its options', async () => {
    const html = await markdownToHtml('hello', {
      rehypePlugins: [[markParagraphs('data-x', '1'), {}]],
    });

    expect(html).toBe('<p data-x="1">hello</p>');
  });

  it('mixes plain plugins and tuples', async () => {
    const html = await markdownToHtml('x', {
      rehypePlugins: [recordOrder('a'), [addParagraphClass, { className: 'b' }]],
    });

    expect(html).toBe('<p data-order="a" class="b">x</p>');
  });

  it('can change element types', async () => {
    const demoteH1 = () => (tree: any) => {
      visit(tree, 'element', (node: any) => {
        if (node.tagName === 'h1') node.tagName = 'h2';
      });
    };

    const html = await markdownToHtml('# Title', { rehypePlugins: [demoteH1] });

    expect(html).toBe('<h2>Title</h2>');
  });

  it('treats an empty rehypePlugins array like no plugins', async () => {
    const html = await markdownToHtml('x', { rehypePlugins: [] });

    expect(html).toBe('<p>x</p>');
  });

  it('propagates errors thrown by a rehype plugin', async () => {
    const failing = () => () => {
      throw new Error('rehype plugin failed');
    };

    await expect(markdownToHtml('x', { rehypePlugins: [failing] })).rejects.toThrow(
      'rehype plugin failed',
    );
  });

  it('sees attributes added by linkAttributes', async () => {
    const recordTarget = () => (tree: any) => {
      visit(tree, 'element', (node: any) => {
        if (node.tagName === 'a') {
          node.properties['data-seen-target'] = String(node.properties.target);
        }
      });
    };

    const html = await markdownToHtml('[docs](https://example.com)', {
      linkAttributes: { target: '_blank' },
      rehypePlugins: [recordTarget],
    });

    expect(html).toBe(
      '<p><a href="https://example.com" target="_blank" data-seen-target="_blank">docs</a></p>',
    );
  });

  it('can override attributes added by linkAttributes', async () => {
    const setRel = () => (tree: any) => {
      visit(tree, 'element', (node: any) => {
        if (node.tagName === 'a') node.properties.rel = 'from-rehype';
      });
    };

    const html = await markdownToHtml('[docs](https://example.com)', {
      linkAttributes: { rel: 'from-attrs' },
      rehypePlugins: [setRel],
    });

    expect(html).toBe('<p><a href="https://example.com" rel="from-rehype">docs</a></p>');
  });
});

describe('remarkPlugins and rehypePlugins combined', () => {
  it('runs remark plugins on the Markdown tree and rehype plugins on the HTML tree', async () => {
    const seen: string[] = [];
    const remarkRecorder = () => (tree: any) => {
      seen.push('remark:' + tree.type);
    };
    const rehypeRecorder = () => (tree: any) => {
      seen.push('rehype:' + tree.type);
    };

    await markdownToHtml('x', {
      remarkPlugins: [remarkRecorder],
      rehypePlugins: [rehypeRecorder],
    });

    expect(seen).toEqual(['remark:root', 'rehype:root']);
  });

  it('applies both remark and rehype plugins to the output', async () => {
    const html = await markdownToHtml('hello', {
      remarkPlugins: [appendText(' world')],
      rehypePlugins: [markParagraphs('data-stage', 'html')],
    });

    expect(html).toBe('<p data-stage="html">hello world</p>');
  });

  it('keeps ordering within each stage when both are combined', async () => {
    const html = await markdownToHtml('x', {
      remarkPlugins: [appendText(' A'), [appendTextFromOptions, { suffix: ' B' }]],
      rehypePlugins: [recordOrder('1'), recordOrder('2')],
    });

    expect(html).toBe('<p data-order="12">x A B</p>');
  });

  it('lets a rehype plugin observe changes made by a remark plugin', async () => {
    const uppercaseParagraphs = () => (tree: any) => {
      visit(tree, 'element', (node: any) => {
        if (node.tagName === 'p' && node.children?.[0]?.type === 'text') {
          node.properties = { ...(node.properties || {}), 'data-text': node.children[0].value };
        }
      });
    };

    const html = await markdownToHtml('hello', {
      remarkPlugins: [appendText('!')],
      rehypePlugins: [uppercaseParagraphs],
    });

    expect(html).toBe('<p data-text="hello!">hello!</p>');
  });

  it('combines all options: gfm, linkAttributes, remarkPlugins and rehypePlugins', async () => {
    const html = await markdownToHtml(`${TABLE}\n\n[docs](https://example.com)`, {
      gfm: true,
      linkAttributes: { target: '_blank' },
      remarkPlugins: [[appendTextFromOptions, { suffix: '!' }]],
      rehypePlugins: [[addParagraphClass, { className: 'note' }]],
    });

    expect(html).toContain('<table>');
    expect(html).toContain(
      '<p class="note"><a href="https://example.com" target="_blank">docs!</a></p>',
    );
  });
});
