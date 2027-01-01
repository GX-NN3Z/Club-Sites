# 社团展示静态生成器

一个内容驱动的社团展示站点生成器：内容作者编辑条目与资源；维护者维护契约、模板、组件；构建产物是纯静态站点并部署到 Cloudflare Pages。这是设计基线 v2 的实现，覆盖页面模型、引用模型、校验接缝、SEO、类型扩展、角色文档、AI skills 与部署工作流。

## 快速开始

```bash
pnpm install          # 安装依赖，并通过 prepare 启用 .githooks（core.hooksPath）
pnpm check           # 生成 registry → preflight（astro sync）→ astro check
pnpm build           # check + 静态构建
pnpm validate        # 独立 preflight（scripts/validate.ts → astro sync）
pnpm check:examples  # validate 的别名：复用同一 preflight；示例始终参与校验
pnpm test            # 单元测试（Vitest）
pnpm dev             # 本地预览（Astro 配置钩子会自动生成 registry）
```

> 当前环境如果 pnpm store 不可写，安装时可加 `--store-dir /tmp/pnpm-store`。
> 构建时可用 `SITE_URL` 覆盖 `site`：未设置/空/纯空白回退 `https://example.com`；无 scheme 的裸主机（`example.org`、`example.org/base`、`example.org:8080`）自动补 `https://`；只接受 http/https，非法值或其它协议会报错（错误信息包含 `SITE_URL`）；返回规范化后的 URL（`URL.href`）。

## 提交前检查

`pnpm install` 会通过 `prepare` 执行 `scripts/install-git-hooks.mjs`，把 `core.hooksPath` 指向 `.githooks`；已有克隆可运行 `pnpm run hooks:install`。`.githooks/pre-commit` 依次执行：

1. **媒体检查**：`scripts/check-staged-media.ts` 检查暂存区新增/修改的图片与视频。只有 `.gitallowed` 中声明的扩展名（当前为 `.webp`、`.webm`、`.gif`、`.avif`、`.svg`，大小写不敏感）与精确列出的仓库存量例外文件可以直接提交；`.png`/`.jpg`/`.jpeg`/`.mp4`/`.mov` 等原始媒体会被拒绝，并打印对应文件的转码命令。示例：

   ```bash
   magick cover.png -quality 82 cover.webp
   ffmpeg -i clip.mp4 -c:v libvpx-vp9 -b:v 0 -crf 32 -c:a libopus -b:a 96k clip.webm
   ```

   转码后替换页面引用、删除原文件并重新 `git add`。确需保留原文件时，把**精确路径**加入 `.gitallowed` 并与媒体文件一起暂存，在提交说明中写明原因；新增例外同时更新 `docs/ASSET_GUIDE.md`。该策略只约束 Git 中的媒体文件，不改变内容契约支持的图片格式。

2. **文件大小**：`scripts/check-staged-size.ts` 读取暂存区 blob 的实际字节数；任何文件达到或超过 25 MiB（26,214,400 字节）都会被拒绝，以满足 Cloudflare Pages 与 GitHub Pages 的单文件部署限制。`.gitallowed` 只豁免媒体格式，不豁免大小限制；请压缩、转码或外置后重新 `git add`。检查使用暂存版本，未暂存修改不会影响判定。
3. **格式化**：`lint-staged` 对暂存的 `astro`/`cjs`/`css`/`js`/`json`/`jsx`/`md`/`mdx`/`mjs`/`ts`/`tsx`/`yaml`/`yml` 文件运行 `prettier --write --ignore-unknown` 并重新暂存；未暂存的修改不会被带入提交。配置见 `.prettierrc.json`、`.prettierignore` 与 `.lintstagedrc.json`。`pnpm format` 可手动格式化整个仓库。Prettier 忽略构建产物、生成文件、锁文件、故意损坏的夹具以及 `_drafts/`/`_archive/`；钩子不替代 `pnpm check`/`pnpm test`。`--no-verify` 可以绕过钩子，正常流程不应使用。

## GitHub 自动化

仓库在 `.github/` 下提供 CI、CodeQL、Dependabot、Deploy 与 PR 模板配置，行为规范见 [GitHub 自动化规范](spec/spec-process-cicd-repository-automation.md)：

