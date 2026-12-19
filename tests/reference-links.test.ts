import { describe, it, expect } from 'vitest';
import { markdownToHtml } from '../src/index';

const attrs = { target: '_blank', rel: 'noopener' };

describe('linkAttributes on reference-style links', () => {
  it('applies attributes to full reference links ([text][ref])', async () => {
    const html = await markdownToHtml('[docs][ref]\n\n[ref]: https://example.com', {
      linkAttributes: attrs,
    });

    expect(html).toBe(
      '<p><a href="https://example.com" target="_blank" rel="noopener">docs</a></p>',
    );
  });

  it('applies attributes to collapsed reference links ([ref][])', async () => {
    const html = await markdownToHtml('[ref][]\n\n[ref]: https://example.com', {
      linkAttributes: attrs,
    });

    expect(html).toBe(
      '<p><a href="https://example.com" target="_blank" rel="noopener">ref</a></p>',
    );
  });

  it('applies attributes to shortcut reference links ([ref])', async () => {
    const html = await markdownToHtml('[ref]\n\n[ref]: https://example.com', {
      linkAttributes: attrs,
    });

    expect(html).toBe(
      '<p><a href="https://example.com" target="_blank" rel="noopener">ref</a></p>',
    );
  });

  it('keeps the title from a definition alongside the attributes', async () => {
    for (const ref of ['[docs][ref]', '[ref][]', '[ref]']) {
      const html = await markdownToHtml(`${ref}\n\n[ref]: https://example.com "Example title"`, {
        linkAttributes: attrs,
      });

      expect(html).toContain('href="https://example.com"');
      expect(html).toContain('title="Example title"');
      expect(html).toContain('target="_blank"');
      expect(html).toContain('rel="noopener"');
    }
  });

  it('lets linkAttributes override properties coming from the reference', async () => {
    const html = await markdownToHtml('[docs][ref]\n\n[ref]: https://example.com "Original title"', {
      linkAttributes: { title: 'Overridden title', rel: 'nofollow' },
    });

    expect(html).toBe(
      '<p><a href="https://example.com" title="Overridden title" rel="nofollow">docs</a></p>',
    );
    expect(html).not.toContain('Original title');
  });

  it('applies the same attributes to inline and reference links in one document', async () => {
    const html = await markdownToHtml(
      '[inline](https://example.org) and [docs][ref] and [ref]\n\n[ref]: https://example.com',
      { linkAttributes: attrs },
    );

    expect(html.match(/target="_blank"/g)).toHaveLength(3);
    expect(html.match(/rel="noopener"/g)).toHaveLength(3);
  });

  it('resolves reference labels case-insensitively', async () => {
    const html = await markdownToHtml('[docs][REF]\n\n[ref]: https://example.com', {
      linkAttributes: attrs,
    });

    expect(html).toBe(
      '<p><a href="https://example.com" target="_blank" rel="noopener">docs</a></p>',
    );
  });

  it('leaves unresolved references as plain text', async () => {
    for (const md of ['[missing][ref]', '[missing][]', '[missing]']) {
      const html = await markdownToHtml(md, { linkAttributes: attrs });
      const without = await markdownToHtml(md);

      expect(html).toBe(without);
      expect(html).not.toContain('<a');
      expect(html).not.toContain('target=');
      expect(html).not.toContain('rel=');
    }

    expect(await markdownToHtml('[missing][ref]', { linkAttributes: attrs })).toBe(
      '<p>[missing][ref]</p>',
    );
  });

  it('does not change reference links when no linkAttributes are given', async () => {
    expect(await markdownToHtml('[docs][ref]\n\n[ref]: https://example.com')).toBe(
      '<p><a href="https://example.com">docs</a></p>',
    );
  });

  it('does not add link attributes to reference images', async () => {
    const html = await markdownToHtml('![alt][ref]\n\n[ref]: https://example.com/i.png', {
      linkAttributes: attrs,
    });

    expect(html).toBe('<p><img src="https://example.com/i.png" alt="alt"></p>');
  });

  it('works with reference links when GFM is disabled', async () => {
    const html = await markdownToHtml('[docs][ref]\n\n[ref]: https://example.com', {
      gfm: false,
      linkAttributes: attrs,
    });

    expect(html).toBe(
      '<p><a href="https://example.com" target="_blank" rel="noopener">docs</a></p>',
    );
  });
});
