---
name: add-content-type
description: 在 club-site 中以代码契约新增内容 type：改 content-types.ts、entries.ts、types.yaml，新增详情/列表模板，同步 preflight、测试与文档；不含普通内容写作、路由或 loader 改造。
whenToUse: 用户需要新增一种内容类型（新的条目目录、字段族、详情/列表页）时；需要确认新增 type 要改哪些契约文件时。
---

# 新增内容 type

本 skill 处理“新增一个内容 type”的契约变更。普通条目写作使用 [create-content](../create-content/SKILL.md)；新增组件使用 [add-component](../add-component/SKILL.md)。

## 权限、分支与范围

- 新增 type 是**契约变更**：涉及 `schemas/**` 与全站模板，需要维护者权限；只允许在维护者明确委托时由 AI 执行。
- 属于**维护改动**：从 `main` 切 `maint/add-type-<type>`，worktree 为 `../club-site-maint-add-type-<type>`；PR 到 `main`，合入后删除分支与 worktree，不需要 merge main 回长期分支。
- 不要在同一个维护 PR 中夹带已发布条目（条目属于 `club/<slug>` 内容分支）。先合入 type 契约，再在对应社团分支添加真实条目；测试需要样本时在测试的临时副本中注入 fixture。若维护者要求在仓库 `_examples/` 放仅校验示例，示例不计入路由/导航/引用计数，但不要放已发布条目；是否随本 PR 提交按维护者对该批次的约定。
- 新增 type 是全局的：所有社团共享，不能只对某个社团生效；即使只被一个社团使用，全站详情/列表模板仍必须存在。

## 先读

- [docs/TEMPLATE_GUIDE.md](../../../docs/TEMPLATE_GUIDE.md)、[docs/CONTENT_GUIDE.md](../../../docs/CONTENT_GUIDE.md)
- `src/schemas/content-types.ts`、`src/schemas/entries.ts`、`src/site/content/types.yaml`
- 现有参照：`src/site/templates/club_activity.astro`、`club_activity_index.astro`（有时间字段的 MDX type，事件字段 + `authors`）；`club_workshop.astro`、`club_workshop_index.astro`（文创：无时间字段的 MDX type，`timed:false`、`ordering:'order'`，只有公共字段 + `authors` + 正文）；`club_gallery.astro`、`club_gallery_index.astro`（YAML、无正文）
- `src/lib/site-model.ts` 中 type/capabilities 的使用、`src/lib/assemble-page.ts` 中排序/“最新”/站点索引逻辑、`tests/` 中相关断言

## 必须改动的文件

| 文件                                        | 改什么                                                                                                          |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `src/schemas/content-types.ts`              | `ENTRY_TYPES` 新增 registry 项：`dir`、`urlSegment`、`format`、`detailTemplate`、`listTemplate`、`capabilities` |
| `src/schemas/entries.ts`                    | 新增条目 Zod schema 分支（`type: z.literal('...')`），加入 `entrySchema` discriminated union，并导出类型        |
| `src/site/content/types.yaml`               | 新增展示文案：`label`、`pluralLabel`、`intro?`、`listIntro?`                                                    |
| `src/site/templates/<detailTemplate>.astro` | 详情模板，接收 `EntryProps<'type'>`                                                                             |
| `src/site/templates/<listTemplate>.astro`   | 列表模板，接收 `TypeListProps<'type'>`                                                                          |
| `tests/`、`docs/`、`README.md`              | 见“同步预检、测试与文档”                                                                                        |

不需要改路由、loader 或 resolver：`src/lib/site-model.ts` 的路由生成、条目识别、时间校验，`src/lib/link-resolver.ts` 的链接解析，`src/lib/content-loader.ts` 的发现逻辑都从 `ENTRY_TYPES`/`TYPE_KEYS` 派生。`src/schemas/content-collection.ts` 使用 `entrySchema` 的联合，也不需要单独加分支。

