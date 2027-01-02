---
name: add-component
description: 在 club-site 中新增全站组件、社团覆盖组件或社团专属组件，维护 component-props 契约与 registry 双向检查；不用于改内容。
whenToUse: 用户要新增可注入 MDX 的组件、给某社团覆盖全站组件，或创建只能被社团模板直接引用的专属组件时。
---

# 新增组件

本 skill 处理组件层：全站组件、社团覆盖组件与社团专属组件。普通条目写作使用 [create-content](../create-content/SKILL.md)；新增 type 使用 [add-content-type](../add-content-type/SKILL.md)。

## 权限与分支

- 组件/契约属于维护改动，需要维护者权限；只允许在维护者明确委托时由 AI 执行。内容创作者不改组件。
- 从 `main` 切 `maint/<topic>`，worktree 为 `../club-site-maint-<topic>`；PR 到 `main`，合入后删除分支与 worktree，不需要 merge main 回长期分支。**社团覆盖组件和社团专属组件也属于维护改动**，不要放进 `club/<slug>` 内容分支。
- 不直推 `main`，不合并 PR，不 force-push，不使用 `--no-verify`。AI 不合并。
- 纯组件/契约改动按维护 PR，由维护者技术审查，不需要内容审查；同一 PR 若还改了已发布内容或社团 `meta.yaml`，内容部分按内容 PR 记录内容审查者/内容审查结论。

## 先读

- [docs/COMPONENT_GUIDE.md](../../../docs/COMPONENT_GUIDE.md)、[docs/TEMPLATE_GUIDE.md](../../../docs/TEMPLATE_GUIDE.md)
- `src/schemas/component-props.ts`、`src/lib/bind-components.ts`、`src/lib/registry-generator.ts`、`src/schemas/contract-check.ts`
- `src/site/components/` 现有实现（当前 13 个：`Hero`、`Card`、`ClubCard`、`Badge`、`Gallery`、`Image`、`Link`、`Timeline`、`MemberList`、`CTA`、`CodeBlock`、`Table`、`Tabs`）
- `clubs/{club}/components/` 的覆盖/专属现状（当前仓库没有 `src/clubs/`；覆盖示例见测试夹具 `tests/fixtures/site/clubs/robotics/components/Badge.astro`）

## 两层契约（源码确认）

- **内容契约**：`componentContentSchemas` 中的 Zod `strictObject`，是 MDX 作者与模板写的 props（如 `cover: ImageRef`、`to: LinkTarget`）。`componentNames` 直接来自它的 key；MDX 校验与 `bindComponents` 的组件表都以它为准。
- **resolved 契约**：`ComponentResolvedContracts` 由内容契约**自动派生**，不是单独手写：
  - 普通组件：`ResolvedProps<T>` 递归把 `ImageRef` 映射为 `ResolvedImage`、`LinkTarget` 映射为 `string`，数组/对象递归映射；
  - `Image` 是特例：`ComponentResolvedContracts['Image']` 为 `ImageResolvedProps = { image: ResolvedImage; caption?: string }`；绑定层 `bindComponents` 的 `wrapImage` 把内容 props 的 `src`/`alt`/`caption`/`width`/`height` 归一化为该形状。
- 组件实现使用 `type Props = ComponentResolvedContracts['Name']`，或使用文件中已有的 `ResolvedXxxProps` 别名（现有组件用别名；为新组件补一个别名是可选风格，不是契约要求）。实现只接收 resolved 值，不接收 `ImageRef`/`LinkTarget` 原值。
- `BoundComponents` 是模板/MDX 看到的组件表：普通组件接受 `ViewProps`（`ImageRef | ResolvedImage`、`LinkTarget | string`，便于模板传已解析的摘要数据）；`Image` 仍接收内容 props。MDX 校验更严格，只接受内容契约。
- 绑定层 `bindComponents({ components, assets, urls })` 在运行时把内容 props 递归解析后再调用纯组件；模板与 MDX 使用同一张表。`assemblePage` 按社团合并 `{ ...siteComponents, ...clubComponents[club] }`。

只有需要**新的边界行为**（像 `Image` 那样需要特殊 wrapper、额外页面上下文或改变 `BoundComponents`/`ViewProps` 形状）时，才需要修改 `component-props.ts` 的映射、`bind-components.ts` 与对应测试；那属于更大的契约变更，先与维护者评审。

## 新增全站组件

