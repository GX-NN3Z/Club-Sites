# 内容作者指南

你只需要做三件事：**加内容文件、写 frontmatter、放资源**。不要改路由、模板、组件或契约。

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

- 文件 id 就是文件名（不带扩展名，保留大小写；私有资源目录要用同名），URL 默认使用归一化后的 slug；`slug` 可以覆盖 URL 段。
- 同一路径下不能同时存在同名不同扩展名的文件（例如 `open-day.md` 与 `open-day.mdx`）；loader 会在写入前报重复 id。站点页的 `index.md`/`index.mdx`、`about.md`/`about.mdx` 同理。
- `club`、`type` 由目录推导，不用填。
- 时间：`startAt` 必填；`endAt` 可选且必须晚于 `startAt`；默认时区 `Asia/Shanghai`。不再使用 `date`；`duration` 只是可选展示文案。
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

## 正文规则

允许：

- 标准 Markdown/GFM、外部 Markdown 链接。
- 注入组件：`<Image>`、`<Gallery>`、`<Link>`、`<Badge>` 等（以组件指南为准）。
- 字面量 props：字符串、数字、布尔、数组、对象。

禁止：

- `import` / `export`、JS 表达式、裸 HTML、Markdown 图片（`![]()`）、组件表之外的标签。
- 站内 Markdown 链接；站内跳转用 `<Link to={...}>`。
- 引用式链接/定义（`[文字][id]` + `[id]: url`）；外链使用 inline 链接，站内使用 `<Link>`。
- 组件 props 必须是字面量；`<Image>` 支持 `src`、`alt`、`caption?`、`width?`、`height?`。

## 草稿、归档与示例

- `content/_drafts/`、`_archive/` 不参与构建与校验；`_examples/` 参与校验，但不生成页面/路由。
- `content/entries/**` 下以 `_` 开头的文件也不参与构建。
- 示例放在 `clubs/{club}/content/_examples/entries/{type}/{id}.mdx` 或 `site/content/_examples/pages/{index|about}.mdx`；它们使用同一套 preflight 校验，但不会生成页面，也不参与导航/索引。示例中的裸资源名仍按“条目私有层”查找，建议使用 `club:`/`site:` 或外链。
- 归档条目时把私有资源一起移动；不要让 `assets/entries/{id}/` 残留。

## 常见错误

- 图片少 `alt`：schema 校验失败。
- 裸名图片引用被其他条目使用：裸名只查当前条目的私有资源。
- 共享图片没写 `club:` 或 `site:`：会按条目私有查找并失败。
- 外链使用 `http://`：只接受 `https://`。
- `videos` 使用 `http://` 或非 https 地址：报错。
- 附件写成外链：报错；附件只接受本地逻辑名。
- `duration` 与 `endAt - startAt` 不一致：报错。
- 在正文里写 `import`、`{表达式}`、`<div>`：MDX 校验失败。
