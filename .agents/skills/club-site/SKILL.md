---
name: club-site
description: club-site 仓库总 skill：项目结构、全局约束、角色与 AI 权限、分支/worktree/PR/审查/合并/部署、校验命令，以及 add-content-type、create-content、manage-clubs-and-entries、add-component 的索引。任何本仓库改动前先读。
whenToUse: 开始任何 club-site 仓库任务时；不确定权限、分支、PR、审查、合并、部署或校验规则时；需要选择子 skill 时。
---

# club-site：仓库总 skill

本文件是 `club-site` 仓库的总入口。任何改动前先读本 skill，再按任务加载子 skill。以下路径均相对仓库根。

## 全局约束（所有任务）

- 先读本 skill，确认角色、权限与分支模型；不要越过角色边界。代码/契约是事实来源，文档与源码不一致时以源码为准，并在同一 PR 中同步文档。
- 所有改动都通过 PR 到 `main`。**不要直推 `main`，不要 force-push，不要合并 PR**（AI 不合并；合并由维护者执行），**不要使用 `--no-verify`**。
- **分支模型**：
  - **内容改动**（`src/clubs/<slug>/content/entries/**`、`src/clubs/<slug>/content/pages/**`、`src/clubs/<slug>/content/assets/entries/**`）使用长期分支 `club/<slug>`，worktree 在 `../club-site-<club>`；PR 到 `main`；合入后执行 `git fetch origin && git merge origin/main` 回社团分支；不 force-push。移除/归档已发布条目（含把私有资源移入 `_archive/`）也走 `club/<slug>`。`club/<slug>` 不用于维护改动。
  - **维护改动**（模板、组件、契约、站点页、共享资源、文档、部署，含社团模板覆盖、社团 `meta.yaml`、新增/移除社团）从 `main` 切短生命周期分支 `maint/<topic>`，worktree 在 `../club-site-maint-<topic>`；PR 到 `main`；合入后删除分支和 worktree；维护分支不需要 merge main 回长期分支。
- **内容审查与批准**：内容审查者不合并 PR；当前单协作者下分支保护暂不要求批准，加入第二个维护者/审查者后恢复 1 个必需批准；启用必需批准后，有 write 权限者（包括内容审查者）的 GitHub Approve 可计入，无 write 权限或无 GitHub 账号时由维护者在 PR 记录结论并正式批准。维护者始终负责任务范围内的技术审查并执行合并。
- 内容创作者场景的 AI 只写条目、草稿和条目私有资源；维护者明确委托时，AI 才能按维护者权限改契约/模板/组件/文档。站点页与社团 about 是维护者操作，只有维护者委托的 AI 可做。
- 删除条目或社团前必须得到用户明确确认。条目先归档到 `_archive/` 并把私有资源一起移走，确认后再物理删除；社团删除整个目录并清理引用。流程见 [manage-clubs-and-entries](../manage-clubs-and-entries/SKILL.md)。
- 契约、模板、组件、类型、新增/修改 skill 等改动必须同步文档、测试与相关 skills；见“文档与 skills 同步”。
- 站点模板集是闭合的：`src/site/templates/` 中契约之外的模板会被 preflight（`TEMPLATE_UNKNOWN`）和 registry 生成阶段拒绝；社团模板只能覆盖已有契约模板，不能新增模板名或覆盖 `index`/`about`/`not_found`。
- 不要手改 `src/generated/registry.ts`；它由 `src/lib/registry-generator.ts` / `pnpm check` 生成并做双向契约检查。
- 提交钩子会拒绝 `.gitallowed` 之外的原始媒体、达到 25 MiB 的文件以及格式化问题；按提示转码/压缩/格式化，不要绕过。规则见 [docs/ASSET_GUIDE.md](../../../docs/ASSET_GUIDE.md)。

## 项目结构（主干）

