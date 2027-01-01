# 模板指南

模板就是普通 `.astro` 组件；区别只在于它接收统一的 `PageContext`。

```astro
---
import ClubLayout from '../layouts/ClubLayout.astro';
import type { EntryProps } from '../../schemas/template-props';

type Props = EntryProps<'activity'>;
const { site, seo, theme, club, entry, content: Content, media, components } = Astro.props;
const { Hero, Timeline, Gallery } = components;
---
<ClubLayout site={site} club={club} seo={seo} theme={theme} components={components}>
  <Hero title={entry.title} subtitle={entry.summary} cover={entry.cover} />
  {Content && <Content components={components} />}
  {media.videos.length > 0 && <pre>{media.videos.map((video) => video.src).join('\n')}</pre>}
</ClubLayout>
```

- `entry` 按 type 自动收窄；`content` 是装配层预渲染的 MDX；`media` 是已解析的视频/附件；`components` 是已绑定资源/链接解析器的同一张组件表。
- 模板不查询集合、不读路由参数、不拼物理路径、不调用 `render`。
- 模板名与契约在 `schemas/template-props.ts` 的 `TemplateContracts` 中；站点页/社团页/type 列表/条目详情模板的键由 type registry 自动派生，新增 type 不需要手改 `TemplateContracts`。
- 社团覆盖：在 `clubs/{club}/templates/{同名}.astro` 放同名模板，Props 仍使用同一契约；`index`/`about` 是站点页模板，不允许社团覆盖。
- 新增 type：契约分支 + `content-types.ts` registry 项（含能力） + `types.yaml` 展示项 + 详情/列表模板；路由、loader、解析器不改。
- 生成的 `src/generated/registry.ts` 会断言模板 Props 满足契约；缺失模板会生成失败。

## 页面数据

- 站点 index：`data.clubs`、`data.upcoming`、`data.recentPast`；`content` 是站点页 MDX（可选）。
- 站点 about：`content` 必填（preflight 保证站点页存在）。
- 社团 index：`data.featured`、`data.latest`、`data.byType`。
- 类型列表：`data.meta`、`data.entries`。
- 条目详情：`entry` + 可选 `content` + `media`；gallery 没有正文。
- 列表的 `EntrySummary.cover` 已由装配层解析为 `ResolvedImage`；模板可直接传给 `Card`/`Hero`。条目详情仍可传原始 `ImageRef`，由绑定组件解析。
- `EntrySummary.startAt` 保留原始值，`startAtLabel` 是已按站点时区格式化的展示文案；模板直接使用 `startAtLabel`。
- 类型列表的 `data.meta.intro` 用作副标题/SEO 描述，`data.meta.listIntro` 用作列表说明。