## 1. 在 type registry 登记

在 `src/schemas/content-types.ts` 的 `ENTRY_TYPES` 中增加一项。字段含义与约束：

- type key 本身不能是 `index`（保留）；其它 key 沿用清晰的类型名。
- `dir`：条目目录名，位于 `src/clubs/{club}/content/entries/<dir>/`。必须全局唯一，不能与其它 type 共用（registry 检查）。
- `urlSegment`：条目 URL 段，路由为 `/{club}/{urlSegment}/{slug}`。必须全局唯一且符合 slug 规则；`about`、`index`、`404`、`index.html`、`404.html`、`sitemap.xml`、`robots.txt` 是保留字，不能使用。
- `format`：`'mdx'` 接受 `.md`/`.mdx`；`'yaml'` 接受 `.yaml`/`.yml`。YAML type 没有 Markdown 正文。
- `detailTemplate` / `listTemplate`：全站模板名，必须全局唯一，不能与固定模板 `index`、`about`、`not_found`、`club_index`、`club_about` 或其它 type 的模板重名。对应文件必须存在于 `src/site/templates/`。
- `capabilities` 是行为开关，必须与 schema 一致（源码不会强制配对，需自行保持一致）：

| 能力       | 含义（源码事实）                                                                                                                                          |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `timed`    | `isTimedEntry` 依据它判断；`timed` 为 true 时 schema 应包含 `startAt`，preflight 会校验时间/`endAt`/`duration`，条目会进入站点首页的 upcoming/recent 分组 |
| `hasBody`  | 为 true 时 preflight 运行 MDX 校验并收集正文图片/链接引用；为 false 时跳过正文校验。MDX type 应设为 true；YAML type 为 false                              |
| `latest`   | 为 true 时条目参与社团主页的 `data.latest`（`assemble-page.ts` 的 `buildClubIndexData`）                                                                  |
| `ordering` | `'order-then-time'`：先按 `order` 升序，再按 `startAt` 降序、id 升序；`'order'`：按 `order` 升序、id 升序。`compareOrdered`/`dateValue` 依赖它            |

示例（时间型类型与普通类型按需选择）：

```ts
guide: {
  dir: 'guides',
  urlSegment: 'guide',
  format: 'mdx',
  detailTemplate: 'club_guide',
  listTemplate: 'club_guide_index',
  capabilities: {
    timed: false,
    hasBody: true,
    latest: false,
    ordering: 'order',
  },
},
```

时间型 type 可复用 `eventFields`（`startAt` 必填、`endAt?`、`duration?`、`location?`、`online?`、`mapLink?`、`hosts?`、`mentors?`、`participants?`），通常设置 `timed: true`、`latest: true`（如果它应出现在“最新”）、`ordering: 'order-then-time'`。需要作者字段时可复用 `entries.ts` 的 `authorFields`（`authors?: string[]`）；当前 `activity` 与 `workshop` 都使用它。

## 2. 在条目 schema 增加分支

在 `src/schemas/entries.ts`：

1. 定义 `z.strictObject` schema，必须包含 `type: z.literal('你新增的 type key')`。
2. 按需复用 `baseFields`（`title`、`summary?`、`club`、`tags?`、`order?`、`slug?`、`theme?`、`seo?`、`cover?`、`images?`、`videos?`、`attachments?`）、`eventFields`（时间型字段）。
3. 把新 schema 加入 `entrySchema` 的 `z.discriminatedUnion('type', [...])`。
4. 导出对应的 `z.infer` 类型；`EntryOf<T>`、`TimedEntry`、`TemplateContracts` 会据此派生。
5. 如果新字段有现有 schema 表达不了的语义（例如 URL 协议、跨字段一致性），在 `src/lib/site-model.ts` 中增加 preflight 校验与诊断码，并补测试；优先使用已有能力和 schema，不要写死 `type === '...'` 分支。

