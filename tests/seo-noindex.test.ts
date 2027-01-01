import { describe, expect, it } from 'vitest';
import { resolveSeo } from '../src/lib/meta-resolve';
import type { SiteMeta } from '../src/schemas/site-meta';
import type { ClubMeta } from '../src/schemas/club-meta';

const site: SiteMeta = {
  name: '站点',
  description: '站点描述',
  timezone: 'Asia/Shanghai',
  nav: [],
  externalImageHosts: [],
};

const club: ClubMeta = {
  name: '机器人社',
  intro: '社团简介',
  nav: [],
  members: [],
  links: [],
};

const noindexSite: SiteMeta = { ...site, seo: { noindex: true } };
const indexableClub: ClubMeta = { ...club, seo: { noindex: false } };

describe('noindex inheritance', () => {
  it('inherits a site noindex into club and page scopes', () => {
    expect(resolveSeo({ site: noindexSite }).noindex).toBe(true);
    expect(resolveSeo({ site: noindexSite, club }).noindex).toBe(true);
    expect(
      resolveSeo({ site: noindexSite, club, page: { title: '条目' } }).noindex,
    ).toBe(true);
  });

  it('lets a club override an inherited noindex with false', () => {
    expect(resolveSeo({ site: noindexSite, club: indexableClub }).noindex).toBe(
      false,
    );
    expect(
      resolveSeo({ site: noindexSite, club: indexableClub, page: { title: '条目' } })
        .noindex,
    ).toBe(false);
  });

  it('lets a page override an inherited value with true', () => {
    expect(
      resolveSeo({
        site: noindexSite,
        club: indexableClub,
        page: { title: '条目', seo: { noindex: true } },
      }).noindex,
    ).toBe(true);
    expect(resolveSeo({ site, club }).noindex).toBe(false);
  });
});
