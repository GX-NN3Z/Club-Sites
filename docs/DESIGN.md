# 社团展示静态生成器 — 设计基线 v2

状态：**已冻结**（2027-01-02 部署目标改为 Cloudflare Pages 的 GitHub App 集成，见 §12 决策 62；2027-01-01 已按同批确认决策同步修订实现细节；同日纳入 AI skills、角色文档与部署配置；同日完成前端设计改版：站点不再内置演示社团、`workshop` 语义改为文创，详见 §12 决策 54–61）
技术基线：Astro 7.5.x、`@astrojs/mdx` 8.x、TypeScript strict、Node 22.23+。

> 这份文档替代原框架说明中与页面模型、引用模型、校验模型冲突的细节；原说明的五条设计原则与目录边界继续有效。AI skills 与部署配置已于 2027-01-01 纳入范围；2027-01-02 部署目标改为 Cloudflare Pages（GitHub App 集成；项目与预览访问保护由维护者在外部配置）。

## 1. 结论

原计划的判断成立：内容与呈现分离、契约只有一份、模板/组件两级、资源三级、模板即原始 Astro。原稿的问题集中在三处模型，不解决就无法达到验收标准：

1. **页面入参不统一**：站点页、社团页、列表页、条目页需要的输入不同，不能用“entry + club + 五个服务”强行统一。
2. **引用没有统一词法**：资源与站内链接若允许作者写路径或裸名回退，归属、隔离、构建期校验就会出现两套规则。
3. **编译期承诺缺少执行机制**：Astro、Zod、TypeScript 不会自动检查动态模板/组件实现、MDX 组件标签、跨文件资源引用。

v2 用四个机制补上：

- `PageContext` 判别联合 + 一个 `assemblePage`；
- `ImageRef` / `LinkTarget` 显式引用词法；
- `SiteModel` + 一次 `validateSite` preflight；
- 生成的 typed registry + MDX AST 校验。

## 2. 目录

```
项目根/
├── astro.config.ts
├── tsconfig.json
├── package.json
├── AGENTS.md                      # 仓库级 agent 入口：主 skill、文档索引与流程约束
├── .agents/
│   └── skills/                    # 项目级 AI skills；主 skill 为 club-site（入口与索引）
├── .githooks/pre-commit           # 媒体白名单检查 + 25 MiB 上限 + lint-staged/Prettier
├── .gitallowed                    # 允许直接提交的媒体扩展名与存量例外
├── .github/
│   ├── dependabot.yml             # npm 与 GitHub Actions 周更新
│   ├── pull_request_template.md   # PR 模板：改动类型、内容审查者与自查
│   └── workflows/
│       ├── ci.yml                 # 校验、测试、构建
│       └── codeql.yml             # JavaScript/TypeScript 代码扫描
├── .lintstagedrc.json
├── .prettierignore
├── .prettierrc.json
├── docs/
│   ├── DESIGN.md                 # 本文档
│   ├── README.md                 # 文档索引（按角色/主题）
│   ├── users/
│   │   ├── maintainer.md         # 仓库维护者
│   │   ├── content-creator.md    # 内容创作者
│   │   └── reviewer.md           # 内容审查者
│   ├── CONTENT_GUIDE.md
│   ├── TEMPLATE_GUIDE.md
│   ├── COMPONENT_GUIDE.md
│   └── ASSET_GUIDE.md
├── scripts/
│   ├── check-staged-media.ts     # 暂存区媒体白名单检查与转码提示
│   ├── check-staged-size.ts      # 暂存区单文件 25 MiB 上限检查
│   ├── generate-registry.ts      # CLI：生成 typed registry
│   ├── install-git-hooks.mjs     # 设置 core.hooksPath（pnpm prepare）
│   └── validate.ts               # 独立 preflight CLI（调用同一 loader）
├── spec/
│   └── spec-process-cicd-repository-automation.md
├── tests/
│   ├── fixtures/                 # 非法/边界样例（合法 fixture 在 helpers）
│   ├── helpers/                  # 共享 fixture
│   └── *.test.ts / contracts.typecheck.ts
└── src/
    ├── schemas/
    │   ├── content-types.ts      # type registry：type key、目录、URL、格式、能力、模板名
    │   ├── entries.ts            # 判别联合契约
    │   ├── content-collection.ts # entries + site pages + club pages 的集合 schema
    │   ├── assets.ts             # ImageRef / VideoRef / FileRef / 结构资源
    │   ├── links.ts              # LinkTarget
    │   ├── component-props.ts    # 全站组件契约
    │   ├── template-props.ts     # PageContext / 模板 Props
    │   ├── contract-check.ts     # registry 的双向 Props 兼容断言
    │   ├── site-meta.ts
    │   ├── site-pages.ts         # 站点页 frontmatter
    │   ├── club-pages.ts         # 社团 about 富文本页 frontmatter
    │   ├── type-meta.ts
    │   ├── club-meta.ts
    │   └── page-meta.ts          # theme / SEO 覆盖
    ├── lib/
    │   ├── load-site.ts          # 唯一适配器：fs / content layer（build 缓存）
    │   ├── site-model.ts         # 纯归一化 + 索引 + validateSite
    │   ├── assemble-page.ts      # 回退、合并、MDX、排序、页面数据
    │   ├── bind-components.ts    # 内容 props → resolved props
    │   ├── content-loader.ts     # 自定义 loader：注入身份字段 → preflight → parseData
│   ├── content-modules-guard.ts # 清理过期的 .mdx content-modules 缓存映射
    │   ├── registry-generator.ts # 扫描模板/组件并写 registry
    │   ├── astro-runtime.ts      # renderContent 适配器
    │   ├── diagnostics.ts        # Diagnostic 与格式化
    │   ├── site-files.ts         # fs 读取、资源扫描、示例路径映射
    │   ├── meta-resolve.ts       # theme/SEO 继承
    │   ├── time.ts               # 时区、时间与时长解析
    │   ├── image-index.ts        # 本地图片 Vite metadata
    │   ├── asset-url-index.ts    # 附件构建期 URL
    │   ├── path-policy.ts        # slug / URL / 保留字 / base
    │   ├── site-url.ts           # SITE_URL 解析（默认/裸主机/协议校验）
    │   ├── asset-resolver.ts     # 三域 + 外链 + 附件
    │   ├── link-resolver.ts
    │   └── mdx-validate.ts       # 受限 MDX AST
    ├── generated/
    │   └── registry.ts           # 生成物，不手改
    ├── site/
    │   ├── layouts/
    │   │   ├── BaseLayout.astro
    │   │   └── ClubLayout.astro
    │   ├── templates/
    │   │   ├── index.astro / about.astro / clubs.astro / not_found.astro
    │   │   ├── club_index.astro / club_about.astro
    │   │   ├── club_activity.astro / club_activity_index.astro
    │   │   ├── club_workshop.astro / club_workshop_index.astro
    │   │   └── club_gallery.astro / club_gallery_index.astro
    │   ├── components/
    │   │   ├── Hero.astro / Card.astro / ClubCard.astro / Badge.astro / Gallery.astro
    │   │   ├── Timeline.astro / MemberList.astro / Image.astro / Link.astro
    │   │   └── CodeBlock.astro / CTA.astro / Table.astro / Tabs.astro
    │   ├── partials/
    │   │   ├── SiteHeader.astro / SiteFooter.astro
    │   │   ├── ClubWall.astro / TypeDirectory.astro
    │   │   ├── ClubSubnav.astro / EventDetail.astro / WorkDetail.astro
    │   │   └── EntryByline.astro / entry-credits.ts
    │   ├── styles/
    │   │   ├── site.css            # 布局、页面与主题变量
    │   │   └── components.css      # 13 个全站组件的基样式
    │   └── content/
    │       ├── meta.yaml
    │       ├── types.yaml
    │       ├── pages/index.mdx、about.mdx、clubs.mdx     # 也接受同名 .md 站点页
    │       ├── assets/brand/、shared/  # 全站共享层（site:）；brand 含 icon.svg/og.png，shared 含 site-cover.png
    │       ├── _drafts/                # 已预置；当前仓库有 wip.mdx
    │       └── _examples/pages/        # 已预置；当前仓库有 index.mdx
    ├── clubs/                      # 当前仓库不存在；演示社团仅作为 tests/fixtures/site/clubs 测试夹具
    │   └── <club-slug>/
    │       ├── meta.yaml
    │       ├── content/
    │       │   ├── entries/{activities,workshops,galleries}/
    │       │   ├── pages/about.(md|mdx)   # 可选社团 about 富文本页
    │       │   ├── assets/entries/{id}/、shared/
    │       │   ├── _drafts/            # 可选
    │       │   ├── _archive/           # 可选
    │       │   ├── _examples/entries/  # 可选
    │       │   └── _examples/pages/    # 可选
    │       ├── templates/
    │       └── components/
    ├── pages/
    │   ├── index.astro
    │   ├── about.astro
    │   ├── clubs.astro
    │   ├── 404.astro
    │   ├── [...path].astro
    │   ├── sitemap.xml.ts
    │   └── robots.txt.ts
    └── content.config.ts
```

`tests/fixtures/site/clubs/` 保存演示社团（`robotics`、`photography`）的完整内容夹具（meta、entries、pages、assets、`_drafts`/`_archive`/`_examples`、模板/组件覆盖）；`tests/helpers/club-fixtures.ts` 的 `installClubFixtures(root)` 在测试临时副本里把它叠加到 `src/clubs/`。当前仓库**没有 `src/clubs/`**，站点只有站点页，构建产物为 `/`、`/about`、`/clubs`、`404.html`、`sitemap.xml`、`robots.txt`（`tests/build-base.test.ts` 的“无社团构建”断言；`/clubs` 零社团时显示空状态）。

> `_drafts/`、`_archive/`、`_examples/` 按约定存在时生效；当前仓库已预置 site 的 `_drafts/`（`wip.mdx`）、`_examples/pages/`（`index.mdx`）、`assets/brand/`（`icon.svg`、`og.png`）、`assets/shared/`（`site-cover.png`）；演示社团的 `_drafts/`、`_archive/`（`old.mdx`）、`_examples/entries/`、`_examples/pages/`（`about.mdx`）以及 robotics 的 `content/pages/about.mdx`、photography 的 `content/pages/about.md` 都在 `tests/fixtures/site/clubs/` 下（`photography` 未预置 `_drafts/`、`_archive/`、`_examples/`）。`tests/build-slice.test.ts` 复制 `src/` 并叠加夹具后，在临时副本注入 `activities/about.mdx`、空类型导航项、`debug-content` 探针、`_secret/leak.png`、`COVER2.PNG` 与 GFM 表格/脚注，不修改仓库内容树。

与初稿相比的实质变化：

- 图库图片不再有独立的 `content/assets/galleries/` 根；所有条目私有资源都在 `content/assets/entries/{id}/`。
- 增加 `site/content/meta.yaml`、`site/content/types.yaml`、`src/schemas/site-meta.ts`、`type-meta.ts`、`page-meta.ts`、`template-props.ts`、`links.ts`。
- 每个 type 有详情、列表两个模板。
- 增加生成 registry（`src/generated/registry.ts`）与 preflight。
- 增加 `Image`、`Link` 全站组件；`Card` / `CTA` / `Hero` 使用 `to: LinkTarget`。
- 角色表增加“社团维护者”。

## 3. 类型、路由、模板

### 3.1 Type registry

类型定义是**代码契约**，不是运行时数据。type key、字段族、目录、URL 段、格式和模板名都在 `src/schemas/content-types.ts` 与 `src/schemas/entries.ts`。内容文件不写 `club`、`type`；loader 从路径推导并注入。`meta.yaml` 不写 slug，目录名即 slug。

| type       | 显示名 | 目录          | URL 段      | 主格式 | 详情模板        | 列表模板              |
| ---------- | ------ | ------------- | ----------- | ------ | --------------- | --------------------- |
| `activity` | 活动   | `activities/` | `/activity` | MDX    | `club_activity` | `club_activity_index` |
| `workshop` | 文创   | `workshops/`  | `/workshop` | MDX    | `club_workshop` | `club_workshop_index` |
| `gallery`  | 图库   | `galleries/`  | `/gallery`  | YAML   | `club_gallery`  | `club_gallery_index`  |

- `type` 的显示文案不在代码 registry 中，在 `site/content/types.yaml`：`label`、`pluralLabel`、`intro`、`listIntro`。preflight 检查类型契约与 `types.yaml` 一一对应。
- `workshop` 保留历史 key、`workshops/` 目录、`/workshop` URL 段与 `club_workshop`/`club_workshop_index` 模板名，但语义是**文创作品集**（`types.yaml` 的 `label`/`pluralLabel` 为“文创”）：没有时间/地点/主办等活动字段，可填 `authors`，正文仍是 MDX；能力为 `timed: false`、`latest: false`、`ordering: 'order'`，不参与 latest/upcoming/recentPast。
- 类型 key 是全局的；社团不能定义私有 type。一个 type 仅被一个社团使用时，仍是全局 type，其他社团只是没有条目；全站 fallback 模板仍必须存在。
- 每个 type 在 registry 中声明能力：`timed`（时间字段与时间校验）、`hasBody`（MDX 正文校验）、`latest`（参与“最新”）、`ordering`（`order-then-time` 或 `order`）。`assemble-page`、`site-model`、`TemplateContracts` 只读这些能力，不写 `type === 'activity'` 之类的分支。
- preflight 还检查 registry 内跨 type 的 `dir`、`urlSegment`、详情/列表模板名唯一，避免目录解析或路由冲突。
- 新增 type 的步骤：**契约分支 + registry 项 + `types.yaml` 展示项 + 详情/列表两个模板**。路由、catch-all、loader 的 type 分支、template/component resolver 均不改。

### 3.2 路由

