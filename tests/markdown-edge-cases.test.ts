import { describe, it, expect } from 'vitest';
import * as api from '../src/index';
import defaultExport, { markdownToHtml } from '../src/index';

// Edge-case behaviour of markdownToHtml, verified against src/index.ts and
// described in docs/architecture.md.
//
// Intentionally NOT covered here: `linkAttributes` on reference-style links
// (`[text][ref]`, `[ref][]`, `[ref]`), which draft PR #52 changes.

const asAny = (value: unknown) => value as any;

describe('exports and return value', () => {
  it('exposes markdownToHtml as both a named and the default export', () => {
    expect(api.markdownToHtml).toBe(markdownToHtml);
    expect(defaultExport).toBe(markdownToHtml);
    expect(Object.keys(api).sort()).toEqual(['default', 'markdownToHtml']);
  });

  it('always returns a Promise', async () => {
    const result = markdownToHtml('# T');
    expect(result).toBeInstanceOf(Promise);
    expect(await result).toBe('<h1>T</h1>');
  });

  it('does not mutate the options object', async () => {
    const options = Object.freeze({
      gfm: true,
      linkAttributes: Object.freeze({ target: '_blank' }),
      remarkPlugins: Object.freeze([]),
      rehypePlugins: Object.freeze([]),
    });
    const snapshot = JSON.stringify(options);

    await markdownToHtml('[a](u) [b](v)', asAny(options));

    expect(JSON.stringify(options)).toBe(snapshot);
  });

  it('keeps concurrent calls independent', async () => {
    const results = await Promise.all([
      markdownToHtml('| a |\n| - |\n| 1 |'),
      markdownToHtml('| a |\n| - |\n| 1 |', { gfm: false }),
      markdownToHtml('[x](u)', { linkAttributes: { id: 'one' } }),
      markdownToHtml('[x](u)'),
    ]);

    expect(results[0]).toContain('<table>');
    expect(results[1]).not.toContain('<table>');
    expect(results[2]).toBe('<p><a href="u" id="one">x</a></p>');
    expect(results[3]).toBe('<p><a href="u">x</a></p>');
  });
});

describe('empty and whitespace input', () => {
  it('returns an empty string for whitespace-only input', async () => {
    expect(await markdownToHtml('  \n\n  \t\n')).toBe('');
  });

  it('returns an empty string when the Markdown argument is omitted', async () => {
    expect(await markdownToHtml(asAny(undefined))).toBe('');
  });

  it('returns an empty string for null input', async () => {
    expect(await markdownToHtml(asAny(null))).toBe('');
  });

  it('drops a trailing newline from the output', async () => {
    expect(await markdownToHtml('# T\n\n\n')).toBe('<h1>T</h1>');
  });

  it('decodes Buffer and Uint8Array input as UTF-8', async () => {
    expect(await markdownToHtml(asAny(Buffer.from('# Привіт', 'utf8')))).toBe(
      '<h1>Привіт</h1>',
    );
    expect(
      await markdownToHtml(asAny(new TextEncoder().encode('*ok*'))),
    ).toBe('<p><em>ok</em></p>');
  });

  it('rejects unsupported truthy non-string input', async () => {
    await expect(markdownToHtml(asAny(123))).rejects.toThrow(TypeError);
    await expect(markdownToHtml(asAny(true))).rejects.toThrow(TypeError);
  });
});

