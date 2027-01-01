# 组件指南

> 角色与工作流：本指南面向仓库维护者，请先读 [维护者指南](users/maintainer.md)。全部文档入口见 [docs/README.md](README.md)。

## 两层契约

- **内容契约**（`src/schemas/component-props.ts`）：MDX 与模板写的 props，例如 `cover: ImageRef`、`to: LinkTarget`、`images: ImageRef[]`。
- **resolved 契约**：纯组件实现接收的值，例如 `cover: ResolvedImage`、`to: string`。它是内容契约的机械视图；不单独手写。

绑定层 `bindComponents({ components, assets, urls })` 把内容表转成每页的 `BoundComponents`（`assets` 是 `AssetResolverPort`，`urls` 是含 `resolve`/`resolveNav` 的 `LinkResolverPort`）；模板和 MDX 使用同一张表。`tests/bind-components.test.ts` 直接验证 `ImageRef`/`LinkTarget` 的绑定和 `Image` 尺寸透传。

## 新增全站组件

1. 在 `src/schemas/component-props.ts` 增加 Zod 内容 schema 与 resolved 映射。
2. 在 `src/site/components/{Name}.astro` 实现纯组件，`Props` 使用 `ComponentResolvedContracts['Name']`。
3. 运行 `pnpm check`；Astro 配置钩子会自动重新生成 registry，并双向断言实现与契约兼容（既不能少/错必填 prop，也不能收窄可选 prop 或要求额外必填 prop）。

## 社团组件

- **覆盖**：`clubs/{club}/components/{Name}.astro`，名称必须是已有全站组件；生成 registry 检查契约。
- **专属**：新名称可以放在 `clubs/{club}/components/`，但**不进组件表、不进 MDX**，只能被该社团模板直接 import。
- 覆盖只能换视觉/交互/可选默认值；不能删必填 prop、改类型或改语义。

## 生产组件不要留测试钩子

- 不要写仅用于测试/演示的 `data-*` 属性（如 `data-badge`、`data-external`、`data-gallery`、`data-timeline`、`data-tabs`、`data-code-block`、`data-cta`、`data-layout`、`data-table`、`data-field`、`data-template`、`data-template-override`），也不要硬编码社团名或测试文案（例如在 `Badge` 里追加“· 机器人社”）。
- 社团覆盖通过真实可见的 class 与样式体现：robotics 的 `Badge` 覆盖输出 `badge-robotics` 类，robotics 的 `club_activity` 覆盖在 `EventDetail` 外层使用 `activity-template--robotics` 类；样式写在覆盖实现自身的 scoped `<style>` 中，不再放进 `BaseLayout`。Astro 仍可能把样式打进共享 CSS，但只有带对应 class 的元素会命中。测试断言这些可见类名/文案，或在构建测试的临时副本里注入探针，而不是依赖生产代码里的标记。
- 组件自身的语义 class（如 `badge`、`gallery`、`card`）可以保留；不要把它们当作测试钩子。

## 内建边界组件

- `<Image>`：内容 props 为 `src`、`alt`、`caption?`、`width?`、`height?`；绑定层归一化为 `ImageRef` 并解析。本地非 SVG 走 Astro 图片优化；本地 SVG 以原图 URL 直出 `<img>`（保留可选 `width`/`height`）；外链走 `<img>`。
- `<Link>`：内容 props 为 `to: LinkTarget`；绑定层解析为 URL。
- 站点页与社团 about 富文本页使用同一组件表；社团 about 页的 `Image`/`Link` 按当前社团 scope 绑定（资源需 `club:`/`site:` 或外链，链接按当前社团解析）。
- `Card` / `CTA` 的 `to` 与 `Hero` 的 `actions[].to` 使用 `LinkTarget`，不是原始路径。`Hero` 内容契约新增可选 `headingLevel: 1 | 2`（默认 1）：模板中的 `Hero` 仍输出页面唯一的 `<h1>`，`headingLevel={2}` 输出 `<h2>`；MDX 正文中的 `<Hero>` 必须显式 `headingLevel={2}`（`MDX_HERO_HEADING`，省略或 `1` 均拒绝），页面唯一 `h1` 由模板提供。使用 `Hero` 的页面仍通过 `ClubLayout pageHeading={false}` 把社团名降为 `<p class="club-name">`；`BaseLayout` 为 `.hero-copy h1, .hero-copy h2` 提供同一标题样式。
- 图片策略：`cover`/`images` 使用 `ImageRef`；本地非 SVG 走 Astro 图片优化；本地 SVG 直通原图；外链走 `<img>`。

## 组件清单

`Hero`、`Card`、`Badge`、`Gallery`、`Image`、`Link`、`Timeline`、`MemberList`、`CodeBlock`、`CTA`、`Table`、`Tabs`（共 12 个）。

- `CodeBlock`：`{ code, language?, title? }`。
- `CTA`：`{ title, summary?, label?, to: LinkTarget }`。
- `Table`：`{ headers, rows, caption? }`，单元格为字符串。
- `Tabs`：`{ tabs: { label, content }[] }`，无脚本降级为 `<details>`。
- `Timeline`：`items` 为 `{ time, label, desc? }[]`；`time` 为 `HH:mm` 时输出 `<time datetime="HH:mm">`。

所有组件 props 必须是字面量；跳转相关字段（`to` 或 `actions[].to`）使用 `LinkTarget`，图片使用 `ImageRef`，未知字段会被严格对象 schema 拒绝。
