# 内容作者指南

你只需要做三件事：**加内容文件、写 frontmatter、放资源**。不要改路由、模板、组件或契约。

仓库当前的内容全部是测试/演示用示例（参见 README 与 DESIGN §13），不是待部署的生产内容。

## 新增一条 activity

在 `src/clubs/{club}/content/entries/activities/` 新建 `.mdx`（或纯 Markdown `.md`）：

```mdx
---
title: 机器人开放日
summary: 一次面向全校的机器人演示与动手体验。
cover:
  src: cover.png
  alt: 机器人开放日海报
startAt: '2027-03-01T14:00:00+08:00'
endAt: '2027-03-01T16:00:00+08:00'
location: 创客空间
order: 1
---

## 活动介绍

正文可以写标准 Markdown，也可以写注入组件：

<Badge text="社团活动" variant="accent" />

<Image src="https://example.com/photo.jpg" alt="活动现场" />

<Link to={{ to: 'entry', type: 'gallery', id: 'robot-gallery' }}>查看图库</Link>
```

- 文件 id 就是文件名（不带扩展名，保留大小写；私有资源目录 `assets/entries/{id}/` 用同名），URL 默认使用规范化后的 slug；`slug` 可以覆盖 URL 段。
- `summary` 用于卡片/详情副标题，并作为 SEO description 的回退（`seo.description` 优先）。
- 同一社团内条目 id 在所有 type 间唯一：同一社团同时存在 `activities/open-day.mdx` 与 `workshops/open-day.mdx` 会报 `ENTRY_ID_COLLISION`（`_examples` 与已发布条目分别查重）；不同社团可以同名。`slug` 只在 `(club, type)` 内查重（按规范化后的值，ASCII 转小写；冲突报 `SLUG_COLLISION`）。
- 同一路径下不能同时存在同名不同扩展名的文件（例如 `open-day.md` 与 `open-day.mdx`）；loader 会在 prepare 阶段报重复内容 id（`_examples` 也参与该检查）。站点页的 `index.md`/`index.mdx`、`about.md`/`about.mdx` 同理。
- `slug` 规则：允许 Unicode 字母/数字与 `-`、`_`、`.`；首字符必须是 Unicode 字母、数字或 `-`；禁止 `/`、`\`、任意空白、控制/格式字符、`_` 前缀、空串、`.`、`..`。例如 `2027.open-day`、`-foo`、`photo..png` 合法；`_draft`、带空白、`a/b` 非法；单独的 `-` 允许。前后空白不会被静默去掉，会报 `SLUG`；显式 `slug: ''` 也报错，不回退到文件名。条目 id/slug 不参与保留字检查，可以叫 `sitemap.xml`、`robots.txt`、`404`、`index.html`、`404.html` 等。
- `club`、`type` 由目录推导，不用填；若填写必须与路径一致，否则报 `ENTRY_IDENTITY`（站点页不能写 `club`/`type`，见下）。
- 时间：`startAt` 必填；`endAt` 可选且必须晚于 `startAt`；默认时区 `Asia/Shanghai`。不再使用 `date`；`duration` 只是可选展示文案。
- 时间支持小数秒（如 `2027-03-01T14:00:00.123+08:00`、`2027-03-01 14:00:59.999`）；本地时间带非零毫秒不会错位。DST spring-forward gap 中不存在的本地时间会报 `TIME_FORMAT`（不会静默落到错误时刻）；fall-back 重叠时间取较早时刻。
- `duration` 在有 `endAt` 时会与时间差比对；支持 `2 小时`、`1.5 小时`、`90 分钟`、`1 小时 30 分钟`、`2 小时半`、`2h`、`1h30m`。
- 活动字段：`location`、`online`、`mapLink`（仅 http/https）、`hosts`、`mentors`、`participants`、`milestones`、`tags` 都会在详情页展示（有值时）。
- `videos` 是 https 外链数组，元素为 `{ src, title?, poster? }`；`poster` 是 `ImageRef`。`attachments` 是本地附件数组，元素为 `{ src, label? }`，`src` 使用裸名 / `club:` / `site:`。
- `hosts`、`mentors`、`participants` 是自由文本数组；社团页成员列表由 `meta.yaml` 维护。
- `order` 越小越靠前；`order` 是人工精选顺序。
- 图片字段使用 `{ src, alt }`；`src` 是逻辑名或 `https://` 外链。`alt` 必填。

