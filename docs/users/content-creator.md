# 内容创作者指南

> 本页对应设计基线 [§8 角色](../DESIGN.md#8-角色) 中的「宣传成员」：你负责条目、草稿与条目私有资源。站点页、社团 about、社团 meta、共享资源、模板、组件、契约与部署由维护者负责（见 [仓库维护者指南](maintainer.md)）。
> 文档索引：[docs/README.md](../README.md) · 内容写法：[内容作者指南](../CONTENT_GUIDE.md) · 资源与媒体：[资源指南](../ASSET_GUIDE.md)

## 你负责与不负责的范围

| 可以改                                                                    | 需要找维护者                                                                        |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `src/clubs/{club}/content/entries/**`（activity、workshop、gallery 条目） | 站点页 `src/site/content/pages/**`；社团 about `src/clubs/{club}/content/pages/**`  |
| `src/clubs/{club}/content/_drafts/**`                                     | 社团 `meta.yaml`、站点 `meta.yaml`、`src/site/content/types.yaml`                   |
| `src/clubs/{club}/content/assets/entries/{id}/**`（条目私有资源）         | 共享资源：`assets/shared/**`、`src/site/content/assets/**`                          |
| 内容与素材的提交、内容 PR                                                 | 模板、组件、契约、`src/generated/registry.ts`、路由、脚本、workflow、部署与预览配置 |

- 内容创作者可以在自己社团范围内归档/删除条目，但**必须先得到用户明确确认**，并按 [manage-clubs-and-entries skill](../../.agents/skills/manage-clubs-and-entries/SKILL.md) 流程执行（先归档、确认后再物理删除）；内容创作者场景的 AI 也必须在用户明确确认后才能执行，不能自行决定。归档位置是 `src/clubs/{club}/content/_archive/`：条目文件放到 `content/_archive/entries/{type-dir}/{id}.{md|mdx|yaml}`，私有资源放到 `content/_archive/assets/entries/{id}/...`；只要求“从站点移除”时可保留归档。`_archive/` 不参与构建，归档/删除已发布条目仍按内容 PR 审查，并走该社团的 `club/<slug>` 分支。
- `_examples/` 是参与校验但不发布的示例夹具，不是正式内容；除非维护者要求，不要修改它。
- 内容以仓库为唯一来源；不要把内容资源放进 `public/`。

## 内容文件：位置与格式

条目都位于 `src/clubs/{club}/content/entries/` 下：

| 内容          | 位置                                   | 格式                       | 要点                                                                 |
| ------------- | -------------------------------------- | -------------------------- | -------------------------------------------------------------------- |
| 活动 activity | `entries/activities/{id}.mdx` 或 `.md` | frontmatter + MDX/Markdown | 支持时间、地点、`milestones` 等                                      |
| 文创 workshop | `entries/workshops/{id}.mdx` 或 `.md`  | frontmatter + MDX/Markdown | 创作作品集：无时间/地点等事件字段，可填 `authors`，没有 `milestones` |
| 图库 gallery  | `entries/galleries/{id}.yaml`          | YAML                       | `images` 至少 1 张；没有正文和时间字段                               |

- `{id}` 是文件名（不带扩展名、保留大小写）；默认 URL 段是规范化后的 id，`slug` 可以覆盖 URL 段；私有资源目录始终用 id，即 `assets/entries/{id}/`，不用 slug。
- 同一社团内条目 id 跨 type 唯一：`activities/open-day.mdx` 与 `workshops/open-day.mdx` 不能同时存在。不同社团可以同名。
- 站点页（`src/site/content/pages/`）和社团 about（`clubs/{club}/content/pages/about.(mdx|md)`）也是内容文件，但由维护者维护；需要改它们时找维护者。
- 图库只接受 YAML；activity/workshop 接受 `.mdx`（可写组件）和 `.md`（纯 Markdown，不能写组件）。
- 当前仓库没有 `src/clubs/`，也没有演示社团；上面路径里的 `{club}` 是社团接入后要用的目录。演示夹具在 `tests/fixtures/site/clubs/`，不作为内容编辑对象。

## frontmatter 与正文规则概要

- 公共字段：`title`（必填）、`summary?`、`cover?`、`tags?`、`order?`、`slug?`、`theme?`、`seo?`。
- activity：`startAt` 必填；`endAt?`、`duration?`、`location?`、`online?`、`mapLink?`、`hosts?`、`mentors?`、`participants?` 可选；还可写 `milestones?`。
- workshop（文创）：没有时间/地点/主办等活动字段（写 `startAt` 等会报 `SCHEMA`）；可用 `authors?`，正文仍是 MDX/Markdown。
- activity 与 workshop 都可写 `authors?`（自由文本数组）；详情页按 `authors` → `hosts`（标签“主持”）→ 社团名展示作者。
- `videos?` 只接受 https 外链；`attachments?` 只接受本地资源。
- 不要写 `club`、`type`、`id`（由路径/文件名推导）；不要写 `description`，它已被移除，用 `summary`（也是 SEO description 的回退）。
- 图片字段统一为 `{ src, alt }`，`alt` 必填；本地资源按层级写法，外链只接受 `https://`。
- 时间默认 `Asia/Shanghai`；`endAt` 必须晚于 `startAt`；有 `endAt` 时 `duration` 要与时间差一致。
- 正文从 `##` 开始、不得跳级，页面唯一的 `<h1>` 由模板提供；不要写 `# 一级标题`。
- 正文可用 Markdown/GFM（表格、任务列表、删除线、autolink、脚注）与组件（`<Image>`、`<Link>`、`<Badge>`、`<Gallery>` 等）；站内跳转用 `<Link to={...}>`，不要写站内 Markdown 链接。
- 不要写 `import`/`export`、JSX 表达式、裸 HTML、Markdown 图片 `![]()` 或组件表之外的标签；正文里用 `<Hero>` 时必须写 `headingLevel={2}`。
- 以上只是概要。字段表、组件用法和完整报错解释见 [内容作者指南](../CONTENT_GUIDE.md) 与 [组件指南](../COMPONENT_GUIDE.md)。

## 资源层级与 scope

| 层级     | 位置                                        | 引用写法                                    | 作用范围       |
| -------- | ------------------------------------------- | ------------------------------------------- | -------------- |
| 条目私有 | `clubs/{club}/content/assets/entries/{id}/` | 裸名，如 `cover.webp`、`gallery/local.webp` | 仅该条目       |
| 社团共享 | `clubs/{club}/content/assets/shared/`       | `club:logo.svg`                             | 该社团全部页面 |
| 全站共享 | `site/content/assets/`                      | `site:brand/icon.svg`                       | 全站           |

- 没有跨层回退：裸名只查当前条目的私有层；共享资源必须写 `club:` 或 `site:` 前缀。
- 图库图片也放在条目私有层 `assets/entries/{gallery-id}/`，引用时写裸名。
- 内容创作者通常只写条目私有层。社团共享层、全站共享层、结构资源（`logo.*`、`banner.*`、`default-cover.*`、`members/{id}.*`、`brand/*`）由维护者维护；需要使用或新增共享资源时找维护者。
- 外链图片只接受 `https://`；`alt` 必填。外链不参与本地存在性、格式、大小和归属校验。

## 媒体限制与转码

Git 提交前的媒体策略以仓库根目录 `.gitallowed` 和 [资源指南](../ASSET_GUIDE.md) 为准：

- `.gitallowed` 当前允许直接提交的媒体扩展名是 `.webp`、`.webm`、`.gif`、`.avif`、`.svg`（大小写不敏感）；仓库里已有的若干 PNG 按**精确路径**逐条列为例外，不能据此新增其它 PNG。
- `.png`、`.jpg`/`.jpeg`、`.bmp`、`.tiff`、`.heic`、`.ico`、`.psd` 以及 `.mp4`、`.mov`、`.avi`、`.mkv` 等原始媒体会被 pre-commit 拒绝。
- 任意文件达到或超过 **25 MiB（26,214,400 字节）** 都会被 pre-commit 拒绝；`.gitallowed` 只豁免媒体格式，不豁免大小限制。
- 本地图片单张上限是 **2 MiB**（`MAX_IMAGE_BYTES`，见 [资源指南](../ASSET_GUIDE.md)）；外链图片不受此限制。
- Git 允许的扩展名不等于内容契约支持的格式：内容图片的本地扩展名必须在 `IMAGE_EXTENSIONS`（`png`、`jpg`、`jpeg`、`webp`、`avif`、`svg`）内；新图片请优先转成 `.webp`（或 `.avif`、`.svg`）。`.gif` 被 Git 策略允许，但不在内容图片扩展名内；本地 `.webm` 也不能作为条目的 `videos`（`videos` 只接受 https 外链）。
- 图片必须有 `alt`；外链图片必须用 `https://`。

媒体转码命令（与 README、资源指南一致）：

```bash
magick cover.png -quality 82 cover.webp
ffmpeg -i clip.mp4 -c:v libvpx-vp9 -b:v 0 -crf 32 -c:a libopus -b:a 96k clip.webm
```

转码后用新文件替换内容中的引用，删除原文件并重新 `git add`。不要用 `--no-verify` 绕过检查；`pre-commit` 还会对暂存文本文件运行 Prettier。需要新增 `.gitallowed` 例外或调整媒体策略时找维护者。

## 用 AI 把已有文章转成内容文件

可以用 AI 把已有文章、活动记录或素材整理成条目；AI 必须按 [AGENTS.md](../../AGENTS.md) 和 [create-content skill](../../.agents/skills/create-content/SKILL.md) 工作。

1. 把原文/素材提供给 AI（直接放在对话里，或落到临时文件；不要直接塞进正式条目路径），说明目标社团、目标 type（activity/workshop/gallery）和已知的图片/附件。
2. AI 读取原文后按 skill 写 frontmatter 与正文，把资源放到 `assets/entries/{id}/` 并给出命名和 alt 建议。AI 不应编造时间、人物、数字或地点；无法确认的字段应留待人工核对并列出清单。
3. 人工核对至少包括：时间与时区、人名/角色、地点与链接、图片 alt 与版权、摘要与事实、隐私信息。最终内容由提交人和内容审查者负责。
4. 完成后按 [自检与校验](#自检与校验) 检查，或交给维护者/CI 校验。

AI 助手（内容创作者场景）可以写条目、草稿与条目私有资源，并可开 PR；但不能直推 `main`，也不能直接改代码、模板、组件、契约、站点页、社团 about、社团 meta、共享资源、`.gitallowed`、workflow 或部署配置；归档/删除条目须先取得用户明确确认并按 `manage-clubs-and-entries` 流程执行，不能自行决定。维护者明确委托时，AI 可按维护者权限改契约/模板/组件/文档并开 PR，站点页与社团 about 仅在维护者明确委托时可做；两种场景都不能绕过 PR 审查，也不能合并 PR。AI 不能充当内容审查者；人工审查结论必须记录在 PR。

## 分支、worktree 与 PR

### 分支与 worktree

- `main` 受保护，只通过 PR 合入；不要直接推送、不要强推、不要使用 `--no-verify`。
- 仓库按公开仓库使用：PR、描述与评论（包括 Cloudflare GitHub App 自动贴的 Preview 评论）对公众可见；预览内容由 Cloudflare Access 保护。不要在 PR 描述或评论里写邮箱、Access 白名单、token 或敏感内容。
- 每个社团有一个长期分支 `club/<slug>`，本地 worktree 在 `../club-site-<club>`（`<club>` 换为社团 slug）。它承载该社团的内容改动：`content/entries/**`、`content/pages/**`、`assets/entries/**`（社团 about 由维护者修改），也承载条目归档/删除；没有分支或 worktree 时请维护者创建。
- 维护改动（模板、组件、契约、站点页、共享资源、文档、部署，含社团模板覆盖、社团 `meta.yaml`、新增/移除社团）使用维护者从 `main` 切出的短生命周期分支 `maint/<topic>`，worktree 在 `../club-site-maint-<topic>`；合入后维护者会删除该分支和 worktree，且不需要把 `main` 合并回长期分支。
- 内容创作者的内容 PR 从 `club/<slug>` 提到 `main`；合并使用 merge commit。合入后由维护者执行 `git fetch origin && git merge origin/main` 把 `main` 合并回 `club/<slug>`，以便长期分支继续使用；不要 force-push。
- 维护者在 `maint/<topic>` 上修改站点页、社团 `meta.yaml`，或新增/移除社团时，PR 仍按内容 PR 进行内容审查；社团 about 属于社团内容改动，走 `club/<slug>`。PR 类型按改动的文件判断，不按分支名判断。

### 谁提交

- 你可以自己提交：需要被加为仓库协作者并有 write 权限；你推送 `club/<slug>` 后开 PR 到 `main`。`main` 的保护会阻止直接推送。
- 也可以把内容/素材交给维护者，或交给 AI 按 skill 准备后由你/维护者/AI 代提交；AI 可开 PR，但合并始终由维护者执行。
- 内容创作者不合并 PR；即使有 write 权限也不要自行合并。

### PR 流程

1. 在对应的 worktree 里编辑条目与私有资源，本地提交（pre-commit 会跑媒体检查、25 MiB 大小检查和格式化）。
2. 推送 `club/<slug>`（不要 force-push），按 [PR 模板](../../.github/pull_request_template.md) 向 `main` 开 PR；由维护者代提交时，由维护者开 PR。合并前分支必须是最新的：若落后 `main`，在社团分支执行 `git fetch origin && git merge origin/main` 并推送（不 force-push），再等 CI/批准（当前暂不要求必需批准）。
3. 按模板填写改动摘要、改动类型（内容 / 维护 / 混合（按内容 PR 处理））和内容审查者（姓名 + GitHub 账号（如有））、内容审查结论（通过 / 需修改）。内容 PR 需要记录内容审查者与结论；维护者会帮助确认人选。
4. 等 CI 的必需检查 `Verify site` 通过。Cloudflare GitHub App 会在 PR 评论中给出 Preview 链接；预览受 Cloudflare Access 保护，当前只允许 Cloudflare 账号成员，邮箱 One-time PIN 白名单待维护者配置。没有账号或无法访问时，请让维护者提供文件或截图审查。
5. 内容审查者审查事实与文风；维护者审查技术合规并执行合并。内容审查者不合并；若启用必需批准，有 write 权限的内容审查者 Approve 可计入 1 个必需批准；没有 write 权限或没有 GitHub 账号时，其结论只作为内容审查记录，由维护者记录并给出 GitHub 必需批准。推送新提交会使过期批准失效，需要重新批准；内容有实质变化时重新请内容审查者确认，维护者不会用旧结论合并。
6. 合并后，`main` 上的新提交会自动部署生产；维护者随后执行 `git fetch origin && git merge origin/main` 把 `main` 合回 `club/<slug>`。

### 内容 PR 与维护 PR

| 类型    | 什么算                                                                                | 谁审查                                                                                                                           | 谁合并 |
| ------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------ |
| 内容 PR | 改动已发布条目/页面（`content/entries`、`content/pages`）或社团 `meta.yaml`           | 内容审查者审事实与文风；维护者审技术合规并执行合并；当前暂不要求必需批准，恢复后由有 write 权限的内容审查者 Approve 或维护者给出 | 维护者 |
| 维护 PR | 其余改动（模板、组件、契约、站点 meta/types、共享资源、脚本、workflow、部署、文档等） | 维护者                                                                                                                           | 维护者 |

- 只要 PR 包含已发布条目/页面或社团 `meta.yaml` 的改动（新增/移除社团会新增/删除社团 meta 与内容），就按内容 PR 处理；即使同时还有代码或模板改动，也仍需要内容审查记录，技术部分由维护者审查。
- 只整理 `_drafts/`、`_archive/` 或 `_examples/`、不改动已发布内容的 PR 按维护 PR 处理；归档/删除已发布条目的 PR 会改动 `content/entries/**`、`content/pages/**`（或社团 meta），改变已发布内容，仍按内容 PR 处理。归档/删除操作本身仍需用户明确确认。
- 内容创作者应尽量让 PR 只包含内容改动；如果必须混入模板/组件等改动，请在 PR 中说明，由维护者判断如何处理。
- PR 类型按“改了什么文件”判断，不按分支名判断：维护者在 `maint/<topic>` 上改站点页、社团 meta 或新增/移除社团时，仍会按内容 PR 走内容审查。

## 自检与校验

如果本机已安装依赖，可以在提交前运行：

```bash
pnpm check     # 生成 registry → preflight 校验 → astro check
pnpm dev       # 本地预览
```

- `pnpm check` 也会检查 frontmatter、MDX、资源引用、链接与契约；CI 还会运行 `pnpm test` 和 `pnpm build`。PR 模板的自查清单列有 `pnpm check` 与 `pnpm test`；按实际运行情况勾选，无法在本地运行时请维护者/AI 代跑或在 PR 中说明，CI 仍会运行三者。
- 提交时 pre-commit 会拒绝原始媒体、≥25 MiB 文件和格式不符的文件；不要用 `--no-verify` 跳过。
- 校验失败时先看诊断中的 `file`/`field`（MDX 诊断带行号），常见问题见 [内容作者指南](../CONTENT_GUIDE.md) 的「常见错误」。无法按文档修复时找维护者。

## 何时找维护者

- 新增或修改内容 type、模板、组件、契约、路由或校验规则。
- 新增/移除社团；修改社团 `meta.yaml`、社团 about 或站点页。
- 使用/新增社团共享资源、全站共享资源、品牌资源、默认封面或成员头像（包括结构资源命名的文件）。
- 需要仓库 write 权限、协作者、`club/<slug>` 分支或 worktree，或需要维护者/AI 代提交。
- 需要新增 `.gitallowed` 例外、调整媒体策略或使用新格式。
- 媒体转码、压缩或大文件处理你无法完成；图片超过 2 MiB 或文件达到 25 MiB。
- CI `Verify site` 失败且无法按文档修复，或不确定诊断含义。
- 需要预览 Access（当前仅 Cloudflare 账号成员可访问，邮箱白名单待配置）、预览打不开，或需要维护者提供文件审查。
- 需要指定/更换内容审查者、记录或更新审查结论。
- 需要新增/移除社团、跨 type 移动条目或批量改 id/slug（归档/删除条目可在用户明确确认后按 `manage-clubs-and-entries` 流程执行；跨社团移动由维护者协调）。
- 合并、撤回、回滚、部署与预览配置，以及 `SITE_URL`、Cloudflare、GitHub 设置。
- 任何涉及 `src/generated/registry.ts`、脚本、workflow、依赖或 `public/` 的改动。
