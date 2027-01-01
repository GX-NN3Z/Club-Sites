import { describe, expect, it } from 'vitest';
import { analyzeSite } from '../src/lib/site-model';
import { componentNames } from '../src/schemas/component-props';
import { makeSiteInput, REQUIRED_TEMPLATES } from './helpers/site-input';

describe('navigation link validation', () => {
  it('reports site and club nav targets that point at missing entries', () => {
    const input = makeSiteInput();
    (input.siteMetaRaw as Record<string, unknown>).nav = [
      {
        label: '站点缺失条目',
        to: { to: 'entry', type: 'activity', id: 'missing', club: 'robotics' },
      },
    ];
    (input.clubMetaRaw.robotics as Record<string, unknown>).nav = [
      {
        label: '社团缺失条目',
        to: { to: 'entry', type: 'activity', id: 'missing' },
      },
    ];

    const errors = analyzeSite(input).diagnostics.filter(
      (item) => item.code === 'LINK_TARGET',
    );
    expect(errors).toHaveLength(2);
    expect(errors.map((item) => item.file).sort()).toEqual([
      'src/clubs/robotics/meta.yaml',
      'src/site/content/meta.yaml',
    ]);
    expect(errors.every((item) => item.field === 'nav')).toBe(true);
  });
});

describe('shared asset reference counting', () => {
  const sharedAsset = {
    key: 'club:robotics/bg.png',
    filePath: 'src/clubs/robotics/content/assets/shared/bg.png',
    scope: 'club' as const,
    club: 'robotics',
    logical: 'bg.png',
    bytes: 100,
  };

  it('warns about a non-structural shared asset with no content owner', () => {
    const input = makeSiteInput();
    input.assetFiles = [sharedAsset];

    const warning = analyzeSite(input).diagnostics.find(
      (item) => item.code === 'SHARED_UNUSED',
    );
    expect(warning?.severity).toBe('warning');
    expect(warning?.file).toBe('src/clubs/robotics/content/assets/shared/bg.png');
    expect(warning?.ref).toBe('club:robotics/bg.png');
  });

  it('stays quiet when a shared asset has two content owners', () => {
    const input = makeSiteInput();
    input.assetFiles = [sharedAsset];
    Object.assign(input.contents[0].data, {
      images: [{ src: 'club:bg.png', alt: '背景' }],
    });
    input.contents.push({
      kind: 'entry',
      filePath: 'src/clubs/robotics/content/entries/activities/second.mdx',
      data: {
        club: 'robotics',
        type: 'activity',
        title: '第二个活动',
        startAt: '2027-03-02T14:00:00+08:00',
        images: [{ src: 'club:bg.png', alt: '背景' }],
      },
      body: '',
    });

    const diagnostics = analyzeSite(input).diagnostics;
    expect(
      diagnostics.some(
        (item) =>
          item.code === 'SHARED_UNUSED' || item.code === 'SHARED_SINGLE_REF',
      ),
    ).toBe(false);
  });
});

describe('template and component contracts', () => {
  it('reports a missing required site template', () => {
    const input = makeSiteInput();
    input.templateFiles = {
      site: REQUIRED_TEMPLATES.filter((name) => name !== 'club_workshop'),
      clubs: {},
    };

    const error = analyzeSite(input).diagnostics.find(
      (item) => item.code === 'TEMPLATE_MISSING',
    );
    expect(error?.file).toBe('src/site/templates/club_workshop.astro');
  });

  it('reports a missing site component', () => {
    const input = makeSiteInput();
    input.componentFiles = {
      site: componentNames.filter((name) => name !== 'Badge'),
      clubs: {},
    };

    const error = analyzeSite(input).diagnostics.find(
      (item) => item.code === 'COMPONENT_MISSING',
    );
    expect(error?.file).toBe('src/site/components/Badge.astro');
  });
});
