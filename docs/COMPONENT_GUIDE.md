# 组件指南

## 两层契约

- **内容契约**（`src/schemas/component-props.ts`）：MDX 与模板写的 props，例如 `cover: ImageRef`、`to: LinkTarget`、`images: ImageRef[]`。
- **resolved 契约**：纯组件实现接收的值，例如 `cover: ResolvedImage`、`to: string`。它是内容契约的机械视图；不单独手写。

绑定层 `bindComponents` 把内容表转成每页的 `BoundComponents`；模板和 MDX 使用同一张表。`tests/bind-components.test.ts` 直接验证 `ImageRef`/`LinkTarget` 的绑定和 `Image` 尺寸透传。

## 新增全站组件

1. 在 `src/schemas/component-props.ts` 增加 Zod 内容 schema 与 resolved 映射。
2. 在 `src/site/components/{Name}.astro` 实现纯组件，`Props` 使用 `ComponentResolvedContracts['Name']`。
3. 运行 `pnpm check`；Astro 配置钩子会自动重新生成 registry，并双向断言实现与契约兼容（既不能少/错必填 prop，也不能收窄可选 prop 或要求额外必填 prop）。

## 社团组件

- **覆盖**：`clubs/{club}/components/{Name}.astro`，名称必须是已有全站组件；生成 registry 检查契约。
- **专属**：新名称可以放在 `clubs/{club}/components/`，但**不进组件表、不进 MDX**，只能被该社团模板直接 import。
- 覆盖只能换视觉/交互/可选默认值；不能删必填 prop、改类型或改语义。

## 内建边界组件

- `<Image>`：内容 props 为 `src`、`alt`、`caption?`、`width?`、`height?`；绑定层归一化为 `ImageRef` 并解析。
- `<Link>`：内容 props 为 `to: LinkTarget`；绑定层解析为 URL。
- `Card` / `Hero` / `CTA`：跳转使用 `to: LinkTarget`，不是原始路径。
- 图片策略：`cover`/`images` 使用 `ImageRef`；本地图走 Astro 图片优化；外链走 `<img>`。

## 组件清单

`Hero`、`Card`、`Badge`、`Gallery`、`Image`、`Link`、`Timeline`、`MemberList`、`CodeBlock`、`CTA`、`Table`、`Tabs`（共 12 个）。

- `CodeBlock`：`{ code, language?, title? }`。
- `CTA`：`{ title, summary?, label?, to: LinkTarget }`。
- `Table`：`{ headers, rows, caption? }`，单元格为字符串。
- `Tabs`：`{ tabs: { label, content }[] }`，无脚本降级为 `<details>`。

所有组件 props 必须是字面量；`to` 使用 `LinkTarget`，图片使用 `ImageRef`，未知字段会被严格对象 schema 拒绝。
