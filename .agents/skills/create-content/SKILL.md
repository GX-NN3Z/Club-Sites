---
name: create-content
description: 在 club-site 中按 type 创建或修改条目与条目私有资源，包括把用户给的原文/素材转成合规条目；不改契约、模板、组件、共享资源或维护者页面。
whenToUse: 用户要新增/修改 activity、workshop（文创）、gallery 等条目，或提供一篇原文/素材要求转成站点内容，或需要整理条目 frontmatter、正文、图片/附件时。
---

# 创建与修改条目

本 skill 只处理**内容创作者**范围内的条目：已发布条目、草稿和条目私有资源。契约、模板、组件、站点页、社团 about、社团 `meta.yaml` 与共享资源不在本 skill 内（见主 skill 与 [manage-clubs-and-entries](../manage-clubs-and-entries/SKILL.md)）。

## 权限与分支

- 内容创作者（即 DESIGN §8「宣传成员」）可写：`src/clubs/{club}/content/entries/**`、`src/clubs/{club}/content/_drafts/**`、`src/clubs/{club}/content/assets/entries/**`。
- 内容改动走长期分支 `club/<slug>`，worktree 为 `../club-site-<club>`；PR 到 `main`；合入后执行 `git fetch origin && git merge origin/main` 回社团分支；不 force-push。
- 不要直推 `main`，不要合并 PR，不要 force-push，不要使用 `--no-verify`。内容 PR 由内容审查者审事实/文风，维护者技术审查并合并。
- 内容创作者可在自己社团范围内归档/删除条目，但必须先得到用户明确确认，再按 [manage-clubs-and-entries](../manage-clubs-and-entries/SKILL.md) 执行；内容创作者场景的 AI 不得自行归档/删除，必须先得到用户明确确认。内容创作者 AI 不得改契约、模板、组件、共享资源、站点页、社团 about、社团 `meta.yaml`。社团新增/移除仍由维护者执行。
- AI 不能替代内容审查者。PR 必须有人工内容审查者（或由维护者代记结论）审事实/文风，且 PR 记录审查者。

## 开始前先读

- [docs/CONTENT_GUIDE.md](../../../docs/CONTENT_GUIDE.md)（字段、正文、草稿/示例/归档规则）
- [docs/ASSET_GUIDE.md](../../../docs/ASSET_GUIDE.md)（资源、外链、媒体、提交前媒体政策）
- 对应社团的 `src/clubs/{club}/meta.yaml`（确认社团上下文与导航）
- 同社团、同 type 的现有条目作为格式参照；`src/schemas/entries.ts` 是字段的最终契约

## 文件放置与格式

| type               | 目录                                           | 条目格式                                            | 正文                     |
| ------------------ | ---------------------------------------------- | --------------------------------------------------- | ------------------------ |
| `activity`         | `src/clubs/{club}/content/entries/activities/` | `.mdx`（或纯 Markdown `.md`）                       | 有；可注入组件（`.mdx`） |
| `workshop`（文创） | `src/clubs/{club}/content/entries/workshops/`  | `.mdx`（或纯 Markdown `.md`）                       | 有；可注入组件（`.mdx`） |
| `gallery`          | `src/clubs/{club}/content/entries/galleries/`  | `.yaml`（loader 也接受 `.yml`，项目约定用 `.yaml`） | 无                       |

- 文件 id 是文件名去掉扩展名，保留大小写；条目私有资源目录是 `content/assets/entries/{id}/`，用**同一个 id**，不用 slug。
- 同一路径下不能同时有同名不同扩展名（如 `open-day.md` 与 `open-day.mdx`）；loader 会在 prepare 阶段报重复内容 id。
- 条目 id 在**同一社团内跨所有 type 唯一**；冲突报 `ENTRY_ID_COLLISION`。不同社团可以同名。
- `slug` 只在 `(club, type)` 内查重（规范化后比较，ASCII 转小写）；冲突报 `SLUG_COLLISION`。
- type 目录由 registry 固定；如果用户需要的新内容没有对应 type，不要自建目录或契约，找维护者按 [add-content-type](../add-content-type/SKILL.md) 添加。