- `/`、`/about`、`/clubs`：站点页（`clubs` 固定为社团列表页，始终生成并进入 sitemap）。
- `404`：`RouteSpec.kind='not-found'`（`pathSegments:['404']`），由 `src/pages/404.astro` 使用 `not_found` 模板输出为 `dist/404.html`；固定 `noindex`、无 canonical、不写入 sitemap，也不进入 catch-all。
- `/{club}`、`/{club}/about`：社团主页、社团介绍。
- `/{club}/{urlSegment}`：类型列表页。
- `/{club}/{urlSegment}/{identifier}`：条目详情页。
- `identifier` 默认是规范化后的文件名（去扩展），条目的 `slug` 可覆盖 URL 段；`id` 保留文件名大小写并用于私有资源目录，私有资源目录始终使用 `id`，不使用 `slug`。
- 列表页只对存在已发布条目的 `(club, type)` 生成。站点/社团 `nav` 中指向已知社团、但该 `(club, type)` 没有已发布条目的 `type-list` 项会被自动省略（不报错、不渲染，`_examples` 不计入已发布条目）；不存在的 club/entry、站点级缺 club 等其它无效导航目标仍报 `LINK_TARGET`。正文或组件中的显式 `type-list` 链接保持严格校验。

### 3.3 URL / slug 规则

- 条目 `id` 是文件名（去扩展名，保留大小写），也是私有资源目录 `assets/entries/{id}/` 的名字；同一社团内条目 `id` 在所有 type 间唯一，跨 type 同名报 `ENTRY_ID_COLLISION`（`_examples` 与已发布条目分别查重）；不同社团可以同名。`slug` 只在 `(club, type)` 内查重（`SLUG_COLLISION`）；`slug` 覆盖 URL 段，不改变 `id` 与资源目录。
- `slug`（以及条目 id 与站点页 `slug` 的格式校验）允许 Unicode 字母/数字与 `-`、`_`、`.`；首字符必须是 Unicode 字母、数字或 `-`（不能 `.`、`_`）；禁止 `/`、`\`、任意空白、控制/格式字符、`_` 前缀、空串、`.`、`..`。`2027.open-day`、`-foo`、`photo..png` 合法，`_draft`、带空白、`a/b` 非法；单独的 `-` 允许。
- 规范化：NFC；ASCII 转小写；不静默 trim（前后空白按非法输入报错）；按规范化后的值做大小写不敏感查重。显式空的 `slug` 报 `SLUG`，不回退到文件名；默认 URL 段是规范化后的 `id`。
- 保留字：club slug 不能用 `about`、`clubs`、`404`、`index.html`、`404.html`、`sitemap.xml`、`robots.txt`（`index` 允许作为 club slug；preflight 报 `CLUB_SLUG`/`CLUB_SLUG_RESERVED`）；type URL 段不能用 `about`、`index`、`404`、`index.html`、`404.html`、`sitemap.xml`、`robots.txt`；type key 只保留 `index`。保留字检查在规范化（ASCII 转小写）之后进行，`SITEMAP.XML`、`404.HTML` 也会被拒绝。条目 `id`/`slug` 不参与保留字检查，可以叫这些名字（其 URL 在 `/{club}/{type}/` 下，不与顶层 `about`/`clubs`/`404`/`sitemap.xml`/`robots.txt` 及根 `index.html`/`404.html` 冲突）。`_` 开头的目录/文件不参与构建。
- 所有链接由 `PathPolicy` 生成，模板不拼 URL；`base` 与编码在这里处理。普通页面 URL 统一不带尾斜杠，base 根（如 `/sub/`）保留尾斜杠；canonical、链接与 `sitemap.xml` 保持一致（sitemap 复用 `model.routes`）。
- 站点页、404、社团页、类型列表、条目详情的路由枚举全部来自 `SiteModel`；`getCatchAllRoutes` 排除 site 与 not-found，catch-all 不读路由参数来猜业务类型。

## 4. Meta 四层

| 层级       | 文件                                                            | 内容                                                                                 | 继承/覆盖                                     |
| ---------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------- |
| site       | `site/content/meta.yaml`                                        | 站点身份、时区、默认主题、站点导航、页脚、SEO 默认值、品牌资源、`externalImageHosts` | 基础层                                        |
| type       | `site/content/types.yaml`                                       | 每个 type 的 `label`、`pluralLabel`、`intro`、`listIntro`                            | 按 type key 查全局表，不参与覆盖              |
| club       | `clubs/{club}/meta.yaml`                                        | 社团身份、简介、主题覆盖、社团导航、成员、链接、`order`、默认封面、SEO 覆盖          | theme/SEO 覆盖 site；nav/members 整体替换     |
| entry/page | 条目 frontmatter、站点页 frontmatter、社团 about 页 frontmatter | title、summary、cover、tags、slug、order、`theme?`、`seo?`                           | theme/SEO 覆盖 club（站点页覆盖 site 默认值） |

规则：

- `theme`、`seo` 解析顺序：site → club → entry/page。
- `seo.noindex` 同样按 site → club → entry/page 继承/覆盖；404 页固定 `noindex` 且不输出 canonical。
- `nav`、`members` 不继承：站点用站点导航，社团用社团导航；成员只属于社团。
- `externalImageHosts` 只在 site 层；缺省视为空数组，允许任意 https host。`timezone` 可省略，默认 `Asia/Shanghai`。
- 站点页 frontmatter 契约：`title`、`summary?`、`cover?`、`tags?`、`order?`、`slug?`、`theme?`、`seo?`；原 `description` 已移除，改用 `summary`（作为 SEO description 的回退）。站点页路由固定为 `/`、`/about`、`/clubs`；`slug` 只校验格式、不改变路由；`cover` 按 site scope 校验（`site:` 前缀或 https 外链）；`tags`/`order` 作为公共契约字段接受（当前站点页模板不渲染 `cover`/`tags`/`order`，仅接受并校验）。`/clubs` 的 `title`/`summary` 通过 `SiteClubsData` 进入模板，分别作 h1 与副标题；其正文可选，存在时在列表前渲染。
- 社团 about 富文本页 frontmatter 契约：`kind:'club-page'`、`page:'about'`、`club` 由路径派生（loader 注入；作者写错分别报 `CLUB_PAGE_KIND`/`CLUB_PAGE_PAGE`/`CLUB_PAGE_IDENTITY`，写 `type` 报 `CLUB_PAGE_FORBIDDEN_FIELD`）；`title` 必填，`summary?`、`cover?`、`tags?`、`order?`、`slug?`、`theme?`、`seo?`；`description` 不允许（strict schema 报 `SCHEMA`）。页面文件可省略，不存在时回退 meta 简介/成员/链接；`title`/`summary`/`theme`/`seo` 覆盖 club 默认（有页面时 `title` 必填并使用 `{title} · {站点名}`，无页面时标题回退 `关于 {club.name}`，`summary` 为空/缺省时 description 回退 `club.intro`）；`cover`、`seo.ogImage` 与正文 `<Image>` 按 club scope 校验并计入内容引用方（`_examples` 不计），`club_about` 模板不渲染 `cover`/`tags`/`order`。
- `site/content/assets/brand/icon.*`（单扩展名精确匹配）被自动识别为站点 favicon；`seo.ogImage` 按 site → club → entry/page 继承，输出为绝对 `og:image`。site meta 默认的 `seo.ogImage` 指向 `site:brand/og.png`（1200×630 栅格 PNG）；`brand/` 下所有文件仍按结构资源处理。meta 层（site/club）的 `seo.ogImage` 与 `members[].avatar` 只校验、不计入共享内容引用方；条目、站点页与社团 about 页的 `seo.ogImage` 计入内容引用方（见 §6.1）。
- 类型契约在 TypeScript；类型展示文案在 `types.yaml`；两者由 preflight 对齐。
- 归属：site meta 与 `types.yaml` 由站点维护者维护；club meta 由社团维护者维护；entry/page 由内容作者/站点维护者维护。
- 主题 token 使用固定语义键与颜色格式校验，最终注入 CSS 变量；不允许任意 CSS。
- 导航项使用 `LinkTarget`，不写路径；解析后的 SEO/theme 进入 `PageContext`，布局直接消费。

## 5. 内容契约

### 5.1 公共字段

- `title`、`summary?`、`cover?`（`ImageRef`）、`tags?`、`order?`、`slug?`。
- 可选媒体字段：`images?`、`videos?`、`attachments?`；可选作者字段：`authors?`（`activity` 与 `workshop` 均接受，`string[]`）。
- 活动字段（仅 `timed` / 有事件 schema 的 type，当前 `activity`）：`startAt`、`endAt?`、`duration?`、`location?`、`online?`、`mapLink?`、`hosts?`、`mentors?`、`participants?`；`activity` 另有 `milestones?`。`workshop`（文创）没有这些字段。
- `club`、`type`、`id` 由路径与文件名推导，不由作者填写：loader 注入路径派生的 `club`/`type`，`id` 取文件名（保留大小写）；若作者填写 `club`/`type` 且与路径不一致报 `ENTRY_IDENTITY`，站点页填写 `club`/`type` 报 `SITE_PAGE_FORBIDDEN_FIELD`；`id` 不是 frontmatter 字段，写入会按未知字段报 `SCHEMA`。同一社团内条目 `id` 在所有 type 间唯一（`ENTRY_ID_COLLISION`）。

### 5.2 格式

- `activity` / `workshop`：MDX 文本。接受 `.mdx`（可写组件）与 `.md`（纯 Markdown，不可写组件/图片）。两者共用 `baseFields` 与 `authors?`，并都启用 GFM（表格、任务列表、删除线、autolink、脚注）；`activity` 另有事件字段，`workshop`（文创）没有事件字段。普通引用式链接/定义与 Markdown 图片仍禁止。
- `gallery`：YAML，使用 `images: ImageRef[]`（至少 1 张）。
- 取消 `sections[]`；长文只在正文。`activity` 保留 `milestones[]`（结构化时间线数据）。

### 5.3 时间

- `startAt` 必填；`endAt` 可选且必须晚于 `startAt`。
- 删除 `date`；显示日期由 `startAt` 派生。
- `duration` 仅作可选展示文案；存在 `endAt` 时校验与时间差一致。支持 `2 小时`、`1.5 小时`、`90 分钟`、`1 小时 30 分钟`、`2 小时半`、`2h`、`1h30m` 等写法。
- 默认时区 `Asia/Shanghai`；带偏移的 ISO 8601 优先，无偏移按站点时区解释；存储时归一化为时刻，显示用站点时区。
- 时间解析校验日历/时钟分量（拒绝 `2027-02-30`、`25:61` 等），支持秒的小数部分（如 `.123`）；本地时间带非零毫秒不会因时区偏移计算而错位。
- DST 按换算后的实际时刻重新取偏移；spring-forward gap 中不存在的本地时间报错（条目时间校验为 `TIME_FORMAT`），不会静默落到错误时刻；fall-back 重叠时间取较早时刻。

### 5.4 人员

- `hosts`、`mentors`、`participants` 均为自由文本（`string[]`）。
- `authors` 与 `hosts` 一样是自由文本（`string[]`），`activity`、`workshop` 都可用；详情页作者展示按 `authors`（标签“作者”）→ `hosts`（标签“主持”）→ 社团名回退（空白项忽略、空数组视为缺失；`workshop` 没有 `hosts`，回退社团名）；列表摘要只显示 `authors` 或社团名。规则实现于 `src/site/partials/entry-credits.ts`，渲染由 `EntryByline` partial 完成。
- `meta.members` 只服务社团页 `MemberList` 与共享头像校验；条目不引用成员 id，不做成员完整性校验。

### 5.5 排序与精选

- `order`：非负整数，越小越前；`order` 是人工精选顺序。
- “最新”：只对 `capabilities.latest` 的类型按 `startAt` 倒序；`upcoming`/`recentPast` 使用 `capabilities.timed`。当前只有 `activity` 参与；`workshop`（文创）与 `gallery` 不参与。
- 稳定排序：`order` 相同时，`order-then-time` 类型按 `startAt` 倒序、再按 `id` 升序；只按 `order` 排序的类型再按 `id` 升序。该顺序保证同一模型重复装配结果一致。
- 装配层给出全量、已确定性排序的列表；模板只负责展示和取前 N 条。模板不排序、不查询。
- 站点 index 数据提供 `clubs`、`upcoming`、`recentPast`、`byType`（按 type 分组的社团目录，链接各社团现有 `type-list`）；`/clubs` 站点页数据 `SiteClubsData` 提供 `title`、`summary?` 与全部社团 `clubs`（模型顺序）；club index 提供 `featured`、`latest`、`byType`；列表页提供该 type 的全部条目。`EntrySummary` 带 `club`、`clubName`、`authors?`；`ClubSummary` 带 `theme` 与 `typeCounts`；`SiteView.clubs` 提供页脚/404 社团目录，`SiteView.clubsHref` 提供 `/clubs` 的已解析链接（供不拿 `urls` 的布局使用）。

### 5.6 页面

- 站点 index/about/clubs：`site/content/pages/` 的 MDX（也可用纯 Markdown `.md`）+ site meta。frontmatter 用 §4 的站点页契约（`title`、`summary?`、`cover?`、`tags?`、`order?`、`slug?`、`theme?`、`seo?`；`description` 已移除）；`summary` 作为 SEO description 回退，`cover` 按 site scope 校验并计入内容引用方（站点页模板不渲染 `cover`），`slug` 只校验格式、不改变固定路由 `/`、`/about`、`/clubs`。站点页上下文带 `headings`；`clubs` 模板用 `SiteClubsData.title`/`summary` 作 `Hero` 的 h1/副标题，正文可选并渲染在列表之前，列出全部社团（`ClubCard`，模型顺序）；零社团时显示“社团正在陆续入驻。”空状态。
- 社团 index：meta + 预计算列表数据。
- 社团 about：meta 的简介、成员、关联链接 + 可选富文本正文 `clubs/{club}/content/pages/about.(md|mdx)`（`.md` 为纯 Markdown，`.mdx` 可写组件）；无该文件时回退原有的 meta 简介/成员/链接展示。正文使用与站点页/条目相同的组件表，资源 scope 为当前社团（裸名不允许，必须写 `club:` 或 `site:` / `https://` 外链），`<Link>` 按当前社团解析；`title`/`summary`/`theme`/`seo` 覆盖 club 默认；无富文本页时标题回退 `关于 {club.name}`，`summary` 为空/缺省时 description 回退 `club.intro`。测试夹具示例：`tests/fixtures/site/clubs/robotics/content/pages/about.mdx`（含 Badge/Image/Link）与 `.../photography/content/pages/about.md`（纯 Markdown、无组件）。
- 类型列表：type meta 的展示文案 + 预计算列表；`meta.intro` 用作 Hero 副标题（空串时回退 `meta.listIntro`），`meta.listIntro` 同时用作列表说明。
- 条目详情：条目数据 + MDX 正文 + 同一组件表 + `media`（已解析的视频与附件）+ `headings`（构建期从渲染结果提取的正文标题）。视频外链仅 https；附件只能是本地资源（裸名 / `club:` / `site:`），构建期输出为 `/_astro/...` 静态文件。活动详情右侧有目录（TOC）：`nav#toc.toc`，`aria-label="本页目录"`，链接 `#slug`，窄屏隐藏，脚本按滚动位置高亮当前项；活动/文创详情作者按 `authors` → `hosts`（“主持”）→ 社团名回退。
- 404：`not-found` 路由 + `not_found` 模板，标题默认 `页面不存在 · {站点名}`，description 使用 site 默认值（`site.seo.description` → `site.description`），固定 `noindex`、无 canonical、不入 sitemap、无社团上下文；`getCatchAllRoutes` 不包含它。
- SEO 标题默认值：站点页 `{title} · {站点名}`、社团主页 `{club.name} · {站点名}`、社团 about 无富文本页时 `关于 {club.name} · {站点名}`（有富文本页且有 `title` 时为 `{page.title} · {站点名}`）、类型列表 `{club.name}{types.yaml 的 label} · {站点名}`、条目 `{entry.title} · {站点名}`、404 `页面不存在 · {站点名}`。站点页/社团 about 页/条目可用 `seo.title` 覆盖；社团页默认标题可被 `club.seo.title`/`site.seo.title` 覆盖；类型列表把 `{club.name}{types.yaml 的 label}` 作为页面 title。
- SEO description：一般顺序为 `page.seo.description` → `page.summary` → `club.seo.description` → `club.intro` → `site.seo.description` → `site.description`。站点页与条目使用自身 `summary`（`seo.description` 优先）；club about 页的 page summary 为富文本页 `summary`；没有富文本页或 `summary` 为空/缺省时回退 `club.intro`（因此 description 为社团简介，即使 club 另配了 `seo.description`）；type-list 的 page summary 为 `{club.name}：{meta.intro || meta.listIntro}`（空串视为缺失；两者都没有时回退到 `club.seo.description`/`club.intro`/site 默认值）；404 使用 site 默认 description。构建测试在叠加演示夹具的临时副本上断言应用页 description 唯一（具体页面数量随夹具与测试演进，以 `tests/build-slice.test.ts` 断言为准）。
- 标题层级：每个输出页面恰好一个 `<h1>` 且 h1–h6 不跳级。各默认社团模板传 `pageHeading={false}` 并自行输出唯一 `<h1>`（`club_index` 与类型列表用 `Hero`；`club_activity` 由 `EventDetail` 头部输出；`club_workshop` 由 `WorkDetail` 头部输出；`club_gallery` 与 `club_about` 在模板头部/侧栏输出，`club_about` 用 `profile__name`）；`ClubLayout` 的 `pageHeading` 默认为 true，保留为社团覆盖的兼容兜底（模板未提供 `<h1>` 时输出社团名 `<h1>`）；类型列表在列表前增加 `<h2>全部{pluralLabel}</h2>`。标题层级与 TOC 的完整模板约定见 `docs/TEMPLATE_GUIDE.md`。

