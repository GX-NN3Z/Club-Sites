# 内容作者指南

> 角色与工作流：内容创作者请先读 [内容创作者指南](users/content-creator.md)；维护者的编辑、审查与发布流程见 [维护者指南](users/maintainer.md)。全部文档入口见 [docs/README.md](README.md)。

> 角色边界：内容创作者负责条目（活动/文创/图库）、`_drafts/` 与条目私有资源；站点页与社团 about 富文本是**维护者操作**。需要修改它们时找维护者。

你只需要做三件事：**加内容文件、写 frontmatter、放资源**。不要改路由、模板、组件或契约。

当前仓库**没有 `src/clubs/`**：站点只有站点页，构建产物只有 `/`、`/about`、`/clubs` 与 404；演示社团（robotics、photography）只作为 `tests/fixtures/site/clubs/` 的测试夹具，不在站点内容里。新增真实社团见 [manage-clubs-and-entries skill](../.agents/skills/manage-clubs-and-entries/SKILL.md)。

## 新增一条 activity

在 `src/clubs/{club}/content/entries/activities/` 新建 `.mdx`（或纯 Markdown `.md`）：

```mdx
---
title: 社团开放日
summary: 一次面向全校的社团演示与动手体验。
cover:
  src: cover.png
  alt: 社团开放日海报
startAt: '2027-03-01T14:00:00+08:00'
endAt: '2027-03-01T16:00:00+08:00'
location: 创客空间
authors:
  - 爱丽丝
order: 1
---

## 活动介绍

正文可以写标准 Markdown，也可以写注入组件：

<Badge text="社团活动" variant="accent" />

<Image src="https://example.com/photo.jpg" alt="活动现场" />

<Link to={{ to: 'entry', type: 'gallery', id: 'open-day-gallery' }}>查看图库</Link>
```

- 文件 id 就是文件名（不带扩展名，保留大小写；私有资源目录 `assets/entries/{id}/` 用同名），URL 默认使用规范化后的 slug；`slug` 可以覆盖 URL 段。
- `summary` 用于卡片/详情副标题，并作为 SEO description 的回退（`seo.description` 优先）。
- 同一社团内条目 id 在所有 type 间唯一：同一社团同时存在 `activities/open-day.mdx` 与 `workshops/open-day.mdx` 会报 `ENTRY_ID_COLLISION`（`_examples` 与已发布条目分别查重）；不同社团可以同名。`slug` 只在 `(club, type)` 内查重（按规范化后的值，ASCII 转小写；冲突报 `SLUG_COLLISION`）。
- 同一路径下不能同时存在同名不同扩展名的文件（例如 `open-day.md` 与 `open-day.mdx`）；loader 会在 prepare 阶段报重复内容 id（`_examples` 也参与该检查）。站点页的 `index.md`/`index.mdx`、`about.md`/`about.mdx`、`clubs.md`/`clubs.mdx` 同理。
- `slug` 规则：允许 Unicode 字母/数字与 `-`、`_`、`.`；首字符必须是 Unicode 字母、数字或 `-`；禁止 `/`、`\`、任意空白、控制/格式字符、`_` 前缀、空串、`.`、`..`。例如 `2027.open-day`、`-foo`、`photo..png` 合法；`_draft`、带空白、`a/b` 非法；单独的 `-` 允许。前后空白不会被静默去掉，会报 `SLUG`；显式 `slug: ''` 也报错，不回退到文件名。条目 id/slug 不参与保留字检查，可以叫 `sitemap.xml`、`robots.txt`、`404`、`index.html`、`404.html` 等。
- `club`、`type` 由目录推导，不用填；若填写必须与路径一致，否则报 `ENTRY_IDENTITY`（站点页不能写 `club`/`type`，见下）。
- 时间：`startAt` 必填；`endAt` 可选且必须晚于 `startAt`；默认时区 `Asia/Shanghai`。不再使用 `date`；`duration` 只是可选展示文案。
- 时间支持小数秒（如 `2027-03-01T14:00:00.123+08:00`、`2027-03-01 14:00:59.999`）；本地时间带非零毫秒不会错位。DST spring-forward gap 中不存在的本地时间会报 `TIME_FORMAT`（不会静默落到错误时刻）；fall-back 重叠时间取较早时刻。
- `duration` 在有 `endAt` 时会与时间差比对；支持 `2 小时`、`1.5 小时`、`90 分钟`、`1 小时 30 分钟`、`2 小时半`、`2h`、`1h30m`。
- 活动字段：`location`、`online`、`mapLink`（仅 http/https）、`hosts`、`mentors`、`participants`、`milestones`、`tags` 都会在详情页展示（有值时）。这些字段只属于 `activity`；`workshop`（文创）没有时间/地点/主办等活动字段。
- `videos` 是 https 外链数组，元素为 `{ src, title?, poster? }`；`poster` 是 `ImageRef`。`attachments` 是本地附件数组，元素为 `{ src, label? }`，`src` 使用裸名 / `club:` / `site:`。
- `hosts`、`mentors`、`participants` 是自由文本数组；社团页成员列表由 `meta.yaml` 维护。
- `authors?`（`activity`/`workshop` 都可用）：自由文本数组。详情页作者展示顺序为 `authors`（标签“作者”）→ `hosts`（标签“主持”）→ 社团名；空白项会被忽略、空数组视为缺失；`activity` 有 `authors` 时显示“作者”，否则有 `hosts` 时显示“主持”，都没有时回退社团名。`workshop` 没有 `hosts`，所以是 `authors` → 社团名；列表摘要只显示 `authors` 或社团名，不显示 `hosts`。
- `order` 越小越靠前；`order` 是人工精选顺序。
- 图片字段使用 `{ src, alt }`；`src` 是逻辑名或 `https://` 外链。`alt` 必填。