## id 与 slug 规则

- id 来自文件名；slug 默认使用文件名规范化后的值，也可以显式写 `slug` 覆盖 URL 段。
- slug 允许 Unicode 字母/数字与 `-`、`_`、`.`；首字符必须是 Unicode 字母、数字或 `-`；禁止 `/`、`\`、任意空白、控制/格式字符、空串、`_` 前缀、`.`、`..`。前后空白不会静默去掉，会报 `SLUG`；显式 `slug: ''` 也报错。
- 条目 id/slug **不适用**站点保留字：`sitemap.xml`、`robots.txt`、`404`、`index.html`、`404.html` 等可以作为条目文件名或 slug（URL 在 `/{club}/{type}/` 下）。
- 改名 id 是破坏性操作：要同时移动 `assets/entries/{id}/`、更新所有 `{ to: 'entry', ... id }` 链接和测试/文档；旧 URL 不会保留。优先通过 `slug` 改 URL，保留 id 与资源目录。
- 不要随意给未要求的新条目写 `slug`/`order`/`tags`；这些是编辑决定，若用户未提供则保持默认或先确认。

## Frontmatter 字段

所有 type 的公共字段（`src/schemas/entries.ts` 的 `baseFields`）：

| 字段            | 说明                                                                        |
| --------------- | --------------------------------------------------------------------------- |
| `title`         | 必填，非空                                                                  |
| `summary`       | 卡片/详情副标题；SEO description 的回退（`seo.description` 优先）           |
| `cover`         | `{ src, alt }`，`alt` 必填                                                  |
| `images`        | `{ src, alt, caption? }[]`；activity/workshop 可选，gallery 必填且至少 1 张 |
| `videos`        | `{ src, title?, poster? }[]`；`src` 必须 `https://` 外链                    |
| `attachments`   | `{ src, label? }[]`；本地逻辑名（裸名 / `club:` / `site:`），不能是外链     |
| `tags`          | 字符串数组；按内容实际填写                                                  |
| `order`         | 非负整数；越小越靠前，人工精选顺序                                          |
| `slug`          | 可选 URL 段覆盖（规则见上）                                                 |
| `theme` / `seo` | 可选覆盖；`seo` 含 `title`、`description`、`ogImage`、`noindex`             |

作者字段（`activity`/`workshop` 共用 `authors?`）：

- `authors?`：自由文本数组，展示作品/活动作者；详情页按 `authors`（标签“作者”）→ `hosts`（标签“主持”）→ 社团名回退（空白项忽略、空数组视为缺失）；列表摘要只显示 `authors` 或社团名。`workshop` 没有 `hosts`，回退社团名。

活动字段（仅 `activity` 使用 `eventFields`；`workshop`（文创）**没有**这些字段）：

- `startAt`：必填，活动开始时间；
- `endAt?`：可选，必须晚于 `startAt`；
- `duration?`：展示文案，有 `endAt` 时会与时间差比对（如 `2 小时`、`90 分钟`、`1 小时 30 分钟`、`2 小时半`、`2h`、`1h30m`）；
- `location?`、`online?`（布尔）、`mapLink?`（只接受 http/https）；
- `hosts?`、`mentors?`、`participants?`：自由文本数组；
- `milestones?`：仅 `activity` 支持，元素为 `{ time, label, desc? }`。

时间：默认时区 `Asia/Shanghai`；支持 ISO 带偏移或本地时间（含小数秒）；DST spring-forward gap 中不存在的本地时间报 `TIME_FORMAT`，fall-back 歧义时间取较早时刻。年份/时区不明确时先问，不要臆造。

type 专属：