## 6. 引用模型

### 6.1 资源

- `ImageRef = { src, alt, caption?, width?, height? }`；`src` 是逻辑名或 `https://` 外链。
- `VideoRef`、`FileRef` 结构在 `schemas/assets.ts`；视频使用 https 外链（`src`），`poster` 是 `ImageRef`；附件使用本地资源逻辑名，preflight 检查存在性，非图片附件构建期经 `?url&no-inline` 输出为 `/_astro/...` 静态文件（不会内联成 `data:` URL），图片附件回退到图片 metadata 的 `src`，页面用 `<a href download>` 提供下载。`mapLink` 只接受 http(s)。
- 作用域：
  - 裸名：只查当前条目的私有层 `assets/entries/{id}/`。
  - `club:`：社团共享层 `assets/shared/`。
  - `site:`：全站共享层 `site/content/assets/`。
  - 无跨层回退。
- 图库图片并入条目私有层；`ImageRef.src` 是逻辑名时必须在对应层存在。
- 外链图片：
  - 仅 `https://`；`http://` 报错；可选 host allowlist（site meta）。
  - `alt` 必填；`width`/`height` 可选。
  - 不做存在性、格式、大小、归属校验；不参与共享引用计数。
  - 本地非 SVG 图片走 Astro 图片优化；本地 SVG 以原图 URL 直出 `<img>`；外链走普通 `<img>`，不走本地 image service。
- 固定结构资源：`logo.*`、`banner.*`、`default-cover.*` 只匹配精确基名 + 单扩展名（大小写不敏感；`logo.old.png` 是普通共享资源）；`members/{id}.*` 的 `members/` 前缀大小写敏感，扩展名取最后一个点之后的部分，`id` 精确匹配（`members/foo.bar.png` 不会绑定成员 `foo`，成员 `a.b` 对应 `members/a.b.png`）；站点 `brand/*` 前缀大小写不敏感（`brand/` 下所有文件都按结构资源检查），`brand/icon.*`（单扩展名精确匹配）作为 favicon、`brand/og.png` 作为默认 `seo.ogImage` 的 1200×630 栅格 PNG。`cover` 是显式 `ImageRef`，旧 `cover.*` 固定名约定删除；默认封面保留固定名，`alt` 来自 `club-meta.defaultCoverAlt`。`members/{id}.*` 在 `meta.members[].avatar` 缺省时自动绑定，显式 `avatar` 覆盖它；结构资源也检查图片格式、大小上限和同名歧义：固定名（`logo.*`/`banner.*`/`default-cover.*`）与站点 `brand/` 按大小写不敏感的 stem 分组，`members/` 因成员 id 大小写敏感而按大小写敏感的 stem 分组；例如 `logo.png` 与 `Logo.png` 冲突，`members/Foo.png` 与 `members/foo.png` 不冲突，但 `members/Foo.png` 与 `members/Foo.PNG` 冲突，均报 `STRUCTURAL_AMBIGUOUS`。
- 正文只允许 `<Image>` / `<Gallery>`，禁止裸 Markdown 图片。
- 引用计数：内容共享资源建议至少两个内容引用方（已发布条目、站点页或社团 about 页；`_examples` 不计入）；0/1 个引用方产生 `SHARED_UNUSED`/`SHARED_SINGLE_REF` 警告，不阻断构建。结构资源豁免；外链不计数。site/club meta 中的 `seo.ogImage`、`members[].avatar` 只校验、不计入内容引用方（共享非结构图片若只被 meta 引用，按 0 个引用方报 `SHARED_UNUSED`）；条目、站点页与社团 about 页的 `seo.ogImage` 计入内容引用方（社团 about 页的 `cover` 与正文 `<Image>` 同样计入）。孤儿检查扫描参与校验的条目私有目录（含 `_examples`）；`_drafts`、`_archive` 整体不进入构建。
- 逻辑名中的 `.` 按字面字符处理（`photo..png` 是合法文件名，不按路径穿越处理）；`../x` 因找不到报 `ASSET_NOT_FOUND`；反斜杠与绝对路径仍是非法逻辑名。
- 格式、大小上限集中在 `schemas/assets.ts`；`Image` 组件支持传 `width`/`height`（外链图作为 `<img>` 属性，本地图使用 Vite metadata）。图片扩展名必须全小写或全大写：被引用的内容图混合大小写报 `ASSET_IMAGE_EXTENSION_CASE`，结构资源混合大小写报 `STRUCTURAL_IMAGE_FORMAT`；未被引用且非结构的文件不会仅因扩展名大小写报格式错误（共享层仍可能得到 `SHARED_UNUSED`/`SHARED_SINGLE_REF` 警告）。图片索引同时匹配全小写/全大写扩展名。

### 6.2 链接

- `LinkTarget` 是字面量对象：

```ts
type LinkTarget =
  | { to: 'site-index' }
  | { to: 'site-about' }
  | { to: 'club-index'; club?: string }
  | { to: 'club-about'; club?: string }
  | { to: 'type-list'; type: EntryType; club?: string }
  | { to: 'entry'; type: EntryType; id: string; club?: string }
  | { to: 'external'; href: string };
```

- 社团/条目上下文省略 `club` 表示当前社团；站点级上下文必须给出。
- 站点/社团 `nav` 解析时，指向已存在社团但该 `(club, type)` 没有已发布条目的 `type-list` 项自动省略（不报错、不渲染；`_examples` 不计入已发布条目）；不存在的 club/entry、站点级缺 club 等其它无效目标仍报 `LINK_TARGET`。正文与组件中的显式 `type-list` 链接继续走严格 `resolveLinkTarget`，目标列表为空时报错。
- `Card`、`CTA`、`Hero` 的动作/跳转使用 `to: LinkTarget`；新增 `<Link>` 组件用于正文内链。
- 内容作者不写路径；Markdown 链接只允许外链，站内链接必须走 `<Link>` 或组件 `to`。
- 路由变更由 `PathPolicy` 重新生成；不用手工改内容。

## 7. 页面模型与装配

### 7.1 核心接口

```ts
type PageServices = {
  site: SiteView; // 含 base 感知的 homeHref/clubsHref、可选 icon、已解析并省略空类型的 nav、clubs 社团目录
  theme: ResolvedTheme; // site → club → entry/page
  seo: ResolvedSeo; // site → club → entry/page
  components: BoundComponents; // 全站实现 + 当前社团覆盖；资源/链接已绑定
  assets: AssetResolverPort; // resolveImage / resolveFile
  urls: LinkResolverPort; // resolve / resolveNav
  now: Date;
};

type PageContext =
  | (PageServices & {
      kind: 'site';
      page: 'index';
      data: SiteIndexData;
      content?: MdxContent;
      headings: ContentHeading[];
    })
  | (PageServices & {
      kind: 'site';
      page: 'about';
      content: MdxContent;
      headings: ContentHeading[];
    })
  | (PageServices & {
      kind: 'site';
      page: 'clubs';
      data: SiteClubsData;
      content?: MdxContent;
      headings: ContentHeading[];
    })
  | (PageServices & { kind: 'not-found' })
  | (PageServices & { kind: 'club'; club: ClubView; page: 'index'; data: ClubIndexData })
  | (PageServices & {
      kind: 'club';
      club: ClubView;
      page: 'about';
      data: ClubAboutData;
      content?: MdxContent;
      headings: ContentHeading[];
    })
  | (PageServices & { kind: 'type-list'; club: ClubView; type: EntryType; data: TypeListData })
  | (PageServices & {
      kind: 'entry';
      club: ClubView;
      entry: Entry;
      content?: MdxContent;
      headings: ContentHeading[];
      media: EntryMedia;
    });
```

`ContentHeading` 是 `{ depth: number; slug: string; text: string }`，由装配层从 MDX 渲染结果（`renderContent` 返回的 `headings`）提取；带正文的页面上下文（站点页、社团 about、条目）一定有 `headings` 数组（无正文时为空数组），供活动详情右侧 TOC 等使用。`EntryMedia` 是装配层解析后的 `{ videos: ResolvedVideo[]; attachments: ResolvedFile[] }`；`site.about` 的 `content` 必填，由 preflight 保证站点页存在；`site.clubs` 站点页文件必填，但正文可选（frontmatter-only 也可）；club about 的 `content` 可选（无富文本页时为 `undefined`，模板仍渲染 meta 简介/成员/链接）。`not-found` 没有 `club` 与正文。`urls` 是 `LinkResolverPort`，公开 `resolve` 与 `resolveNav`（`LinkResolverPort` 要求实现两者）；导航省略空类型使用 `resolveNav`。

`SiteIndexData` 为 `{ clubs: ClubSummary[]; upcoming: EntrySummary[]; recentPast: EntrySummary[]; byType: SiteTypeGroup[] }`；`SiteClubsData` 为 `{ title: string; summary?: string; clubs: ClubSummary[] }`；`SiteTypeGroup` 是 `{ type: EntryType; meta: TypeMeta; clubs: SiteTypeClub[] }`，`SiteTypeClub` 是 `{ label: string; href: string; logo?: ResolvedImage }`，`href` 指向该社团现有的 `type-list`，只包含有已发布条目的社团。`EntrySummary` 新增 `club: string`、`clubName: string`、`authors?: string[]`；`ClubSummary` 新增 `theme: ResolvedTheme` 与 `typeCounts: { type: EntryType; label: string; count: number }[]`（各内容类型的已发布条目数，按 type registry 顺序）；`SiteView` 新增 `clubs: ClubLink[]`（`{ label, href }[]`，按模型顺序，供页脚/404 社团目录）与 `clubsHref: string`（`/clubs` 的已解析链接）。

每个模板的 Props 是上面的收窄：

```ts
type EntryProps<T extends EntryType> = Omit<Extract<PageContext, { kind: 'entry' }>, 'entry'> & {
  entry: EntryOf<T>;
};

type TypeListProps<T extends EntryType> = Omit<
  Extract<PageContext, { kind: 'type-list' }>,
  'type'
> & { type: T };
```