- `src/clubs/{club}/`：一个社团的隔离单元（当前仓库**没有** `src/clubs/`；演示社团在 `tests/fixtures/site/clubs/`，只作为测试夹具，不在站点构建中）。
  - `meta.yaml`：社团身份、简介、主题、导航、成员、关联链接、`order`、默认封面 alt、SEO 覆盖。
  - `content/entries/{type-dir}/`：条目（`activity` 活动、`workshop` 文创，均为 `.md`/`.mdx`；`gallery` 为 `.yaml`）。
  - `content/pages/about.(md|mdx)`：可选的社团 about 富文本页。
  - `content/assets/entries/{id}/`：条目私有资源；`content/assets/shared/`：社团共享资源。
  - `content/_drafts/`、`content/_archive/`、`content/_examples/`：可选目录；语义见 create-content 与 manage skill。
  - `templates/`、`components/`：社团模板覆盖、组件覆盖与社团专属组件。
- `src/site/`：全站层。
  - `content/meta.yaml`、`content/types.yaml`；`content/pages/index.(md|mdx)`、`content/pages/about.(md|mdx)`。
  - `content/assets/`（`brand/`、`shared/` 等全站共享资源）；`content/_drafts/`、`content/_examples/`。
  - `templates/`（全站模板集）、`components/`（12 个全站组件的实现）、`layouts/`（`BaseLayout`/`ClubLayout`）、`partials/`（`SiteHeader`、`SiteFooter`、`ClubWall`、`TypeDirectory`、`ClubSubnav`、`EventDetail`、`WorkDetail`、`EntryByline` 与 `entry-credits.ts` 等）、`styles/`（`site.css`、`components.css`）。
- `src/schemas/`：契约。`content-types.ts`（type registry）、`entries.ts`（条目 schema）、`template-props.ts`（模板上下文/契约映射）、`component-props.ts`（组件内容/resolved 契约）、`assets.ts`、`links.ts`、meta/page schema、`contract-check.ts`。
- `src/lib/`：loader、`SiteModel`/preflight、页面装配、registry 生成、组件绑定、资源/链接/MDX 校验、路径策略、`SITE_URL` 解析、字体子集生成与注入（`font-subsets.ts`/`font-integration.ts`）等；字体子集生成产物（`src/generated/fonts/`、`public/generated/fonts/`、`dist/generated/fonts/`）不提交。
- `src/pages/`：极薄路由（`index`、`about`、`[...path]`、`404`、`sitemap.xml.ts`、`robots.txt.ts`）。
- `src/generated/registry.ts`：生成的模板/组件 registry，不手改。
- `docs/`：`DESIGN.md`、内容/模板/组件/资源指南、`docs/README.md` 与用户文档。
- `scripts/`：registry 生成、独立 preflight、Git 钩子与媒体/大小检查。
- `tests/`：单元测试、契约类型检查、构建测试；`tests/fixtures/site/clubs/` 是演示社团（robotics、photography）测试夹具，`tests/helpers/club-fixtures.ts` 的 `installClubFixtures(root)` 把夹具叠加到临时构建根的 `src/clubs/`；`spec/`：流程规范；`.github/workflows/`：CI/CodeQL 工作流；`.agents/skills/`：本仓库 skills；`AGENTS.md`：根入口。
- 根配置：`astro.config.ts`、`wrangler.jsonc`、`src/content.config.ts`、`.githooks/`、`.gitallowed`、`package.json`。

## Skills 索引

