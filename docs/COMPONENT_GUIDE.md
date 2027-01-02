# 组件指南

> 角色与工作流：本指南面向仓库维护者，请先读 [维护者指南](users/maintainer.md)。全部文档入口见 [docs/README.md](README.md)。

## 两层契约

- **内容契约**（`src/schemas/component-props.ts`）：MDX 与模板写的 props，例如 `cover: ImageRef`、`to: LinkTarget`、`images: ImageRef[]`。当前 13 个全站组件的契约以该文件为准。
- **resolved 契约**：纯组件实现接收的值，例如 `cover: ResolvedImage`、`to: string`。它是内容契约的机械视图；不单独手写。

绑定层 `bindComponents({ components, assets, urls })` 把内容表转成每页的 `BoundComponents`（`assets` 是 `AssetResolverPort`，`urls` 是含 `resolve`/`resolveNav` 的 `LinkResolverPort`）；模板和 MDX 使用同一张表。`tests/bind-components.test.ts` 直接验证 `ImageRef`/`LinkTarget` 的绑定和 `Image` 尺寸透传。

## 样式与脚本约定

- 全站组件的**基础样式**集中在 `src/site/styles/components.css`（由 `BaseLayout` 引入）；组件 `.astro` 文件保留语义 class、结构与必要脚本，不再各自堆放全局样式。
- 页面级主题变量、布局与 `.prose` 等在 `src/site/styles/site.css`；组件用 `--color-primary`、`--color-accent`、`--color-on-primary` 等主题变量适配站点/社团主题色。
- 只有 `Gallery`、`Tabs` 带 Astro `<script>` 做渐进增强；脚本不引入框架，无 JS 时页面仍可使用（见下方组件说明）。

## 新增全站组件

1. 在 `src/schemas/component-props.ts` 增加 Zod 内容 schema 与 resolved 映射。
2. 在 `src/site/components/{Name}.astro` 实现纯组件，`Props` 使用 `ComponentResolvedContracts['Name']`，样式写入 `src/site/styles/components.css`。
3. 运行 `pnpm check`；Astro 配置钩子会自动重新生成 registry，并双向断言实现与契约兼容（既不能少/错必填 prop，也不能收窄可选 prop 或要求额外必填 prop）。

## 社团组件

- **覆盖**：`clubs/{club}/components/{Name}.astro`，名称必须是已有全站组件；生成 registry 检查契约。
- **专属**：新名称可以放在 `clubs/{club}/components/`，但**不进组件表、不进 MDX**，只能被该社团模板直接 import。
- 覆盖只能换视觉/交互/可选默认值；不能删必填 prop、改类型或改语义。
- 当前仓库没有 `src/clubs/`；覆盖示例见测试夹具 `tests/fixtures/site/clubs/robotics/components/Badge.astro`。

## 生产组件不要留测试钩子

- 不要写仅用于测试/演示的 `data-*` 属性（如 `data-badge`、`data-external`、`data-gallery`、`data-timeline`、`data-tabs`、`data-code-block`、`data-cta`、`data-layout`、`data-table`、`data-field`、`data-template`、`data-template-override`），也不要硬编码社团名或测试文案（例如在 `Badge` 里追加“· 机器人社”）。
- 社团覆盖通过真实可见的 class 与样式体现：夹具 `tests/fixtures/site/clubs/robotics/components/Badge.astro` 输出 `badge-robotics` 类，`.../templates/club_activity.astro` 在 `EventDetail` 外层使用 `activity-template--robotics` 类；样式写在覆盖实现自身的 scoped `<style>` 中，不再放进 `BaseLayout`。Astro 仍可能把样式打进共享 CSS，但只有带对应 class 的元素会命中。测试断言这些可见类名/文案，或在构建测试的临时副本里注入探针，而不是依赖生产代码里的标记。
- 组件自身的语义 class（如 `badge`、`gallery`、`card`）可以保留；不要把它们当作测试钩子。

## 内建边界组件