站点页/404/社团页/列表页/条目详情的 Props 分别是 `SiteIndexProps`、`SiteAboutProps`、`SiteClubsProps`、`NotFoundProps`、`ClubIndexProps`、`ClubAboutProps`、各 type 的 `TypeListProps<T>` 与 `EntryProps<T>`；`TemplateContracts` 的固定键为 `index`/`about`/`clubs`/`not_found`/`club_index`/`club_about`，type 详情/列表键由 type registry 派生。模板只拿到一个对象；`entry` 按 type 自动收窄；`content` 是装配层预渲染的 MDX；`components` 是已绑定资源/链接的同一张表。模板不查询集合、不读路由参数、不拼物理路径、不调用 `render`。

### 7.2 模块职责

- `loadSite(root)`：唯一适配器；读取 content layer / 文件系统，按 `SITE_PAGE_PATH`/`CLUB_PAGE_PATH`/条目路径标记内容 kind 后构建模型。`root` 默认来自 `astro:config/server`，与 loader 使用同一项目根；build 中按 root 缓存模型，dev 中每次重算。
- `resolveSiteUrl(env)`：解析 `SITE_URL`（未设置/空/空白回退 `https://example.com`；裸主机补 `https://`；只接受 http/https），供 `astro.config.ts` 的 `site` 使用。
- `ensureContentModulesFresh(root)`：在 Astro 配置阶段（registry 生成前）检查 `.astro/content-modules.mjs` / `.astro/dev-content-modules.mjs`。Astro 7.5 的 content-modules 映射只包含 `.mdx`，`.md` 不进入映射也不触发清理；期望集合只取 `clubs/*/content/entries/**`、`clubs/*/content/pages/*.mdx` 与 `site/content/pages/*.mdx`（跳过 `_` 开头路径，pages 只扫直接子文件）。缓存缺少任一当前 `.mdx`，或仍引用已被删除/改名的 `.mdx`（如 `about.mdx` → `about.md` 后残留旧键），就删除整份缓存让 Astro 重新生成，避免 `UnknownContentCollectionError` 或 Vite 解析失败。
- `buildSiteModel(raw)`：纯归一化；路径→club/type、meta、entries、site pages、club pages、assets、types、routes，构造 `SiteModel`（含 `clubPages: ClubPageRecord[]`）。
- `validateSite(model)`：跨文件校验（资源/链接、模板/组件存在性与覆盖、站点页、社团 about 页、时间/媒体、归属/计数），返回 `Diagnostic[]`；不依赖 Astro 渲染。club about 页的资源按 club shared scope 校验、链接按当前社团解析；`cover`、正文 `<Image>` 与 `seo.ogImage` 均计入内容引用方（`_examples` 不计）；`analyzeSite(input)` 组合归一化与 `validateSite(model)`；`types.yaml` 的形状/类型对齐在归一化阶段检查，模板 Props 兼容性由生成 registry 的类型断言检查。
- `assemblePage(model, route, deps)`：深层装配；回退、合并、资源/链接绑定、MDX 渲染（同时收集 `headings`）、排序、页面数据。`deps` 注入 `renderContent`、`now`、`base` 与 registry；`astro-runtime.ts` 的 `renderContent` 返回 `{ Content, headings }`（把 Astro 渲染结果的 `headings` 收窄为 `ContentHeading[]`，缺失时为空数组）。
- `bindComponents({ components, assets, urls })`：内容 props（`ImageRef` / `LinkTarget`）→ resolved props；模板和 MDX 共用。
- `PathPolicy`、`AssetResolver`、`LinkResolver`：纯规则模块；`createLinkResolver` 实现 `LinkResolverPort` 的 `resolve` 与 `resolveNav`。
- `validateMdx(source, ctx)`：受限 AST 校验。
- `src/pages/404.astro`：使用 `not-found` 路由（`getTemplate` 从 siteTemplates 解析 `not_found`）；`sitemap.xml.ts` 复用 `model.routes` 并过滤 `not-found`；`getCatchAllRoutes` 排除 site 与 not-found。
- 生成的 `registry.ts`：导入所有模板/组件实现并断言契约；不手改。
- `content-loader.ts`：先读取内容文件原始 frontmatter/正文并注入路径派生的 `club`/`type`（条目）、`kind`/`page`（站点页）或 `kind`/`page`/`club`（社团 about 页）；再基于原始 frontmatter 跑 `SiteModel`/preflight，全部通过后才调用 `parseData` 用集合联合 schema 校验并渲染，最后写入 store。因此缺失必填字段、未知字段、`ENTRY_FORBIDDEN_FIELD`、`SITE_PAGE_*`、`CLUB_PAGE_*` 等会以带 `file`/`field` 的诊断在 `parseData` 之前报出，而不是 Astro 的通用 `InvalidContentEntryDataError`。使用 Astro 注册的 entry type 解析 frontmatter/YAML，不引入第二个解析器。`clubs/*/content/_examples/entries/`、`clubs/*/content/_examples/pages/` 与 `site/content/_examples/pages/` 的内容走同一解析与校验，但不进入 store 与路由；`canonicalContentPath` 把 `_examples/pages` 映射回 canonical `pages` 路径后再分析；同一路径下同名不同扩展名在 prepare 阶段报重复内容 id（store 内容与 `_examples` 都检查）。`clubs/*/content/pages/` 下的非 `about` 文件（如 `other.mdx`，含 `_examples/pages/other.mdx`）由 loader 作为候选放行，不抛 loader 通用错误，交给 `SiteModel` 报 `CONTENT_UNKNOWN`。

`template-resolver`、`component-resolver`、`club-registry` 作为独立公共模块会太浅，并回 `SiteModel` 与 generated registry。不增加额外存储接口：`loadSite` 是唯一适配器；测试穿过 `buildSiteModel` / `validateSite` / `assemblePage`。

### 7.3 组件与 MDX

- 可注入组件全部有全站契约；社团专属组件只允许在社团模板内直接 import，不进组件表、不进 MDX。
- 组件契约写在 `schemas/component-props.ts`；纯实现接收 resolved props；绑定层负责把内容契约转成 resolved props。
- 全站组件清单（v2）：`Hero`、`Card`、`ClubCard`、`Gallery`、`CodeBlock`、`Timeline`、`Badge`、`MemberList`、`CTA`、`Table`、`Tabs`，外加 `Image`、`Link`。当前 13 个全部实现；`Hero` 后续增加可选背景图 props（见决策 63），`ClubCard` 见决策 65，其余 Props 契约未变；组件基础样式集中在 `src/site/styles/components.css`（`BaseLayout` 引入），组件自身保留语义 class 与必要脚本。`Gallery` 用原生 `<dialog>` 实现灯箱（无 JS 时图片仍是可点链接）；`Tabs` 用脚本渐进增强为可访问的 `tablist`/`tabpanel`（无 JS 时降级为 `<details>`、内容按顺序可读）；脚本使用 Astro `<script>`，不引入框架。
- MDX 允许：标准 Markdown/GFM（表格、任务列表、删除线、autolink、脚注）、外部 Markdown 链接、白名单组件标签、字面量 props（字符串/数字/布尔/数组/对象）。`remark-gfm` 在 MDX 与纯 Markdown 校验中都启用。
- MDX 禁止：`import`/`export`、JSX 表达式、裸 HTML、Markdown 图片、动态属性、函数调用、组件表之外的标签；普通引用式链接/定义（`[文字][id]` + `[id]: url`）仍禁止（脚注 `[^id]` 是 GFM 语法，不属于引用式链接）。
- 正文标题规则：正文不允许 h1（`MDX_H1`）；正文标题从 `##` 开始且不得跳级（`MDX_HEADING_SKIP`），页面唯一的 `h1` 由模板提供。`<Hero>` 仍允许注入，但正文中必须显式 `headingLevel={2}`（`MDX_HERO_HEADING`；省略或 `headingLevel={1}` 均拒绝）。`Hero` 内容契约新增可选 `headingLevel: 1 | 2`（默认 1）：模板中的 Hero 仍渲染 `<h1>`，`headingLevel={2}` 渲染 `<h2>`。渲染结果中的标题列表由装配层作为 `headings` 进入页面上下文；活动详情页用它生成右侧 TOC（`nav#toc.toc`，`aria-label="本页目录"`，链接 `#slug`，窄屏隐藏，脚本高亮当前项）。
- 组件 props 按全站内容契约检查；`Image` 的 `src`/`alt` 归一化为 `ImageRef`，`Gallery.images` 是 `ImageRef[]`，`Link.to` 是 `LinkTarget`。
- 全站模板集是闭合的：`src/site/templates/` 中出现契约之外的模板时，preflight 报 `TEMPLATE_UNKNOWN`，registry 生成阶段也会拒绝生成；`not_found` 是必填模板，与 `index`/`about`/`clubs` 一样不可被社团覆盖；社团模板只能覆盖契约内模板。
- 生成的 registry 在 Astro 配置钩子/CLI/`astro check` 中检查：缺失必填模板、额外/未知模板、模板 Props 不匹配、组件覆盖违反契约、未知社团模板、社团覆盖站点页模板。新增模板/组件实现文件会由 registry 自动纳入，但必须先在契约/type registry 中登记，不能只放文件。
- `club_about` 模板接收 `ClubAboutProps`，`content` 为可选 MDX：存在 `clubs/{club}/content/pages/about.(md|mdx)` 时渲染富文本正文（同一组件表、资源/链接按当前社团绑定），同时保留 `<h2>关于 {club.name}</h2>`、简介、成员与关联链接；无文件时只渲染原有结构。
- 布局、模板与覆盖样式：`BaseLayout` 使用 primary 主题色（并派生 `--color-on-primary`/`--color-on-accent` 与 `theme-color`），提供 `hero`/`subheader` 具名 slot，渲染 `SiteHeader`/`SiteFooter` partial；首页使用 `ClubWall`/`TypeDirectory` partial 并在没有社团或条目时给出空状态，`ClubWall` 标题旁提供“全部社团”入口；`/clubs` 使用 `Hero` + 可选 MDX 导语 + 最大宽度 58rem 的 `ClubCard` 单列列表（左对齐；每张卡显示 logo 原图、名称、简介、各内容类型已发布数量与“进入社团”按钮），空状态与首页同语气；站点导航、404 与页脚社团目录也指向 `/clubs`；`ClubLayout` 内置 `ClubSubnav` 到 `subheader`、转发 `hero` slot，并接受可选 `clubHref`；社团页使用 `ClubLayout` + `ClubSubnav`、`EventDetail`（活动详情，含 TOC 与作者回退）、`WorkDetail`（文创作品详情）与图库详情，`EntryByline`/`entry-credits.ts` 统一作者展示；`ClubLayout` 的 `pageHeading` 保留以兼容社团覆盖（默认社团模板都传 `pageHeading={false}` 并自带唯一 `<h1>`）；类型列表输出 `<h2>全部{pluralLabel}</h2>`。社团覆盖的视觉样式写在覆盖实现自身的 scoped `<style>`（测试夹具 `tests/fixtures/site/clubs/robotics/components/Badge.astro`、`.../templates/club_activity.astro`），不再放进 `BaseLayout`；按 Astro 的打包行为样式可能进入共享 CSS，但只有带对应 class 的元素会命中。`Image` 对本地 SVG 以原图 URL 直出 `<img>`（保留可选 `width`/`height`），非 SVG 走 Astro 图片优化；`Timeline` 在 `HH:mm` 时间值上输出 `datetime`。

## 8. 角色

| 角色                      | 可操作                                                                                                                                                                     | 不可操作                                                 |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| 宣传成员（内容创作者）    | `content/entries/**`、`content/_drafts/**`、`content/assets/entries/**`；可自提交（需仓库 write 权限，靠 `main` 保护禁止直推）                                             | meta、共享资源、模板、组件、契约                         |
| 社团维护者（新增）        | `clubs/{club}/meta.yaml`、`clubs/{club}/content/assets/shared/**`                                                                                                          | 条目内容、模板、组件、契约                               |
| 模板/组件维护者           | `site/templates/**`、`site/components/**`、`clubs/*/templates/**`、`clubs/*/components/**`、`schemas/**`                                                                   | 绕过契约；内容数据                                       |
| 站点维护者                | `astro.config.*`、`lib/**`、`site/content/meta.yaml`、`site/content/types.yaml`、`site/content/pages/**`、`site/content/assets/**`                                         | —                                                        |
| 内容审查者（新增）        | 审内容 PR 的事实与文风，给出通过/需修改结论；可选 GitHub 协作者 write 权限；无 GitHub 账号时通过维护者提供的文件/截图审查（邮箱 OTP 白名单待配置），由维护者在 PR 记录结论 | 合并 PR、技术合规判断、直接改模板/组件/契约/代码         |
| AI 助手（内容创作者场景） | 写 `content/entries/**`、`content/_drafts/**`、条目私有资源；可开 PR，不得直推 `main`                                                                                      | 契约、共享资源、模板、组件、站点页/社团 about、社团 meta |
| AI 助手（维护者明确委托） | 可按维护者权限改契约/模板/组件/文档并开 PR，不得直推 `main`                                                                                                                | 绕过 PR/审查；未经委托的内容改动                         |

用户文档（`docs/README.md`、`docs/users/*`）把站点维护者、模板/组件维护者与社团维护者统称为仓库维护者；内容创作者对应宣传成员；内容审查者为新增角色。内容创作者可自提交或交给维护者/AI 代提交；内容改动走 `club/<slug>`，维护改动走从 `main` 切出的 `maint/<topic>`（见 §12 决策 49）。当前单协作者下 `main` 分支保护暂不要求必需批准；恢复 1 个必需批准后，只认有 write 权限者，内容审查者没有 write 权限或没有 GitHub 账号时，由维护者记录其结论并正式批准（见 §12 决策 62）。

## 9. 校验与测试

preflight 聚合四类，分工如下：