- **CI**：push/PR 到 `main`、每周一 UTC 02:17 和手动触发；安装冻结的 pnpm 依赖后执行 `pnpm check`、`pnpm test` 与 `pnpm build`。
- **CodeQL**：push/PR 到 `main`、每周一 UTC 02:23 和手动触发；扫描 `javascript-typescript`，结果上传到 GitHub code scanning。
- **Dependabot**：每周一 09:00（Asia/Shanghai）检查 `npm` 与 `github-actions`；minor/patch 版本更新按生态分组，每个生态最多 5 个未合并的版本更新 PR，major 更新单独处理；安全更新在仓库设置中启用后独立触发，不受该周计划限制。
- **Deploy（Cloudflare Pages）**：push `main` 或 `main` 上的手动触发时，先执行 `pnpm test` 与 `pnpm build`，再用 `cloudflare/wrangler-action@v4` 把 `dist/` 部署到生产分支 `main`；同仓库、非 Dependabot 的 PR 触发预览部署，并在 PR 上创建或更新同一条预览评论（fork 与 Dependabot PR 跳过预览）。部署前检查 `SITE_URL`、`CF_PAGES_PROJECT`、`CLOUDFLARE_ACCOUNT_ID` 与 `CLOUDFLARE_API_TOKEN` 非空；预览走 Cloudflare Access（维护者用 Cloudflare 账号；内容审查者/PR 提交者用邮箱 One-time PIN 白名单，白名单由维护者手动维护）。

CodeQL 需要仓库允许 code scanning（公开仓库，或私有仓库启用 GitHub Advanced Security）；Dependabot 与安全更新还需要在 GitHub 仓库设置中启用对应功能。工作流默认只读，只有 CodeQL 任务拥有上传扫描结果所需的 `security-events: write`，预览任务拥有发布/更新 PR 评论所需的 `pull-requests: write`。部署还需要在 GitHub 仓库 Settings → Secrets and variables → Actions 配置 `CF_PAGES_PROJECT`、`CLOUDFLARE_ACCOUNT_ID`、`SITE_URL` 变量与 `CLOUDFLARE_API_TOKEN` secret；Cloudflare Pages 项目（Direct Upload，生产分支 `main`）、预览 Access 策略与邮箱白名单，以及 `main` 分支保护需在外部手工配置。

## 当前实现

