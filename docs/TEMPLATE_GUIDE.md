# 模板指南

> 角色与工作流：本指南面向仓库维护者，请先读 [维护者指南](users/maintainer.md)。全部文档入口见 [docs/README.md](README.md)。

模板就是普通 `.astro` 组件；区别只在于它接收统一的 `PageContext`。

```astro
---
import ClubLayout from '../layouts/ClubLayout.astro';
import EventDetail from '../partials/EventDetail.astro';
import type { EntryProps } from '../../schemas/template-props';

type Props = EntryProps<'activity'>;
const { site, seo, theme, club, entry, content, headings, media, components } = Astro.props;
const actions = [
  { label: '返回活动列表', to: { to: 'type-list' as const, type: 'activity' as const } },
];
---

<ClubLayout
  site={site}
  club={club}
  seo={seo}
  theme={theme}
  components={components}
  pageHeading={false}
>
  <EventDetail
    entry={entry}
    media={media}
    site={site}
    club={club}
    components={components}
    content={content}
    headings={headings}
    actions={actions}
  />
</ClubLayout>
```

- `entry` 按 type 自动收窄；`content` 是装配层预渲染的 MDX；`headings` 是构建期从 MDX 渲染结果提取的正文标题列表；`media` 是已解析的视频/附件；`components` 是已绑定资源/链接解析器的同一张组件表。
- 模板不查询集合、不读路由参数、不拼物理路径、不调用 `render`。
- 模板名与契约在 `schemas/template-props.ts` 的 `TemplateContracts` 中；`index`/`about`/`clubs`/`not_found`/`club_index`/`club_about` 是固定模板键，各 type 的详情/列表模板键由 type registry 自动派生（新增 type 不需要手改 `TemplateContracts`）。
- 社团覆盖：在 `clubs/{club}/templates/{同名}.astro` 放同名模板，Props 仍使用同一契约；`index`/`about`/`clubs`/`not_found` 是站点页模板，不允许社团覆盖。
- 新增 type：契约分支 + `content-types.ts` registry 项（含能力） + `types.yaml` 展示项 + 详情/列表模板；路由、loader、解析器不改。
- 生成的 `src/generated/registry.ts` 会断言模板 Props 满足契约；缺失模板会生成失败；`src/site/templates/` 中契约之外的额外模板会被 preflight（`TEMPLATE_UNKNOWN`）与 registry 生成阶段拒绝，社团模板也不能新增未知模板名。
- **不要在模板里写测试钩子**：生产模板/组件不要放 `marker`、`overrideText`、`data-template`、`data-template-override`、`data-badge`、`data-external`、`data-field` 等仅用于测试的标记，也不要硬编码某个社团的名字或测试文案。覆盖差异通过真实可见的 class/样式/结构表达（测试夹具中 `tests/fixtures/site/clubs/robotics/templates/club_activity.astro` 在 `EventDetail` 外包裹 `.activity-template--robotics`，其 `Badge` 组件覆盖输出 `.badge-robotics`；样式写在覆盖实现自身的 scoped `<style>` 中，不再放进 `BaseLayout`；Astro 仍可能把样式打进共享 CSS，但只有带对应 class 的元素命中）；测试断言可见内容/类名，或在临时副本里注入探针。

## 布局与具名 slot

- `BaseLayout` 的 Props 为 `{ site, seo, theme, nav?, noCanonical? }`（`nav` 默认 `site.nav`）。它渲染 `SiteHeader`/`SiteFooter` partial，引入 `src/site/styles/site.css` 与 `components.css`，并把主题变量（含 `--color-on-primary`/`--color-on-accent` 与 `theme-color`）注入页面。字体不在模板里手写：开发时从 `src/generated/fonts/` 动态引入字体 CSS 与 preload 列表；构建后由 Astro 集成在 `<head>` 的 `<!--club-site-fonts-->` 占位处注入生产字体子集、preload 与内联 `@font-face`（详见 `docs/DESIGN.md` 决策 64）。
- 具名 slot：
  - `subheader`：在页头之后、`<main>` 之前，用于社团二级导航（`ClubSubnav`）等；
  - `hero`：在 `<main>` 内、`.page-content` 之前，用于通栏 Hero；
  - 默认 slot：页面主体内容（包在 `.page-content` 中）。