1. 集合契约：loader 先基于原始 frontmatter 运行 `SiteModel`/preflight（`entrySchema` / `sitePageSchema` / `clubPageSchema`、MDX AST、时间/时长、媒体字段），再调用 `parseData`（集合联合 schema）校验并渲染后写入 store。缺失必填字段、未知字段、`ENTRY_FORBIDDEN_FIELD`、`SITE_PAGE_*`、`CLUB_PAGE_*` 等由 preflight 先报出并带 `file`/`field`，不会落到 Astro 的通用 `InvalidContentEntryDataError`；同一对象的多个未知字段会按 key 拆成多条 `SCHEMA` 诊断（`field` 分别为实际字段，如 `description`、`extra`、`theme.unknown`，不拼成 `description.extra`）；`types.yaml` 的形状与 type key 对齐在 `analyzeSite` 中完成。
2. 资源引用：`validateSite(model)` 检查存在性、alt、格式、大小、归属、共享计数、孤儿，以及结构资源。
3. 契约一致性：`validateSite(model)` 检查 type registry、模板/组件文件存在性与额外模板（`TEMPLATE_MISSING` / `TEMPLATE_UNKNOWN` / `TEMPLATE_NOT_OVERRIDABLE`）、社团覆盖规则；模板/组件的 **Props 兼容性**由生成的 registry 类型断言在 `astro check` 中检查。
4. 归属一致性：`validateSite(model)` 检查跨社团引用、共享层引用方、私有目录归属。

`Diagnostic` 带 `file`、`field`、`ref`、`line`、`suggestion`；错误阻断构建，警告不阻断。示例：

```
src/clubs/<club>/content/entries/activities/open-day.mdx:7
  cover: 资源 "club:images/poster.png" 不存在（查找层级：club shared）
  hosts: 期望 string[]，实际为 number
src/clubs/<club>/content/entries/activities/open-day.mdx:12
  MDX: <Hero headingLevel={2}> 的 prop "actions[0].to" 不是合法的 LinkTarget 字面量
```

MDX 诊断带行号；frontmatter 层面的资源/时间等诊断带 `file`/`field`（资源类另外带 `ref`），但当前没有行号。

- preflight 在内容 loader 内调用 `analyzeSite`（归一化 + `validateSite`）；页面装配通过 `loadSite` → `buildSiteModel` 使用同一套 `SiteModel` 构建逻辑。内容文件沿用 Astro 注册的 entry type 解析，**不引入第二套内容解析器**。`site/content/meta.yaml`、`types.yaml`、社团 `meta.yaml` 由 `site-files.ts` 用 `yaml` 包读取。
- `pnpm validate`：`scripts/validate.ts` 调用 Astro `sync`，运行 loader 内的同一 preflight；`pnpm check:examples` 是同一命令的别名（`scripts/validate.ts` → `astro sync`，复用同一 preflight；示例始终参与校验）；`pnpm check`：registry 生成 → validate → `astro check`；`pnpm build`：先 `pnpm check`（registry → preflight → `astro check`）再构建。Astro 配置钩子会在 `astro dev`/`sync`/`check`/`build` 前自动生成 registry。
- `clubs/*/content/_examples/entries/`、`clubs/*/content/_examples/pages/` 与 `site/content/_examples/pages/` 复用同一 validator，但不进入 store/路由/引用计数；`_drafts`/`_archive` 不参与构建校验。
- 提交前检查：`.githooks/pre-commit` 先运行 `scripts/check-staged-media.ts`（读取 `.gitallowed` 的扩展名与精确路径例外，拒绝原始图片/视频并打印转码命令），随后 `scripts/check-staged-size.ts` 按暂存 blob 拒绝达到或超过 25 MiB 的文件（`.gitallowed` 不豁免），再由 `lint-staged` 对暂存文本文件执行 Prettier 并重新暂存；`pnpm install` 的 `prepare` 或 `pnpm run hooks:install` 把 `core.hooksPath` 指向 `.githooks`。钩子不替代 `pnpm check`/`pnpm test`。
- 测试：`SiteModel` / `validateSite` / `assemblePage` / `PathPolicy` / `AssetResolver` / MDX validator / `bindComponents` / `time` / `meta` / `link-resolver` / `site-url` / `content-modules-guard` / registry 生成器 等单元测试；`tests/loader-diagnostics.test.ts` 用真实 `astro sync` 校验诊断（含 `_examples` 同名异扩展名重复、社团 about 页的 `CLUB_PAGE_IDENTITY` 与缺失 `title`、非 about 社团 pages 的 `CONTENT_UNKNOWN`、社团 about 禁写 `type`），`tests/loader-duplicates.test.ts` 覆盖重复 id。`tests/build-slice.test.ts` 复制 `src/` 后叠加 `tests/fixtures/site/clubs` 演示夹具，断言两个夹具社团/3 个 type 的页面、`/clubs` 列表（`ClubCard`、logo 与首字回退、类型/数量数据 chips、进入社团按钮）、独立 `404.html`、组件/模板覆盖（通过可见类名而非测试钩子）、GFM 表格/脚注渲染（含 `data-footnotes`/`data-footnote-backref`）、单 `<h1>` 与标题层级、应用页 description 唯一、og PNG、404 的 `noindex`/无 canonical/不入 sitemap、产物无测试用 `data-*` 钩子、附件静态 URL（含图片附件 metadata URL 下载）、全部 `_astro` 文件被 HTML 或 CSS 引用、sitemap 的 `<loc>` 与页面 URL 集合交叉核对、示例/草稿/归档/下划线资源隔离、共享计数无警告、夹具存在性、社团 about 富文本、`workshop` 文创详情、`authors` 与 `hosts`（“主持”）回退等；`tests/build-base.test.ts` 覆盖 base 路径、缺失 registry 自动重建、base-aware 404，以及**无社团空站点**生成 `/`、`/about`、`/clubs` 与 `404.html`，并断言 `/clubs` 的空状态。其余测试文件覆盖 MDX 标题层级与 Hero、保留字与 slug（含 `clubs`）、排序与 `latest`、页面上下文 `headings`、`EntrySummary`/`SiteView`/`SiteIndexData`/`SiteClubsData` 新字段、`ClubCard` 的 MDX/绑定校验、导航与共享计数、模板/组件缺失、noindex 继承、`SITE_URL`、club pages、`.mdx` content-modules 清理、`.gitallowed` 与 25 MiB 策略、skills/`AGENTS.md` 等。`tests/contracts.typecheck.ts` 的类型级契约负例由 `pnpm check`/`astro check` 验证。用例与文件数量随测试演进，以 `pnpm test` 输出为准，不在设计文档里写死。
- 第一个实现里程碑是垂直切片：2 个社团、2 个 type、1 个 MDX 组件、1 个社团模板覆盖、1 个社团组件覆盖、1 个共享资源、1 个错误样例；先做三个 spike：动态模板 + Props 断言、MDX 注入 + AST、preflight 挂载点。当前实现已扩展到 3 个 type 与 13 个组件；演示社团已迁出站点内容树，仅作为测试夹具（见 §13）。
- 技术基线锁定 `astro@7.5.8` + `@astrojs/mdx@8.2.1` + `remark-gfm@4.0.1`；版本升级按契约变更处理。

## 10. 非目标与边界

- 运行时后端、数据库、在线 CMS、可视化编辑器；内容仍以仓库为唯一来源。
- 按社团定义私有 type/契约；type 与契约始终全局。
- 正文任意组件/脚本；组件引用限于生成 registry；props 限于字面量。
- 把模板抽象成 DSL；模板仍是原始 Astro。
- 内容资源进入 `public/`；`public/` 只放与内容无关的静态文件。
- GitHub 分支保护/rulesets、Cloudflare Pages 项目、构建环境与预览访问保护在外部手工配置；仓库只提供 CI 工作流与文档，不自动创建或修改这些设置。
- 部署目标限定 Cloudflare Pages（GitHub App 集成）；GitHub Pages 与其他部署平台不在目标内。
- 不自动合并 PR；AI 不直推 `main`；workflow 不自动修改 Cloudflare Access 白名单。
- 同仓库 write 协作者被视为受信任：Cloudflare Pages 预览构建会运行分支上的构建代码；仓库不保存部署 secrets；只应把 write 权限授予可信创作者，维护者需审查工作流/构建脚本改动；fork/外部 PR 是否生成预览以 Pages 项目设置为准。
- 仓库按公开仓库使用：PR 与 PR 评论（含 Cloudflare Pages GitHub App 的预览评论）对公众可见；预览访问保护由维护者配置，当前待配置；邮箱、Access 白名单、token 等敏感信息不写入 PR/评论或仓库文件。

## 11. 扩展清单

| 动作                  | 触碰                                                                                                      | 不触碰                                                                   |
| --------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| 新增社团              | `clubs/` 加目录 + `meta.yaml`                                                                             | 路由、契约、解析器、全局 `types.yaml`（type 是全局的，不需要按社团登记） |
| 新增社团 about 富文本 | `clubs/{club}/content/pages/about.(md\|mdx)`（可选） + 可选 `_examples/pages/about.(md\|mdx)`             | 路由、契约、`club_about` 模板（已接收可选 `content`）                    |
| 新增 type             | `schemas/entries.ts` 分支 + `content-types.ts` registry 项（含能力） + `types.yaml` 展示项 + 两个全站模板 | 路由、loader、resolver、`TemplateContracts`（自动派生）                  |
| 新增条目              | `content/entries/{type}/` + `assets/entries/{id}/`                                                        | 代码                                                                     |
| 新增资源              | 按作用域放 `entries/{id}`、`shared` 或 `site/content/assets`                                              | 代码、契约、模板                                                         |
| 新增全站组件          | `site/components/` + `schemas/component-props.ts`                                                         | 路由、解析器、registry（自动生成）                                       |
| 新增固定站点页        | 站点页/路由/模板契约 + `site/templates/` + `site/content/pages/` + 链接目标与导航 + 文档                  | 不能只放模板文件；`clubs` 已占用 `/clubs` 路由                           |
| 社团覆盖组件          | `clubs/{club}/components/` 同名实现                                                                       | 内容、路由、契约                                                         |
| 社团专属组件          | `clubs/{club}/components/` 新文件，模板内直接 import                                                      | MDX、其他社团、全站契约                                                  |
| 社团覆盖模板          | `clubs/{club}/templates/` 同名模板（不能是 `index`/`about`/`clubs` 站点页模板）                           | 内容、路由                                                               |
| 改 meta/type 展示     | `meta.yaml` / `types.yaml`                                                                                | 契约、模板（除非新增字段）                                               |

新增条目的 `{id}` 必须在该社团内跨 type 唯一（`ENTRY_ID_COLLISION`）。社团 about 富文本页可选且有固定路径 `clubs/{club}/content/pages/about.(md|mdx)`；不存在时社团 about 回退 meta 简介/成员/链接。站点模板目录是闭合的：新增/删除站点模板属于契约变更，需要同时更新 `TemplateContracts`、preflight 与 registry 生成器的必填/已知模板集合，不能只放文件；`/clubs` 固定站点页、链接目标 `site-clubs` 和 `SiteClubsData` 也按这一流程加入。

演示社团只存在于 `tests/fixtures/site/clubs/`；新增真实社团会写入 `src/clubs/`，而构建测试会复制 `src/` 后再叠加夹具，因此真实社团也会进入测试构建，需要同步更新受影响的页面/sitemap/description 断言。

## 12. 决策记录

1. 目录/loader 是事实来源；`club`、`type` 与默认 URL 段由路径推导，`meta.yaml` 不写 slug。
2. 模板只接收 `PageContext`；站点页/社团页/列表页/条目页按 `kind` 分支。
3. 可注入组件以全站契约为约束；社团专属组件只做模板内直接 import。
4. MDX 使用受限子集，构建期做 AST 校验。
5. 裸名只查条目私有层；共享资源必须显式 `club:`/`site:`；无回退。
6. 校验集中在 `SiteModel` + 一次 preflight；Zod 只做形状。
7. 每个 type 有列表页；type、目录、URL、模板名由显式 registry 对齐。
8. 类型契约保持 TypeScript；类型展示文案放 `types.yaml`。
9. 新增社团维护者角色；site meta/types.yaml 归站点维护者。
10. 资源统一 `ImageRef`；正文只用 `<Image>`/`<Gallery>`；新增 `Image`。
11. 站内链接统一 `LinkTarget`；新增 `<Link>`；`Card`/`CTA`/`Hero` 使用 `to`。
12. 时间以 `startAt`/`endAt` 为准，默认 `Asia/Shanghai`；删除 `date`。
13. 人员字段自由文本；成员只服务社团页与头像。
14. `order` 作为人工精选顺序；装配层预排序；gallery 不参与“最新”。
15. 外链图片允许 https、可选 allowlist；不进入归属/计数；alt 必填。
16. Meta 分 site / type / club / entry-page 四层；theme/SEO 可继承；nav/members 不继承。
17. 生成的 typed registry 负责模板/组件/覆盖的契约检查。

2027-01-01 同步修订的补充决策（与上文同批确认）：

