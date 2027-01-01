# AGENTS.md

本仓库是 `club-site`：内容驱动的社团展示静态站点（Astro）。开始任何改动前先读：

- [docs/README.md](docs/README.md)：用户入口与指南索引。
- [.agents/skills/club-site/SKILL.md](.agents/skills/club-site/SKILL.md)：仓库总 skill，包含结构、全局约束、角色/AI 权限、分支/PR/审查/部署、校验与 skills 索引。

## 按任务加载 skill

- 新增内容 type：`.agents/skills/add-content-type/SKILL.md`
- 创建/修改条目与条目私有资源（含原文转内容）：`.agents/skills/create-content/SKILL.md`
- 添加/移除社团、移除或批量移动条目、编辑社团 meta/共享资源：`.agents/skills/manage-clubs-and-entries/SKILL.md`
- 新增全站组件、社团覆盖/专属组件：`.agents/skills/add-component/SKILL.md`

## 角色与 AI 权限

- 内容创作者（即 DESIGN §8「宣传成员」）：条目、草稿、条目私有资源。
- 内容审查者（新增）：只审事实/文风，不做技术审查，不合并 PR。
- 维护者：站点维护者、模板/组件维护者、社团维护者的统称；负责契约、模板、组件、社团 meta、共享资源、站点页、技术审查与合并。
- 内容创作者场景的 AI 只写条目/草稿/条目私有资源；归档/删除条目必须先在用户明确确认后按 manage skill 执行。维护者明确委托时，AI 才能按维护者权限改契约/模板/组件/文档。站点页与社团 about 是维护者操作；社团新增/移除仍由维护者执行。
- AI 不得直推 `main`，不得合并 PR，不得 force-push，不得使用 `--no-verify`；所有改动走 PR。

## 分支、PR 与审查

- **内容改动**（`src/clubs/<slug>/content/entries/**`、`src/clubs/<slug>/content/pages/**`、`src/clubs/<slug>/content/assets/entries/**`；含移除/归档已发布条目）使用长期分支 `club/<slug>`，worktree 在 `../club-site-<club>`；PR 到 `main`；合入后执行 `git fetch origin && git merge origin/main` 回社团分支；不 force-push。
- **维护改动**（模板、组件、契约、站点页、共享资源、文档、部署，含社团模板覆盖、社团 `meta.yaml`、新增/移除社团）从 `main` 切短生命周期分支 `maint/<topic>`，worktree 在 `../club-site-maint-<topic>`；PR 到 `main`；合入后删除分支和 worktree；不需要 merge main 回长期分支。
- PR 以 merge commit 合并；`main` 要求必需 PR 与必需的 CI 检查，分支最新、禁止强推/删除、管理员不可绕过。当前仓库只有一个协作者，必需批准暂为 0；加入第二个维护者/审查者账号后恢复至少 1 个必需批准。只有维护者合并。
- 合并前分支必须最新：若落后 `main`，先在当前分支执行 `git fetch origin && git merge origin/main` 并推送（不 force-push），再等 CI/批准；维护分支同理从 `main` 同步。推送新提交会使过期批准失效，需要重新批准；内容有实质变化时重新请内容审查者确认，维护者不要用旧结论合并。内容 PR 的合并仍由维护者执行。
- 内容 PR（已发布条目/页面、社团 `meta.yaml`，含新增/移除社团）由内容审查者审事实/文风。内容审查者不合并 PR；启用必需批准后，有 write 权限时其 GitHub Approve 可计入 1 个必需批准；无 write 权限或无 GitHub 账号时，其结论由维护者在 PR 记录并正式批准。维护者始终做技术审查并执行合并；PR 描述/模板记录内容审查者与内容审查结论，维护者技术审查通过 GitHub Review/批准与合并记录。
- AI 不充当内容审查者；人工审查结论必须记录在 PR。

## 部署摘要

- Cloudflare Workers（Static Assets）+ Cloudflare Workers Builds（GitHub App 集成）。GitHub Actions 只运行 CI 与 CodeQL，没有 Deploy 工作流，也不在 GitHub 保存 Cloudflare API token。仓库根目录 `wrangler.jsonc` 配置 Worker `club-sites` 与静态资源目录 `dist`。
- 生产：push `main` 触发 Cloudflare 构建，运行 `pnpm run build` 后 `npx wrangler deploy`。预览：非 `main` 分支触发 `pnpm run build` 后 `npx wrangler preview`，Cloudflare GitHub App 在 PR 评论 Preview URL。生产与 Preview Base 的构建环境变量 `SITE_URL` 在 Cloudflare 中设置（当前为 `https://club-sites.n2567347413.workers.dev`）；本地/CI 未设置时回退 `https://example.com`，不当作生产地址。
- 生产构建不单独运行 `pnpm test`；测试由合并前的必需 CI 检查 `Verify site` 负责。
- 预览置于 Cloudflare Access 后（Worker 的 `preview_worker` 目标）；当前只允许 Cloudflare 账号成员，邮箱 OTP 白名单待维护者配置。fork PR 不触发本仓库的 Workers Builds；仓库内分支（包括 Dependabot 分支）会触发预览。
- Cloudflare Workers Builds 连接、Worker、构建环境、Access 与 `main` 分支保护由维护者配置；以实际设置为准。

## 校验

- 至少 `pnpm check`；契约、模板、组件、内容或构建相关改动同时运行 `pnpm test` 与 `pnpm build`；CI 总是运行三者。
- 不手改 `src/generated/registry.ts`；由 `pnpm check` 生成并校验。
- 提交钩子检查媒体格式、单文件 25 MiB 上限和格式化；不要绕过。`pnpm format` 可手动格式化。
- 删除条目或社团前必须得到用户明确确认；条目先归档到 `_archive` 并移走私有的资源，确认后再物理删除。流程见 manage skill。

## 事实来源

- 以源码契约为准：`src/schemas/content-types.ts`、`src/schemas/entries.ts`、`src/schemas/component-props.ts` 等；发现文档不一致时在 PR 中同步文档。
- `workshop` 的显示名是**文创**（type key、目录/URL 段与模板名仍为 `workshop`）；它没有时间/地点等事件字段，可填 `authors`，不参与 latest/upcoming。
- 当前仓库**没有演示社团**：`src/clubs/` 不存在，站点只有站点页；演示社团（robotics、photography）只作为 `tests/fixtures/site/clubs/` 的测试夹具，由 `tests/helpers/club-fixtures.ts` 在测试临时副本里叠加到 `src/clubs/`。不要为通过测试删弱断言或随意改写夹具。
- 站点当前无社团时的空状态、测试夹具注入与页面数量以 `docs/DESIGN.md` §13 与 `docs/TEMPLATE_GUIDE.md` 为准。