## 新增图库

在 `src/clubs/{club}/content/entries/galleries/` 新建 `.yaml`：

```yaml
title: 社团活动图集
summary: 开放日与日常社团活动的记录。
order: 2
images:
  - src: gallery/local.png
    alt: 社团活动照片
    caption: 社团活动记录
  - src: https://example.com/photo.jpg
    alt: 社团演示
```

图库只使用 YAML，`images` 至少 1 张。图库不参与“最新”（它有 `order`，没有时间字段）。图库没有正文、不能在图库内写链接；在活动/文创正文用 `<Link>` 指向图库实现互链（测试夹具里的 `open-day.mdx`、`firmware-lab.mdx` 都指向 `robot-gallery`）。

## 新增一条 workshop（文创）

在 `src/clubs/{club}/content/entries/workshops/` 新建 `.mdx`（或 `.md`）。类型 key、目录（`workshops/`）、URL 段（`/workshop`）与模板名（`club_workshop`/`club_workshop_index`）仍然是 `workshop`，但显示名是 **文创**（`types.yaml` 的 `label`/`pluralLabel`）。

- 语义是社团创作与制作的文化创意作品集；frontmatter 为公共字段 + `authors?`，**没有** `startAt`/`endAt`/`duration`/`location`/`online`/`mapLink`/`hosts`/`mentors`/`participants`/`milestones`（写这些会按未知字段报 `SCHEMA`）。
- 正文仍是 MDX/Markdown，可用注入组件自由组合；`images`、`videos`、`attachments` 等媒体字段与 `activity` 相同。
- 不参与“最新”与 `upcoming`/`recentPast`（`capabilities.timed: false`、`latest: false`），列表按 `order` 排序。

## 目录名与保留字

- 社团目录名就是 club slug：`about`、`clubs`、`404`、`index.html`、`404.html`、`sitemap.xml`、`robots.txt` 不能用（会与站点 `/about`、`/clubs`、404、`sitemap.xml`/`robots.txt` 或根 `index.html`/`404.html` 冲突）；`index` 允许作为社团目录。保留字检查在 ASCII 转小写之后进行，`SITEMAP.XML`、`404.HTML` 一样会被拒绝。
- type 的目录名/URL 段由 `content-types.ts` 契约固定；type URL 段不能是 `about`、`index`、`404`、`index.html`、`404.html`、`sitemap.xml`、`robots.txt`，type key 只保留 `index`。
- 条目 id/slug 不设保留字：`sitemap.xml`、`robots.txt`、`404`、`index.html`、`404.html` 可以作为条目文件名或 slug（条目 URL 在 `/{club}/{type}/` 下，不与顶层路由/文件冲突）。

## 站点页 frontmatter（维护者操作）

站点页固定为 `src/site/content/pages/index`（路由 `/`）、`about`（路由 `/about`）与 `clubs`（路由 `/clubs`），扩展名可用 `.mdx` 或纯 Markdown `.md`；正文与条目共用同一套 MDX/Markdown 规则。frontmatter 契约以 DESIGN §4 为准：