18. 同一社团内条目 `id` 跨 type 唯一（`ENTRY_ID_COLLISION`）；`slug` 仍在 `(club, type)` 内查重。
19. 站点页 frontmatter 用 `title`/`summary?`/`cover?`/`tags?`/`order?`/`slug?`/`theme?`/`seo?`；`description` 移除，`summary` 作为 SEO description 回退；路由固定，`slug` 只校验格式。
20. MDX/Markdown 启用 GFM（表格、任务列表、删除线、autolink、脚注）；普通引用式链接/定义与 Markdown 图片仍禁止。
21. site/club meta 的图片引用不计入共享内容引用方；共享非结构图片只被 meta 引用时按 0 个引用方报 `SHARED_UNUSED`。
22. 导航中指向空 `(club, type)` 的 `type-list` 项自动省略；内容/组件中的显式链接保持严格。
23. 生产模板/组件不含测试钩子与硬编码社团名（测试夹具的覆盖用视觉类 `badge-robotics`/`activity-template--robotics`，样式写在覆盖实现自身的 scoped `<style>`）；社团覆盖通过真实视觉 class/样式体现，测试用临时副本探针。
24. `slug` 允许 Unicode 字母/数字与 `-`、`_`、`.`，首字符不能是 `.`/`_`，不静默 trim；club slug 保留 `about`/`404`/`index.html`/`404.html`/`sitemap.xml`/`robots.txt`（`index` 允许），type URL 段保留 `about`/`index`/`404`/`index.html`/`404.html`/`sitemap.xml`/`robots.txt`，type key 只保留 `index`；条目 id/slug 不保留；保留字检查在规范化之后。
25. 结构资源按精确命名匹配；固定名/brand 按大小写不敏感的 stem 判同名歧义，`members/` 因成员 id 大小写敏感而按大小写敏感的 stem；逻辑名中的 `.` 按字面处理。
26. 时间支持小数秒；DST gap 报错，fall-back 取较早时刻；附件经 `?url&no-inline` 输出为 `/_astro/...` 静态文件。
27. 站点模板目录闭合（额外模板报 `TEMPLATE_UNKNOWN`）；loader 先基于原始 frontmatter 跑 preflight，再 `parseData`；`_examples` 同名不同扩展名也在 prepare 阶段报重复内容 id。
28. sitemap 复用 `model.routes` 并排除 `not-found`；SEO 标题按页面类型去重；站点页 `summary` 作为 description 回退。
29. 同一对象的多个未知字段拆成多条 `SCHEMA` 诊断，`field` 为各 key 本身（如 `description`、`extra`），不再拼成 `description.extra`。

2027-01-01 收尾清理补充决策：

30. 新增独立 404：`not_found` 模板、`not-found` 路由，输出 `dist/404.html`；固定 `noindex`、无 canonical、不入 sitemap；与 `index`/`about` 一样不可被社团覆盖。
31. 每页恰好一个 `<h1>` 且标题层级不跳级：`ClubLayout pageHeading` 控制社团名；有 `Hero` 的页面传 `pageHeading={false}`；`club_about` 保留布局 `<h1>`；type-list 增加 `<h2>全部{pluralLabel}</h2>`。正文禁止 h1、标题从 `##` 开始且不得跳级；MDX 中的 `<Hero>` 必须显式 `headingLevel={2}`（`MDX_HERO_HEADING`），`Hero` 支持可选 `headingLevel: 1|2`（模板默认 1 仍渲染 h1）。（2027-01-01 前端设计改版后：默认社团模板都自带唯一 `<h1>` 并传 `pageHeading={false}`，`ClubLayout` 的 `pageHeading` 仅作覆盖兜底，见决策 61。）
32. SEO description：club about 缺省/空 summary 回退 `club.intro`（有富文本页时使用页 `summary`、`seo.description` 优先覆盖）；type-list 使用 `{club.name}：{meta.intro || meta.listIntro}`（空串视为缺失）；site page/条目使用 `summary`；叠加夹具后的应用页 description 唯一（数量以构建测试断言为准）。
33. 默认 `og:image` 使用 `site:brand/og.png`（1200×630 栅格 PNG）；favicon 仍为 `brand/icon.*`。
34. `astro.config.ts` 的 `site` 默认 `https://example.com`，可用 `SITE_URL` 覆盖。
35. 覆盖样式写在覆盖实现自身的 scoped `<style>`，不再放入 `BaseLayout`；Astro 仍可能把样式打进共享 CSS，但只有带对应 class 的元素命中。
36. `LinkResolverPort` 公开 `resolve` 与 `resolveNav`；`PageServices.urls` 暴露二者。
37. 未引用的 `_astro` 原图清理：附件 URL glob 排除图片，图片附件回退图片 metadata URL；本地 SVG 直通原图 URL；`_astro/` 中的文件均被 HTML 或 CSS 引用（字体子集由页面内联字体 CSS 与 preload 引用，见决策 64）。
38. 内容夹具已预置：site 的 `_drafts`/`_examples/pages`/`assets/shared/site-cover.png`/`assets/brand/og.png` 与演示社团的 `_drafts`/`_examples`/`_archive`（演示社团已迁为 `tests/fixtures/site/clubs/` 测试夹具，见决策 54）；站点页 `cover` 只校验不渲染，`index` 与 `about` 两个站点页引用 `site-cover.png` 满足共享内容引用方计数。

2027-01-01 社团 about 富文本补充决策：

39. 社团 about 支持可选富文本页 `clubs/{club}/content/pages/about.(md|mdx)`（`.md` 纯 Markdown、`.mdx` 可写组件；测试夹具 `robotics` 用 `about.mdx`、`photography` 用 `about.md`）；不存在时回退 meta 简介/成员/链接，路由仍固定 `/{club}/about`。
40. 社团页契约 `ClubPage`：`kind:'club-page'`、`page:'about'`、`club` 由路径派生，`title` 必填，`summary?`/`cover?`/`tags?`/`order?`/`slug?`/`theme?`/`seo?`，`description`/`type` 不允许；路径/身份冲突报 `CLUB_PAGE_PATH`/`CLUB_PAGE_KIND`/`CLUB_PAGE_PAGE`/`CLUB_PAGE_IDENTITY`/`CLUB_PAGE_FORBIDDEN_FIELD`。
41. 社团 about 富文本正文使用同一组件表；资源 scope 为 club（裸名不允许，需 `club:`/`site:` 或 `https://` 外链），`<Link>` 按当前社团解析；`cover`、正文 `<Image>`、`seo.ogImage` 按 club scope 校验并计入内容引用方（`_examples` 不计），模板不渲染 `cover`/`tags`/`order`。
42. 社团 about 页 `title`/`summary`/`theme`/`seo` 覆盖 club 默认；无富文本页时标题回退 `关于 {club.name}`，`summary` 为空/缺省时 description 回退 `club.intro`；`ClubAboutProps`/`PageContext` 的 `content?` 可选。
43. `clubs/{club}/content/_examples/pages/about.(md|mdx)` 与 site 的 `_examples/pages` 走同一校验但不入 store/路由、不计内容引用方；`canonicalContentPath` 将 `_examples/pages` 映射回 `pages`。
44. Astro content-modules 缓存清理只针对 `.mdx` 来源（`.md` 不进入映射）；缓存缺少当前 `.mdx` 或残留已删除/改名 `.mdx` 键时删除整份缓存。
45. 社团 `content/pages/` 下非 `about` 文件（含 `_examples/pages`）由 loader 放行后由 SiteModel 报 `CONTENT_UNKNOWN`，不新增第二类社团页。

2027-01-01 文档、AI skills 与部署补充决策：

46. 用户文档按角色组织（`docs/README.md` + `docs/users/{maintainer,content-creator,reviewer}.md`），保留四篇主题指南并交叉链接；仓库维护者统称站点/模板组件/社团维护者，内容创作者对应宣传成员，内容审查者为新增角色。
47. 项目级 AI skills 放在 `.agents/skills/`，根 `AGENTS.md` 作为入口；主 skill `club-site` 提供项目结构、skills 索引与全局约束，四个操作 skill 为 `add-content-type`、`create-content`、`manage-clubs-and-entries`、`add-component`；skills 由 Vitest 校验 frontmatter/名称/主索引/AGENTS 指针。
48. AI 权限分场景：内容创作者场景的 AI 只写条目/草稿/条目私有资源；维护者明确委托时可按维护者权限改契约/模板/组件/文档；两种场景都不得直推 `main`，全部走 PR，由内容审查者/维护者审查。
49. 分支与 worktree：内容改动用每社团长期分支 `club/<slug>` 与 worktree `../club-site-<club>`；维护改动从 `main` 切短生命周期分支 `maint/<topic>` 与 worktree `../club-site-maint-<topic>`，PR 到 `main` 后删除；PR 用 merge commit，合入后把 `main` merge 回社团分支（不 force-push），维护分支无需回并。
50. 审查与合并：所有改动走 PR；内容 PR = 已发布条目/页面（`content/entries`、`content/pages`）、社团 `meta.yaml`，或新增/移除社团；内容审查者在 PR 模板记录并与维护者沟通，维护者技术审查并合并。GitHub 必需批准只认有 write 权限者；内容审查者 GitHub 账号/write 可选，有 write 时其 Approve 可计入必需批准，无 write 或无账号时由维护者记录结论并正式批准。`main` 保护：PR + 1 批准 + 必需检查 CI `Verify site` + 要求分支最新 + 过期批准失效 + 禁止强推/删除 + 管理员不可绕过 + 不启用线性历史；无 CODEOWNERS。（当前单协作者下必需批准暂为 0，见决策 62。）
51. （已被决策 62 取代）部署：Cloudflare Pages + GitHub Actions；push `main`（或 `main` 上的手动 dispatch）运行 `pnpm test` + `pnpm build` 后部署生产；同仓库、非 Dependabot PR 运行 `pnpm build` 后部署预览并更新同一条 PR 评论；fork/Dependabot PR 跳过预览；生产/预览均使用仓库变量 `SITE_URL`，部署前守卫非空；CF 项目、预览 Access 策略（维护者 Cloudflare 账号 + 内容审查者/PR 提交者邮箱 OTP 白名单，维护者手动维护）、secrets/vars 与分支保护在外部配置；工作流不创建 GitHub Deployment。
52. 移除语义：条目先归档到 `content/_archive/` 并移动私有资源，确认后再物理删除；社团移除直接删目录并清理引用；两类删除都需用户明确确认。
53. 校验：`tests/skills.test.ts` 校验 skills/入口；workflow YAML 用 actionlint 本地验证；不新增 npm 依赖；`--no-verify` 不应使用。

2027-01-01 前端设计改版补充决策：

54. 演示社团移出站点内容：删除 `src/clubs/`，`robotics`/`photography` 的完整内容迁为 `tests/fixtures/site/clubs/` 测试夹具；构建测试用 `tests/helpers/club-fixtures.ts` 的 `installClubFixtures(root)` 在临时副本中叠加夹具。无社团时站点必须可构建，产物只有 `/`、`/about` 与 `404.html`（`tests/build-base.test.ts` 的“无社团构建”）。
55. `workshop` 语义改为文创作品集：保留 key、`workshops/` 目录、`/workshop` URL 段与 `club_workshop`/`club_workshop_index` 模板名；`types.yaml` 的 `label`/`pluralLabel` 为“文创”；capabilities 为 `timed: false`、`latest: false`、`ordering: 'order'`；schema 只保留公共字段 + `authors?` + MDX 正文，不参与 latest/upcoming/recentPast。
56. `activity` 与 `workshop` 都接受 `authors?: string[]`；详情页作者展示按 `authors` → `hosts`（标签“主持”）→ 社团名回退。
57. 页面上下文增加 `headings: ContentHeading[]`（构建期从 MDX 渲染结果提取）；活动详情使用右侧 TOC（`nav#toc.toc`、`aria-label="本页目录"`、`#slug` 链接、窄屏隐藏、脚本高亮当前项）。
58. 页面数据扩展：`SiteView.clubs`（页脚/404 社团目录）、`SiteIndexData.byType`（按类型找社团，链接各社团现有 `type-list`，只列有已发布条目的社团）、`EntrySummary.club`/`clubName`/`authors`、`ClubSummary.theme`；`SiteIndexData` 保留 `clubs`/`upcoming`/`recentPast`。
59. 前端设计改版与组件增强：`BaseLayout` 使用 primary 主题色、`hero`/`subheader` 具名 slot 与 `SiteHeader`/`SiteFooter`；首页使用 `ClubWall`/`TypeDirectory` 与空状态；社团页使用 `ClubLayout`（保留 `pageHeading` 兼容覆盖）、`ClubSubnav`、`EventDetail`（活动，含 TOC）与文创/图库详情；12 个全站组件 props 契约不变，基础样式移到 `src/site/styles/components.css`；`Gallery` 用原生 `<dialog>` 灯箱、`Tabs` 用 JS 渐进增强，无 JS 时保留可用降级；主站字体自托管（标题 `ZCOOL QingKe HuangYou`、正文 `Noto Sans SC`，源字体来自 `@fontsource`；构建期按用字生成子集，见决策 64）；不引入框架、不写测试钩子。
60. 测试计数在有意行为变化后同步更新：当前 28 个测试文件 / 272 个用例；夹具构建 18 个应用页 + 独立 404，无社团构建 4 个 HTML 页面。具体以 `pnpm test` 输出为准；`tests/skills.test.ts` 继续校验 skills frontmatter/名称/主索引与 `AGENTS.md` 入口。
61. 布局与标题归属：`BaseLayout` 提供 `hero`/`subheader` slot 与 `SiteHeader`/`SiteFooter`；`ClubLayout` 内置 `ClubSubnav` 到 `subheader`、转发 `hero` slot 并接受可选 `clubHref`；所有默认社团模板传 `pageHeading={false}` 并自行输出唯一 `<h1>`（`club_about` 用侧栏 `profile__name`）；`pageHeading` 默认值保留作社团覆盖的兼容兜底。`club_about` 仍保留 `<h2>关于 {club.name}</h2>`、成员与关联链接；`EntryByline`/`entry-credits.ts` 统一作者展示。
62. 2027-01-02 部署与仓库配置修订：部署目标为 Cloudflare Pages（GitHub App 集成）；仓库不包含 GitHub Actions Deploy 工作流或部署工具配置，`package.json` 固定 `packageManager` 为 `pnpm@10.15.1`，删除 GitHub Actions Deploy 工作流。维护者将使用 Cloudflare GitHub App 连接 Pages 项目，生产分支 `main`，构建命令 `pnpm run build`，输出目录 `dist`；非 `main` 分支/PR 的预览由 Pages 项目生成并由 Cloudflare GitHub App 评论链接。Pages 项目、构建环境 `SITE_URL`、生产域名与预览访问保护当前尚未配置，由维护者稍后完成。仓库不保存 Cloudflare token 或部署 secret；生产构建不单独运行 `pnpm test`。仓库为 public；`main` 分支保护要求 PR、必需检查 `Verify site`、分支最新、禁止强推/删除、管理员不可绕过，当前只有 Helio-RC 一个协作者，必需批准暂为 0，加入第二个维护者/审查者后改为 1。
63. 2027-01-02 Hero 背景图支持：`Hero` 内容契约增加可选 `background`（`ImageRef`）、`backgroundSize`（`cover`/`contain`/`auto`）、`backgroundPosition`、`backgroundMaxWidth`/`backgroundMaxHeight`（CSS 长度）与 `backgroundOpacity`（0–1）。背景图放在 `aria-hidden` 装饰层，`auto` 映射为 `object-fit: scale-down`；带背景图时叠加主题色渐变遮罩保证文字对比度。首页 Hero 使用从校徽提取的白色飘带 `site:brand/hero-ribbon.webp` 作为背景（`contain`、右对齐、限宽 24rem、透明度 0.2）。
64. 2027-01-02 字体子集化与预加载：为消除 `@fontsource` 的 unicode-range 分块在首次加载时造成的整站字形切换，`src/lib/font-subsets.ts` 生成只含站内用字的 woff2；每个字重拆成 CJK 与 Latin 两个 face（`ZCOOL QingKe HuangYou` 400、`Noto Sans SC` 400/500/700），`font-display: swap`，`unicode-range` 由实际字符压缩生成。Astro 配置阶段扫描 `src`（跳过 `_` 开头目录与 `src/generated`）生成开发/`astro check` 用子集到 `src/generated/fonts/` 与 `public/generated/fonts/`（均 gitignore），开发服务器监听源码并在字符集变化时重载；`astro:build:done` 扫描 `dist/**/*.html` 的字符，生成生产子集到 `dist/generated/fonts/`，在 `BaseLayout` 的 `<!--club-site-fonts-->` 占位处注入各字体 preload 与内联 `@font-face`，并移除从 `public` 复制来的开发子集。ASCII 始终进入 Latin 子集；未覆盖字符回退系统字体。
65. 2027-01-02 全站社团列表页与 `ClubCard`：新增固定站点页 `/clubs`（`clubs` 模板 + 必填 `src/site/content/pages/clubs.mdx`，正文可选；`title` 作 h1、`summary` 作副标题；始终生成并进入 sitemap；club slug `clubs` 保留；`clubs` 模板不可被社团覆盖；新增 `site-clubs` LinkTarget、`SiteView.clubsHref` 与 `SiteClubsData`）。列表列出全部社团、按模型顺序（`meta.order` 再 slug），使用新全站组件 `ClubCard`（`{ name, intro, logo?, meta?, action?, to }`：左侧 logo 原图按图形宽度自适应、限制高度（无 logo 用名称首字），右侧 `h2` 社团名、简介、只读数据 chips 与可选按钮；社团名与按钮可点，卡片不整卡可点，不接收社团主题色）。列表页的 chips 使用各社团已有内容类型与已发布数量（`ClubSummary.typeCounts`），按钮为“进入社团”。零社团显示“社团正在陆续入驻。”空状态。入口：站点头部导航“社团”（零社团也显示）、首页 `ClubWall` 标题旁“全部社团”、404 与页脚的社团目录“全部社团”（目录块保持有社团时才出现）。首页不改卡片/布局，不做轮播或 `ClubCarousel`。`/clubs` 的视觉沿用站点现有纸感/贴纸语言：`Hero` + 可选 MDX 导语 + 最大宽度 58rem、左对齐的单列贴纸横条（硬描边、站点蓝错位阴影、左侧 logo 自适应宽度/限高、底部数据 chips 与按钮），不新增配色、不使用社团主题色。