describe('line endings and BOM', () => {
  it('ignores a leading UTF-8 BOM', async () => {
    expect(await markdownToHtml('\uFEFF# T')).toBe('<h1>T</h1>');
  });

  it('treats CRLF like LF between blocks', async () => {
    expect(await markdownToHtml('# T\r\n\r\nline\r\n')).toBe(
      '<h1>T</h1>\n<p>line</p>',
    );
  });

  it('parses GFM tables with CRLF line endings', async () => {
    const html = await markdownToHtml('| a |\r\n| - |\r\n| 1 |\r\n');
    expect(html).toBe(
      '<table>\n<thead>\n<tr>\n<th>a</th>\n</tr>\n</thead>\n<tbody>\n<tr>\n<td>1</td>\n</tr>\n</tbody>\n</table>',
    );
  });

  it('keeps CR characters inside fenced code blocks with CRLF endings', async () => {
    expect(await markdownToHtml('```\r\nx\r\ny\r\n```\r\n')).toBe(
      '<pre><code>x\r\ny\n</code></pre>',
    );
  });

  it('does not treat a lone CR as a line break', async () => {
    expect(await markdownToHtml('a\rb')).toBe('<p>a\rb</p>');
  });

  it('keeps soft line breaks inside paragraphs', async () => {
    expect(await markdownToHtml('a\nb')).toBe('<p>a\nb</p>');
  });

  it('turns two trailing spaces or a trailing backslash into a hard break', async () => {
    expect(await markdownToHtml('a  \nb')).toBe('<p>a<br>\nb</p>');
    expect(await markdownToHtml('a\\\nb')).toBe('<p>a<br>\nb</p>');
  });
});

describe('Unicode', () => {
  it('passes Cyrillic, CJK and emphasis through unchanged', async () => {
    expect(
      await markdownToHtml('# Привіт, світе!\n\n日本語 *世界*'),
    ).toBe('<h1>Привіт, світе!</h1>\n<p>日本語 <em>世界</em></p>');
  });

  it('percent-encodes non-ASCII characters in link destinations', async () => {
    expect(await markdownToHtml('[посилання](https://ex.ua/шлях)')).toBe(
      '<p><a href="https://ex.ua/%D1%88%D0%BB%D1%8F%D1%85">посилання</a></p>',
    );
  });

  it('keeps emoji, including ZWJ sequences, and combining characters', async () => {
    expect(await markdownToHtml('👨‍👩‍👧‍👦 🇺🇦 e\u0301')).toBe(
      '<p>👨‍👩‍👧‍👦 🇺🇦 é</p>',
    );
  });

  it('keeps right-to-left text', async () => {
    expect(await markdownToHtml('שלום עולם')).toBe('<p>שלום עולם</p>');
  });

  it('keeps non-breaking and zero-width spaces', async () => {
    expect(await markdownToHtml('a\u00A0b\u200Bc')).toBe('<p>a\u00A0b\u200Bc</p>');
  });

  it('renders Unicode inside tables and code', async () => {
    const html = await markdownToHtml('| назва |\n| - |\n| `код` |');
    expect(html).toContain('<th>назва</th>');
    expect(html).toContain('<td><code>код</code></td>');
  });
});

describe('raw HTML handling', () => {
  it('drops raw HTML blocks, including scripts', async () => {
    expect(await markdownToHtml('<script>alert(1)</script>')).toBe('');
    expect(await markdownToHtml('a\n\n<div>\nx\n</div>\n\nb')).toBe(
      '<p>a</p>\n<p>b</p>',
    );
  });

  it('drops inline raw HTML but keeps its text content', async () => {
    expect(
      await markdownToHtml('a <b>bold</b> <img src=x onerror=alert(1)>'),
    ).toBe('<p>a bold </p>');
  });

  it('drops HTML comments', async () => {
    expect(await markdownToHtml('<!-- c -->\n\ntext')).toBe('<p>text</p>');
    expect(await markdownToHtml('text <!-- c --> more')).toBe(
      '<p>text  more</p>',
    );
  });

  it('drops raw HTML inside link text', async () => {
    expect(await markdownToHtml('[<b>x</b>](u)')).toBe(
      '<p><a href="u">x</a></p>',
    );
  });

  it('escapes HTML written inside code spans and indented code', async () => {
    expect(await markdownToHtml('`<b>&</b>`')).toBe(
      '<p><code>&#x3C;b>&#x26;&#x3C;/b></code></p>',
    );
    expect(await markdownToHtml('    <i>code</i>')).toBe(
      '<pre><code>&#x3C;i>code&#x3C;/i>\n</code></pre>',
    );
  });
});