- `BaseLayout` 提供跳到正文的 skip link（`#main-content`）；`<main id="main-content" class="site-main">`。
- `ClubLayout` 的 Props 为 `{ site, club, seo, theme, components, pageHeading?, clubHref? }`：它把 `ClubSubnav`（社团 logo/名称 + `club.nav`，`clubHref` 可选、默认第一个社团导航项）放进 BaseLayout 的 `subheader`，并转发 `hero` slot；`pageHeading` 默认 `true` 时输出社团名兜底 `<h1>`，`pageHeading={false}` 时不输出 `<h1>`。默认社团模板都传 `pageHeading={false}` 并自行输出唯一 `<h1>`，`pageHeading` 默认值只作为社团覆盖的兼容兜底。
- 无社团空状态：当前仓库没有 `src/clubs/`，站点只有站点页；首页 `ClubWall` 在 `data.clubs` 为空时显示空状态（“社团正在陆续入驻。”与关于站点链接），`TypeDirectory` 在没有任何有发布条目的社团时不渲染，`latest`/`upcoming` 区块只在有数据时渲染；`/clubs` 始终生成，零社团时显示同一空状态；404 页仅在 `site.clubs` 非空时列出社团目录。社团模板也应给无条目/无内容状态留空状态。
- 测试夹具：演示社团在 `tests/fixtures/site/clubs/`，不在站点内容树；`tests/helpers/club-fixtures.ts` 的 `installClubFixtures(root)` 在测试临时副本中把它叠加到 `src/clubs/`。`tests/build-base.test.ts` 同时构建叠加夹具与无社团两种站点，分别验证社团页面与 `/`、`/about`、404 的空站点。

## 页面数据

- 站点 index：`data.clubs`、`data.upcoming`、`data.recentPast`、`data.byType`；`content` 是站点页 MDX（可选）；`headings` 为正文标题数组。
- 站点 about：`content` 必填（preflight 保证站点页存在）；`headings` 为正文标题数组。
- 站点 clubs：`data` 为 `SiteClubsData = { title, summary?, clubs: ClubSummary[] }`；`clubs` 是全部社团（模型顺序 `meta.order` 再 slug），每个 `ClubSummary` 带 `theme` 与 `typeCounts`（各内容类型的已发布条目数）；`content` 可选（`clubs.mdx` 正文存在时渲染在列表之前作导语）；`headings` 为正文标题数组。`clubs` 站点页必须存在，模板用 `data.title` 作 h1、`data.summary` 作副标题。
- 404：`kind: 'not-found'`，使用 `NotFoundProps`，无 `club` 与正文；`seo` 固定 `noindex`，布局不输出 canonical，页面输出 `dist/404.html` 且不进入 sitemap。
- 社团 index：`data.featured`、`data.latest`、`data.byType`。
- 社团 about：`club`、`data.members`、`data.links`，`content?` 为可选富文本正文（来自 `clubs/{club}/content/pages/about.(md|mdx)`）；无该文件时 `content` 为 `undefined`，模板仍渲染 `<h2>关于 {club.name}</h2>`、简介、成员、关联链接；`headings` 仍为数组（无正文时为空）。
- 类型列表：`data.meta`、`data.entries`。
- 条目详情：`entry` + 可选 `content` + `headings` + `media`；gallery 没有正文（`headings` 为空数组），`workshop`（文创）是 MDX 作品集。
- 列表的 `EntrySummary.cover` 已由装配层解析为 `ResolvedImage`；模板可直接传给 `Card`/`Hero`。条目详情仍可传原始 `ImageRef`，由绑定组件解析。
- `EntrySummary` 还带 `club`、`clubName`、`authors?`；`startAt` 保留原始值，`startAtLabel` 是已按站点时区格式化的展示文案（仅 timed 条目）；`authors` 用于作者展示。
- `SiteView.clubs` 是 `{ label, href }[]` 的社团目录（按模型顺序），`SiteHeader`/`SiteFooter`/404 可使用；`SiteView.clubsHref` 是社团列表页 `/clubs` 的已解析链接，供不拿 `urls` 的布局（如 `SiteFooter`）使用；首页 `ClubWall` 标题旁的“全部社团”和 404/页脚的社团目录都指向该链接。`ClubSummary.theme` 可用于社团卡片主题色（`ClubCard` 本身不接收主题色，`/clubs` 使用统一站点主色）；`ClubSummary.typeCounts` 提供列表卡的只读数据 chips 数据。
- `SiteIndexData.byType` 是 `{ type, meta, clubs }[]`（`clubs` 为 `{ label, href, logo? }[]`），`href` 指向该社团现有的 `type-list`，只包含有已发布条目的社团；首页的 `TypeDirectory` 用它渲染“按类型找社团”。
- 类型列表的 `data.meta.intro` 用作 Hero 副标题（空串时模板回退 `data.meta.listIntro`），`data.meta.listIntro` 同时用作列表说明；SEO description 由装配层生成为 `{club.name}：{meta.intro || meta.listIntro}`（空串视为缺失；两者都缺省时回退到社团/站点默认 description）。
- 导航：`site.nav` 与 `club.nav` 已由装配层解析成 `{ label, href }`；指向没有已发布条目的 `(club, type)` 的 `type-list` 项会被自动省略，模板只需遍历，不要再自行解析或补链接。
- SEO：`seo` 已按 site → club → entry/page 解析好（`title`、`description`、`ogImageUrl`、`noindex`），布局直接消费。默认标题为站点页 `{title} · {站点名}`、社团主页 `{club.name} · {站点名}`、社团 about 无富文本页时 `关于 {club.name} · {站点名}`（有富文本页时用其 `title`）、类型列表 `{club.name}{data.meta.label} · {站点名}`、条目 `{entry.title} · {站点名}`、404 `页面不存在 · {站点名}`。description：站点页/条目用 `summary`（`seo.description` 优先），club about 有富文本页时用页 `summary`、`summary` 为空/没有富文本页时回退 `club.intro`，type-list 为上述带社团名前缀的文案。
- 作者展示：详情按 `authors`（标签“作者”）→ `hosts`（标签“主持”）→ 社团名回退；`workshop` 没有 `hosts`，回退社团名。规则与渲染在 `src/site/partials/entry-credits.ts`（`entryCredit`/`summaryCredit`）与 `EntryByline.astro`，模板不自行拼作者文案。
- `urls` 是 `LinkResolverPort`，公开 `resolve(target, currentClub?)` 与 `resolveNav(target, currentClub?)`；导航省略空类型使用 `resolveNav`。
- 站点页 frontmatter 的 `title`/`summary` 已折算进 `seo`；`clubs` 页另将 `title`/`summary` 放进 `SiteClubsData` 供 Hero 使用；`cover`/`tags`/`order`/`slug` 当前不进入模板上下文（只接受并校验，`slug` 不改变路由）。站点页正文通过 `content` 渲染，标题由 `headings` 暴露。
- 社团 about 富文本页同理：`title`/`summary`/`theme`/`seo` 已折算进页面上下文；`cover`/`tags`/`order`/`slug` 不进入模板上下文（只校验，`slug` 不改变 `/{club}/about` 路由）；正文通过 `content` 渲染，资源按 club scope 绑定。

