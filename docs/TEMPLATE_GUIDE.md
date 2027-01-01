# 模板指南

> 角色与工作流：本指南面向仓库维护者，请先读 [维护者指南](users/maintainer.md)。全部文档入口见 [docs/README.md](README.md)。

模板就是普通 `.astro` 组件；区别只在于它接收统一的 `PageContext`。

```astro
---
import ClubLayout from '../layouts/ClubLayout.astro';
import type { EntryProps } from '../../schemas/template-props';

type Props = EntryProps<'activity'>;
const { site, seo, theme, club, entry, content: Content, media, components } = Astro.props;
const { Hero, Timeline, Gallery } = components;
---

<ClubLayout site={site} club={club} seo={seo} theme={theme} components={components}>
  <Hero title={entry.title} subtitle={entry.summary} cover={entry.cover} />
  {Content && <Content components={components} />}
  {media.videos.length > 0 && <pre>{media.videos.map((video) => video.src).join('\n')}</pre>}
</ClubLayout>
```

- `entry` 按 type 自动收窄；`content` 是装配层预渲染的 MDX；`media` 是已解析的视频/附件；`components` 是已绑定资源/链接解析器的同一张组件表。
- 模板不查询集合、不读路由参数、不拼物理路径、不调用 `render`。
- 模板名与契约在 `schemas/template-props.ts` 的 `TemplateContracts` 中；`index`/`about`/`not_found`/`club_index`/`club_about` 是固定模板键，各 type 的详情/列表模板键由 type registry 自动派生（新增 type 不需要手改 `TemplateContracts`）。
- 社团覆盖：在 `clubs/{club}/templates/{同名}.astro` 放同名模板，Props 仍使用同一契约；`index`/`about`/`not_found` 是站点页模板，不允许社团覆盖。
- 新增 type：契约分支 + `content-types.ts` registry 项（含能力） + `types.yaml` 展示项 + 详情/列表模板；路由、loader、解析器不改。
- 生成的 `src/generated/registry.ts` 会断言模板 Props 满足契约；缺失模板会生成失败；`src/site/templates/` 中契约之外的额外模板会被 preflight（`TEMPLATE_UNKNOWN`）与 registry 生成阶段拒绝，社团模板也不能新增未知模板名。
- **不要在模板里写测试钩子**：生产模板/组件不要放 `marker`、`overrideText`、`data-template`、`data-template-override`、`data-badge`、`data-external`、`data-field` 等仅用于测试的标记，也不要硬编码某个社团的名字或测试文案。覆盖差异通过真实可见的 class/样式/结构表达（例如 robotics 的 `club_activity` 覆盖在 `EventDetail` 外包裹 `.activity-template--robotics`；`Badge` 覆盖输出 `.badge-robotics`；样式写在覆盖实现自身的 scoped `<style>` 中，不再放进 `BaseLayout`；Astro 仍可能把样式打进共享 CSS，但只有带对应 class 的元素命中）；测试断言可见内容/类名，或在临时副本里注入探针。

## 页面数据

- 站点 index：`data.clubs`、`data.upcoming`、`data.recentPast`；`content` 是站点页 MDX（可选）。
- 站点 about：`content` 必填（preflight 保证站点页存在）。
- 404：`kind: 'not-found'`，使用 `NotFoundProps`，无 `club` 与正文；`seo` 固定 `noindex`，布局不输出 canonical，页面输出 `dist/404.html` 且不进入 sitemap。
- 社团 index：`data.featured`、`data.latest`、`data.byType`。
- 社团 about：`club`、`data.members`、`data.links`，`content?` 为可选富文本正文（来自 `clubs/{club}/content/pages/about.(md|mdx)`）；无该文件时 `content` 为 `undefined`，模板仍渲染 `<h2>关于 {club.name}</h2>`、简介、成员、关联链接。`ClubAboutProps` 的 `content?` 与 `PageContext` 的 `{ kind:'club'; page:'about'; content?: MdxContent }` 对应。
- 类型列表：`data.meta`、`data.entries`。
- 条目详情：`entry` + 可选 `content` + `media`；gallery 没有正文。
- 列表的 `EntrySummary.cover` 已由装配层解析为 `ResolvedImage`；模板可直接传给 `Card`/`Hero`。条目详情仍可传原始 `ImageRef`，由绑定组件解析。
- `EntrySummary.startAt` 保留原始值，`startAtLabel` 是已按站点时区格式化的展示文案；模板直接使用 `startAtLabel`。
- 类型列表的 `data.meta.intro` 用作 Hero 副标题（空串时模板回退 `data.meta.listIntro`），`data.meta.listIntro` 同时用作列表说明；SEO description 由装配层生成为 `{club.name}：{meta.intro || meta.listIntro}`（空串视为缺失；两者都缺省时回退到社团/站点默认 description）。
- 导航：`site.nav` 与 `club.nav` 已由装配层解析成 `{ label, href }`；指向没有已发布条目的 `(club, type)` 的 `type-list` 项会被自动省略，模板只需遍历，不要再自行解析或补链接。
- SEO：`seo` 已按 site → club → entry/page 解析好（`title`、`description`、`ogImageUrl`、`noindex`），布局直接消费。默认标题为站点页 `{title} · {站点名}`、社团主页 `{club.name} · {站点名}`、社团 about 无富文本页时 `关于 {club.name} · {站点名}`（有富文本页时用其 `title`）、类型列表 `{club.name}{data.meta.label} · {站点名}`、条目 `{entry.title} · {站点名}`、404 `页面不存在 · {站点名}`。description：站点页/条目用 `summary`（`seo.description` 优先），club about 有富文本页时用页 `summary`、`summary` 为空/没有富文本页时回退 `club.intro`，type-list 为上述带社团名前缀的文案。
- 标题层级：每个输出页面恰好一个 `<h1>` 且标题层级不跳级。`ClubLayout` 的 `pageHeading` 默认为 true；有 `Hero` 的页面（社团主页、类型列表、条目详情）传 `pageHeading={false}`，社团名渲染为 `<p class="club-name">`，由 `Hero` 提供唯一 `<h1>`；`club_about` 保留布局 `<h1>`；类型列表在列表前输出 `<h2>全部{data.meta.pluralLabel}</h2>`。模板中的 `Hero` 默认 `headingLevel: 1`（仍渲染 `<h1>`）；MDX 正文中的 `Hero` 必须 `headingLevel={2}`（渲染 `<h2>`），正文标题从 `##` 开始且不得跳级。
- `urls` 是 `LinkResolverPort`，公开 `resolve(target, currentClub?)` 与 `resolveNav(target, currentClub?)`；导航省略空类型使用 `resolveNav`。
- 站点页 frontmatter 的 `title`/`summary` 已折算进 `seo`；`cover`/`tags`/`order`/`slug` 当前不进入模板上下文（只接受并校验，`slug` 不改变路由）。站点页正文仍通过 `content` 渲染。
- 社团 about 富文本页同理：`title`/`summary`/`theme`/`seo` 已折算进页面上下文；`cover`/`tags`/`order`/`slug` 不进入模板上下文（只校验，`slug` 不改变 `/{club}/about` 路由）；正文通过 `content` 渲染，资源按 club scope 绑定。