内容文件不写 `club`/`type`（loader 注入）；写了必须与路径一致，否则 `ENTRY_IDENTITY`。`description` 已移除，改用 `summary`；未知字段会被 strict schema 拒绝。

## 3. 添加 types.yaml 展示项

在 `src/site/content/types.yaml` 增加与 type key 完全一致的条目：

```yaml
guide:
  label: 指南
  pluralLabel: 指南
  intro: 面向成员的实践指南。
  listIntro: 按人工精选顺序排列。
```

- `label`、`pluralLabel` 必填且非空；`intro`、`listIntro` 可选。
- 缺少会报 `TYPE_META_MISSING`；多出未知 key 会报 `TYPE_META_UNKNOWN`。两者都会阻断构建。
- 详情/列表模板从 `data.meta` 读取这些文案；类型列表只对存在已发布条目的 `(club, type)` 生成。

## 4. 添加详情与列表模板

在 `src/site/templates/` 新建 registry 中声明的两个模板。参照现有文件：

- 有时间、有 MDX 正文的 type：用 `club_activity.astro` / `club_activity_index.astro` 与 `EventDetail` partial（活动专用，含右侧 TOC）的模式。
- 无时间、有 MDX 正文的 type（如文创）：用 `club_workshop.astro` / `club_workshop_index.astro` 与 `WorkDetail` partial 的模式。
- YAML、无正文的 type：用 `club_gallery.astro` / `club_gallery_index.astro` 的模式。

详情模板骨架（按需删减）：

```astro
---
import ClubLayout from '../layouts/ClubLayout.astro';
import type { EntryProps } from '../../schemas/template-props';

type Props = EntryProps<'guide'>;
const { site, seo, theme, club, entry, content: Content, media, components } = Astro.props;
const { Hero } = components;
---

<ClubLayout
  site={site}
  club={club}
  seo={seo}
  theme={theme}
  components={components}
  pageHeading={false}
>
  <Hero title={entry.title} subtitle={entry.summary} cover={entry.cover} />
  {Content && <Content components={components} />}
  <!-- 其余 entry 字段与 media（已解析）按需渲染 -->
</ClubLayout>
```

默认模板传 `pageHeading={false}` 并自行输出页面唯一的 `<h1>`（用 `Hero`、详情 partial 的标题或模板内 `<h1>`）；`ClubLayout` 的 `pageHeading` 默认值只作为社团覆盖的兼容兜底。`ClubLayout` 已内置 `ClubSubnav` 到 `subheader`，模板不需要自己再放社团导航。

列表模板骨架：

```astro
---
import ClubLayout from '../layouts/ClubLayout.astro';
import type { TypeListProps } from '../../schemas/template-props';

type Props = TypeListProps<'guide'>;
const { site, seo, theme, club, data, components } = Astro.props;
const { Hero, Card } = components;
---

<ClubLayout
  site={site}
  club={club}
  seo={seo}
  theme={theme}
  components={components}
  pageHeading={false}
>
  <div slot="hero">
    <Hero title={data.meta.pluralLabel} subtitle={data.meta.intro || data.meta.listIntro} />
  </div>
  <h2>全部{data.meta.pluralLabel}</h2>
  <div class="card-grid">
    {data.entries.map((entry) => (
      <Card
        title={entry.title}
        summary={entry.summary}
        cover={entry.cover}
        to={entry.to}
        meta={entry.startAtLabel}
      />
    ))}
  </div>
</ClubLayout>
```

模板约束（详见 `docs/TEMPLATE_GUIDE.md`）：