## 标题层级、Hero 与 TOC

- 每个输出页面恰好一个 `<h1>` 且 h1–h6 不跳级。默认社团模板都传 `pageHeading={false}` 并自带唯一 `<h1>`：`club_index` 与各类型列表用 `Hero`；`club_activity` 由 `EventDetail` 头部输出；`club_workshop` 由 `WorkDetail` 头部输出；`club_gallery` 在模板头部输出；`club_about` 在侧栏 `profile__name` 输出，正文保留 `<h2>关于 {club.name}</h2>`。类型列表在列表前输出 `<h2>全部{data.meta.pluralLabel}</h2>`；`clubs` 站点页用 `Hero` 输出 h1（`data.title`），每个 `ClubCard` 的社团名为 `h2`；`ClubLayout pageHeading` 默认值仅作覆盖兜底。
- 模板中的 `Hero` 默认 `headingLevel: 1`（渲染 `<h1>`）；MDX 正文中的 `Hero` 必须 `headingLevel={2}`（渲染 `<h2>`），正文标题从 `##` 开始且不得跳级。
- 模板中的 `Hero` 可传 `background`（`ImageRef`）及 `backgroundSize`/`backgroundPosition`/`backgroundMaxWidth`/`backgroundMaxHeight`/`backgroundOpacity` 使用图片背景；背景图是 `aria-hidden` 装饰层，不影响标题层级与页面结构。字段与尺寸语义见 [组件指南](COMPONENT_GUIDE.md)。
- 页面上下文中的 `headings` 是 `{ depth, slug, text }[]`（来自 MDX 渲染结果）。活动详情右侧的 TOC 约定为 `<nav class="toc" id="toc" aria-label="本页目录">`，链接 `href="#{heading.slug}"`，只展示 depth 2/3 的标题；窄屏隐藏；脚本用 `IntersectionObserver` 为当前标题链接设置 `aria-current="location"`（无 JS 时目录仍是无障碍链接列表）。
- `TOC` 只依赖页面上下文数据与正文标题，模板不要自己解析 Markdown 或拼 slug。