## 新增图库

在 `src/clubs/{club}/content/entries/galleries/` 新建 `.yaml`：

```yaml
title: 机器人活动图集
summary: 开放日与日常社团活动的记录。
order: 2
images:
  - src: gallery/local.png
    alt: 机器人社团活动照片
    caption: 社团活动记录
  - src: https://example.com/robot.jpg
    alt: 机器人演示
```

图库只使用 YAML，`images` 至少 1 张。图库不参与“最新”（它有 `order`，没有时间字段）。

## 新增一条 workshop

在 `src/clubs/{club}/content/entries/workshops/` 新建 `.mdx`（或 `.md`）。`workshop` 与 `activity` 共用活动时间字段（`startAt`、`endAt?`、`duration?`、`location?`、`online?`、`mapLink?`、`hosts?`、`mentors?`、`participants?`），但没有 `milestones`。新增 type 不需要改路由或解析器。

## 目录名与保留字

- 社团目录名就是 club slug：`about`、`404`、`index.html`、`404.html`、`sitemap.xml`、`robots.txt` 不能用（会与站点 `/about`、404、`sitemap.xml`/`robots.txt` 或根 `index.html`/`404.html` 冲突）；`index` 允许作为社团目录。保留字检查在 ASCII 转小写之后进行，`SITEMAP.XML`、`404.HTML` 一样会被拒绝。
- type 的目录名/URL 段由 `content-types.ts` 契约固定；type URL 段不能是 `about`、`index`、`404`、`index.html`、`404.html`、`sitemap.xml`、`robots.txt`，type key 只保留 `index`。
- 条目 id/slug 不设保留字：`sitemap.xml`、`robots.txt`、`404`、`index.html`、`404.html` 可以作为条目文件名或 slug（条目 URL 在 `/{club}/{type}/` 下，不与顶层路由/文件冲突）。

## 站点页 frontmatter

站点页固定为 `src/site/content/pages/index`（路由 `/`）与 `about`（路由 `/about`），扩展名可用 `.mdx` 或纯 Markdown `.md`；正文与条目共用同一套 MDX/Markdown 规则。frontmatter 契约以 DESIGN §4 为准：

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
- 路由固定为 `/` 与 `/about`；`slug` 只校验格式，不改变路由（非法时同样报 `SLUG`）。
- `cover` 按站点共享层校验：使用 `site:` 前缀或 `https://` 外链；裸名会报 `ASSET_BARE_REF_SCOPE`。仓库当前两个站点页都引用 `site:shared/site-cover.png`（作为该共享图片的 2 个内容引用方）；站点页模板不渲染 `cover`，只做校验与内容引用计数。
- `tags`/`order` 作为公共契约字段接受；当前站点页模板不渲染 `cover`/`tags`/`order`。
- 站点页不能写 `club`/`type`（`SITE_PAGE_FORBIDDEN_FIELD`）；`kind`/`page` 由路径决定，写错值会报 `SITE_PAGE_KIND`/`SITE_PAGE_PAGE`。

## 正文规则

允许：

- 标准 Markdown/GFM：表格、任务列表、删除线、autolink（裸 URL 自动成链接）与脚注（`[^id]` + `[^id]: ...`）。
- 外部 Markdown 链接（inline 形式，如 `[文字](https://example.com)`）。
- 注入组件：`<Image>`、`<Gallery>`、`<Link>`、`<Badge>` 等（以组件指南为准）。
- 字面量 props：字符串、数字、布尔、数组、对象。

禁止：

- `import` / `export`、JS 表达式、裸 HTML、Markdown 图片（`![]()`）、组件表之外的标签。
- 站内 Markdown 链接；站内跳转用 `<Link to={...}>`。
- 普通引用式链接/定义（`[文字][id]` + `[id]: url`）；外链使用 inline 链接，站内使用 `<Link>`。脚注 `[^id]` 属于 GFM 语法，允许。
- 组件 props 必须是字面量；`<Image>` 支持 `src`、`alt`、`caption?`、`width?`、`height?`。
- 显式 `<Link to={{ to: 'type-list', ... }}>` 指向没有已发布条目的 `(club, type)` 会报 `LINK_TARGET`；空类型的自动省略只适用于 `meta.yaml` 的 `nav` 项，不会放宽正文/组件链接。