- `activity`：公共字段 + 事件字段 + `milestones?`。
- `workshop`（文创）：公共字段 + `authors?` + MDX 正文；**没有**时间/地点/主办等活动字段（写 `startAt`、`location`、`hosts` 等会被 strict schema 报 `SCHEMA`），也没有 `milestones`；不参与“最新”与 upcoming/recentPast。
- `gallery`：公共字段 + 必填 `images`（至少 1 张）；没有正文，也没有事件字段。

禁止/注意：

- 不要写 `club`/`type`（loader 从路径推导；写了必须与路径一致，否则 `ENTRY_IDENTITY`）。
- 不要写 `kind`/`page`（`ENTRY_FORBIDDEN_FIELD`）。
- 不要写 `description`（已移除，报 `SCHEMA`）；用 `summary`。
- 未知字段会被 strict schema 拒绝（`SCHEMA`，`field` 指向实际字段）。

### 示例

`activity`（`src/clubs/{club}/content/entries/activities/open-day.mdx` 的精简写法）：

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

正文使用允许的 Markdown/GFM 与注入组件。
```

`gallery`（`src/clubs/{club}/content/entries/galleries/open-day-gallery.yaml` 的精简写法）：

```yaml
title: 社团活动图集
summary: 开放日与日常社团活动的记录。
order: 2
images:
  - src: gallery/local.png
    alt: 社团活动照片
    caption: 社团活动记录
```

`workshop`（文创，`src/clubs/{club}/content/entries/workshops/postcard-set.mdx` 的精简写法）：

```mdx
---
title: 状态机明信片
summary: 把课堂上的状态机画成一套明信片与贴纸。
cover:
  src: cover.png
  alt: 明信片封面
authors:
  - 爱丽丝
order: 2
---

## 创作说明