- **内容全部是测试/演示用示例**：`src/**/content/` 下的 2 个社团（`robotics`、`photography`）、3 个 type、条目、站点页、社团 about 页与资源都用于验证实现，不是待部署的生产内容；`astro.config.ts` 的 `site` 默认 `https://example.com`（可用 `SITE_URL` 覆盖）；已提供 404 页。
- **文档与 AI skills**：`docs/README.md` 是按角色/主题的文档索引；`docs/users/{maintainer,content-creator,reviewer}.md` 是三类角色流程；`.agents/skills/` 提供 5 个 skill（主 skill 为 `club-site`），根 `AGENTS.md` 是 Agent 入口；`tests/skills.test.ts` 校验 skills frontmatter/名称/主索引/入口指针。
- **部署**：`deploy.yml` 提供 Cloudflare Pages 生产部署与 PR 预览；所需 Cloudflare/GitHub 外部配置见“GitHub 自动化”与 spec；当前 checkout 没有 remote 与 CF 凭据，未在真实 CF 项目上验证部署。
- **3 个 type**：`activity`（MDX）、`workshop`（MDX）、`gallery`（YAML）；时间、排序、正文等能力放在 `content-types.ts` 的 registry 中，不散落在解析器里。
- **路径权威与 ID/slug**：`club`、`type` 由目录推导；loader 先注入路径派生字段并跑 preflight，再 `parseData`。条目 id 在社团内跨 type 唯一（`ENTRY_ID_COLLISION`），私有资源目录 `assets/entries/{id}/` 因此归该社团唯一 id 所有；slug 只在 `(club, type)` 内查重。slug 允许 Unicode 字母/数字与 `-`、`_`、`.`，不能以 `.`/`_` 开头，禁止 `/`、`\`、空白、控制/格式字符、空串、`.`/`..`；不静默 trim。club 目录 slug 保留 `about`、`404`、`index.html`、`404.html`、`sitemap.xml`、`robots.txt`（`index` 允许；保留字在规范化后检查，`SITEMAP.XML`、`404.HTML` 也拒绝），type URL 段保留 `about`/`index`/`404`/`index.html`/`404.html`/`sitemap.xml`/`robots.txt`，type key 只保留 `index`；条目 id/slug 不保留，可以叫这些名字。
- **站点页 frontmatter**：`title`、`summary?`、`cover?`、`tags?`、`order?`、`slug?`、`theme?`、`seo?`；原 `description` 已移除，改用 `summary`（作为 SEO description 回退）。站点页路由固定 `/`、`/about`；`slug` 只校验格式；`cover` 按 site scope 校验（只校验不渲染）。
- **社团 about 富文本**：可选文件 `clubs/{club}/content/pages/about.(md|mdx)`（`.md` 纯 Markdown、`.mdx` 可写组件；仓库 robotics 用 `about.mdx`、photography 用 `about.md`）；不存在时回退 meta 简介/成员/关联链接。frontmatter `kind:'club-page'`、`page:'about'`、`club` 由路径派生，`title` 必填，`summary?`/`cover?`/`tags?`/`order?`/`slug?`/`theme?`/`seo?`（`description` 不允许）；正文使用同一组件表，资源 scope 为当前社团（裸名不允许，需 `club:`/`site:` 或外链），`<Link>` 按当前社团解析；`title`/`summary`/`theme`/`seo` 覆盖 club 默认，无文件时标题回退 `关于 {club.name}`、无文件或 `summary` 为空时 description 回退 `club.intro`；`cover`、正文 `<Image>`、`seo.ogImage` 计入共享内容引用方（`_examples` 不计）；`club_about` 保留 `<h2>关于 {club.name}</h2>`、intro、成员与关联链接并渲染可选正文。
- **页面与 404**：站点 index/about、社团 index/about、三个 type 的列表页与条目详情页，共 16 个静态应用页面（当前仓库 sitemap 为 16 个应用页）；另有 `404.html`、`sitemap.xml` 与 `robots.txt`。404 使用 `not_found` 模板，固定 `noindex`、无 canonical、不进入 sitemap；sitemap 复用 `model.routes` 并排除 `not-found`。构建测试在临时副本注入 `about` fixture 后断言 17 个应用页面（16 个仓库页 + 1 个 about 页）以及独立 `404.html`（测试副本 sitemap 17 个应用页、不含 404）。
- **标题层级**：每个输出页面（含 404）恰好一个 `<h1>` 且 h1–h6 不跳级。`ClubLayout` 的 `pageHeading` 在有 `Hero` 的页面（社团主页、类型列表、条目详情）传 `false`，社团名降为 `<p class="club-name">`；`club_about` 保留布局的 `<h1>`；类型列表增加 `<h2>全部{pluralLabel}</h2>`；正文禁止 h1、标题从 `##` 开始且不得跳级，MDX 中的 `<Hero>` 必须 `headingLevel={2}`（模板 Hero 仍默认 h1，`Hero` 新增可选 `headingLevel: 1|2`）。
- **组件**：`Hero`、`Card`、`Badge`、`Gallery`、`Image`、`Link`、`Timeline`、`MemberList`、`CodeBlock`、`CTA`、`Table`、`Tabs`（共 12 个）。
- **覆盖**：robotics 覆盖了 `Badge` 组件与 `club_activity` 模板；photography 使用全站 fallback。站点模板 `index`/`about`/`not_found` 不允许被社团覆盖；`src/site/templates/` 中契约之外的模板会报 `TEMPLATE_UNKNOWN` 并在 registry 生成阶段被拒绝。生产模板/组件不含测试钩子或硬编码社团名；覆盖用视觉类（`badge-robotics`、`activity-template--robotics`）除外，样式写在覆盖实现自身的 scoped `<style>`（Astro 仍可能把样式打进共享 CSS，但只有带对应 class 的元素命中）。
- **MDX 注入**：同一段含 `<Badge>` 的 MDX 在 robotics 落到覆盖实现，在 photography 落到全站实现。Markdown/MDX 启用 GFM（表格、任务列表、删除线、autolink、脚注）；普通引用式链接/定义与 Markdown 图片仍禁止。正文拒绝 h1（`MDX_H1`），正文标题从 `##` 开始且不得跳级（`MDX_HEADING_SKIP`），正文中的 `<Hero>` 必须 `headingLevel={2}`（`MDX_HERO_HEADING`，省略或 `1` 拒）。
- **资源**：条目私有、社团共享、全站共享；robotics logo 是共享结构资源；本地非 SVG 图走 Astro 图片优化，本地 SVG 以 `<img>` 直通原图 URL，外链图用 `<img>`；非图片附件经 `?url&no-inline` 输出为 `/_astro/...` 静态文件，图片附件回退到图片 metadata 的 `src`，页面用 `<a href download>` 下载；构建测试断言 `_astro/` 中每个文件都被 HTML 引用，不再保留未引用的原图副本。结构资源按精确约定匹配（`logo.*`/`banner.*`/`default-cover.*` 单扩展名；`members/{id}.*` 按最后一个点分扩展名与精确 id；`brand/` 前缀大小写不敏感、`brand/icon.*` 作为 favicon、`brand/og.png` 作为默认 og:image），同名歧义：固定名/brand 按大小写不敏感的 stem，`members/` 因成员 id 大小写敏感而按大小写敏感 stem（`members/Foo.png` + `members/foo.png` 不冲突，`members/Foo.png` + `members/Foo.PNG` 冲突），报 `STRUCTURAL_AMBIGUOUS`；site/club meta 中的 `seo.ogImage`/`members[].avatar` 只校验、不计入共享内容引用方；条目、站点页与社团 about 页 frontmatter 的 `seo.ogImage`（以及社团 about 页的 `cover`/正文 `<Image>`）计入内容引用方。
- **导航**：站点/社团 `nav` 中指向没有已发布条目的 `(club, type)` 的 `type-list` 项自动省略（不报错）；不存在的 club/entry、缺 club 等其它无效目标仍报 `LINK_TARGET`。正文/组件中的显式 `type-list` 链接保持严格校验。`LinkResolverPort` 公开 `resolve` 与 `resolveNav`，导航省略使用 `resolveNav`。
- **时间**：`startAt`/`endAt` 支持小数秒；本地时间带非零毫秒不会错位；DST spring-forward gap 中不存在的本地时间报错；fall-back 歧义时间取较早时刻。
- **媒体与字段**：`tags`、`online`、`participants`、`duration`、`mapLink`、`videos`、`attachments` 均参与校验与渲染；`duration` 在有 `endAt` 时与时间差比对。
- **元信息与 SEO**：site / type / club / entry-page 四层；theme/SEO/noindex 可继承；导航与成员不继承；输出 canonical、favicon、`og:image`、`sitemap.xml`、`robots.txt`；`externalImageHosts` 与 `timezone` 可省略（默认允许任意 https、`Asia/Shanghai`）；SEO 标题默认值按页面类型区分（社团 about 无富文本页为 `关于 {club.name} · 站点名`，有富文本页时用其 `title`；类型列表为 `{club.name}{types.yaml 的 label} · 站点名`，404 为 `页面不存在 · 站点名`）；站点页/条目 `summary` 是 description 回退（`seo.description` 优先），club about 有富文本页时用页 `summary`（空/缺省回退社团简介），type-list 为 `{club.name}：{meta.intro || meta.listIntro}`（`intro: ''` 视为缺失，回退 `listIntro`；Hero 副标题同样回退），17 个应用页 description 唯一；默认 `og:image` 为 `site:brand/og.png`（1200×630 栅格 PNG），favicon 仍为 `brand/icon.svg`。
- **预置夹具**：site 的 `_drafts`、`_examples/pages`、`assets/brand/og.png`、`assets/shared/site-cover.png`，robotics 的 `_drafts`、`_examples/entries`、`_examples/pages`、`_archive`，以及 robotics 的 `content/pages/about.mdx`、photography 的 `content/pages/about.md` 已随仓库提供；两个站点页的 `cover` 引用 `site:shared/site-cover.png`（只校验不渲染，作为该共享图片的 2 个内容引用方，不触发 SHARED 警告）；`clubs/photography` 未预置 `_drafts`、`_archive`、`_examples` 这些可选目录。
- **校验**：内容 loader 先基于原始 frontmatter 跑 preflight，再 `parseData` 写 store；类型契约、MDX 子集（GFM、正文标题层级、Hero headingLevel）、资源引用、时间/时长、结构资源、导航、孤儿资源、共享计数、模板/组件存在性与额外模板；缺失必填字段、未知字段、`ENTRY_FORBIDDEN_FIELD`、`SITE_PAGE_*`、`CLUB_PAGE_*` 会以带 `file`/`field` 的诊断报出，而不是 Astro 的 `InvalidContentEntryDataError`；同一对象的多个未知字段按 key 拆成多条 `SCHEMA` 诊断（`field` 如 `description`、`extra`）。非 about 的 `clubs/*/content/pages/*.(md|mdx)`（含 `_examples/pages`）由 loader 放行后由 `SiteModel` 报 `CONTENT_UNKNOWN`。`_examples/` 使用同一 validator 但不进入 store/路由/引用计数；同一路径下同名不同扩展名（含 `_examples`）在 prepare 阶段报重复内容 id。
- **契约检查**：Astro 配置钩子与 CLI 都会生成 `src/generated/registry.ts`，`astro check` 检查模板 Props、组件实现与覆盖是否满足契约；配置钩子在生成 registry 前只按 `.mdx` 来源清理过期的 `.astro/content-modules*.mjs` 缓存（`.md` 不在该映射中；缓存缺少当前 `.mdx` 或残留已删除/改名 `.mdx` 键时删除整份缓存），避免 `UnknownContentCollectionError` 或 Vite 解析失败；`pnpm validate` 与 `pnpm check:examples` 都调用 `scripts/validate.ts`（→ `astro sync`），复用同一 preflight。
- **内容集合类型**：`content.config.ts` 使用 `entrySchema`/`sitePageSchema`/`clubPageSchema` 的联合 schema；`getCollection('content')` 得到类型化数据而不是 `any`。
- **测试**：238 个 Vitest 用例（27 个测试文件），覆盖时间小数秒/DST（含 DST gap→`TIME_FORMAT`、fall-back 有效）、slug 规则与 club/type 保留字（含 `404`/`index.html`/`404.html`）、跨 type id 冲突、`ENTRY_IDENTITY`、GFM 脚注与引用式链接拒绝、MDX 正文 h1/标题跳级/Hero `headingLevel={2}`、结构资源匹配/歧义（含成员大小写）、meta 引用计数、导航省略空类型、附件静态 URL、站点页/社团 about 页字段、非 about 社团 pages 的 `CONTENT_UNKNOWN`、未知字段拆分诊断、示例同名异扩展名重复、loader 真实 `astro sync` 诊断（10 个用例，含社团 about 页 `CLUB_PAGE_IDENTITY`/缺失 `title`/禁写 `type` 与非 about `CONTENT_UNKNOWN`）与重复 id、registry 生成（额外站点模板/标识符去重、`not_found` 必填/不可覆盖）、`SITE_URL` 解析、`.mdx` `content-modules` 过期/残留键清理、以及真实构建（`build-slice` 22 个用例：2 社团/3 type、17 个应用页 = 16 仓库页 + about fixture、独立 `404.html`、组件与模板覆盖、产物无测试钩子（扫描含 404）、夹具存在性、GFM 表格/脚注渲染（`data-footnotes`/`data-footnote-backref`）、图片附件 metadata URL 下载、社团 about 富文本（Badge 覆盖/优化图/Link/成员/关联链接/标题与 description/示例不外泄，robotics `.mdx` 与 photography `.md` 均构建）、每页唯一 `<h1>` 且标题层级不跳级、17 个应用页 description 唯一、og PNG、`_astro` 文件全部被 HTML 引用、404 noindex/无 canonical/不入 sitemap、示例/草稿/归档隔离、sitemap `<loc>` 与页面集合交叉核对、无 SHARED 警告；`build-base` 3 个用例覆盖 base 路径、缺失 registry 自动重建与 base-aware 404）；`path-policy` 7、`mdx-validate` 14、`site-model` 57（含 SEO `ogImage`/正文图 owner 等）、`assemble-page` 25（含空 `intro` 回退、无富文本/富文本 club about），新增 `preflight-coverage`（6）、`preflight-wiring`（5）、`ordering`（2）、`asset-scan`（1）、`seo-noindex`（3）、`site-url`（4）、`club-pages`（5）、`content-modules-guard`（7）共 8 个文件 33 个用例，`git-media-policy`（5）覆盖 `.gitallowed` 的扩展名/精确路径匹配、仓库现有媒体均可提交以及转码提示，`git-size-policy`（3）覆盖 25 MiB 边界、超限提示与仓库现有文件均在限制内，`skills`（4）覆盖 `.agents/skills` 的 frontmatter、名称、主索引与 `AGENTS.md` 入口；`tests/contracts.typecheck.ts` 的类型级契约负例由 `pnpm check`/`astro check` 验证。