- `<Image>`：内容 props 为 `src`、`alt`、`caption?`、`width?`、`height?`；绑定层归一化为 `ImageRef` 并解析。本地非 SVG 走 Astro 图片优化；本地 SVG 以原图 URL 直出 `<img>`（保留可选 `width`/`height`）；外链走 `<img>`。
- `<Link>`：内容 props 为 `to: LinkTarget`；绑定层解析为 URL，输出带 `content-link` 语义类的内联链接。
- 站点页与社团 about 富文本页使用同一组件表；社团 about 页的 `Image`/`Link` 按当前社团 scope 绑定（资源需 `club:`/`site:` 或外链，链接按当前社团解析）。
- `Card` / `CTA` 的 `to` 与 `Hero` 的 `actions[].to` 使用 `LinkTarget`，不是原始路径。`Hero` 内容契约有可选 `headingLevel: 1 | 2`（默认 1）：模板中的 `Hero` 仍输出页面唯一的 `<h1>`，`headingLevel={2}` 输出 `<h2>`；MDX 正文中的 `<Hero>` 必须显式 `headingLevel={2}`（`MDX_HERO_HEADING`，省略或 `1` 均拒绝），页面唯一 `h1` 由模板提供。使用 `Hero` 的页面通过 `ClubLayout pageHeading={false}` 让布局不自带 `<h1>`。
- `Hero` 支持可选背景图：`background`（`ImageRef`）、`backgroundSize`（`cover` / `contain` / `auto`，默认 `cover`）、`backgroundPosition`（`center` / 四边 / 四角，默认 `center`）、`backgroundMaxWidth` / `backgroundMaxHeight`（CSS 长度，可选限制大小）、`backgroundOpacity`（0–1）。背景图放在 `aria-hidden` 的装饰层里，纯装饰用途可把 `alt` 写成空串；`backgroundSize="auto"` 映射为 `object-fit: scale-down`，不会放大原图。带背景图时 Hero 叠加主题色渐变遮罩以保证文字对比度。
- 图片策略：`cover`/`images` 使用 `ImageRef`；本地非 SVG 走 Astro 图片优化；本地 SVG 直通原图；外链走 `<img>`。

## 本地组件调试页

`pnpm dev` 后在浏览器打开 `/dev/components`，可以在同一页查看全部 13 个全站组件的渲染效果。该页由 `src/pages/dev/[slug].astro` 提供，`getStaticPaths` 只在 `import.meta.env.MODE === 'development'` 时返回路径，因此不会进入生产构建、sitemap 或测试构建。它直接按 resolved props 渲染组件，不经过内容契约校验；新增或修改组件后可以用它做本地视觉与交互检查。

## 组件清单

`Hero`、`Card`、`ClubCard`、`Badge`、`Gallery`、`Image`、`Link`、`Timeline`、`MemberList`、`CodeBlock`、`CTA`、`Table`、`Tabs`（共 13 个）。

- `Hero`：`{ title, subtitle?, cover?, background?, backgroundSize?, backgroundPosition?, backgroundMaxWidth?, backgroundMaxHeight?, backgroundOpacity?, headingLevel?, actions? }`；全宽 primary 主题色块，标题/副标题/动作/封面，可选图片背景（自适应或限制大小）；`headingLevel` 默认 1。动作渲染为 `nav[aria-label="页面动作"]`。
- `Card`：`{ title, summary?, cover?, to, meta? }`；海报/索引卡版式，标题为 `<h3>` 链接。
- `ClubCard`：`{ name, intro, logo?, meta?, action?, to }`；左侧直接显示社团 logo（宽度随图形自适应、限制高度；无 logo 用名称首字），右侧 `h2` 社团名 + 简介 + 可选只读数据 chips（`meta`）与可选按钮（`action: { label, to }`）。社团名与按钮可点，卡片其余区域不整体可点；不接收社团主题色，使用当前页面主题。适合社团列表页，也可在 MDX 中手写字面量 props 使用。
- `Badge`：`{ text, variant? }`，`variant` 取 `default` / `accent` / `success`；印章式标签。
- `Gallery`：`{ images, columns? }`；接触印样网格 + 原生 `<dialog>` 灯箱。无 JS 时每张图仍是可点链接（`<a>` 包住 `<Image>`，新标签打开原图）；有 JS 时点击打开灯箱，可用关闭按钮或点击背景关闭，带 `aria-label`。`caption` 保留。
- `Image`：`{ src, alt, caption?, width?, height? }`；`<figure>` + 可选 `figcaption`。
- `Link`：`{ to }`；内联站内/外链。
- `Timeline`：`items` 为 `{ time, label, desc? }[]`；`time` 为 `HH:mm` 时输出 `<time datetime="HH:mm">`，否则只输出文本；渲染为有序列表。
- `MemberList`：`members` 为 `{ name, role?, avatar? }[]`；成员名录，无头像时显示姓名首字。
- `CodeBlock`：`{ code, language?, title? }`；纸面代码块，`<pre tabindex="0">` 可横向滚动。
- `CTA`：`{ title, summary?, label?, to }`，`label` 默认“了解更多”；标题为 `<h2>`，说明 + 行动区。
- `Table`：`{ headers, rows, caption? }`，单元格为字符串；外层横向滚动区域（`role="region"`、`tabindex="0"`），支持 `caption`。
- `Tabs`：`{ tabs: { label, content }[] }`；无 JS 时降级为 `<details>`（标签以非标题文本出现，内容按顺序可读）；有 JS 时增强为可访问的 `tablist`/`tabpanel`，支持点击、`ArrowLeft`/`ArrowRight`/`Home`/`End` 键盘操作与 `aria-selected`，不引入标题层级跳级。

所有组件 props 必须是字面量；跳转相关字段（`to` 或 `actions[].to`）使用 `LinkTarget`，图片使用 `ImageRef`，未知字段会被严格对象 schema 拒绝。
