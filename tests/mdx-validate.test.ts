import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { validateMdx } from '../src/lib/mdx-validate';

describe('validateMdx', () => {
  it('accepts the restricted component subset and collects asset/link refs', () => {
    const result = validateMdx(
      [
        '## 活动',
        '',
        '<Badge text="社团活动" variant="accent" />',
        '<Gallery images={[{ src: "https://example.com/a.png", alt: "A" }, { src: "cover.png", alt: "B" }]} columns={2} />',
        '<Link to={{ to: "site-about" }}>关于</Link>',
        '',
        '[外链](https://example.com)',
      ].join('\n'),
      { filePath: 'activity.mdx' },
    );

    expect(result.diagnostics).toEqual([]);
    expect(result.components).toEqual(['Badge', 'Gallery', 'Link']);
    expect(result.images).toHaveLength(2);
    expect(result.links).toEqual([{ to: 'site-about' }]);
  });

  it('rejects imports, raw HTML, Markdown images, expressions, unknown components, internal Markdown links and invalid props', async () => {
    const source = await readFile(new URL('./fixtures/invalid.mdx', import.meta.url), 'utf8');
    const result = validateMdx(source, { filePath: 'invalid.mdx' });
    const codes = new Set(result.diagnostics.map((item) => item.code));

    expect(codes.has('MDX_ESM')).toBe(true);
    expect(codes.has('MDX_HTML') || codes.has('MDX_COMPONENT_UNKNOWN')).toBe(true);
    expect(codes.has('MDX_IMAGE')).toBe(true);
    expect(codes.has('MDX_EXPRESSION')).toBe(true);
    expect(codes.has('MDX_COMPONENT_UNKNOWN')).toBe(true);
    expect(codes.has('MDX_LINK_INTERNAL')).toBe(true);
  });

  it('rejects reference-style links and definitions (including javascript: and internal paths)', () => {
    const result = validateMdx(
      '[危险链接][r] 与 [站内链接][about]\n\n[r]: javascript:alert(1)\n[about]: /about\n',
      { filePath: 'reference.mdx' },
    );
    const codes = new Set(result.diagnostics.map((item) => item.code));
    expect(codes.has('MDX_LINK_REFERENCE')).toBe(true);
    expect(result.diagnostics.filter((item) => item.code === 'MDX_LINK_REFERENCE').length).toBeGreaterThanOrEqual(2);
  });

  it('rejects non-literal props', () => {
    const result = validateMdx('<Badge text={someValue} variant="accent" />', {
      filePath: 'non-literal.mdx',
    });
    expect(result.diagnostics.some((item) => item.code === 'MDX_PROP_NON_LITERAL')).toBe(true);
  });

  it('rejects Markdown raw HTML even without MDX components', () => {
    const result = validateMdx('<div>raw</div>', { filePath: 'raw.md', mdx: false });
    expect(result.diagnostics.some((item) => item.code === 'MDX_HTML')).toBe(true);
  });

  it('accepts Image width/height literals and collects them on the ref', () => {
    const result = validateMdx(
      '<Image src="cover.png" alt="封面" width={640} height={360} />',
      { filePath: 'image.mdx' },
    );
    expect(result.diagnostics).toEqual([]);
    expect(result.images).toEqual([
      { src: 'cover.png', alt: '封面', width: 640, height: 360 },
    ]);
  });

  it('rejects dangerous object keys and JSX prop names without polluting prototypes', () => {
    const result = validateMdx(
      [
        '<Badge text="x" __proto__="polluted" />',
        '<Link to={{ to: "site-index", __proto__: { polluted: true } }}>x</Link>',
        '<Card title="x" to={{ to: "site-index", constructor: "polluted" }} />',
      ].join('\n'),
      { filePath: 'proto.mdx' },
    );
    expect(result.diagnostics.some((item) => item.code === 'MDX_PROP_DANGEROUS')).toBe(true);
    expect(result.diagnostics.some((item) => item.code === 'MDX_PROP_NON_LITERAL')).toBe(true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype).not.toHaveProperty('constructor', 'polluted');
  });

  it('accepts the full site component set with literal props', () => {
    const result = validateMdx(
      [
        '<CTA title="加入我们" summary="欢迎" label="报名" to={{ to: "site-about" }} />',
        '<CodeBlock code="const x = 1;" language="ts" title="示例" />',
        '<Table headers={["列"]} rows={[["值"]]} caption="表格" />',
        '<Tabs tabs={[{ label: "第一页", content: "内容" }]} />',
      ].join('\n'),
      { filePath: 'components.mdx' },
    );
    expect(result.diagnostics).toEqual([]);
    expect(result.components).toEqual(['CTA', 'CodeBlock', 'Table', 'Tabs']);
  });
});