| skill                                                            | 何时使用                                                                                        | 主要触碰范围                                                                |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| [club-site](../club-site/SKILL.md)（本文件）                     | 任何改动前的总入口；确定角色、权限、分支、PR、审查、部署、校验规则；没有专门 skill 的维护者改动 | 按任务；通常为文档/流程                                                     |
| [add-content-type](../add-content-type/SKILL.md)                 | 以代码契约新增内容 type                                                                         | `content-types.ts`、`entries.ts`、`types.yaml`、详情/列表模板、测试与文档   |
| [create-content](../create-content/SKILL.md)                     | 按 type 创建/修改条目；把原文/素材转成条目；管理条目私有资源                                    | `content/entries/**`、`content/_drafts/**`、`assets/entries/**`             |
| [manage-clubs-and-entries](../manage-clubs-and-entries/SKILL.md) | 添加/移除社团；移除条目；批量移动/改 id/slug；编辑社团 meta 与共享资源                          | `src/clubs/{club}/` 的社团级文件；删除/归档流程                             |
| [add-component](../add-component/SKILL.md)                       | 新增全站组件；社团覆盖组件；社团专属组件                                                        | `component-props.ts`、`site/components/`、`clubs/*/components/`、测试与文档 |

没有专门 skill 的维护者改动（站点页、布局/partials、解析器、契约内部实现、CI/部署、`docs/`、`skills` 本身）先读本 skill 和对应指南；新增 type/组件/社团仍按上表加载对应 skill。

## 角色与 AI 权限

| 角色                                         | 主要写入/职责                                                                                                                                                                                                                                                                                                                   | 边界                                                                 |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| 内容创作者（即 DESIGN §8「宣传成员」）       | 已发布条目、`content/_drafts/**`、条目私有资源；经用户明确确认后可在自己社团范围内归档/删除条目                                                                                                                                                                                                                                 | 不改社团 `meta.yaml`、共享资源、模板、组件、契约、站点页、社团 about |
| 内容审查者（新增）                           | 事实与文风审查结论                                                                                                                                                                                                                                                                                                              | 不做技术审查、不合并 PR；GitHub 账号与 write 权限可选                |
| 维护者（站点 / 模板组件 / 社团维护者的统称） | 按领域维护：站点维护者负责 `astro.config.*`、`src/lib/**`、site meta/types/pages/assets；模板/组件维护者负责 `src/site/templates/**`、`src/site/components/**`、`clubs/*/templates/**`、`clubs/*/components/**`、`schemas/**`；社团维护者负责 `meta.yaml`、社团共享资源、社团 about；维护者共同负责社团生命周期、技术审查与合并 | 不绕过契约；不随意改内容创作者区（删除/归档等破坏性操作按流程确认）  |

AI 权限（最终约定，优先于 DESIGN §8 的旧“AI 助手”行）：

- **内容创作者场景的 AI**：只写条目、草稿和条目私有资源；不写 `meta.yaml`、共享资源、模板、组件、契约、站点页、社团 about。归档/删除条目必须先得到用户明确确认，再按 manage skill 执行；社团新增/移除仍由维护者执行。
- **维护者明确委托时**：AI 可按维护者权限修改契约、模板、组件和文档；站点页与社团 about 仅在维护者明确委托时可做。委托不改变 PR/审查/合并规则。
- **所有 AI**：不得直推 `main`、不得合并 PR、不得 force-push、不得使用 `--no-verify`；AI 不能充当内容审查者，人工审查结论必须记录在 PR。
- 任务需要越权或信息不足时，停下并请维护者处理；不要用占位事实或改弱校验来绕过。

## 分支、worktree、PR、审查与合并