## 文档

- [文档索引](docs/README.md)
- [仓库维护者](docs/users/maintainer.md)
- [内容创作者](docs/users/content-creator.md)
- [内容审查者](docs/users/reviewer.md)
- [设计基线](docs/DESIGN.md)
- [内容作者指南](docs/CONTENT_GUIDE.md)
- [资源指南](docs/ASSET_GUIDE.md)
- [模板指南](docs/TEMPLATE_GUIDE.md)
- [组件指南](docs/COMPONENT_GUIDE.md)
- [GitHub 自动化规范](spec/spec-process-cicd-repository-automation.md)
- [Agent 入口](AGENTS.md)（主 skill：`.agents/skills/club-site/SKILL.md`）

AI 助手可从 `AGENTS.md` 或 `.agents/skills/` 进入：主 skill `club-site` 给出项目结构、skills 索引与分支/PR/审查/部署约束；`add-content-type`、`create-content`、`manage-clubs-and-entries`、`add-component` 分别对应新增内容 type、按 type 创建内容、管理社团与条目、添加组件。

## 目录

```
.agents/skills/     # 项目级 AI skills（主 skill 为 club-site）
AGENTS.md           # Agent 入口（主 skill、文档与流程约束）
.githooks/          # pre-commit：媒体检查 + 25 MiB 上限 + lint-staged/Prettier
.gitallowed         # 允许直接提交的媒体扩展名与存量例外路径
.github/            # CI/CodeQL/Deploy 工作流、Dependabot 与 PR 模板
src/
├── schemas/        # 契约：类型、条目、集合、资源、链接、meta、组件/模板 Props
├── lib/            # SiteModel、preflight、装配、路径、资源、MDX、loader、registry 生成
├── generated/      # 生成 registry（不手改）
├── site/           # 全站布局、模板、组件、partials、内容
├── clubs/          # 社团隔离单元
└── pages/          # 极薄路由 + sitemap/robots
docs/               # 文档索引、角色文档、设计基线与主题指南
scripts/            # registry 生成器、独立 preflight CLI、Git 钩子与媒体检查
spec/               # GitHub 自动化工作流规范
tests/              # 单元测试、错误样例、构建测试
```