## 13. 实现状态

当前仓库实现了本文档的范围，但站点当前**没有演示社团**：`src/clubs/` 不存在，站点内容只有 `src/site/content/` 的站点页；演示社团 `robotics`、`photography` 的完整内容只作为 `tests/fixtures/site/clubs/` 测试夹具，由 `tests/helpers/club-fixtures.ts` 的 `installClubFixtures(root)` 在测试临时副本中叠加到 `src/clubs/`。`astro.config.ts` 的 `site` 默认 `https://example.com`，可用 `SITE_URL` 覆盖。仓库已包含 404 页、社团 about 富文本夹具、预置的示例/草稿/共享资源、角色文档、AI skills 与 Cloudflare Pages 部署配置（项目待维护者连接）；构建测试只在临时副本中叠加夹具、注入额外 fixture 与探针，不修改仓库内容树。

- 社团：当前 0 个（`src/clubs/` 不存在）；测试夹具提供 `robotics`、`photography` 两个演示社团。
- 3 个 type：`activity`（MDX，活动）、`workshop`（MDX，显示名文创）、`gallery`（YAML，图库）；`workshop` 通过 registry 能力接入，不修改路由/loader/解析器。
- Git 提交检查：`prepare` 启用 `.githooks`；pre-commit 先拒绝 `.gitallowed` 之外的原始图片/视频并打印转码命令，再按暂存 blob 拒绝达到或超过 25 MiB 的文件（`.gitallowed` 不豁免），最后对暂存文本文件运行 Prettier 并重新暂存。白名单当前允许 `.webp`、`.webm`、`.gif`、`.avif`、`.svg` 以及逐条列出的存量 PNG 精确路径（站点 `brand/og.png`、`shared/site-cover.png` 与 `tests/fixtures/site/clubs/` 夹具 PNG）。
- GitHub 自动化：CI 在 push/PR、每周一 UTC 02:17 与手动触发时执行 `pnpm check`、`pnpm test`、`pnpm build`；CodeQL 在同等触发下扫描 `javascript-typescript` 并上传 code scanning；Dependabot 每周一 09:00（Asia/Shanghai）检查 npm 与 GitHub Actions，minor/patch 分组且每个生态最多 5 个开放版本更新 PR；GitHub Actions 不部署。部署目标为 Cloudflare Pages（GitHub App 集成；项目待维护者连接）：连接后 push `main` 构建并部署生产，非 `main` 分支/PR 可生成预览并由 Cloudflare GitHub App 评论链接；`SITE_URL`、预览访问保护与生产域名由维护者配置，仓库不保存 Cloudflare token。规范见 `spec/spec-process-cicd-repository-automation.md`。
- 文档与 AI skills：`docs/README.md`、`docs/users/{maintainer,content-creator,reviewer}.md`、`.agents/skills/` 的 5 个 skill（主 skill `club-site`）、根 `AGENTS.md` 与 `.github/pull_request_template.md`；`tests/skills.test.ts` 校验 skills frontmatter/名称/主索引/AGENTS 指针。
- Cloudflare Pages 部署：维护者将通过 Cloudflare GitHub App 连接 Pages 项目，生产分支 `main`、构建命令 `pnpm run build`、输出目录 `dist`；连接后生产部署与预览由 Pages 项目处理，预览链接由 Cloudflare GitHub App 评论。当前 Pages 项目、构建环境 `SITE_URL`、生产域名与预览访问保护均待配置；仓库不保存 Cloudflare token 或部署 secret。
- 13 个全站组件：`Hero`、`Card`、`ClubCard`、`Badge`、`Gallery`、`Image`、`Link`、`Timeline`、`MemberList`、`CodeBlock`、`CTA`、`Table`、`Tabs`；`Hero` 支持可选背景图控制（见决策 63），`ClubCard` 见决策 65，其余 props 契约未变，基础样式集中在 `src/site/styles/components.css`，`Gallery`/`Tabs` 有渐进增强脚本。
- 构建产物：当前无社团站点生成 `index.html`、`about/index.html`、`clubs/index.html`、`404.html`、`sitemap.xml` 与 `robots.txt`（`tests/build-base.test.ts` 的“无社团构建”断言，`/clubs` 显示空状态）；`tests/build-slice.test.ts` 复制 `src/` 并叠加演示夹具后，断言夹具社团/3 个 type 的页面、`/clubs` 列表与 `ClubCard`、独立 `404.html`、组件/模板覆盖（通过可见类名而非测试钩子）、GFM 表格/脚注、单 `<h1>` 与标题层级、应用页 description 唯一、og PNG、404 的 `noindex`/无 canonical/不入 sitemap、产物无测试用 `data-*` 钩子、附件静态 URL（含图片附件 metadata URL 下载）、全部 `_astro` 文件被 HTML 或 CSS 引用、sitemap 的 `<loc>` 与页面 URL 集合交叉核对、示例/草稿/归档/下划线资源隔离、共享计数无警告、夹具存在性、社团 about 富文本、`workshop` 文创详情与 `authors`/`hosts` 回退等；具体页面数量与用例数以测试断言和 `pnpm test` 输出为准。
- 字体子集：`src/lib/font-subsets.ts` 与 `src/lib/font-integration.ts` 实现决策 64；`src/generated/fonts/`、`public/generated/fonts/`（开发/工具链）与 `dist/generated/fonts/`（生产）是生成产物，不提交。开发用源码用字（模板、内容、meta 与 TS 辅助字符串），生产用渲染后的 HTML 用字；构建测试断言每个有 `<head>` 的页面 preload 与内联字体 CSS 引用同一组生成文件、不再出现 `@fontsource` 分块，并断言 base 前缀。当前生产构建生成 8 个文件（4 个字重各 1 个 CJK + 1 个 Latin face）；子集大小随实际用字变化。
- 夹具中的覆盖：`robotics` 覆盖 `Badge` 与 `club_activity` 模板、`photography` 使用全站实现；覆盖通过真实视觉类体现（`badge-robotics` 不再追加“· 机器人社”文案、`activity-template--robotics`），样式在 `tests/fixtures/site/clubs/robotics/components/Badge.astro` 与 `.../templates/club_activity.astro` 的 scoped `<style>` 中。当前站点模板/组件不含测试钩子或硬编码社团名（不写 `marker`/`overrideText`，不写 `data-template`/`data-template-override`/`data-badge`/`data-external`/`data-field` 等仅测试用 `data-*` 属性）。
- 404 页：`not-found` 路由 + `not_found` 模板 + `src/pages/404.astro`，输出 `dist/404.html`，唯一 `<h1>`、`noindex`、无 canonical、不入 sitemap、不可被社团覆盖。
- 标题层级与 TOC：每个输出页面（含 404）恰好一个 `<h1>` 且 h1–h6 不跳级；默认社团模板传 `pageHeading={false}` 并自带唯一 `<h1>`，`ClubLayout pageHeading` 默认值仅作覆盖兜底，type-list 增加 `<h2>全部{pluralLabel}</h2>`。正文禁止 h1、标题从 `##` 开始且不得跳级；MDX 中的 `<Hero>` 必须 `headingLevel={2}`（模板 Hero 仍默认 h1）。带正文的页面上下文带 `headings`；活动详情用右侧 TOC（`nav#toc.toc`，`aria-label="本页目录"`，链接 `#slug`，窄屏隐藏）。
- 社团 about 富文本：`clubs/{club}/content/pages/about.(md|mdx)` 可选；夹具 `robotics` 用 `about.mdx`（含 Badge/Image/Link）、`photography` 用 `about.md`（纯 Markdown、无组件），`robotics` 的 `_examples/pages/about.mdx` 仅校验；无文件时回退 meta 简介/成员/链接。`club_about` 保留 `<h2>关于 {club.name}</h2>`、intro、成员、关联链接，并在有 `content` 时渲染富文本正文；正文资源 scope 为 club、链接按当前社团解析；`cover`、正文 `<Image>`、`seo.ogImage` 均计入内容引用方（示例不计）。
- 页面数据：`SiteView.clubs` 提供页脚/404 社团目录，`SiteView.clubsHref` 提供 `/clubs` 链接；`SiteClubsData` 为 `/clubs` 提供 `title`/`summary?`/全部 `clubs`；`SiteIndexData.byType` 提供首页“按类型找社团”（只列有已发布条目的社团，链接现有 `type-list`）；`EntrySummary` 带 `club`/`clubName`/`authors?`；`ClubSummary` 带 `theme` 与 `typeCounts`；带正文的页面上下文带 `headings`。
- 社团列表页：固定站点页 `/clubs`（`clubs` 模板 + `site/content/pages/clubs.mdx`）；`Hero` 用 `clubs.mdx` 的 `title`/`summary`，可选正文渲染在列表之前；全部社团按模型顺序渲染为最大宽度 58rem、左对齐的 `ClubCard` 单列列表（左侧 logo 原图自适应宽度/限高、无 logo 用首字，右侧 `h2` 名称、简介、各内容类型已发布数量 chips 与“进入社团”按钮；社团名与按钮可点，卡片不整卡可点，不接收社团主题色）；零社团显示“社团正在陆续入驻。”空状态；站点导航、首页 `ClubWall` 标题旁、404 与页脚社团目录提供“社团/全部社团”入口。`clubs` 模板不可被社团覆盖；club slug `clubs` 保留。
- SEO：club about 无富文本页或 `summary` 为空时 description 回退 `club.intro`，有富文本页时使用页 `summary`（`seo.description` 优先）；title 缺省回退 `关于 {club.name}`；type-list 的 description 为 `{club.name}：{meta.intro || meta.listIntro}`（空串视为缺失）；叠加夹具后的应用页 description 唯一；默认 `og:image` 为 `site:brand/og.png`（1200×630 PNG），favicon 仍为 `brand/icon.svg`；`seo.noindex` 按 site → club → page 继承/覆盖。
- MDX 注入（含 GFM 表格/任务列表/删除线/autolink/脚注、标题层级检查与 MDX `<Hero headingLevel={2}>`）、社团 about 富文本、本地图片优化、SVG 原图直出、外链图片、非图片附件静态下载/图片附件 metadata URL、视频链接、四层 meta、类型/模板/组件契约检查、preflight、草稿/下划线文件忽略、示例校验、跨 type id 查重、club 保留字 slug、示例同名异扩展名重复 id、未知字段拆分诊断、成员头像大小写歧义、导航省略空类型、`LinkResolverPort` 的 `resolve`/`resolveNav`、`_astro` 产物全部被 HTML 或 CSS 引用、预置内容夹具与 `SITE_URL` 覆盖均已实现。
- 测试：`tests/fixtures/invalid.mdx` 是错误样例；单元测试与构建测试清单见 §9。用例与文件数量随测试演进，以 `pnpm test` 输出为准，不在文档里写死；`pnpm check`、`pnpm build`、`pnpm test` 的最终结果以实际运行为准（由 lead 集成验证）。