describe('URL pass-through (no sanitization)', () => {
  it('keeps javascript: link destinations', async () => {
    expect(await markdownToHtml('[x](javascript:alert(1))')).toBe(
      '<p><a href="javascript:alert(1)">x</a></p>',
    );
  });

  it('keeps data: link destinations', async () => {
    expect(
      await markdownToHtml('[x](data:text/html,<script>alert(1)</script>)'),
    ).toBe(
      '<p><a href="data:text/html,%3Cscript%3Ealert(1)%3C/script%3E">x</a></p>',
    );
  });

  it('allows arbitrary attributes, including event handlers, via linkAttributes', async () => {
    expect(
      await markdownToHtml('[x](u)', { linkAttributes: { onclick: 'x' } }),
    ).toBe('<p><a href="u" onclick="x">x</a></p>');
  });

  it('keeps relative links, fragment links and mailto links', async () => {
    expect(await markdownToHtml('[x](../a.md)')).toBe(
      '<p><a href="../a.md">x</a></p>',
    );
    expect(await markdownToHtml('[x](#sec)')).toBe(
      '<p><a href="#sec">x</a></p>',
    );
    expect(await markdownToHtml('[x](mailto:a@b.com)')).toBe(
      '<p><a href="mailto:a@b.com">x</a></p>',
    );
  });
});

describe('escaping and character references', () => {
  it('escapes ampersands and less-than signs in text, leaving greater-than signs', async () => {
    expect(await markdownToHtml('a & b < c > d')).toBe(
      '<p>a &#x26; b &#x3C; c > d</p>',
    );
    expect(await markdownToHtml('3<4')).toBe('<p>3&#x3C;4</p>');
  });

  it('decodes known character references and escapes unknown ones', async () => {
    expect(await markdownToHtml('&copy; &#65; &unknown;')).toBe(
      '<p>© A &#x26;unknown;</p>',
    );
  });

  it('escapes ampersands in link destinations', async () => {
    expect(await markdownToHtml('[x](https://e.com/?a=1&b=2)')).toBe(
      '<p><a href="https://e.com/?a=1&#x26;b=2">x</a></p>',
    );
  });

  it('escapes quotes in link titles and image alt text', async () => {
     expect(await markdownToHtml(String.raw`[x](https://e.com "ti \"t\"")`)).toBe(
      '<p><a href="https://e.com" title="ti &#x22;t&#x22;">x</a></p>',
    );
    expect(await markdownToHtml('![alt "q"](img.png "t")')).toBe(
      '<p><img src="img.png" alt="alt &#x22;q&#x22;" title="t"></p>',
    );
  });

  it('honours backslash escapes', async () => {
    expect(await markdownToHtml('\\*not em\\*')).toBe('<p>*not em*</p>');
  });
});