1. **确认是否需要新组件**：先检查现有 13 个组件能否满足；新组件会成为全站 MDX 可用组件，必须值得长期维护。
2. **在 `src/schemas/component-props.ts` 添加内容 schema**：在 `componentContentSchemas` 增加以组件名（PascalCase，与 `.astro` 文件名一致）为 key 的 `z.strictObject`。复用 `imageRefSchema`、`linkTargetSchema` 等；未知字段会被严格对象拒绝。
   ```ts
   GuideCard: z.strictObject({
     title: z.string().min(1),
     cover: imageRefSchema.optional(),
     to: linkTargetSchema,
     tags: z.array(z.string()).optional(),
   }),
   ```
   建议在文件末尾按现有风格加 `export type ResolvedGuideCardProps = ComponentResolvedContracts['GuideCard'];`（非契约要求；也可在实现里直接写 `ComponentResolvedContracts['GuideCard']`）。下面的实现示例使用该别名。
3. **实现 `src/site/components/<Name>.astro`**：
   ```astro
   ---
   import Image from './Image.astro';
   import type { ResolvedGuideCardProps } from '../../schemas/component-props';

   type Props = ResolvedGuideCardProps;
   const { title, cover, to, tags } = Astro.props;
   ---

   <article class="guide-card">
     {cover && <Image image={cover} />}
     <h3>
       <a href={to}>{title}</a>
     </h3>
     {tags && <p>{tags.join(' · ')}</p>}
   </article>
   ```
   - 文件名/组件名必须与 schema key 完全一致；不要在 `src/site/components/` 放没有 schema 的 `.astro`，也不要有 schema 却没有实现文件。生成器要求两者**双向**一致：缺实现报 `缺少全站组件`/`COMPONENT_MISSING`，多实现报 `全站组件没有 props 契约`/`COMPONENT_CONTRACT_MISSING`。
   - 需要渲染 `ImageRef` 时，优先用已解析的 `cover` 与全站 `Image.astro`（传入 `image={cover}`），保持本地图片优化/SVG/外链策略一致；不要另写一套图片解析。
   - 不写测试钩子：不要加 `marker`/`overrideText` 或仅测试用的 `data-badge`、`data-external`、`data-gallery`、`data-timeline`、`data-tabs`、`data-code-block`、`data-cta`、`data-layout`、`data-table`、`data-field`、`data-template`、`data-template-override` 等属性；不要硬编码某个社团名或测试文案。语义 class（如 `badge`、`gallery`、`card`）可以保留。
   - 全站组件的基础样式统一写到 `src/site/styles/components.css`（由 `BaseLayout` 引入）；组件文件保留语义 class、结构与必要脚本，不要为测试加全局样式。
4. **使用**：
   - 模板通过 `components` 表使用：`const { GuideCard } = components;`；
   - MDX 直接写 `<GuideCard ... />`，props 必须是字面量；组件名由 `componentContentSchemas` 自动纳入 MDX 白名单；
   - 不要手改 `src/generated/registry.ts`。`pnpm check`（以及 Astro 配置钩子）会生成 registry 并断言实现满足 `ComponentResolvedContracts['GuideCard']`；缺失/多余组件、Props 不匹配都会失败。
   - 如果新增全站组件名与某个社团已有的**专属组件同名**，该文件会被 registry 识别为覆盖并接受契约检查；先检查 `src/clubs/*/components/<Name>.astro`，确保它能满足新契约或先改名。
5. **测试与文档**：
   - 至少 `tests/bind-components.test.ts`（如含图片/链接 props，验证绑定解析）、`tests/mdx-validate.test.ts`（MDX 用法/字面量校验）与 `tests/contracts.typecheck.ts`（如需要新契约边界负例）；若组件在真实页面渲染，补相关构建测试（`tests/build-slice.test.ts` 等）。
   - `docs/COMPONENT_GUIDE.md` 组件清单与 props；`docs/CONTENT_GUIDE.md`（MDX 可用组件/写法）；`README.md` 组件数量与当前实现；如影响标题层级或模板上下文，补 `docs/TEMPLATE_GUIDE.md`。
   - `pnpm check`、`pnpm test`、`pnpm build` 全通过后开 `maint/<topic>` PR。

## 社团覆盖组件