- **内容改动**走 `club/<slug>` 长期分支与 `../club-site-<club>` worktree（例如 `git worktree add ../club-site-<club> club/<club>`，`<club>` 换为社团 slug）；合入后在该社团分支执行 `git fetch origin && git merge origin/main`，不 force-push。
- **维护改动**从 `main` 切 `maint/<topic>` 短生命周期分支与 `../club-site-maint-<topic>` worktree；PR 合入后删除分支和 worktree，不需要 merge main 回长期分支。含社团模板覆盖、社团 `meta.yaml`、共享资源、站点页、文档、部署、新增/移除社团。
- 所有 PR 目标为 `main`。PR 以 **merge commit** 合并；不依赖 squash/rebase 改写历史。`main` 要求必需 PR 与必需的 CI 检查，分支最新、禁止强推/删除、管理员不可绕过；当前单协作者下必需批准暂为 0，加入第二个维护者/审查者后恢复至少 **1 个必需批准**；只有维护者合并。
- **分支必须保持最新**：分支保护包含“要求分支最新 + 推送新提交后过期批准失效”。`club/<slug>` 上的 PR 合并前若落后 `main`，先在该社团分支执行 `git fetch origin && git merge origin/main` 并推送（不 force-push），再等待 CI 与批准；`maint/<topic>` 上的 PR 同理从 `main` 同步后重跑 CI/等待批准。推送新提交会使过期批准失效，需重新获得批准；内容有实质变化时重新请内容审查者确认，维护者不要用旧结论合并。内容 PR 的合并仍由维护者执行。
- **内容 PR**：按改动文件判断，**不等同于分支类型**。改动已发布条目/页面（`src/clubs/*/content/entries/**`、`src/clubs/*/content/pages/**`、`src/site/content/pages/**`）或社团 `meta.yaml` 的 PR 是内容 PR（新增/移除社团会新增/删除社团 meta 与内容，也按内容 PR）；内容审查者只审事实/文风，维护者做技术审查并合并。站点页改动虽然走 `maint` 分支，仍是内容 PR；归档/删除已发布条目即使同时新增 `_archive/` 文件，也仍是内容 PR（它改动了已发布条目/资源）。仅整理 `_drafts/`、`_archive/`、`_examples/` 且不改动已发布内容的 PR 才按维护 PR 处理；`_archive/` 目录本身不参与构建。
- **内容审查者的批准**：内容审查者不合并 PR；启用必需批准后，有 write 权限时其 GitHub Approve 可计入 1 个必需批准；无 write 权限或无 GitHub 账号时，其结论由维护者在 PR 中记录，维护者正式批准。维护者始终负责任务范围内的技术审查。
- **PR 记录**：PR 描述/模板记录**内容审查者与内容审查结论**；维护者技术审查通过 GitHub Review/批准与合并记录。审查者无 GitHub 账号时由维护者代记。一个 PR 同时改内容与代码时，内容部分走事实/文风审查，技术部分由维护者审查。
- **不能由 AI 完成**：合并 PR、直推 `main`、绕过分支保护/必需 CI、代替内容审查者做人工结论。

## 部署与预览

以下为当前部署约定；Cloudflare Workers Builds 的连接、构建环境、Worker、Access 与 GitHub 分支保护由维护者在外部设置中维护，以实际配置为准。

- 平台：Cloudflare Workers（Static Assets）+ Cloudflare Workers Builds（GitHub App 集成）。Wrangler 配置在仓库根目录 `wrangler.jsonc`，Worker 名 `club-sites`。GitHub Actions 只运行 CI 与 CodeQL；没有 Deploy 工作流，也不在 GitHub 保存 Cloudflare token。
- 生产：push 到 `main` 触发 Cloudflare 构建，运行 `pnpm run build` 后执行 `npx wrangler deploy`。构建环境变量 `SITE_URL` 在 Cloudflare 中设置为生产地址（当前为 `https://club-sites.n2567347413.workers.dev`）；本地/CI 未设置时回退 `https://example.com`。生产构建不单独运行 `pnpm test`，测试由合并前的必需 CI 检查 `Verify site` 负责。
- 预览：push 到非 `main` 仓库分支触发 Cloudflare Preview 构建，运行 `pnpm run build` 后执行 `npx wrangler preview`；Cloudflare GitHub App 在 PR 上评论 Preview URL。fork PR 不触发本仓库的 Workers Builds；仓库内分支（包括 Dependabot 分支）会触发预览。
- 预览由 Cloudflare Access 保护（Worker 的 `preview_worker` 目标）；当前只允许当前 Cloudflare 账号成员，邮箱 OTP 白名单待维护者配置。
- Cloudflare Workers Builds 的构建命令、`SITE_URL`、Worker、Access 与 `main` 分支保护由维护者维护；不要把凭据、token、Access 白名单或部署密钥写进仓库文件、技能或 PR。

