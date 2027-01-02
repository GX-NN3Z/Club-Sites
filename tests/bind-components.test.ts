import { describe, expect, it } from 'vitest';
import type { AstroComponentFactory } from 'astro/runtime/server/index.js';
import { createComponent } from 'astro/runtime/server/index.js';
import { bindComponents } from '../src/lib/bind-components';
import { componentNames } from '../src/schemas/component-props';
import type { ResolvedImage } from '../src/schemas/assets';

function resultStub(): any {
  return {
    clientDirectives: new Set(),
    componentMetadata: new Map(),
    _metadata: { propagators: new Set() },
  };
}

function makeBound() {
  const captured: Record<string, any> = {};
  const imageCalls: any[] = [];
  const components = Object.fromEntries(
    componentNames.map((name) => [
      name,
      createComponent(((_result: any, props: any) => {
        captured[name] = props;
        return null;
      }) as unknown as AstroComponentFactory),
    ]),
  );
  const bound = bindComponents({
    components: components as any,
    assets: {
      resolveImage(ref) {
        imageCalls.push(ref);
        return {
          kind: 'image',
          src: `resolved:${ref.src}`,
          alt: ref.alt,
          caption: ref.caption,
          width: ref.width,
          height: ref.height,
          external: false,
        } satisfies ResolvedImage;
      },
      resolveFile() {
        throw new Error('not used in this test');
      },
    },
    urls: {
      resolve: (target) => `/resolved/${target.to}`,
      resolveNav: () => undefined,
    },
  });
  return { bound, captured, imageCalls };
}

async function renderBound(
  component: (props: any, slots?: any) => unknown,
  props: any,
): Promise<void> {
  const result = resultStub();
  const instance = (component as any)(result, props, {}) as {
    init: (result: unknown) => unknown;
  };
  await instance.init(result);
}

describe('bindComponents', () => {
  it('resolves ImageRef and LinkTarget props before calling the pure component', async () => {
    const { bound, captured } = makeBound();
    await renderBound(bound.Hero as any, {
      title: '开放日',
      cover: { src: 'cover.png', alt: '封面' },
      background: { src: 'site:brand/hero-ribbon.webp', alt: '' },
      backgroundSize: 'contain',
      backgroundPosition: 'right',
      backgroundMaxWidth: '32rem',
      backgroundOpacity: 0.9,
      actions: [{ label: '查看', to: { to: 'site-about' } }],
    });
    expect(captured.Hero.cover).toMatchObject({
      kind: 'image',
      src: 'resolved:cover.png',
      alt: '封面',
    });
    expect(captured.Hero.background).toMatchObject({
      kind: 'image',
      src: 'resolved:site:brand/hero-ribbon.webp',
      alt: '',
    });
    expect(captured.Hero.backgroundSize).toBe('contain');
    expect(captured.Hero.backgroundPosition).toBe('right');
    expect(captured.Hero.backgroundMaxWidth).toBe('32rem');
    expect(captured.Hero.backgroundOpacity).toBe(0.9);
    expect(captured.Hero.actions).toEqual([{ label: '查看', to: '/resolved/site-about' }]);
  });

  it('passes Image width/height through the boundary component', async () => {
    const { bound, captured, imageCalls } = makeBound();
    await renderBound(bound.Image as any, {
      src: 'https://example.com/a.png',
      alt: '外链图',
      width: 320,
      height: 200,
    });
    expect(imageCalls[0]).toMatchObject({
      src: 'https://example.com/a.png',
      alt: '外链图',
      width: 320,
      height: 200,
    });
    expect(captured.Image.image).toMatchObject({
      src: 'resolved:https://example.com/a.png',
      alt: '外链图',
      width: 320,
      height: 200,
    });
  });

  it('passes literal props through unchanged for components without refs', async () => {
    const { bound, captured } = makeBound();
    await renderBound(bound.Badge as any, { text: '社团', variant: 'accent' });
    expect(captured.Badge).toEqual({ text: '社团', variant: 'accent' });
  });

  it('resolves ClubCard logo and link props before calling the pure component', async () => {
    const { bound, captured } = makeBound();
    await renderBound(bound.ClubCard as any, {
      name: '机器人社',
      intro: '我们一起做机器人。',
      logo: { src: 'club:logo.svg', alt: '机器人社 logo' },
      meta: ['活动 1', '文创 2'],
      action: { label: '进入社团', to: { to: 'club-index', club: 'robotics' } },
      to: { to: 'club-index', club: 'robotics' },
    });
    expect(captured.ClubCard.name).toBe('机器人社');
    expect(captured.ClubCard.intro).toBe('我们一起做机器人。');
    expect(captured.ClubCard.logo).toMatchObject({
      kind: 'image',
      src: 'resolved:club:logo.svg',
      alt: '机器人社 logo',
    });
    expect(captured.ClubCard.meta).toEqual(['活动 1', '文创 2']);
    expect(captured.ClubCard.action).toEqual({
      label: '进入社团',
      to: '/resolved/club-index',
    });
    expect(captured.ClubCard.to).toBe('/resolved/club-index');
  });
});