## 草稿、归档与示例

- `content/_drafts/`、`_archive/` 不参与构建与校验；`_examples/` 参与校验，但不生成页面/路由。
- `content/entries/**` 下以 `_` 开头的文件也不参与构建。
- 示例放在 `clubs/{club}/content/_examples/entries/{type}/{id}`（扩展名随 type：`.mdx`/`.md`/`.yaml`）或 `site/content/_examples/pages/{index|about}.mdx`（也可 `.md`）；它们使用同一套 preflight 校验，但不会生成页面，也不参与导航/索引；示例校验出错同样会阻断构建。`_examples` 同一路径下同名不同扩展名（如 `index.md` + `index.mdx`）也会在 prepare 阶段报重复内容 id。示例中的裸资源名仍按“条目私有层”查找，建议使用 `club:`/`site:` 或外链。
- 当前仓库预置了 site 的 `_drafts/`、`_examples/pages/` 与 robotics 的 `_drafts/`、`_examples/entries/`、`_archive/`；`clubs/photography` 未预置这些可选目录（可按需创建）。
- 归档条目时把私有资源一起移动；不要让 `assets/entries/{id}/` 残留。

## 常见错误

- 图片少 `alt`：schema 校验失败。
- 同一社团内跨 type 的条目同名：`ENTRY_ID_COLLISION`；同一路径下同名不同扩展名（如 `open-day.md` + `open-day.mdx`，含 `_examples`）：loader 在 prepare 阶段报重复内容 id。
- 把 `about`、`404`、`index.html`、`404.html`、`sitemap.xml`、`robots.txt` 用作社团目录（club slug）：preflight 报 `CLUB_SLUG`/`CLUB_SLUG_RESERVED`；`index` 可以作为社团目录。type URL 段不能是 `about`/`index`/`404`/`index.html`/`404.html`/`sitemap.xml`/`robots.txt`。
- `slug` 为空、含空白/`/`、以 `.`/`_` 开头、是 `.`/`..`：`SLUG`；空白不会被静默 trim。
- 条目文件名（id）不符合 slug 规则（如含空白、以 `.` 开头）：`SLUG`（`field` 为 `id`）；以 `_` 开头的文件会被跳过。
- 站点页写 `description`：`SCHEMA`（改用 `summary`）；缺 `title` 等必填字段：loader 先跑 preflight，报带 `file`/`field` 的 `SCHEMA`，而不是 Astro 的通用 `InvalidContentEntryDataError`。
- 同一对象写了多个未知字段：每个 key 各报一条 `SCHEMA`，`field` 分别为实际字段（如 `description`、`extra`，嵌套如 `theme.unknown`），不会拼成 `description.extra`。
- 条目写 `kind`/`page`：`ENTRY_FORBIDDEN_FIELD`；站点页写 `club`/`type`：`SITE_PAGE_FORBIDDEN_FIELD`。
- 时间落在 DST gap：`TIME_FORMAT`；fall-back 歧义时间取较早时刻。
- 裸名图片引用被其他条目使用：裸名只查当前条目的私有资源。
- 共享图片没写 `club:` 或 `site:`：会按条目私有查找并失败；站点页 `cover` 用裸名也会失败（`ASSET_BARE_REF_SCOPE`）。
- 外链图片使用 `http://`：只接受 `https://`。
- 图片扩展名混合大小写（如 `Cover.Png`）：被作为内容图引用时报 `ASSET_IMAGE_EXTENSION_CASE`；结构资源报 `STRUCTURAL_IMAGE_FORMAT`；全小写或全大写均可。
- `videos` 使用 `http://` 或非 https 地址：报错。
- 附件写成外链：报错；附件只接受本地逻辑名，构建后是 `/_astro/...` 静态文件下载链接。
- `duration` 与 `endAt - startAt` 不一致：报错。
- 在正文里写 `import`、`{表达式}`、`<div>`、Markdown 图片、引用式链接/定义：MDX 校验失败。
- `_examples` 下的内容校验失败：同样阻断构建。