- 模板只接收 `PageContext` 派生的 props；不查询集合、不读路由参数、不拼物理路径、不调用 `render`。
- 每个输出页面恰好一个 `<h1>` 且标题层级不跳级。默认模板用 `pageHeading={false}` 并自带唯一 `<h1>`；`Hero` 在模板中默认输出 `<h1>`，通栏 Hero 放在 `<div slot="hero">` 中。MDX 正文 `<Hero>` 必须写 `headingLevel={2}`。
- 资源/链接通过 `components` 表或已解析的 `entry.cover`、`data.entries[].cover` 使用；`EntrySummary.cover` 已解析，详情中的 `entry` 仍是内容值。
- 站点模板集是闭合的：多余的全站模板会被 preflight（`TEMPLATE_UNKNOWN`）与 registry 生成拒绝。社团可在 `clubs/{club}/templates/` 覆盖契约内的模板，但不能新增模板名，也不能覆盖 `index`/`about`/`clubs`/`not_found`。

### `src/schemas/template-props.ts` 是否需要改？

**普通新增 type 不需要改。** 已从源码确认：

- `TemplateContracts` 的详情/列表键由 `ENTRY_TYPES` 映射派生：
  `[T in EntryType as (typeof ENTRY_TYPES)[T]['detailTemplate']]: EntryProps<T>`，列表同理。
- `EntryProps<T>` 按 `EntryOf<T>` 收窄 `entry`；`TypeListProps<T>` 的 `type` 为泛型；`PageContext` 使用 `Entry` 与 `EntryType`，不枚举具体 type。

只有当新 type 需要**新的页面上下文/模板数据字段**（超出 `EntryProps`/`TypeListProps` 现有形状）时，才需要维护者评审后修改 `template-props.ts`、装配层与测试；那也属于契约变更。

## 5. 同步预检、测试与文档

- **预检/registry**：运行 `pnpm check`。生成器会自动要求新模板存在并断言模板 Props 满足 `TemplateContracts`；`types.yaml` 的缺失/未知、模板缺失/多余、type registry 的目录/URL/模板冲突都会报错。通常不需要修改 preflight 代码；若新增了自定义校验或诊断，必须补 `src/lib/site-model.ts` 与测试。
- **测试**：
  - `tests/entry-schema.test.ts`：新 schema 的合法/非法样本；
  - `tests/content-types.test.ts`：registry/能力行为（如需要）；
  - `tests/assemble-page.test.ts`、`tests/ordering.test.ts`：排序、latest、列表数据（如适用）；
  - `tests/preflight-coverage.test.ts`、`tests/preflight-wiring.test.ts`：新增 preflight 诊断或 types.yaml 对齐（如适用）；
  - 若仓库内容加入真实条目：`tests/build-slice.test.ts` 的页面数量、sitemap、description 唯一性等断言会变化，需为有意变化同步 fixture/期望值，不要删弱断言。
- **文档**：更新 `docs/DESIGN.md`（类型表与扩展清单）、`docs/CONTENT_GUIDE.md`（作者用法与规则）、`docs/TEMPLATE_GUIDE.md`（模板键/上下文如有变化）、`README.md`（type 数量、页面/测试计数、当前实现）。如果流程/契约变化影响 skills，同步本 skill 与主 skill。
- **命令**：`pnpm check`、`pnpm test`、`pnpm build` 全部通过后提交 PR。

## 常见错误

- 只放模板文件、没在 registry 登记：`TEMPLATE_UNKNOWN`（多余站点模板）或缺少模板错误。
- registry 登记了但没建两个模板：registry 生成/`TEMPLATE_MISSING` 失败；社团不能替全站补模板。
- `types.yaml` 缺项或 key 拼错：`TYPE_META_MISSING` / `TYPE_META_UNKNOWN`。
- schema 没加入 `entrySchema` 联合：loader/preflight 用 `entrySchema` 解析时失败（`SCHEMA`）。
- capabilities 与 schema 不一致：例如 `timed: true` 但 schema 没有 `startAt`，或 YAML 类型 `hasBody: true`；保持二者一致。
- 想在 `template-props.ts` 里为普通 type 手写模板键：不需要，且会与自动派生冲突。
- 把新 type 的已发布条目混进 `maint` PR：分支模型被破坏；type 契约先合入，再走 `club/<slug>` 内容分支。