## 校验与质量门槛

- `pnpm check`：生成 registry → preflight（`astro sync` 复用 loader/SiteModel）→ `astro check`。任何改动前至少运行它。
- `pnpm test`：Vitest 单元测试与构建测试（含 `tests/build-slice.test.ts` 等）。契约、模板、组件、内容、构建相关改动同时运行。
- `pnpm build`：`pnpm check` + 静态构建。CI 总是运行 `pnpm check`、`pnpm test`、`pnpm build`。
- `pnpm validate` / `pnpm check:examples`：复用同一 preflight 的独立命令；`pnpm format` 可手动格式化；`pnpm dev` 本地预览。
- 不手改 `src/generated/registry.ts`；registry 生成器会检查模板/组件缺失、额外模板、模板 Props、组件覆盖契约与未知社团模板。
- 提交钩子（`.githooks/pre-commit`）依次检查媒体、25 MiB 上限、Prettier/lint-staged；不要用 `--no-verify` 跳过。媒体转码与大文件处理见 [docs/ASSET_GUIDE.md](../../../docs/ASSET_GUIDE.md)。
- 新增文件/文档/skills 或改动契约/行为后，同步更新对应指南、README、DESIGN 与测试；不要只改代码或只改文档。

## 文档与 skills 同步

| 改动                                   | 至少同步                                                                                                                                                                                         |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 新增/修改 type、capabilities、模板契约 | `docs/DESIGN.md`（类型表/扩展清单）、`docs/CONTENT_GUIDE.md`、`docs/TEMPLATE_GUIDE.md`（如行为变化）、`README.md`（类型/页面/构建产物说明；不写死测试计数）、对应 `tests/`、必要时本 skills 索引 |
| 新增/修改组件或社团覆盖                | `docs/COMPONENT_GUIDE.md`、`README.md`（组件清单）、`docs/CONTENT_GUIDE.md`（若 MDX 可用）、`docs/TEMPLATE_GUIDE.md`（若影响标题层级）、对应 `tests/`                                            |
| 条目/社团/资源规则或删除流程变化       | `docs/CONTENT_GUIDE.md`、`docs/ASSET_GUIDE.md`、`README.md`、本 skills 与 `AGENTS.md`                                                                                                            |
| 流程/角色/分支/审查/部署变化           | `spec/`、`docs/README.md` 与用户文档、本 skill、`AGENTS.md`                                                                                                                                      |
| skills/AGENTS 自身变化                 | 保持简短、可路由；不要复制整篇指南；检查 skill 名与目录一致                                                                                                                                      |

README 的“当前实现”与页面数量断言（如 `tests/build-slice.test.ts`）会随真实内容变化；测试计数以 `pnpm test` 输出为准，不写死在 README/DESIGN 里。为有意的行为变化更新测试与文档，不要为了通过测试删弱断言。

## 删除操作

- 删除条目或社团前必须取得用户明确确认（说明确切 slug/type/id 与将删除的路径）；含义不清时先追问。
- 条目：内容创作者可在自己社团范围内，经用户明确确认后执行（AI 必须先取得明确确认）；先把条目文件移到 `content/_archive/` 的约定路径，同时把 `content/assets/entries/{id}/` 一起移出可扫描路径；确认后再物理删除归档文件。不能留下私有资源目录残留（会触发 `ORPHAN_PRIVATE_ASSET`）。
- 社团：确认后删除整个 `src/clubs/<slug>/` 目录，并清理站点/社团导航、其它内容中的链接、测试/文档引用与 `.gitallowed` 中的精确路径；运行 `pnpm check`。若删除对象是 `tests/fixtures/site/clubs/` 中的演示夹具，同时更新依赖它的构建断言，不要删弱断言。
- 两步流程与批量移动/id/slug 风险见 [manage-clubs-and-entries](../manage-clubs-and-entries/SKILL.md)。