```yaml
---
title: 首页
summary: 社团展示站首页
cover:
  src: site:shared/site-cover.png
  alt: 社团展示站首页封面
tags:
  - 首页
order: 3
slug: home-page
theme:
  primary: '#1f6feb'
seo:
  title: 首页 SEO
  description: 首页 SEO 描述
---
```

- 字段：`title`、`summary?`、`cover?`、`tags?`、`order?`、`slug?`、`theme?`、`seo?`。
- 原来的 `description` 已移除，写 `description` 会报 `SCHEMA`；改用 `summary`。`summary` 作为 SEO description 的回退（`seo.description` 优先）。
- 路由固定为 `/`、`/about` 与 `/clubs`；`slug` 只校验格式，不改变路由（非法时同样报 `SLUG`）。
- `clubs` 站点页必须存在；模板用它的 `title` 作 h1、`summary` 作副标题，正文可选（存在时渲染在社团列表之前作导语）。列表列出全部社团、按模型顺序（`meta.order` 再 slug）；每张卡显示社团 logo、名称、简介、各内容类型的已发布数量 chips 与“进入社团”按钮；零社团时仍生成页面并显示“社团正在陆续入驻。”空状态。
- `cover` 按站点共享层校验：使用 `site:` 前缀或 `https://` 外链；裸名会报 `ASSET_BARE_REF_SCOPE`。仓库当前的 `index` 与 `about` 两个站点页引用 `site:shared/site-cover.png`（作为该共享图片的 2 个内容引用方）；`clubs` 页不引用 cover。站点页模板不渲染 `cover`，只做校验与内容引用计数。
- `tags`/`order` 作为公共契约字段接受；当前站点页模板不渲染 `cover`/`tags`/`order`。
- 站点页不能写 `club`/`type`（`SITE_PAGE_FORBIDDEN_FIELD`）；`kind`/`page` 由路径决定，写错值会报 `SITE_PAGE_KIND`/`SITE_PAGE_PAGE`。

## 社团 about 富文本（维护者操作）

社团 about 页是**可选**的富文本页，固定放在 `src/clubs/{club}/content/pages/about.mdx`（或纯 Markdown `about.md`）；没有该文件时，社团 about 仍按原行为展示 `meta.yaml` 的简介、成员与关联链接。页面路由始终是 `/{club}/about`，不会因为该文件新增或改变路由。测试夹具里的演示：`tests/fixtures/site/clubs/robotics/content/pages/about.mdx`（含 Badge/Image/Link）与 `tests/fixtures/site/clubs/photography/content/pages/about.md`（纯 Markdown、无组件）。

```mdx
---
title: 关于社团
summary: 社团的简短介绍：我们一起做作品，也把作品带进社区。
---

## 我们做什么

我们每周聚在一起做项目，也把做出来的作品带进社区做演示。

<Badge text="社团介绍" variant="accent" />

<Image src="club:default-cover.png" alt="社团活动封面" />

<Link to={{ to: 'entry', type: 'activity', id: 'open-day' }}>看看最近的开放日</Link>
```

- 路径与身份：`kind:'club-page'`、`page:'about'`、`club` 由路径/loader 派生；作者不需要也不应写错这些字段（`kind`/`page`/`club` 与路径冲突分别报 `CLUB_PAGE_KIND`/`CLUB_PAGE_PAGE`/`CLUB_PAGE_IDENTITY`）。写 `type` 报 `CLUB_PAGE_FORBIDDEN_FIELD`；`description` 不允许（报 `SCHEMA`）。
- frontmatter：`title` 必填，`summary?`、`cover?`、`tags?`、`order?`、`slug?`、`theme?`、`seo?`；`title`/`summary`/`theme`/`seo` 覆盖 club 默认。
- 正文规则与站点页、条目相同（同一 MDX/Markdown 子集与组件表，GFM 可用）；组件里的 `Image src`/`cover` 等资源 scope 是当前社团：必须写 `club:`（社团共享层）、`site:`（全站共享层）或 `https://` 外链，裸名会报 `ASSET_BARE_REF_SCOPE`；`<Link>` 的站内目标按当前社团解析。
- `cover`、正文 `<Image>` 与 `seo.ogImage` 按 club scope 校验并计入内容引用方（`_examples` 不计），`club_about` 模板保留 `<h2>关于 {club.name}</h2>`、简介、成员、关联链接，只渲染可选正文，不渲染 `cover`/`tags`/`order`；`slug` 只校验格式，不改变固定路由。
- SEO：页面有 `title` 时标题为 `{title} · 站点名`；没有富文本页时回退 `关于 {club.name} · 站点名`。`summary` 作为 description（`seo.description` 优先）；`summary` 为空或没有富文本页时回退 `club.intro`。
- 示例放在 `src/clubs/{club}/content/_examples/pages/about.mdx`（也支持 `.md`）；与真实页共用同一 preflight 校验，但不进入 store、不生成路由、不计内容引用方；`_examples/pages` 在分析前会映射回 canonical 的 `pages` 路径。站点页示例在 `site/content/_examples/pages/`，社团 about 示例在 `clubs/{club}/content/_examples/pages/`。`clubs/*/content/pages/` 下只有 `about` 是社团 about 页；同目录（及 `_examples/pages`）的 `other.mdx` 等非 about 文件会由 loader 放行后由 SiteModel 报 `CONTENT_UNKNOWN`。