实现注记：

1. **内容集合与 loader**：一个 Astro content collection 同时承载 entries、site pages 与 club pages。自定义 loader 先读取内容文件原始 frontmatter/正文（复用 Astro 注册的 `.md`/`.mdx`/`.yaml` entry type，不引入第二套内容 frontmatter/YAML 解析器），注入 `club`/`type`（条目）、`kind`/`page`（站点页）或 `kind`/`page`/`club`（社团 about 页）；**先基于原始 frontmatter 运行 `SiteModel`/preflight，全部通过后才调用 `parseData` 用集合联合 schema 校验并渲染，最后写 store**。因此缺失必填字段、未知字段、`ENTRY_FORBIDDEN_FIELD`、`SITE_PAGE_*`、`CLUB_PAGE_*` 等以带 `file`/`field` 的 `SCHEMA` 等诊断在 `parseData` 之前报出，而不是 Astro 的 `InvalidContentEntryDataError`；多个未知字段按 key 拆成多条 `SCHEMA` 诊断。集合 schema 是 `entrySchema`、`sitePageSchema` 与 `clubPageSchema` 的联合，因此 `getCollection('content')` 得到类型化数据而不是 `any`。**路径始终是权威**：作者写下的冲突值不会被覆盖，由 `SiteModel` 报 `ENTRY_IDENTITY` / `ENTRY_FORBIDDEN_FIELD` / `SITE_PAGE_*` / `CLUB_PAGE_*`。loader 在写入 store 前检测同一路径下重复 id（例如 `open-day.md` 与 `open-day.mdx`、`index.md` 与 `index.mdx`、`about.md` 与 `about.mdx`，`_examples` 同样参与检查）；跨 type 的同名条目 id 由 `SiteModel` 报 `ENTRY_ID_COLLISION`。`_` 前缀文件和目录不进入内容与图片/附件索引。
2. **preflight 挂载点**：preflight 在内容 loader 内执行；`pnpm validate` 运行 `scripts/validate.ts`，它调用 Astro `sync`，复用同一 loader；`pnpm check:examples` 是同一命令的别名。`loadSite` 从 `astro:config/server` 取项目根，与 loader 的 `config.root` 一致；build 中按 root 缓存模型，避免每个页面重复 `analyzeSite`。`validateSite(model)` 可对已构造的模型单独运行；`analyzeSite(input)` 只是归一化 + `validateSite(model)`。`clubs/*/content/_examples/entries/`、`clubs/*/content/_examples/pages/` 与 `site/content/_examples/pages/` 参与校验但不进入 store/路由/引用计数；`_examples/pages` 经 `canonicalContentPath` 映射回 canonical `pages` 路径。Astro 配置钩子在生成 registry 前调用 `ensureContentModulesFresh`，只按当前 `.mdx` 来源检查缓存并清理缺失/残留旧 `.mdx` 键的 `.astro/content-modules*.mjs`；`.md` 不在该映射中。
3. **列表摘要资源与媒体**：`EntrySummary.cover`、`ClubSummary` 图片在装配层按归属 scope 解析为 `ResolvedImage`；条目详情还提供 `EntryMedia`（已解析的 videos/attachments）。非图片附件经 `asset-url-index` 的 `?url&no-inline` 输出为 `/_astro/...` 静态文件；图片附件不在该 glob 中，`resolveFileRef` 回退到图片 metadata 的 `src`；页面用 `<a href download>`。本地 SVG 以原图 URL 直出 `<img>`，非 SVG 走 Astro 图片优化。模板视图接受 `ImageRef | ResolvedImage`，MDX 内容契约仍只接受 `ImageRef`。
4. **组件边界**：`Image` 是 `src`/`alt`（及可选 `width`/`height`）边界组件；其他组件的 `cover`/`images`/`avatar` 使用 `ImageRef`，`to` 使用 `LinkTarget`。纯组件只接收 resolved 值；`Timeline` 在 `HH:mm` 上输出 `datetime`。
5. **资源与结构**：资源 key 使用 `entry:`/`club:`/`site:` 作用域前缀；条目 id 保留文件名原始形式并在社团内跨 type 唯一；slug 使用归一化结果；`_` 图片/附件在 Vite glob 中排除；本地图片缺少 Vite metadata 时报 `ASSET_IMAGE_METADATA`。结构资源按精确规则匹配：`logo.*`/`banner.*`/`default-cover.*` 为精确基名 + 单扩展名（`logo.old.png` 不是结构资源），`members/{id}.*` 以最后一个点分扩展名并按 id 精确绑定（`members/foo.bar.png` 不绑定 `foo`），站点 `brand/` 前缀大小写不敏感且 `brand/icon.*` 作为 favicon；`brand/og.png` 是默认 `seo.ogImage` 的栅格图（1200×630 PNG）。结构资源检查格式、大小和同名歧义（`STRUCTURAL_AMBIGUOUS`）：固定名/brand 按大小写不敏感的 stem 分组，`members/` 因成员 id 大小写敏感而保持 stem 大小写。`members/{id}.*` 在 `meta.members[].avatar` 缺省时自动绑定。图片索引同时匹配全小写/全大写扩展名；被引用的混合大小写内容图报 `ASSET_IMAGE_EXTENSION_CASE`，结构资源混合大小写报 `STRUCTURAL_IMAGE_FORMAT`。site/club meta 的 `seo.ogImage`/`members[].avatar` 只校验、不计入共享内容引用方。逻辑名中的点按字面处理（`photo..png` 合法，`../x` 报 `ASSET_NOT_FOUND`）。club slug 保留 `about`/`clubs`/`404`/`index.html`/`404.html`/`sitemap.xml`/`robots.txt`（`index` 允许），type URL 段保留 `about`/`index`/`404`/`index.html`/`404.html`/`sitemap.xml`/`robots.txt`；条目 id/slug 不保留，可叫这些名字。
6. **生成 registry**：Astro 配置钩子在配置阶段生成 `src/generated/registry.ts`，CLI `pnpm generate:registry` 复用同一函数；文件内容未变化时不写入。站点模板集闭合：`src/site/templates/` 中契约之外的模板在生成阶段与 preflight（`TEMPLATE_UNKNOWN`）都会被拒绝；`not_found`、`clubs` 是必填模板，`index`/`about`/`clubs`/`not_found` 不可被社团覆盖。生成标识符对 Unicode/含符号社团名去重，保证导入名唯一且重复生成幂等。registry 对模板/组件做**双向**兼容检查；`tests/contracts.typecheck.ts` 覆盖收窄可选 prop、额外必填 prop、缺必填 prop 等负例；`TemplateContracts` 的详情/列表模板键由 type registry 自动派生（`not_found` 是固定键）。
7. **版本**：`astro@7.5.8` + `@astrojs/mdx@8.2.1` + `remark-gfm@4.0.1`，依赖精确锁定在 `package.json`。
8. **404、标题、SEO 与站点配置**：`not-found` 路由与 `not_found` 模板输出 `404.html`，固定 `noindex`、无 canonical、不入 sitemap、不可被社团覆盖；各默认社团模板自带唯一 `<h1>` 并传 `pageHeading={false}`（`ClubLayout pageHeading` 默认值仅作覆盖兜底），type-list 的 `<h2>全部{pluralLabel}</h2>` 与正文标题规则保证每页唯一 `<h1>` 且标题层级不跳级；club about 无富文本页或 `summary` 为空时 description 回退 `club.intro`，有富文本页时使用页 `summary`（`seo.description` 优先），title 缺省回退 `关于 {club.name}`；type-list 为 `{club.name}：{meta.intro || meta.listIntro}`（空串视为缺失）；默认 `og:image` 为 `site:brand/og.png`（1200×630 PNG），favicon 仍 `brand/icon.*`；社团覆盖样式写在覆盖实现自身的 scoped `<style>`（Astro 可能打进共享 CSS，但只有带对应 class 的元素命中）。`astro.config.ts` 通过 `src/lib/site-url.ts` 的 `resolveSiteUrl()` 解析 `site`：未设置/空/纯空白回退 `https://example.com`；无 scheme 的裸主机（`example.org`、`example.org/base`、`example.org:8080`）自动补 `https://`；只接受 http/https；非法值或其它协议抛错（消息含 `SITE_URL`）；返回规范化 `URL.href`。
9. **社团 about 富文本**：`ClubPageRecord` 进入 `SiteModel.clubPages`（可选）；`CLUB_PAGE_PATH` 匹配 `clubs/{club}/content/pages/about.(md|mdx)`，`canonicalContentPath` 也映射 `clubs/*/content/_examples/pages/about.*`；正文、`cover` 与 `seo.ogImage` 资源 scope 为 club（裸名不允许，需 `club:`/`site:` 或外链），MDX 链接按当前社团解析；真实页面的 `cover`、正文 `<Image>`、`seo.ogImage` 计入共享内容引用方，`_examples` 不计。`ClubAboutProps`/`PageContext` 的 `content?` 可选，`club_about` 保留 `<h2>关于 {club.name}</h2>`、intro、成员、关联链接并渲染可选正文；`title`/`summary`/`theme`/`seo` 覆盖 club 默认。测试夹具 `robotics` 使用 `about.mdx`（含 Badge/Image/Link），`photography` 使用 `about.md`（纯 Markdown、无组件）。
10. **MDX 正文标题与 Hero**：`validateMdx` 拒绝正文 h1（`MDX_H1`），正文标题从 `##` 开始且不得跳级（`MDX_HEADING_SKIP`）；MDX 中的 `<Hero>` 必须显式 `headingLevel={2}`（`MDX_HERO_HEADING`，省略或 `1` 均拒绝）。`Hero` 内容契约新增可选 `headingLevel: 1 | 2`（默认 1）：模板中的 Hero 仍渲染 `<h1>`，`headingLevel={2}` 渲染 `<h2>`；`.hero-copy h1, .hero-copy h2` 的统一标题样式在 `src/site/styles/components.css`，`BaseLayout` 只负责通栏 hero slot。
11. **非 about 社团 pages**：loader 会放行 `clubs/*/content/pages/*.(md|mdx)` 候选（含 `_examples/pages`），只有 `about` 进入 `ClubPageRecord`；`other.mdx` 等由 `SiteModel` 报 `CONTENT_UNKNOWN`（带真实 `file`）。`_examples/pages/other.mdx` 同样报错，不会进入 store/路由/引用计数。
12. **字体生成与缓存**：`generateFontSubsets` 的缓存键包含生成器版本、base、源码字符集与 `@fontsource` 源字体文件的大小/mtime，缓存与生成结果位于被忽略的 `src/generated/fonts/`；开发服务器在 `src` 变化且字符集变化时重生成并 full reload。`BaseLayout` 只在开发时动态引入生成字体 CSS 与 preload 列表；生产由 `astro:build:done` 扫描 `dist/**/*.html` 后在 `<!--club-site-fonts-->` 占位处注入（占位缺失时回退到 `</head>` 前）。字体生成依赖 `subset-font` 与 `fontkit` 两个 devDependencies；构建测试子进程会清理 Vitest 注入的 `DEV`/`PROD`/`SSR` 环境变量，避免 `import.meta.env.DEV` 在测试构建中意外为真。

已知边界（不在本轮修复范围）：

- 部署配置、角色文档与 AI skills 已加入；Cloudflare Pages 项目、GitHub App 连接、构建环境、预览访问保护与 GitHub 分支保护在仓库外手工维护，当前 Pages 项目与预览访问保护尚未配置；仓库不保存 Cloudflare 凭据。`site` 默认 `https://example.com`，生产与预览构建将由 Pages 项目的 `SITE_URL` 覆盖（解析规则见 README 与 §13 实现注记 8）；预览访问保护由维护者后续配置。
- `_drafts/`、`_archive/` 不参与构建校验；`_examples/` 参与校验但不生成路由。当前仓库已预置 site 的 `_drafts`、`_examples/pages`、`assets/shared/site-cover.png`、`assets/brand/og.png`；演示社团的 `_drafts`、`_examples/entries`、`_examples/pages`、`_archive` 以及 robotics 的 `content/pages/about.mdx`、photography 的 `content/pages/about.md` 都在 `tests/fixtures/site/clubs/` 下（`src/clubs/` 不存在；`photography` 未预置 `_drafts`、`_archive`、`_examples`）。
- frontmatter 层面的资源/时间等错误诊断带 `file`/`field`（资源类另外带 `ref`）但没有行号；MDX 诊断带行号。
- 外链图片的 `width`/`height` 可选，不强制填写。
- SEO description 由 `summary`/`intro`/`listIntro` 派生，只保证跨页唯一，未拆分独立 SEO 文案。
- 当前站点没有社团（`src/clubs/` 不存在），`src/site/content/` 仍是站点自带的页面与示例/草稿夹具；接入真实社团后需按实际社团、条目与资源重新校验，并更新受影响的构建测试（测试会复制 `src/` 再叠加夹具，真实社团也会进入测试构建）。

扩展 type 的流程：契约分支 + registry 项（含能力） + `types.yaml` 展示项 + 详情/列表模板；路由、loader、解析与 `TemplateContracts` 不需要改动。