- 路径：`src/clubs/{club}/components/{Name}.astro`，`{Name}` 必须是已有全站组件的名称（由 `componentNames` 决定）。新名称不是覆盖，而是社团专属组件（见下）。
- 覆盖仍必须实现 `ComponentResolvedContracts['{Name}']`；registry 生成器会生成契约断言并做双向检查。**不能改契约、不能删必填 prop、不能收窄可选 prop、不能加额外必填 prop、不能改语义**；只能换视觉/交互/可选默认值。
- 运行时 `assemblePage` 合并 `siteComponents` 与 `clubComponents[club]`，该社团的所有页面（模板与 MDX）都会看到覆盖实现；其他社团仍用全站实现。没有“继承全站实现再微调”的隐式机制，需要时在覆盖文件里复用公共组件/结构。
- 不写测试钩子/硬编码测试文案。覆盖差异用真实可见的 class/样式表达（例如夹具 `tests/fixtures/site/clubs/robotics/components/Badge.astro` 输出 `badge-robotics`，覆盖样式写在覆盖文件自身的 scoped `<style>`）；不要在 `BaseLayout` 里为覆盖添加样式。不要在共享组件里写“某社团专属文案”。
- 组件改动本身按维护 PR，由维护者技术审查；即使组件被 MDX 使用、会影响已发布页面渲染，也不因此变成内容 PR。只有同一 PR 还改了已发布条目/页面或社团 `meta.yaml` 时，内容部分才按内容 PR 记录内容审查者。测试优先断言可见 class/内容，或在构建测试临时副本中注入探针，而不是在生产组件里留 `data-*` 钩子。
- 同步 `docs/COMPONENT_GUIDE.md`（如有覆盖说明/清单）与可能受影响的构建测试；运行校验与构建。

## 社团专属组件

- 路径：`src/clubs/{club}/components/{NewName}.astro`，名称不得与 `componentNames` 中的任何全站组件重名（同名会被当作覆盖）。
- 专属组件**不进组件表、不进 MDX、不能被其他社团或全站模板使用**；只能被该社团的模板（`src/clubs/{club}/templates/*.astro` 或其它同社团组件）直接 `import`。
- 它不参与 `componentContentSchemas` 的契约检查；registry 生成器只把它收集到 `clubLocalComponents` 并在 CLI 打印提示，不写入可注入的 registry 表。可以有自己的 `Props` 类型，但没有全站 Props 契约断言。
- 仍遵守同样边界：不写测试钩子/硬编码测试文案；不修改 `componentNames` 来“登记”专属组件；若以后要推广为全站组件，先在 `componentContentSchemas` 加 schema、在 `src/site/components/` 加实现，并让所有同名社团实现满足契约（否则它们会作为覆盖被检查失败）。
- MDX 写 `<NewName>` 会报 `MDX_COMPONENT_UNKNOWN`；模板直接 import 时注意相对路径与资源/链接 scope。测试该组件时通过模板渲染断言可见内容/class，或在临时副本中加探针。

## 契约检查与常见错误

- `pnpm check` 触发 `generateRegistry`：模板实现必须满足 `TemplateContracts`，全站组件实现必须满足 `ComponentResolvedContracts`，社团覆盖也做同样检查；检查通过 `Compatible<Impl, Contract>` 双向进行（不能少必填、不能收窄可选、不能多必填）。
- 常见错误：
  - 只放 `.astro` 没加 schema：`全站组件 "X.astro" 没有 props 契约` / `COMPONENT_CONTRACT_MISSING`。
  - 加了 schema 没放实现：`缺少全站组件` / `COMPONENT_MISSING`。
  - `type Props` 用了内容契约而不是 resolved 契约，或在实现里访问 `ImageRef.src`/`LinkTarget.to` 原始结构：类型检查或运行期错误；实现接收 resolved 值。
  - 覆盖时删除/收窄了必填 prop 或加了额外必填 prop：registry 契约断言失败。
  - 在 MDX 中使用社团专属组件或未登记名称：`MDX_COMPONENT_UNKNOWN`。
  - 组件里有测试钩子、硬编码社团名/文案，或把覆盖样式加进 `BaseLayout`：违反组件规范，应改为可见 class + scoped 样式。
  - 手改 `src/generated/registry.ts`：下次生成会覆盖；不要这样做。
- 提交前：`pnpm check`、`pnpm test`、`pnpm build`；不要使用 `--no-verify`。测试计数/README 中组件清单按实际更新；不要为通过测试删弱断言。