## 正文规则

允许：

- 标准 Markdown/GFM：表格、任务列表、删除线、autolink（裸 URL 自动成链接）与脚注（`[^id]` + `[^id]: ...`）。
- 外部 Markdown 链接（inline 形式，如 `[文字](https://example.com)`）。
- 注入组件：`<Image>`、`<Gallery>`、`<Link>`、`<Badge>`、`<ClubCard>` 等（以组件指南为准）。`<ClubCard>` 需要字面量 `name`/`intro`/`logo?`/`to`，可选 `meta`（只读数据字符串数组）与 `action`（`{ label, to }` 按钮）；`<Link to={{ to: 'site-clubs' }}>` 可以跳到社团列表页。
- 字面量 props：字符串、数字、布尔、数组、对象。
- 正文标题从 `##` 开始，按层级逐步嵌套（`##` → `###` → `####`，可回到较高级别），不能跳级；页面唯一的 `<h1>` 由模板提供。
- 活动详情会把正文中的 `##`/`###` 标题列在右侧「本页目录」中；写清楚小节标题有助于读者导航。
- 正文中可以使用 `<Hero>`，但必须显式写 `headingLevel={2}`（渲染为 `<h2>`）；模板中的 `Hero` 仍默认渲染 `<h1>`。

禁止：

- `import` / `export`、JS 表达式、裸 HTML、Markdown 图片（`![]()`）、组件表之外的标签。
- 正文 `# 一级标题`（`MDX_H1`），或首标题从 `###` 开始/标题跳级（如 `###` 开头、`##` 后直接 `####`，`MDX_HEADING_SKIP`）。
- 站内 Markdown 链接；站内跳转用 `<Link to={...}>`。
- 普通引用式链接/定义（`[文字][id]` + `[id]: url`）；外链使用 inline 链接，站内使用 `<Link>`。脚注 `[^id]` 属于 GFM 语法，允许。
- 组件 props 必须是字面量；`<Image>` 支持 `src`、`alt`、`caption?`、`width?`、`height?`。
- 显式 `<Link to={{ to: 'type-list', ... }}>` 指向没有已发布条目的 `(club, type)` 会报 `LINK_TARGET`；空类型的自动省略只适用于 `meta.yaml` 的 `nav` 项，不会放宽正文/组件链接。

## 草稿、归档与示例

- `content/_drafts/`、`_archive/` 不参与构建与校验；`_examples/` 参与校验，但不生成页面/路由。
- `content/entries/**` 下以 `_` 开头的文件也不参与构建。
- 示例放在 `clubs/{club}/content/_examples/entries/{type}/{id}`（扩展名随 type：`.mdx`/`.md`/`.yaml`）、`site/content/_examples/pages/{index|about|clubs}.mdx` 或 `clubs/{club}/content/_examples/pages/about.mdx`（页面示例也可 `.md`）；它们使用同一套 preflight 校验，但不会进入 store、不生成页面，也不参与导航/索引或内容引用计数；示例校验出错同样会阻断构建。`_examples` 同一路径下同名不同扩展名（如 `index.md` + `index.mdx`、`about.md` + `about.mdx`、`clubs.md` + `clubs.mdx`）也会在 prepare 阶段报重复内容 id。条目示例中的裸资源名按条目私有层查找；站点页/社团 about 页示例使用各自的 `site:`/`club:` scope（裸名不允许，建议写 `club:`/`site:` 或外链）。
- 当前仓库预置了 site 的 `_drafts/`、`_examples/pages/`；演示社团的 `_drafts/`、`_archive/`、`_examples/entries/`、`_examples/pages/` 与 about 页全部在 `tests/fixtures/site/clubs/` 下（robotics、photography），不在站点内容树；`src/clubs/` 当前不存在。
- 归档条目时把私有资源一起移动；不要让 `assets/entries/{id}/` 残留。

