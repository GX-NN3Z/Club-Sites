# 社团展示静态生成器

一个内容驱动的社团展示站点生成器：内容作者编辑条目与资源；维护者维护契约、模板、组件；构建产物是纯静态站点。这是设计基线 v2 的实现，覆盖页面模型、引用模型、校验接缝、SEO 与类型扩展。

## 快速开始

```bash
pnpm install
pnpm check           # 生成 registry → preflight（astro sync）→ astro check
pnpm build           # check + 静态构建
pnpm validate        # 独立 preflight（scripts/validate.ts → astro sync）
pnpm check:examples  # validate 的别名：复用同一 preflight；示例始终参与校验
pnpm test            # 单元测试（Vitest）
pnpm dev             # 本地预览（Astro 配置钩子会自动生成 registry）
```

> 当前环境如果 pnpm store 不可写，安装时可加 `--store-dir /tmp/pnpm-store`。

## 当前实现

- **内容全部是测试/演示用示例**：`src/**/content/` 下的 2 个社团（`robotics`、`photography`）、3 个 type、条目、站点页与资源都用于验证实现，不是待部署的生产内容；`astro.config.ts` 的 `site` 仍是占位域名 `https://example.com`，也没有 404 页面（部署项）。
- **3 个 type**：`activity`（MDX）、`workshop`（MDX）、`gallery`（YAML）；时间、排序、正文等能力放在 `content-types.ts` 的 registry 中，不散落在解析器里。
- **路径权威与 ID/slug**：`club`、`type` 由目录推导；loader 先注入路径派生字段并跑 preflight，再 `parseData`。条目 id 在社团内跨 type 唯一（`ENTRY_ID_COLLISION`），私有资源目录 `assets/entries/{id}/` 因此归该社团唯一 id 所有；slug 只在 `(club, type)` 内查重。slug 允许 Unicode 字母/数字与 `-`、`_`、`.`，不能以 `.`/`_` 开头，禁止 `/`、`\`、空白、控制/格式字符、空串、`.`/`..`；不静默 trim。club 目录 slug 保留 `about`、`sitemap.xml`、`robots.txt`（`index` 允许；保留字在规范化后检查，`SITEMAP.XML` 也拒绝），type URL 段保留 `about`/`index`/`sitemap.xml`/`robots.txt`，type key 只保留 `index`；条目 id/slug 不保留，可以叫 `sitemap.xml`/`robots.txt`。
- **站点页 frontmatter**：`title`、`summary?`、`cover?`、`tags?`、`order?`、`slug?`、`theme?`、`seo?`；原 `description` 已移除，改用 `summary`（作为 SEO description 回退）。站点页路由固定 `/`、`/about`；`slug` 只校验格式；`cover` 按 site scope 校验。
- **页面**：站点 index/about、社团 index/about、三个 type 的列表页与条目详情页，共 16 个静态页面；另有 `sitemap.xml` 与 `robots.txt`。sitemap 复用 `model.routes`；SEO 标题默认值按页面类型区分（社团 about 为 `关于 {club.name} · 站点名`，类型列表为 `{club.name}{types.yaml 的 label} · 站点名`）。构建测试在临时副本注入 `about` fixture 后断言 17 个应用页面（16 个仓库页 + 1 个 about 页）。
- **组件**：`Hero`、`Card`、`Badge`、`Gallery`、`Image`、`Link`、`Timeline`、`MemberList`、`CodeBlock`、`CTA`、`Table`、`Tabs`（共 12 个）。
- **覆盖**：robotics 覆盖了 `Badge` 组件与 `club_activity` 模板；photography 使用全站 fallback。站点模板 `index`/`about` 不允许被社团覆盖；`src/site/templates/` 中契约之外的模板会报 `TEMPLATE_UNKNOWN` 并在 registry 生成阶段被拒绝。生产模板/组件不含测试钩子或硬编码社团名；覆盖用视觉类（`badge-robotics`、`activity-template--robotics`）除外，相关样式在 `BaseLayout` 全局样式中定义。
- **MDX 注入**：同一段含 `<Badge>` 的 MDX 在 robotics 落到覆盖实现，在 photography 落到全站实现。Markdown/MDX 启用 GFM（表格、任务列表、删除线、autolink、脚注）；普通引用式链接/定义与 Markdown 图片仍禁止。
- **资源**：条目私有、社团共享、全站共享；robotics logo 是共享结构资源；本地图走 Astro 图片优化；外链图用 `<img>`；附件走本地资源，构建后是 `/_astro/...` 静态文件下载链接（`?url&no-inline`，不是 `data:` URL）。结构资源按精确约定匹配（`logo.*`/`banner.*`/`default-cover.*` 单扩展名；`members/{id}.*` 按最后一个点分扩展名与精确 id；`brand/` 前缀大小写不敏感、`brand/icon.*` 作为 favicon），同名歧义：固定名/brand 按大小写不敏感的 stem，`members/` 因成员 id 大小写敏感而按大小写敏感 stem（`members/Foo.png` + `members/foo.png` 不冲突，`members/Foo.png` + `members/Foo.PNG` 冲突），报 `STRUCTURAL_AMBIGUOUS`；meta 中的 `seo.ogImage`/`members[].avatar` 只校验、不计入共享内容引用方。
- **导航**：站点/社团 `nav` 中指向没有已发布条目的 `(club, type)` 的 `type-list` 项自动省略（不报错）；不存在的 club/entry、缺 club 等其它无效目标仍报 `LINK_TARGET`。正文/组件中的显式 `type-list` 链接保持严格校验。
- **时间**：`startAt`/`endAt` 支持小数秒；本地时间带非零毫秒不会错位；DST spring-forward gap 中不存在的本地时间报错；fall-back 歧义时间取较早时刻。
- **媒体与字段**：`tags`、`online`、`participants`、`duration`、`mapLink`、`videos`、`attachments` 均参与校验与渲染；`duration` 在有 `endAt` 时与时间差比对。
- **元信息与 SEO**：site / type / club / entry-page 四层；theme/SEO 可继承；导航与成员不继承；输出 canonical、favicon、`og:image`、`sitemap.xml`、`robots.txt`；`externalImageHosts` 与 `timezone` 可省略（默认允许任意 https、`Asia/Shanghai`）；站点页/条目 `summary` 是 description 的回退（`seo.description` 优先）。
- **校验**：内容 loader 先基于原始 frontmatter 跑 preflight，再 `parseData` 写 store；类型契约、MDX 子集（GFM）、资源引用、时间/时长、结构资源、导航、孤儿资源、共享计数、模板/组件存在性与额外模板；缺失必填字段、未知字段、`ENTRY_FORBIDDEN_FIELD`、`SITE_PAGE_*` 会以带 `file`/`field` 的诊断报出，而不是 Astro 的 `InvalidContentEntryDataError`；同一对象的多个未知字段按 key 拆成多条 `SCHEMA` 诊断（`field` 如 `description`、`extra`）。`_examples/` 使用同一 validator 但不参与路由；同一路径下同名不同扩展名（含 `_examples`）在 prepare 阶段报重复内容 id。
- **契约检查**：Astro 配置钩子与 CLI 都会生成 `src/generated/registry.ts`，`astro check` 检查模板 Props、组件实现与覆盖是否满足契约；`pnpm validate` 与 `pnpm check:examples` 都调用 `scripts/validate.ts`（→ `astro sync`），复用同一 preflight。
- **内容集合类型**：`content.config.ts` 使用 `entrySchema`/`sitePageSchema` 的联合 schema；`getCollection('content')` 得到类型化数据而不是 `any`。
- **测试**：151 个 Vitest 用例（16 个测试文件），覆盖时间小数秒/DST（含 DST gap→`TIME_FORMAT`、fall-back 有效）、slug 规则与 club/type 保留字、跨 type id 冲突、`ENTRY_IDENTITY`、GFM 脚注与引用式链接拒绝、结构资源匹配/歧义（含成员大小写）、meta 引用计数、导航省略空类型、附件静态 URL、站点页字段与 SEO 标题、未知字段拆分诊断、示例同名异扩展名重复、loader 真实 `astro sync` 诊断（6 个用例）与重复 id、registry 生成（额外站点模板/标识符去重）以及真实构建（`build-slice` 15 个用例：2 社团/3 type、17 页 = 16 仓库页 + about fixture、组件与模板覆盖、产物无测试钩子、GFM 表格/脚注渲染、示例/草稿/归档隔离、sitemap `<loc>` 与页面集合交叉核对、SEO；`build-base` 覆盖 base 路径与缺失 registry 自动重建）；`tests/contracts.typecheck.ts` 的类型级契约负例由 `pnpm check`/`astro check` 验证。

## 文档

- [设计基线](docs/DESIGN.md)
- [内容作者指南](docs/CONTENT_GUIDE.md)
- [资源指南](docs/ASSET_GUIDE.md)
- [模板指南](docs/TEMPLATE_GUIDE.md)
- [组件指南](docs/COMPONENT_GUIDE.md)

## 目录

```
src/
├── schemas/        # 契约：类型、条目、集合、资源、链接、meta、组件/模板 Props
├── lib/            # SiteModel、preflight、装配、路径、资源、MDX、loader、registry 生成
├── generated/      # 生成 registry（不手改）
├── site/           # 全站布局、模板、组件、partials、内容
├── clubs/          # 社团隔离单元
└── pages/          # 极薄路由 + sitemap/robots
docs/               # 设计基线与指南
scripts/            # registry 生成器、独立 preflight CLI
tests/              # 单元测试、错误样例、构建测试
```

## 已知边界

- 部署配置与 AI skills 不在本仓库范围（按设计暂停/移出范围）；没有 404 页面，`site` 仍是占位域名，部署前需要补配置。
- `_drafts/`、`_archive/` 不参与构建校验；`_examples/` 参与校验但不生成路由。当前仓库只预置了 `clubs/robotics/content/_drafts/`、`clubs/robotics/content/_examples/entries/`；`site/content/_drafts`、`site/content/_examples/pages`、`clubs/*/content/_archive`、`site/content/assets/shared` 未预置（按需创建；构建测试在临时副本中注入）。
- 富文本 club about 页不在 v1 范围（社团 about 使用 meta 简介、成员与链接）。
- 使用 `ClubLayout` 且页面内再渲染 `Hero` 的页面（社团主页、类型列表、条目详情）会输出两个 `<h1>`；尚未去重。
- 构建产物 `_astro/` 同时包含原图与优化图；页面只引用优化图（favicon 使用原图），未被引用的原图未清理。
- SEO description 复用页面/条目摘要或站点/社团简介，可能与页面可见摘要/简介重复；未拆分独立 SEO 文案。
- 当前 `src/**/content/` 全部是测试/演示用示例，替换为真实内容后需按实际社团、条目与资源重新校验。