## 已知边界

- 部署工作流、角色文档与 AI skills 已加入；Cloudflare Pages 项目（Direct Upload、生产分支 `main`）、预览 Access 策略/邮箱白名单、仓库变量 `SITE_URL`/`CF_PAGES_PROJECT`/`CLOUDFLARE_ACCOUNT_ID`、secret `CLOUDFLARE_API_TOKEN` 与 GitHub `main` 分支保护仍需在外部手工配置。当前 checkout 没有 remote 与 CF 凭据，部署工作流未在真实 CF 项目上验证。
- 生产与预览构建都使用仓库变量 `SITE_URL`；`site` 未设置时本地/开发构建仍回退 `https://example.com`，但部署工作流会在构建前拒绝空 `SITE_URL`。预览由 Cloudflare 默认 `noindex` 与 Access 保护，访问者为维护者 Cloudflare 账号或维护者手动加入 Access 白名单的邮箱（One-time PIN）。
- 内容审查者可能没有 GitHub 账号或 write 权限；其内容审查结论由维护者在 PR 记录，GitHub 必需批准只认有 write 权限者，维护者负责技术审查与合并。
- 同仓库 write 协作者被视为受信任：预览工作流会运行 PR 分支上的 workflow 与构建代码，并可访问部署 secrets；只应把 write 权限授予可信创作者，维护者需审查工作流/构建脚本改动；fork 与 Dependabot PR 跳过预览。
- 仓库按公开仓库使用：PR 与 PR 评论（包括 workflow 自动贴出的预览链接评论）对公众可见；预览内容本身由 Cloudflare Access 保护。不要在 PR 描述/评论中写邮箱、Access 白名单、token 或其他敏感信息。
- `_drafts/`、`_archive/` 不参与构建校验；`_examples/` 参与校验但不进入 store/路由/引用计数。仓库已预置 site 的 `_drafts`、`_examples/pages`、`assets/brand/og.png`、`assets/shared/site-cover.png`，robotics 的 `_drafts`、`_examples/entries`、`_examples/pages`、`_archive`，以及 robotics 的 `content/pages/about.mdx`、photography 的 `content/pages/about.md`；`clubs/photography` 未预置 `_drafts`、`_archive`、`_examples` 这些可选目录。
- frontmatter 层面的资源/时间等错误诊断带 `file`/`field`（资源类另外带 `ref`），但当前没有行号；MDX 诊断带行号。
- 外链图片的 `width`/`height` 可选，不强制填写。
- SEO description 由 `summary`/`intro`/`listIntro` 派生，只保证跨页唯一，未拆分独立 SEO 文案。
- 当前 `src/**/content/` 全部是测试/演示用示例，替换为真实内容后需按实际社团、条目与资源重新校验。