## 常见错误

- 图片少 `alt`：schema 校验失败。
- 同一社团内跨 type 的条目同名：`ENTRY_ID_COLLISION`；同一路径下同名不同扩展名（如 `open-day.md` + `open-day.mdx`，含 `_examples`）：loader 在 prepare 阶段报重复内容 id。
- 把 `about`、`clubs`、`404`、`index.html`、`404.html`、`sitemap.xml`、`robots.txt` 用作社团目录（club slug）：preflight 报 `CLUB_SLUG`/`CLUB_SLUG_RESERVED`；`index` 可以作为社团目录。type URL 段不能是 `about`/`index`/`404`/`index.html`/`404.html`/`sitemap.xml`/`robots.txt`。
- `slug` 为空、含空白/`/`、以 `.`/`_` 开头、是 `.`/`..`：`SLUG`；空白不会被静默 trim。
- 条目文件名（id）不符合 slug 规则（如含空白、以 `.` 开头）：`SLUG`（`field` 为 `id`）；以 `_` 开头的文件会被跳过。
- 站点页写 `description`：`SCHEMA`（改用 `summary`）；缺 `title` 等必填字段：loader 先跑 preflight，报带 `file`/`field` 的 `SCHEMA`，而不是 Astro 的通用 `InvalidContentEntryDataError`。
- 同一对象写了多个未知字段：每个 key 各报一条 `SCHEMA`，`field` 分别为实际字段（如 `description`、`extra`，嵌套如 `theme.unknown`），不会拼成 `description.extra`。
- 条目写 `kind`/`page`：`ENTRY_FORBIDDEN_FIELD`；站点页写 `club`/`type`：`SITE_PAGE_FORBIDDEN_FIELD`。
- 社团 about 页写 `type`：`CLUB_PAGE_FORBIDDEN_FIELD`；`kind`/`page`/`club` 与路径冲突：`CLUB_PAGE_KIND`/`CLUB_PAGE_PAGE`/`CLUB_PAGE_IDENTITY`；`description` 报 `SCHEMA`；正文或 `cover` 用裸资源名报 `ASSET_BARE_REF_SCOPE`（需 `club:`/`site:` 或外链）。
- 社团 `content/pages/` 下写非 `about` 文件（如 `other.mdx`，含 `_examples/pages/other.mdx`）：loader 不报通用错误，由 SiteModel 报 `CONTENT_UNKNOWN`（带文件路径）。
- 正文写 `# 一级标题`：`MDX_H1`；首标题从 `###` 开始或标题层级跳级（如 `##` 后直接 `####`）：`MDX_HEADING_SKIP`；正文 `<Hero>` 未写 `headingLevel={2}`（或写 `1`）：`MDX_HERO_HEADING`。
- 时间落在 DST gap：`TIME_FORMAT`；fall-back 歧义时间取较早时刻。
- 裸名图片引用被其他条目使用：裸名只查当前条目的私有资源。
- 共享图片没写 `club:` 或 `site:`：会按条目私有查找并失败；站点页 `cover` 用裸名也会失败（`ASSET_BARE_REF_SCOPE`）。
- 外链图片使用 `http://`：只接受 `https://`。
- 图片扩展名混合大小写（如 `Cover.Png`）：被作为内容图引用时报 `ASSET_IMAGE_EXTENSION_CASE`；结构资源报 `STRUCTURAL_IMAGE_FORMAT`；全小写或全大写均可。
- `videos` 使用 `http://` 或非 https 地址：报错。
- 附件写成外链：报错；附件只接受本地逻辑名，构建后是 `/_astro/...` 静态文件下载链接。
- `duration` 与 `endAt - startAt` 不一致：报错。
- 在 `workshop`（文创）里写 `startAt`/`location`/`hosts` 等事件字段：strict schema 报 `SCHEMA`（未知字段）；改用公共字段 + `authors?`。
- 在正文里写 `import`、`{表达式}`、`<div>`、Markdown 图片、引用式链接/定义：MDX 校验失败。
- `_examples` 下的内容校验失败：同样阻断构建。
