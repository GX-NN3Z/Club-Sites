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
    expect(
      result.diagnostics.filter((item) => item.code === 'MDX_LINK_REFERENCE').length,
    ).toBeGreaterThanOrEqual(2);
  });

  it('allows GFM tables, task lists, strikethrough, autolink literals and footnotes', () => {
    const result = validateMdx(
      [
        '| 列 A | 列 B |',
        '| --- | --- |',
        '| 1 | 2 |',
        '',
        '- [x] 完成',
        '- [ ] 未完成',
        '',
        '~~删除线~~',
        '',
        'https://example.com/auto 与 www.example.com',
        '',
        '脚注[^1]',
        '',
        '[^1]: 脚注内容',
      ].join('\n'),
      { filePath: 'gfm.mdx' },
    );
    expect(result.diagnostics).toEqual([]);
    expect(result.components).toEqual([]);
    expect(result.images).toEqual([]);
    expect(result.links).toEqual([]);
  });

  it('treats footnotes as GFM while still rejecting reference-style links and definitions', () => {
    const footnote = validateMdx('正文[^note]\n\n[^note]: 说明\n', {
      filePath: 'footnote.mdx',
    });
    expect(footnote.diagnostics).toEqual([]);

    const reference = validateMdx('[文字][id]\n\n[id]: https://example.com\n', {
      filePath: 'reference.mdx',
    });
    const codes = reference.diagnostics.map((item) => item.code);
    expect(codes).toContain('MDX_LINK_REFERENCE');
    expect(codes).not.toContain('MDX_LINK_INTERNAL');
  });

  it('applies GFM in plain Markdown mode as well', () => {
    const result = validateMdx(
      ['| A | B |', '| - | - |', '| 1 | 2 |', '', '~~x~~', '', '脚注[^1]', '', '[^1]: 说明'].join(
        '\n',
      ),
      { filePath: 'gfm.md', mdx: false },
    );
    expect(result.diagnostics).toEqual([]);
  });

  it('rejects h1 and skipped heading levels in body content', () => {
    const h1 = validateMdx('# 一级标题\n', { filePath: 'h1.mdx' });
    expect(h1.diagnostics.map((item) => item.code)).toEqual(['MDX_H1']);

    const firstSkip = validateMdx('### 从三级开始\n', { filePath: 'first-skip.mdx' });
    expect(firstSkip.diagnostics.map((item) => item.code)).toEqual(['MDX_HEADING_SKIP']);

    const jump = validateMdx('## 二级\n\n#### 四级\n', { filePath: 'jump.mdx' });
    expect(jump.diagnostics.map((item) => item.code)).toEqual(['MDX_HEADING_SKIP']);
  });

  it('accepts body headings that start at h2 and step one level at a time', () => {
    const result = validateMdx('## 二级\n\n### 三级\n\n#### 四级\n\n## 回到二级\n', {
      filePath: 'headings.mdx',
    });
    expect(result.diagnostics).toEqual([]);
  });

  it('requires <Hero> in MDX to use headingLevel={2}', () => {
    const missing = validateMdx('<Hero title="标题" />', { filePath: 'hero-missing.mdx' });
    expect(missing.diagnostics.map((item) => item.code)).toEqual(['MDX_HERO_HEADING']);

    const h1 = validateMdx('<Hero title="标题" headingLevel={1} />', { filePath: 'hero-h1.mdx' });
    expect(h1.diagnostics.map((item) => item.code)).toEqual(['MDX_HERO_HEADING']);

    const h2 = validateMdx('<Hero title="标题" subtitle="副标题" headingLevel={2} />', {
      filePath: 'hero-h2.mdx',
    });
    expect(h2.diagnostics).toEqual([]);
    expect(h2.components).toEqual(['Hero']);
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
    const result = validateMdx('<Image src="cover.png" alt="封面" width={640} height={360} />', {
      filePath: 'image.mdx',
    });
    expect(result.diagnostics).toEqual([]);
    expect(result.images).toEqual([{ src: 'cover.png', alt: '封面', width: 640, height: 360 }]);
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
        '<ClubCard name="机器人社" intro="简介" logo={{ src: "site:logo.svg", alt: "社团 logo" }} meta={["活动 1"]} action={{ label: "进入社团", to: { to: "club-index", club: "robotics" } }} to={{ to: "club-index", club: "robotics" }} />',
      ].join('\n'),
      { filePath: 'components.mdx' },
    );
    expect(result.diagnostics).toEqual([]);
    expect(result.components).toEqual(['CTA', 'CodeBlock', 'Table', 'Tabs', 'ClubCard']);
  });

  it('validates ClubCard literal props', () => {
    const valid = validateMdx(
      '<ClubCard name="机器人社" intro="简介" meta={["活动 1", "文创 2"]} action={{ label: "进入社团", to: { to: "site-clubs" } }} to={{ to: "site-clubs" }} />',
      { filePath: 'club-card.mdx' },
    );
    expect(valid.diagnostics).toEqual([]);

    const invalid = validateMdx(
      '<ClubCard name="" intro="简介" logo="site:logo.svg" to={{ to: "site-clubs" }} />',
      { filePath: 'club-card-invalid.mdx' },
    );
    expect(invalid.diagnostics.some((item) => item.code === 'MDX_PROP_INVALID')).toBe(true);
  });
});