describe('CommonMark block constructs', () => {
  it('renders setext headings', async () => {
    expect(await markdownToHtml('Title\n=====\n\nSub\n---')).toBe(
      '<h1>Title</h1>\n<h2>Sub</h2>',
    );
  });

  it('renders thematic breaks and strips closing heading markers', async () => {
    expect(await markdownToHtml('a\n\n---\n\nb')).toBe(
      '<p>a</p>\n<hr>\n<p>b</p>',
    );
    expect(await markdownToHtml('## H ##')).toBe('<h2>H</h2>');
  });

  it('does not add heading IDs', async () => {
    expect(await markdownToHtml('# Hello World')).toBe('<h1>Hello World</h1>');
  });

  it('renders nested blockquotes', async () => {
    expect(await markdownToHtml('> q\n>\n> > nested')).toBe(
      '<blockquote>\n<p>q</p>\n<blockquote>\n<p>nested</p>\n</blockquote>\n</blockquote>',
    );
  });

  it('keeps lazy continuation lines inside blockquotes', async () => {
    expect(await markdownToHtml('> a\nb')).toBe(
      '<blockquote>\n<p>a\nb</p>\n</blockquote>',
    );
  });

  it('renders ordered lists with a non-1 start', async () => {
    expect(await markdownToHtml('3. a\n4. b')).toBe(
      '<ol start="3">\n<li>a</li>\n<li>b</li>\n</ol>',
    );
    expect(await markdownToHtml('0. a')).toBe(
      '<ol start="0">\n<li>a</li>\n</ol>',
    );
  });

  it('renders deeply nested and tab-indented lists', async () => {
    expect(await markdownToHtml('- a\n  - b\n    - c')).toBe(
      '<ul>\n<li>a\n<ul>\n<li>b\n<ul>\n<li>c</li>\n</ul>\n</li>\n</ul>\n</li>\n</ul>',
    );
    expect(await markdownToHtml('- a\n\t- b')).toBe(
      '<ul>\n<li>a\n<ul>\n<li>b</li>\n</ul>\n</li>\n</ul>',
    );
  });

  it('wraps loose list items in paragraphs', async () => {
    expect(await markdownToHtml('- a\n\n- b')).toBe(
      '<ul>\n<li>\n<p>a</p>\n</li>\n<li>\n<p>b</p>\n</li>\n</ul>',
    );
  });

  it('renders fenced code with a language class and drops the info string remainder', async () => {
    expect(await markdownToHtml('```js extra stuff\nx\n```')).toBe(
      '<pre><code class="language-js">x\n</code></pre>',
    );
    expect(await markdownToHtml('~~~py\nx\n~~~')).toBe(
      '<pre><code class="language-py">x\n</code></pre>',
    );
  });

  it('supports longer fences containing shorter fences', async () => {
    expect(await markdownToHtml('````\n```\n````')).toBe(
      '<pre><code>```\n</code></pre>',
    );
  });
});

describe('CommonMark inline constructs', () => {
  it('does not treat underscores inside words as emphasis', async () => {
    expect(await markdownToHtml('a_b_c and a*b*c')).toBe(
      '<p>a_b_c and a<em>b</em>c</p>',
    );
  });

  it('renders strong emphasis and combined emphasis', async () => {
    expect(await markdownToHtml('**b** __b__')).toBe(
      '<p><strong>b</strong> <strong>b</strong></p>',
    );
    expect(await markdownToHtml('***bi***')).toBe(
      '<p><em><strong>bi</strong></em></p>',
    );
  });

  it('supports balanced parentheses and angle-bracket destinations', async () => {
    expect(await markdownToHtml('[x](https://e.com/a_(b))')).toBe(
      '<p><a href="https://e.com/a_(b)">x</a></p>',
    );
    expect(await markdownToHtml('[x](<https://e.com/a b>)')).toBe(
      '<p><a href="https://e.com/a%20b">x</a></p>',
    );
  });

  it('renders email autolinks as mailto links', async () => {
    expect(await markdownToHtml('<a@b.com>')).toBe(
      '<p><a href="mailto:a@b.com">a@b.com</a></p>',
    );
  });

  it('resolves reference links and reference images without emitting definitions', async () => {
    expect(await markdownToHtml('[ref]: https://e.com\n\n[x][ref]')).toBe(
      '<p><a href="https://e.com">x</a></p>',
    );
    expect(await markdownToHtml('![alt][r]\n\n[r]: img.png')).toBe(
      '<p><img src="img.png" alt="alt"></p>',
    );
  });
});

