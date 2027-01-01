# 社团展示静态生成器

一个内容驱动的社团展示站点生成器：内容作者编辑条目与资源；维护者维护契约、模板、组件；构建产物是纯静态站点。这是设计基线 v2 的实现，覆盖页面模型、引用模型、校验接缝、SEO 与类型扩展。

## 快速开始

```bash
pnpm install
pnpm check    # 生成 registry → preflight（astro sync）→ astro check
pnpm build    # check + 静态构建
pnpm test     # 单元测试
pnpm dev      # 本地预览（Astro 配置钩子会自动生成 registry）
```

> 当前环境如果 pnpm store 不可写，安装时可加 `--store-dir /tmp/pnpm-store`。

## 当前实现

- **2 个社团**：`robotics`、`photography`。
- **3 个 type**：`activity`（MDX）、`workshop`（MDX）、`gallery`（YAML）；时间、排序、正文等能力放在 `content-types.ts` 的 registry 中，不散落在解析器里。
- **路径权威**：`club`、`type` 由目录推导，loader 在 `parseData` 之前注入；`meta.yaml` 不写 slug。
- **页面**：站点 index/about、社团 index/about、三个 type 的列表页与条目详情页，共 16 个静态页面；另有 `sitemap.xml` 与 `robots.txt`。
- **组件**：`Hero`、`Card`、`Badge`、`Gallery`、`Image`、`Link`、`Timeline`、`MemberList`、`CodeBlock`、`CTA`、`Table`、`Tabs`。
- **覆盖**：robotics 覆盖了 `Badge` 组件与 `club_activity` 模板；photography 使用全站 fallback。站点模板 `index`/`about` 不允许被社团覆盖。
- **MDX 注入**：同一段含 `<Badge>` 的 MDX 在 robotics 落到覆盖实现，在 photography 落到全站实现。
- **资源**：条目私有、社团共享、全站共享；robotics logo 是共享结构资源；本地图走 Astro 图片优化；外链图用 `<img>`；附件走本地资源并在页面生成下载链接。
- **媒体与字段**：`tags`、`online`、`participants`、`duration`、`mapLink`、`videos`、`attachments` 均参与校验与渲染；`duration` 在有 `endAt` 时与时间差比对。
- **元信息与 SEO**：site / type / club / entry-page 四层；theme/SEO 可继承；导航与成员不继承；输出 canonical、favicon、`og:image`、`sitemap.xml`、`robots.txt`；`externalImageHosts` 与 `timezone` 可省略（默认允许任意 https、`Asia/Shanghai`）。
- **校验**：内容 loader 中执行 preflight；类型契约、MDX 子集、资源引用、时间/时长、结构化资源、导航、孤儿资源、共享计数、模板/组件存在性；`_examples/` 使用同一 validator 但不参与路由。
- **契约检查**：Astro 配置钩子与 CLI 都会生成 `src/generated/registry.ts`，`astro check` 检查模板 Props、组件实现与覆盖是否满足契约。
- **内容集合类型**：`content.config.ts` 使用 `entrySchema`/`sitePageSchema` 的联合 schema；`getCollection('content')` 得到类型化数据而不是 `any`。
- **测试**：97 个 Vitest 用例，覆盖 preflight、装配、组件绑定、资源、MDX、SEO、示例、重复 id、真实构建与 base 路径构建；另有 `tests/contracts.typecheck.ts` 的类型级契约负例，由 `pnpm check`/`astro check` 验证。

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

- 部署配置与 AI skills 不在本仓库范围（按设计暂停/移出范围）。
- `_drafts/`、`_archive/` 不参与构建校验；`_examples/` 参与校验但不生成路由。
- 富文本 club about 页不在 v1 范围（社团 about 使用 meta 简介、成员与链接）。