正文使用允许的 Markdown/GFM 与注入组件。
```

## 正文规则

允许：

- 标准 Markdown/GFM：表格、任务列表、删除线、autolink（裸 URL 自动成链接）、脚注（`[^id]` + `[^id]: ...`）。
- 外部的 inline Markdown 链接，例如 `[文字](https://example.com)`。
- 注入组件（以 `docs/COMPONENT_GUIDE.md` 与 `component-props.ts` 为准）：`<Image>`、`<Gallery>`、`<Link>`、`<Badge>`、`<Hero>`、`<Card>`、`<Timeline>`、`<MemberList>`、`<CTA>`、`<CodeBlock>`、`<Table>`、`<Tabs>`；props 必须是字面量。
- 句内组件，如 `<Image src="cover.png" alt="活动现场" />`（本地裸名只查当前条目私有资源；外链只接受 `https://`），以及 `<Link to={{ to: 'entry', type: 'gallery', id: 'open-day-gallery' }}>查看图库</Link>`。
- 图库是 YAML、没有正文，不能在图库内写链接；在活动/文创正文用 `<Link>` 指向图库，实现内容互链（测试夹具中的 `open-day.mdx`/`firmware-lab.mdx` 都指向 `robot-gallery`）。

禁止：

- `import`/`export`、JS 表达式、裸 HTML、Markdown 图片（`![]()`）、组件表之外的标签（`MDX_COMPONENT_UNKNOWN`）。
- 正文 `# 一级标题`（`MDX_H1`）；标题从 `##` 开始，按层级逐步嵌套，不能跳级（`MDX_HEADING_SKIP`）。页面唯一的 `<h1>` 由模板提供。
- 站内 Markdown 链接；站内跳转用 `<Link>`。普通引用式链接/定义（`[文字][id]` + `[id]: url`）也禁止；脚注是 GFM，允许。
- 正文中的 `<Hero>` 必须显式写 `headingLevel={2}`（`MDX_HERO_HEADING`，省略或 `1` 均拒绝）；模板中的 `Hero` 默认 `<h1>`。
- 显式 `<Link to={{ to: 'type-list', ... }}>` 指向没有已发布条目的 `(club, type)` 会报 `LINK_TARGET`；空类型自动省略只适用于 `meta.yaml` 的 `nav`。

## 资源与媒体

归属与引用（详见 `docs/ASSET_GUIDE.md`）：

| 层级     | 位置                                            | 写法                                      |
| -------- | ----------------------------------------------- | ----------------------------------------- |
| 条目私有 | `src/clubs/{club}/content/assets/entries/{id}/` | 裸名，如 `cover.png`、`gallery/local.png` |
| 社团共享 | `src/clubs/{club}/content/assets/shared/`       | `club:logo.svg`                           |
| 全站共享 | `src/site/content/assets/`                      | `site:brand/icon.svg`                     |

- **没有跨层回退**：裸名只查当前条目私有层；共享资源必须写 `club:`/`site:`，否则 `ASSET_NOT_FOUND`/`ASSET_BARE_REF_SCOPE`。
- 不要改共享资源（`assets/shared/`、`src/site/content/assets/`）；需要共享图片/默认封面/logo/成员头像时找维护者。
- 本地图片必须存在、扩展名在白名单、大小不超过 2 MiB（`MAX_IMAGE_BYTES`）；缺失 metadata 会报 `ASSET_IMAGE_METADATA`。
- 支持的图片扩展名：`png`、`jpg`、`jpeg`、`webp`、`avif`、`svg`。扩展名必须**全小写或全大写**；混合大小写（如 `Cover.Png`）报 `ASSET_IMAGE_EXTENSION_CASE`。
- `alt` 必填；请写有意义的描述（schema 允许空串，但空 alt 不是好内容）。图片的 `width`/`height` 可选。
- 外链图片只接受 `https://`，且若 `site/content/meta.yaml` 设置了 `externalImageHosts`，host 必须在允许列表；`http://` 报错。
- `videos` 只接受 `https://` 外链；`poster` 是 `ImageRef`；本地视频不支持。
- `attachments` 只能是本地资源；图片附件按图片 metadata 输出，非图片附件构建为静态下载链接。附件不能写 `http(s)://`。
- 不要用 `public/` 放内容图片/附件；`public/` 只放与内容无关的静态文件。
- 孤儿私有资源（`assets/entries/{id}/` 没有对应已校验条目，含 `_examples`）会警告 `ORPHAN_PRIVATE_ASSET`。重命名/删除 id 时同步移走资源。

### Git 提交的媒体/大小限制（不是内容 schema）

- 内容 schema 支持 png/jpg/jpeg/webp/avif/svg，但 `.gitallowed` 只允许新提交 `.webp`、`.webm`、`.gif`、`.avif`、`.svg` 以及逐条列出的存量 PNG 精确路径；`.png`/`.jpg`/`.jpeg`/`.mp4` 等原始媒体会被 pre-commit 拒绝。
- 因此新增图片优先转成 `.webp`/`.avif`/`.svg`（例如 `magick cover.png -quality 82 cover.webp`），并替换引用、删除原文件再 `git add`。`.gif`/`.webm` 即使被 Git 策略允许，也不是内容图片格式（`IMAGE_EXTENSIONS` 不含它们）。
- 任何暂存文件达到或超过 25 MiB（26,214,400 字节）都会被拒绝；`.gitallowed` 不豁免大小限制。图片另有 2 MiB 上限；大文件请压缩或使用外链（仅图片/视频支持相应外链规则）。
- 确需保留原始 PNG/JPG 的，找维护者决定是否把**精确路径**加入 `.gitallowed` 并同步 `docs/ASSET_GUIDE.md`；内容创作者/AI 不要自行改 `.gitallowed`，不要用 `--no-verify`。

## 草稿、示例与归档

- `content/_drafts/`：不参与构建与校验，可放未完成内容。草稿里的坏 frontmatter 不会阻断构建。
- `content/_examples/`：参与同一套 preflight 校验，但不进入 store、不生成路由、不参与导航/索引/内容引用计数；示例错误同样会阻断构建。条目示例放在 `content/_examples/entries/{type-dir}/{id}`，不要用示例目录发布内容。内容创作者 AI 默认不写 `_examples`（除非维护者明确委托）。
- `content/_archive/`：归档不参与构建与校验。内容创作者可在自己社团范围内，经用户明确确认后按 manage skill 把条目文件与私有资源一起移入 `_archive/` 的约定路径，确认后再物理删除；AI 不得未经确认自行归档/删除。归档已发布条目属于内容 PR（因为它改动了已发布条目文件与资源），不是维护 PR。
- 以 `_` 开头的条目文件/目录不参与构建；不要把真实条目命名为 `_foo`。
- AI 发现需要归档/删除时，先停下取得用户明确确认，再按 manage skill 执行；跨 type 移动、批量改 id/slug 找维护者处理。不要在内容 PR 中做未经确认的破坏性操作。

## 把原文/素材转成内容

适用于用户给一篇已有文章、活动通知、图集素材或一段草稿，要求按本仓库 type 落地。AI 可以做格式转换和结构化，但**不编造事实**。

### 输入放在哪里

- 用户可在对话中直接给原文/素材，或给一个文件路径；AI 读取后转换。
- 若需要把原文或转换中的草稿落盘，放在该社团的 `src/clubs/{club}/content/_drafts/`（例如 `_drafts/<id>.source.md`），不要直接放进 `content/entries/`，除非已经准备让它参与构建校验。
- 不要写到 `public/`、`src/site/`、`src/clubs/*/content/assets/shared/` 或代码/契约路径。

### 转换步骤

1. **确定目标**：确认社团、type、是否发布、是新建还是修改现有条目；type 不存在就找维护者，不要自建目录。
2. **提取事实**：标题、摘要、作者/人员、时间、地点、流程/里程碑（活动）、创作说明（文创）、链接、图片及其说明。原文没有的字段保持缺失并询问，不补“看起来合理”的日期、人名、数字、地点、引语或图片描述。
3. **选 id/slug**：id 可从现有文件名/标题生成，遵守 slug 规则并在社团内跨 type 唯一；不要覆盖已有 id。URL 需要保持稳定时保留 id、只改 slug。
4. **写 frontmatter**：按上面字段表映射；`title`（以及 `activity` 的 `startAt`）等必填字段缺失时停在草稿/询问，不要用占位日期/标题发布。`summary` 可从原文提炼，但不得加入原文没有的事实。
5. **转换正文**：把原文的 H1 降为 `##`，保持标题层级不跳级；把 Markdown 图片转为私有资源 + `<Image>` 或 frontmatter `images`；把站内链接改为 `<Link to={...}>`；外链保留为 inline Markdown 或 `<Link>`；HTML/脚本/iframe 等不允许的内容改为允许的 Markdown/组件或删除，并向用户说明。
6. **落资源**：下载/优化需要的图片到 `assets/entries/{id}/`，用 webp/avif/svg（或符合 Git 策略的格式），写 alt；需要共享资源/附件/外部视频时按规则处理或找维护者。不要猜图片内容写 alt。
7. **不编造**：保留原文的姓名、角色、数字、引语、时间、地点和因果关系；不做无依据的扩写、营销化夸张或“补全”。原文有歧义/缺失时列出问题，不静默决定。
8. **列人工核对项**：在交付说明或 PR 中列出至少：时间/时区/时长、人名/角色/主持人、地点/地图链接、外部链接、图片身份与版权/授权、隐私与同意、摘要与 SEO 文案、slug/id、任何你无法确认的字段。
9. **校验**：把最终版本放入 `content/entries/{type-dir}/` 后运行 `pnpm check`；需要时运行 `pnpm test`/`pnpm build`。未准备好发布的内容留在 `_drafts/`，不要让占位内容进入构建。
10. **PR**：内容分支 `club/<slug>`，PR 到 `main`；记录内容审查者与人工核对项；内容审查者审事实/文风，维护者技术审查并合并。AI 不合并。

### 人工核对清单（交付时明确列出）

- 日期、时间、时区、年份、时长与 `endAt - startAt` 是否一致（`activity` 适用；`workshop` 文创没有时间字段）；
- 人名、角色、主办/指导/参与人员是否准确；
- 地点、线上信息、`mapLink`、外链与附件是否可访问；
- 图片内容、alt、版权/授权与隐私（是否可公开、是否需打码/移除）；
- 事实、数字、引语、流程/里程碑是否与原文一致；
- `summary`、`seo`、`tags`、`order`、`slug` 是否经编辑确认；
- 任何你无法确认或需要编辑决定的字段。

## 常见错误与处理

| 报错/现象                                                                           | 处理                                                                                   |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `SCHEMA`，`field` 为 `description`                                                  | 改用 `summary`；其他未知字段核对契约，不要靠改名绕过                                   |
| `SCHEMA`，缺少必填字段                                                              | 补 `title`、`startAt` 等；无法确认时留草稿并询问                                       |
| `ENTRY_FORMAT` / `ENTRY_TYPE_DIR`                                                   | `.md`/`.mdx` vs `.yaml`，以及 type 目录与 registry 对齐；不要自建 type                 |
| `ENTRY_IDENTITY` / `ENTRY_FORBIDDEN_FIELD`                                          | 删除手写的错误 `club`/`type`/`kind`/`page`；`club`/`type` 写了必须与路径一致           |
| `ENTRY_ID_COLLISION` / `SLUG_COLLISION`                                             | 换 id/slug；先检查同社团跨 type 的 id 与同 `(club,type)` 的 slug；改名要同步资源与链接 |
| `SLUG`                                                                              | 检查空白、`/`、`_` 开头、`.`/`..`、空串、首字符；不要指望自动 trim                     |
| `ASSET_NOT_FOUND` / `ASSET_BARE_REF_SCOPE`                                          | 裸名只查条目私有；共享写 `club:`/`site:`；检查文件是否在 `assets/entries/{id}/`        |
| `ASSET_IMAGE_EXTENSION_CASE`                                                        | 扩展名改为全小写或全大写                                                               |
| `IMAGE_SIZE` / pre-commit 媒体拒绝                                                  | 转 webp/avif/svg、压缩到 2 MiB 以下；需要例外找维护者，不要改 `.gitallowed`            |
| `MDX_H1` / `MDX_HEADING_SKIP` / `MDX_HERO_HEADING`                                  | 正文从 `##` 开始、不跳级；正文 `<Hero headingLevel={2}>`                               |
| `MDX_COMPONENT_UNKNOWN`                                                             | 只用组件表内组件；社团专属/未登记组件不能进 MDX（找维护者按 add-component 处理）       |
| `LINK_TARGET`                                                                       | 目标不存在、缺 club，或显式 `type-list` 目标没有已发布条目；修正链接或等目标存在       |
| `TIME_FORMAT` / `TIME_RANGE` / `DURATION_FORMAT` / `DURATION_MISMATCH` / `MAP_LINK` | 按字段表和相关指南修正；时间/时区不明先问                                              |
| `ORPHAN_PRIVATE_ASSET`                                                              | 重命名/删除后残留的私有资源；同步移动                                                  |
| 测试因当前内容是演示夹具而失败                                                      | 不要改弱测试；确认是否在改真实内容/夹具，找维护者                                      |

## 何时找维护者

- 需要新 type、修改契约/字段、改模板/组件/共享资源；
- 需要新增/移除社团、改社团 `meta.yaml`、改社团 about 或站点页；
- 归档/删除条目需要清理共享资源、导航或站点页引用（维护改动），或需要跨 type 移动、批量改 id/slug、改 `.gitallowed`、处理超限媒体；
- 遇到 `pnpm check` 报出不在你改动范围内的错误，或需要判断测试夹具是否能改；
- 内容涉及版权、隐私、授权、敏感信息，或事实无法确认。