describe('GFM constructs', () => {
  it('renders table column alignment', async () => {
    const html = await markdownToHtml(
      '| a | b | c |\n| :-- | :-: | --: |\n| 1 | 2 | 3 |',
    );
    expect(html).toContain('<th align="left">a</th>');
    expect(html).toContain('<th align="center">b</th>');
    expect(html).toContain('<th align="right">c</th>');
    expect(html).toContain('<td align="right">3</td>');
  });

  it('renders escaped pipes inside table cells', async () => {
    expect(await markdownToHtml('| a |\n| - |\n| x \\| y |')).toContain(
      '<td>x | y</td>',
    );
  });

  it('renders single-tilde strikethrough', async () => {
    expect(await markdownToHtml('~~a~~ and ~b~')).toBe(
      '<p><del>a</del> and <del>b</del></p>',
    );
  });

  it('renders nested task lists with disabled checkboxes', async () => {
    expect(await markdownToHtml('- [ ] a\n  - [x] b')).toBe(
      '<ul class="contains-task-list">\n<li class="task-list-item"><input type="checkbox" disabled> a\n<ul class="contains-task-list">\n<li class="task-list-item"><input type="checkbox" checked disabled> b</li>\n</ul>\n</li>\n</ul>',
    );
  });

  it('renders footnotes with a footnotes section', async () => {
    const html = await markdownToHtml('a[^1]\n\n[^1]: note');
    expect(html).toContain(
      '<sup><a href="#user-content-fn-1" id="user-content-fnref-1" data-footnote-ref',
    );
    expect(html).toContain('<section data-footnotes class="footnotes">');
    expect(html).toContain('<li id="user-content-fn-1">');
  });

  it('renders multi-paragraph footnote definitions', async () => {
    const html = await markdownToHtml('a[^n]\n\n[^n]: one\n\n    two');
    expect(html).toContain('<p>one</p>\n<p>two <a href="#user-content-fnref-n"');
  });
});

describe('options edge cases', () => {
  it('rejects null options', async () => {
    await expect(markdownToHtml('# T', asAny(null))).rejects.toThrow(
      /Cannot read properties of null/,
    );
  });

  it('treats undefined options like no options', async () => {
    expect(await markdownToHtml('| a |\n| - |\n| 1 |', undefined)).toContain(
      '<table>',
    );
  });

  it('ignores unknown option keys', async () => {
    expect(await markdownToHtml('# T', asAny({ foo: 1 }))).toBe('<h1>T</h1>');
  });

  it('disables GFM for any non-undefined falsy gfm value', async () => {
    const table = '| a |\n| - |\n| 1 |';
    expect(await markdownToHtml(table, asAny({ gfm: null }))).not.toContain(
      '<table>',
    );
    expect(await markdownToHtml(table, asAny({ gfm: 0 }))).not.toContain(
      '<table>',
    );
  });

  it('treats a null linkAttributes value as no attributes', async () => {
    expect(
      await markdownToHtml('[x](u)', asAny({ linkAttributes: null })),
    ).toBe('<p><a href="u">x</a></p>');
  });

  it('omits link attributes whose value is undefined', async () => {
    expect(
      await markdownToHtml('[x](u)', {
        linkAttributes: { target: undefined, rel: 'x' },
      }),
    ).toBe('<p><a href="u" rel="x">x</a></p>');
  });

  it('ignores null plugin entries', async () => {
    expect(
      await markdownToHtml('[x](u)', { remarkPlugins: [null], rehypePlugins: [null] }),
    ).toBe('<p><a href="u">x</a></p>');
  });

  it('rejects plugin lists that are not iterable', async () => {
    await expect(
      markdownToHtml('x', asAny({ remarkPlugins: {} })),
    ).rejects.toThrow(/plugins is not iterable/);
    await expect(
      markdownToHtml('x', asAny({ rehypePlugins: 5 })),
    ).rejects.toThrow(/plugins is not iterable/);
  });

  it('rejects plugin entries that are not plugins', async () => {
    await expect(
      markdownToHtml('x', { remarkPlugins: ['x'] }),
    ).rejects.toThrow(/Expected usable value/);
    await expect(
      markdownToHtml('x', { rehypePlugins: ['x'] }),
    ).rejects.toThrow(/Expected usable value/);
  });

  it('propagates rejected async remark plugins', async () => {
    const failing = () => async () => {
      throw new Error('async boom');
    };
    await expect(
      markdownToHtml('x', { remarkPlugins: [failing] }),
    ).rejects.toThrow('async boom');
  });

  it('lets a remark plugin observe hProperties added by linkAttributes', async () => {
    const { visit } = await import('unist-util-visit');
    let seen: unknown;
    const inspect = () => (tree: any) => {
      visit(tree, 'link', (node: any) => {
        seen = node.data?.hProperties;
      });
    };

    await markdownToHtml('[x](u)', {
      linkAttributes: { id: 'z' },
      remarkPlugins: [inspect],
    });

    expect(seen).toEqual({ id: 'z' });
  });
});
