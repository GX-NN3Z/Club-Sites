# 仓库维护者指南

> 本页的「维护者」是 [设计基线 §8 角色](../DESIGN.md#8-角色) 中站点维护者、模板/组件维护者与社团维护者的统称。维护者负责技术合规、审查流程与合并；内容创作者对应设计基线的「宣传成员」，内容审查者为本仓库新增角色。
> 文档索引：[docs/README.md](../README.md) · 内容创作者：[内容创作者指南](content-creator.md) · 内容审查者：[内容审查者指南](reviewer.md) · 设计基线：[DESIGN.md](../DESIGN.md) · 自动化规范：[GitHub 自动化规范](../../spec/spec-process-cicd-repository-automation.md) · AI 入口：[AGENTS.md](../../AGENTS.md)

## 架构概览

数据流：

```text
内容文件 → loader → SiteModel/preflight → assemble → 模板/组件 → 路由/静态页 → 构建 → 部署
```

| 阶段                  | 入口                                                                                                                                                                | 职责                                                                                                                                                                                                                                                                    |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 内容文件              | `src/site/content/**`、`src/clubs/{club}/content/**`                                                                                                                | 条目、站点页、社团 about、`meta.yaml`、`types.yaml`、条目私有/社团共享/全站共享资源；`_drafts/`、`_archive/` 不参与构建，`_examples/` 参与校验但不发布                                                                                                                  |
| loader                | `src/content.config.ts`、`src/lib/content-loader.ts`                                                                                                                | 单个 Astro content collection 承载 entries、site pages、club pages；先读取原始 frontmatter/正文并注入路径派生的 `club`/`type`/`id` 或 `kind`/`page`，运行 preflight，全部通过后才 `parseData`；`_examples` 复用同一校验但不进入 store/路由；重复 id 在 prepare 阶段报出 |
| SiteModel / preflight | `src/lib/load-site.ts`、`src/lib/site-model.ts`、`src/lib/site-files.ts`、`src/schemas/**`                                                                          | 归一化、索引与 `validateSite`：契约、MDX 子集、时间/时长、资源 scope/存在性/格式/大小、链接、共享计数、结构资源、模板/组件存在性与覆盖、站点页/社团 about、SEO 等；错误阻断，警告不阻断                                                                                 |
| assemble              | `src/lib/assemble-page.ts`、`src/lib/bind-components.ts`、`src/lib/mdx-validate.ts`、`src/lib/asset-resolver.ts`、`src/lib/link-resolver.ts`                        | 回退、合并、MDX 渲染、排序与页面数据；把 `ImageRef`/`LinkTarget` 绑定为 resolved 值；产出 `PageContext`                                                                                                                                                                 |
| 模板/组件             | `src/site/templates/`、`src/site/components/`、`src/site/layouts/`、`src/site/partials/`、`src/site/styles/`；社团覆盖 `src/clubs/{club}/templates/`、`components/` | 模板只接收 `PageContext`，不查询集合、不读路由参数、不拼物理路径、不调用 `render`；社团模板只能覆盖契约内模板；社团专属组件不进组件表/MDX                                                                                                                               |
| 路由/静态页           | `src/pages/index.astro`、`about.astro`、`404.astro`、`[...path].astro`、`sitemap.xml.ts`、`robots.txt.ts`                                                           | 极薄路由；路由枚举来自 `SiteModel`；404 固定 `noindex`、无 canonical、不入 sitemap；sitemap 复用 `model.routes` 并排除 `not-found`                                                                                                                                      |
| 构建                  | `astro.config.ts`、`src/lib/registry-generator.ts`、`scripts/generate-registry.ts`、`scripts/validate.ts`、`package.json`                                           | 配置钩子在生成 registry 前清理过期的 `.mdx` content-modules 缓存，然后生成 `src/generated/registry.ts`；`pnpm check` 做 registry → preflight → `astro check`，`pnpm build` 是 check + 静态构建                                                                          |
| 部署                  | `wrangler.jsonc`、Cloudflare Workers Builds 设置（外部）                                                                                                            | Cloudflare Workers（Static Assets）生产部署与 PR 预览；详见 [部署与预览](#部署与预览)                                                                                                                                                                                   |

- `src/generated/registry.ts` 是自动生成物，**不要手改**；`pnpm check` 或 Astro 配置钩子会重新生成它，并对模板/组件/覆盖做双向 Props 兼容检查。
- 站点模板集是闭合的：`src/site/templates/` 中契约之外的模板会在 preflight（`TEMPLATE_UNKNOWN`）和 registry 生成阶段被拒绝；`index`/`about`/`not_found` 不可被社团覆盖，`not_found` 是必填模板。
- 页面模型、契约、模板/组件 Props、SEO 与校验细节以 [DESIGN.md](../DESIGN.md) 及四篇主题指南为准；本页不重复契约定义。当前仓库没有 `src/clubs/`、站点内容只有站点页；演示社团（robotics、photography）只作为 `tests/fixtures/site/clubs/` 测试夹具，由 `tests/helpers/club-fixtures.ts` 在测试临时副本中叠加到 `src/clubs/`。

## 角色与权限

| 角色                      | 主要写入 / 职责                                                                                                                                                        | 边界                                                                                                                                                                                      |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 站点维护者                | `astro.config.*`、`src/lib/**`、`src/site/content/meta.yaml`、`src/site/content/types.yaml`、`src/site/content/pages/**`、`src/site/content/assets/**`；部署与外部设置 | 不绕过契约与 CI                                                                                                                                                                           |
| 模板/组件维护者           | `src/site/templates/**`、`src/site/components/**`、`clubs/*/templates/**`、`clubs/*/components/**`、`src/schemas/**`                                                   | 不绕过契约；覆盖不能删必填 prop、改类型或改语义；不随意改内容数据                                                                                                                         |
| 社团维护者                | `clubs/{club}/meta.yaml`、`clubs/{club}/content/assets/shared/**`、社团 about、社团生命周期                                                                            | 不随意改内容创作者区；归档/删除等破坏性操作按流程确认                                                                                                                                     |
| 内容创作者（宣传成员）    | `content/entries/**`、`content/_drafts/**`、条目私有资源；可自提交（需仓库 write 权限，靠 `main` 保护禁止直推）；可在用户明确确认后按 manage skill 归档/删除本社团条目 | 不改社团 `meta.yaml`、站点页、社团 about、共享资源、模板、组件、契约；不能合并 PR                                                                                                         |
| 内容审查者（新增）        | 审内容 PR 的事实与文风，给出「通过 / 需修改」；GitHub 账号与 write 权限可选                                                                                            | 不做技术审查、不合并 PR；无 GitHub 账号时通过预览或维护者提供的文件审查，结论由维护者代记                                                                                                 |
| AI 助手（内容创作者场景） | 条目、草稿、条目私有资源；可开 PR                                                                                                                                      | 不改契约、模板、组件、站点页、社团 about、社团 meta、共享资源；不直推 `main`、不强推、不合并、不使用 `--no-verify`；归档/删除须先取得用户明确确认并按 `manage-clubs-and-entries` 流程执行 |
| AI 助手（维护者明确委托） | 按委托改契约、模板、组件、文档；可开 PR；站点页与社团 about 仅在明确委托时可做                                                                                         | 不改变 PR/审查/合并规则；不直推 `main`、不合并、不跳过 CI                                                                                                                                 |
| 内容审查                  | 只做内容事实/文风结论                                                                                                                                                  | AI 不能充当内容审查者；人工审查结论必须记录在 PR 中                                                                                                                                       |

- 角色是职责划分，不是 GitHub 权限的自动映射。仓库协作者 write、GitHub 分支保护、Cloudflare Workers Builds 的 Worker/构建环境与 Access 均由维护者在 GitHub/Cloudflare 设置中手工配置，不在仓库文件中。
- 站点页与社团 about 是维护者操作：内容创作者不改它们，AI 仅在维护者明确委托时可协助；社团新增/移除由维护者执行。分支上，社团 about 属于社团内容改动（`club/<slug>`），站点页属于站点级维护改动（`maint/<topic>`）；PR 类型仍按改动文件判断（见下）。
- 内容审查者与批准：内容审查者不合并 PR；当前单协作者下分支保护暂不要求必需批准，恢复 1 个必需批准后，**有 write 权限时，其 GitHub Approve 可计入该批准**；没有 write 权限或没有 GitHub 账号时，其结论只作为内容审查记录，由维护者记录并给出 GitHub 必需批准。维护者始终做技术审查并执行合并；如果内容审查者的 Approve 已经满足必需批准，维护者完成技术审查后即可合并，不必再点第二个 Approve。
- 没有 CODEOWNERS：内容审查者由 [PR 模板](../../.github/pull_request_template.md) 指定并记录结论，不通过 GitHub code owners 或 `CODEOWNERS` 文件。

## 分支、worktree、PR 与合并

所有改动都通过 PR 合入 `main`；不直接推送、不强推、不使用 `--no-verify`。`main` 受保护，合并由维护者执行；内容审查者和 AI 都不合并 PR。

| 用途     | 分支            | 本地 worktree                | 生命周期                       | 合入后                                                                    |
| -------- | --------------- | ---------------------------- | ------------------------------ | ------------------------------------------------------------------------- |
| 内容改动 | `club/<slug>`   | `../club-site-<club>`        | 每社团长期分支                 | 在社团分支执行 `git fetch origin && git merge origin/main`；不 force-push |
| 维护改动 | `maint/<topic>` | `../club-site-maint-<topic>` | 从 `main` 切出的短生命周期分支 | 删除分支和 worktree；不需要 merge main 回长期分支                         |

- **内容改动**（`src/clubs/<slug>/content/entries/**`、`content/pages/**`、`content/assets/entries/**`，含移除/归档已发布条目）使用 `club/<slug>`。内容创作者、代提交者或维护者修改这些路径时都在该社团的内容分支上工作。
- **维护改动**（模板、组件、契约、站点页、共享资源、文档、部署，含社团模板覆盖、社团 `meta.yaml`、新增/移除社团）使用 `maint/<topic>`；社团相关维护也走 `maint/<topic>`，不占用 `club/<slug>`；`club/<slug>` 只用于内容改动。
- 归档/删除已发布条目的 PR 会改动 `content/entries/**` 或 `content/pages/**`，仍按**内容 PR**审查；它属于社团内容改动，应在对应 `club/<slug>` 上完成。整社团移除走 `maint/<topic>`（见[增删改流程](#增删改流程)）。
- 维护分支合入后删除远程/本地分支和 worktree；内容分支合入后保留，并把 `main` 合并回去（不 force-push）。

worktree 示例（替换 slug/topic）：

```bash
git fetch origin
git worktree add ../club-site-<club> club/<club>   # <club> 换为社团 slug
git worktree add -b maint/topic ../club-site-maint-topic origin/main
```

### PR 类型与审查

| 类型    | 什么算                                                                                                                                                     | 审查与合并                                                      |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| 内容 PR | 改动已发布条目/页面（`content/entries`、`content/pages`）或社团 `meta.yaml`；新增/移除社团会新增/删除社团 meta 与内容，也按内容 PR；混合 PR 按内容 PR 处理 | 内容审查者审事实/文风，结论记入 PR 模板；维护者审技术合规并合并 |
| 维护 PR | 其余改动：模板、组件、契约、站点、共享资源、脚本、workflow、部署、文档等                                                                                   | 维护者审查、批准并合并                                          |

- 只整理 `_drafts/`、`_archive/` 或 `_examples/`、不改动已发布内容的 PR 按维护 PR 处理；归档/删除已发布条目会改变已发布内容，按内容 PR 处理，归档/删除操作本身还需用户明确确认。
- PR 类型按「改动了哪些文件」判断，不按分支名判断。`maint/<topic>` 上改站点页、社团 `meta.yaml`，或新增/移除社团，仍然是内容 PR；只整理草稿/归档/示例、不改已发布内容的 PR 是维护 PR。
- `main` 当前要求 PR 与 CI、暂不要求必需批准（单协作者）；加入第二个维护者/审查者后恢复 1 个必需批准，只认有 write 权限者的 Approve：内容审查者有 write 权限时可以满足；没有 write 权限或没有 GitHub 账号时，由维护者在 PR 记录审查者结论并正式批准。维护者始终负责技术审查并执行合并。
- PR 模板/描述记录内容审查者与内容审查结论；维护者的技术审查通过 GitHub Review、批准与合并记录体现。
- 合并前分支必须最新：若落后 `main`，先在当前分支执行 `git fetch origin && git merge origin/main` 并推送（不 force-push）；维护分支同理从 `main` 同步。推送新提交会使过期批准失效，需要重新批准；内容有实质变化时重新请内容审查者确认，维护者不要用旧结论合并。

### PR 流程

1. 从正确的分支开始：内容改动更新 `club/<slug>`；维护改动从 `main` 切 `maint/<topic>`。
2. 本地完成改动，按[校验与提交前检查](#校验与提交前检查)运行相应命令。
3. 提交并推送；不 force-push。按 [PR 模板](../../.github/pull_request_template.md) 向 `main` 开 PR，填写改动类型（内容 / 维护 / 混合）、改动摘要、内容审查者、内容审查结论（通过 / 需修改）和自查清单。
4. 等 CI 的必需检查 `Verify site` 通过；Cloudflare GitHub App 会在非 `main` 分支的 PR 上评论构建状态与 Preview URL（见[部署与预览](#部署与预览)）。
5. 内容 PR：内容审查者完成事实/文风审查并记录结论；当前暂不要求必需批准，启用后，有 write 权限的内容审查者可以用 Approve 满足必需批准，否则由维护者记录结论并批准。维护 PR：由维护者审查。若推送了新提交，过期批准会失效，内容有实质变化时重新请内容审查者确认。
6. 合并前确认分支已与 `main` 同步（落后时先 merge `main` 并推送，不 force-push）、技术审查、内容审查记录（内容 PR）与当前启用的批准要求都满足，再以 **merge commit** 合并；不使用 squash/rebase 改写历史。
7. 合并后按分支处理：来自 `club/<slug>` 的 PR 在社团分支执行 `git fetch origin && git merge origin/main`（不 force-push）；来自 `maint/<topic>` 的 PR 删除分支和 worktree（无论 PR 类型是内容还是维护）。`main` 上的新提交会自动触发生产部署。

## 分支保护清单（`main`）

以下是在 GitHub 仓库 Settings → Branches（或 Rulesets）中**手工配置**的，不在仓库文件中；具体 UI 名称可能随 GitHub 版本变化，语义如下：

- [ ] Require a pull request before merging（必须通过 PR）
- [ ] Require approvals：目标 **1** 个批准；当前只有一个协作者，先设为 0（避免自己的 PR 无法合并），加入第二个维护者/审查者后改为 1。GitHub 只统计有 write 权限者的批准（内容审查者有 write 时可满足，否则由维护者批准）
- [ ] Require status checks to pass before merging：必需检查为 CI 的 **`Verify site`**（`.github/workflows/ci.yml` 的 `verify` job）
- [ ] Require branches to be up to date before merging（要求分支最新）
- [ ] Dismiss stale pull request approvals when new commits are pushed（过期批准失效）
- [ ] Do not allow force pushes（禁止强推）
- [ ] Do not allow deletions（禁止删除）
- [ ] Do not allow bypassing the above settings / include administrators（管理员不可绕过）
- [ ] **不要**启用 Require linear history（合并方式是 merge commit）
- [ ] **不要**添加 `CODEOWNERS` 或要求 code owner 审查；内容审查者由 PR 模板指定

补充：

- 必需检查只配 CI 的 `Verify site`；Cloudflare Preview 不是合并门槛，CodeQL 结果由 GitHub Security 查看（是否阻断取决于仓库规则设置）。
- 如果 `Verify site` 还不在 Status checks 列表中，先让 CI 在该仓库运行一次，再回来配置。
- 保护只配置在 `main`；`club/<slug>` 和 `maint/<topic>` 靠约定维护（不 force-push、内容分支回并、维护分支合入后删除）。
- 如果不带 PR 的直接推送仍到达 `main`，Cloudflare 生产构建可能运行；应记为事件，恢复分支保护、审查已部署的提交。分支保护和规则集不在工作流中创建或修改。
- 内容 PR 在内容审查记录完成前不合并；分支保护只检查当前启用的 GitHub 批准要求与 CI，内容审查记录由维护者在合并前确认。
- 合并前分支必须与 `main` 同步；推送新提交会使过期批准失效，需重新批准；内容有实质变化时重新请内容审查者确认，不要用旧结论合并。

## 增删改流程

| 改动                                        | 触碰                                                                                                                           | 指南 / skill                                                                                       | 要点                                                                                                                                                                                              |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 新增/修改条目、私有资源                     | 社团 `content/entries/**`、`assets/entries/**`                                                                                 | [内容作者指南](../CONTENT_GUIDE.md)、[资源指南](../ASSET_GUIDE.md)、`create-content`               | 字段/正文/资源规则以指南和源码契约为准；内容 PR 需内容审查                                                                                                                                        |
| 编辑站点页、社团 about、社团 meta、共享资源 | site/club 页面、`meta.yaml`、`assets/shared/**`、`site/content/assets/**`                                                      | [内容作者指南](../CONTENT_GUIDE.md)、[资源指南](../ASSET_GUIDE.md)、`manage-clubs-and-entries`     | 站点页/社团 meta/共享资源走 `maint/<topic>`；社团 about 走 `club/<slug>`；改到已发布页面/社团 meta 时按内容 PR 审查                                                                               |
| 新增/移除社团                               | `clubs/{club}/`、`meta.yaml`、导航/链接/测试/文档引用                                                                          | `manage-clubs-and-entries`、[DESIGN §11](../DESIGN.md#11-扩展清单)                                 | 走 `maint/<topic>`；但会新增/删除已发布社团 meta 与内容，按内容 PR 记录内容审查者（事实/文风），维护者技术审查并合并；移除前必须得到用户明确确认，删除目录并清理所有引用与 `.gitallowed` 精确路径 |
| 新增内容 type                               | `src/schemas/entries.ts` 分支、`src/schemas/content-types.ts` registry 项、`site/content/types.yaml`、详情/列表模板、测试/文档 | `add-content-type`、[模板指南](../TEMPLATE_GUIDE.md)、[DESIGN §3.1](../DESIGN.md#31-type-registry) | 路由、catch-all、loader 的 type 分支、template/component resolver 不因新增 type 而改；preflight 检查 type/`types.yaml`/模板对齐                                                                   |
| 新增全站组件                                | `src/schemas/component-props.ts`、`src/site/components/{Name}.astro`、测试/文档                                                | `add-component`、[组件指南](../COMPONENT_GUIDE.md)                                                 | 先加内容 schema 与 resolved 映射，再实现纯组件；跑 `pnpm check` 让 registry 校验契约                                                                                                              |
| 社团覆盖/专属组件                           | `clubs/{club}/components/`                                                                                                     | `add-component`、[组件指南](../COMPONENT_GUIDE.md)                                                 | 覆盖必须是已有全站组件，不能删必填 prop/改类型/改语义；专属组件不进组件表/MDX，只供社团模板直接 import                                                                                            |
| 新增/覆盖模板                               | `src/site/templates/`、`clubs/{club}/templates/`                                                                               | [模板指南](../TEMPLATE_GUIDE.md)                                                                   | 站点模板集闭合，额外模板报 `TEMPLATE_UNKNOWN`；社团只能覆盖契约内模板；`index`/`about`/`not_found` 不可覆盖；新增 type 需要详情+列表两个模板                                                      |
| 契约/路由/loader/SEO/校验改动               | `src/schemas/**`、`src/lib/**`、`src/pages/**`、测试                                                                           | [DESIGN.md](../DESIGN.md)、四篇主题指南                                                            | 属于契约或行为变更，需同步测试、文档与 skills；版本升级按契约变更处理                                                                                                                             |
| 部署/workflow/依赖                          | `.github/workflows/**`、`wrangler.jsonc`、`spec/`、`package.json` 等                                                           | [spec](../../spec/spec-process-cicd-repository-automation.md)、[部署与预览](#部署与预览)           | 先更新 spec；本地 actionlint；Dependabot 管依赖更新；不要为 actionlint/wrangler 新增 npm 依赖                                                                                                     |

通用规则：

- 源码契约是事实来源：`src/schemas/content-types.ts`、`entries.ts`、`component-props.ts`、`template-props.ts` 等。发现文档与源码不一致时，以源码为准，并在同一 PR 同步文档。
- 模板/组件的增删改必须先在契约或 type registry 中登记，不能只放文件；registry 会检查模板/组件存在性、额外模板、Props 兼容性与覆盖规则。
- 生产模板/组件不要写测试钩子（`marker`、`overrideText`、仅测试用的 `data-*` 属性等），也不要硬编码社团名或测试文案；覆盖差异用真实可见的 class/样式表达。测试断言可见内容/类名，或在临时副本中注入探针。
- 不要为了通过测试删弱断言或随意改写夹具；有意的行为变化同时更新测试与文档。
- `public/` 只放与内容无关的静态文件；内容资源不进入 `public/`。

### 删除与归档

- 删除条目或社团前必须取得用户明确确认，说明确切的 slug/type/id 与将删除的路径。
- 条目：先归档到 `src/clubs/{club}/content/_archive/`（不参与 loader/preflight/构建/资源扫描）：条目文件放到 `content/_archive/entries/{type-dir}/{id}.{md|mdx|yaml}`，私有资源放到 `content/_archive/assets/entries/{id}/...`；确认后再物理删除归档文件，只要求“从站点移除”时可保留归档。不要留下 `content/assets/entries/{id}/` 残留（会触发 `ORPHAN_PRIVATE_ASSET`）。夹具 `tests/fixtures/site/clubs/robotics/content/_archive/old.mdx` 是扁平示例，新归档使用上面的结构化路径。归档/删除已发布条目的 PR 改动已发布条目与资源，仍按内容 PR 审查，并走对应 `club/<slug>` 分支。
- 社团：确认后删除整个 `src/clubs/<slug>/` 目录，并清理站点/社团导航、其它内容中的链接、测试与文档引用、`.gitallowed` 中的精确路径；运行 `pnpm check`。新增/移除社团走 `maint/<topic>`，但会新增或删除已发布社团 meta 与内容，PR 仍按内容 PR 记录内容审查者（事实/文风），由维护者技术审查并合并。
- 批量移动、改 id/slug 等流程与风险见 `manage-clubs-and-entries` skill。

## 部署与预览

部署使用 **Cloudflare Workers（Static Assets）+ Cloudflare Workers Builds（GitHub App 集成）**。Worker 名 `club-sites`，生产分支 `main`；仓库根目录 [wrangler.jsonc](../../wrangler.jsonc) 声明 Worker 名、静态资源目录、404 处理、workers.dev 与预览。GitHub Actions 只运行 CI 与 CodeQL，不再有 Deploy 工作流，也不在 GitHub 保存 `CLOUDFLARE_API_TOKEN`。行为规范见 [GitHub 自动化规范](../../spec/spec-process-cicd-repository-automation.md)。

### 部署流程

| 环境       | 触发                      | 步骤                                                                              | 结果                                                                              |
| ---------- | ------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Production | push 到 `main`            | Cloudflare Workers Builds 安装冻结依赖 → `pnpm run build` → `npx wrangler deploy` | 发布到 `https://club-sites.n2567347413.workers.dev`；部署完成前保留上一个成功版本 |
| Preview    | push 到非 `main` 仓库分支 | 安装 → `pnpm run build` → `npx wrangler preview`                                  | 生成受 Access 保护的 Preview；Cloudflare GitHub App 在 PR 评论 Preview URL        |

- 生产与 Preview Base 的构建环境变量 `SITE_URL` 在 Cloudflare Workers Builds 中设置；当前生产地址为 `https://club-sites.n2567347413.workers.dev`。本地与 CI 未设置 `SITE_URL` 时回退 `https://example.com`，不作为生产地址。
- `wrangler.jsonc` 的 `assets.directory` 指向 `./dist`，`not_found_handling` 使用 `404-page`；`workers_dev` 启用生产 workers.dev 地址，`preview_urls` 启用 Preview workers.dev 地址；`previews: {}` 供 `npx wrangler preview` 使用。
- 构建命令当前为 `pnpm run build`（含 `pnpm check`，不单独运行 `pnpm test`）；生产合并前由必需 CI 检查 `Verify site` 执行测试与构建。若需要独立的生产测试门槛，需在 Cloudflare 构建命令中加入 `pnpm test &&`。
- 构建使用 Node 24；`package.json` 的 `packageManager` 固定 `pnpm@10.15.1`，与 CI 一致。Wrangler 由 Cloudflare 构建通过 `npx wrangler` 下载，不在 npm 依赖中新增。
- 生产与预览的并发由 Cloudflare Workers Builds 管理；Cloudflare 在部署完成前保留最后一个成功部署。
- 预览评论由 Cloudflare GitHub App 创建/更新，不再由 GitHub Actions 写评论，也没有隐藏标记。预览 URL 出现在公开 PR 评论中，但仍受 Access 保护。

### 必须配置的设置（不在仓库文件中）

| 范围       | 设置          | 当前值/说明                                                                                              |
| ---------- | ------------- | -------------------------------------------------------------------------------------------------------- |
| Cloudflare | Worker        | `club-sites`；GitHub 仓库通过 Cloudflare Workers & Pages GitHub App 连接                                 |
| Cloudflare | 生产分支      | `main`                                                                                                   |
| Cloudflare | 构建/部署命令 | Production：`pnpm run build` → `npx wrangler deploy`；Preview：`pnpm run build` → `npx wrangler preview` |
| Cloudflare | 构建环境变量  | Production 与 Preview Base 的 `SITE_URL` 均为生产 URL                                                    |
| Cloudflare | Access        | Worker 的 `preview_worker` 目标；仅允许当前 Cloudflare 账号成员                                          |
| GitHub     | 分支保护      | 必需 PR、必需检查 `Verify site`、分支最新、禁止强推/删除、管理员不可绕过；当前必需批准为 0               |

- 这些设置由维护者在 GitHub/Cloudflare 中手工维护；仓库不保存 Cloudflare API token、GitHub Actions 部署变量或 secret。Cloudflare Builds 使用自己的构建令牌。
- GitHub 侧还需只给可信协作者 write 权限、启用 Actions 与 CodeQL code scanning / Dependabot 安全更新；分支保护见[分支保护清单](#分支保护清单main)。
- 当前仓库为公开仓库。Preview 访问仅允许当前 Cloudflare 账号成员；邮箱 One-time PIN 白名单尚未配置，无 Cloudflare 账号的内容审查者请由维护者提供文件或截图审查。
- 生产 workers.dev 地址保持公开；Access 只保护 `preview_worker`，不保护生产。

### 预览访问（Cloudflare Access）

- Access 应用 `club-sites - Cloudflare Workers` 以 `preview_worker` 目标保护该 Worker 的预览；策略只允许当前 Cloudflare 账号成员，登录方式为 Cloudflare 账号。
- 邮箱 One-time PIN 白名单尚未配置；要支持无 Cloudflare 账号的内容审查者，需要维护者在 Cloudflare 添加 One-time PIN 身份提供方并把邮箱加入 Access 策略/应用白名单（手工维护，不通过 workflow）。当前请用文件/截图审查，或维护者使用自己的 Cloudflare 账号查看。
- 预览 URL 由 Cloudflare 默认 `X-Robots-Tag: noindex` 和 Access 保护；不再是 Cloudflare Pages 的预览。
- 预览不是合并门槛：必需检查是 CI 的 `Verify site`。但维护者在合并内容 PR 前仍应检查预览中的内容。

### 失败处理与回滚

- **CI 失败**：`Verify site` 失败时先按 Actions 日志修复；CI 是合并门槛。
- **Cloudflare 构建失败**：在 Cloudflare Worker → Builds 查看构建日志；修复后 push（通过 PR）或重新触发构建。生产失败时 Cloudflare 保留上一个成功部署。
- **依赖安装/构建失败**：检查 `pnpm-lock.yaml`、`packageManager`、`wrangler.jsonc` 与构建命令；不要通过修改 `main` 直推修复。
- **预览没有 URL / 评论未出现**：检查 Workers Builds 的 Preview 是否启用、Access 应用是否覆盖该 Worker、Cloudflare GitHub App 是否有 PR 读权限；Cloudflare 只在构建有 Preview URL 时评论。
- **预览打不开**：确认访问者的 Cloudflare 账号是否为当前账号成员；当前未配置邮箱 OTP 白名单。没有权限时改用维护者提供的文件/截图。
- **生产部署失败**：检查构建日志、`wrangler.jsonc`、Worker 与 Access 设置；在 Cloudflare 控制台重试/重新部署，或通过 PR 推送修复到 `main`。
- **回滚**：在 Cloudflare Worker → Deployments 选择上一个成功版本回滚；修复后通过 PR 重新部署。不要绕过分支保护。
- **直接推送到 `main`**：若保护配置失效导致直接推送，Cloudflare Workers Builds 仍可能构建/部署；按事件处理：恢复分支保护、审查已部署的修订，再决定是否需要回滚。

## 安全边界

- **Cloudflare Workers Builds 由 Cloudflare 管理的构建令牌部署**：仓库不保存 `CLOUDFLARE_API_TOKEN`；Wrangler 由 Cloudflare 构建通过 `npx wrangler` 下载，不在 npm 依赖中新增。
- 仍应只把 write 权限授予可信协作者：同仓库分支（包括 Dependabot 分支）会触发 Cloudflare Preview 构建，运行该分支的构建代码。维护者必须审查 PR 对可执行内容的改动，尤其是 `.github/workflows/`、`package.json`、`scripts/`、`astro.config.ts`、`wrangler.jsonc`、`src/lib/**` 等；不能因为 PR 标为内容 PR 就跳过这些审查。
- fork PR 不在本仓库分支上，不会触发本仓库的 Workers Builds；仓库内分支会触发 Preview，预览受 Access 保护。
- Cloudflare Access 策略/白名单、Worker 与构建环境在 Cloudflare 设置中手工维护；不写入仓库、skills、PR 评论或提交。不要打印或转发凭据。
- 仓库按公开仓库使用：PR 描述、PR 评论（包括 Cloudflare GitHub App 的 Preview 评论）与 diff 对公众可见；预览页面本身由 Cloudflare Access 保护。不要在公开 PR 评论、描述或提交里写邮箱、Access 白名单、token、部署密钥或敏感内容。
- 内容审查者、PR 提交者和维护者都应确认预览是 Access 保护的 Preview，不是生产站点；预览链接会出现在公开 PR 评论中，但预览内容不要当作公开内容传播，也不要绕过 Access。

## 文档与 skills 同步

文档是维护工作的一部分：**改动触发文档/skills 变化时，在同一 PR 同步**；PR 模板自查清单要求填写「文档 / skills 已同步（或说明无需同步）」。

| 改动                                   | 至少同步                                                                                                                                                                                                                                             |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 新增/修改 type、capabilities、模板契约 | [DESIGN.md](../DESIGN.md)（类型表/扩展清单/决策记录）、[内容作者指南](../CONTENT_GUIDE.md)、[模板指南](../TEMPLATE_GUIDE.md)（行为变化时）、[README](../../README.md)（类型/页面/测试计数）、对应 `tests/`、`add-content-type` skill 与主 skill 索引 |
| 新增/修改组件或社团覆盖                | [组件指南](../COMPONENT_GUIDE.md)、[README](../../README.md)（组件清单/计数）、[内容作者指南](../CONTENT_GUIDE.md)（MDX 可用性变化时）、[模板指南](../TEMPLATE_GUIDE.md)（标题层级影响时）、对应 `tests/`、`add-component` skill                     |
| 条目/社团/资源规则或删除流程变化       | [内容作者指南](../CONTENT_GUIDE.md)、[资源指南](../ASSET_GUIDE.md)、[README](../../README.md)、`create-content` / `manage-clubs-and-entries` skill、[AGENTS.md](../../AGENTS.md)                                                                     |
| 流程/角色/分支/审查/部署变化           | [GitHub 自动化规范](../../spec/spec-process-cicd-repository-automation.md)、[docs/README.md](../README.md)、三篇角色文档、`club-site` skill、[AGENTS.md](../../AGENTS.md)                                                                            |
| skills / `AGENTS.md` 自身变化          | 保持简短、可路由；不要复制整篇指南；检查 skill 名与目录一致；`tests/skills.test.ts` 由 `pnpm test` 校验                                                                                                                                              |
| 媒体策略 / `.gitallowed` 例外          | [资源指南](../ASSET_GUIDE.md)、[README](../../README.md)、内容创作者指南（对创作者可见的规则）                                                                                                                                                       |

- **规格先行**：改变 workflow 触发、权限、Cloudflare 构建设置、计划任务、部署门槛或预览访问模型前，先更新 [GitHub 自动化规范](../../spec/spec-process-cicd-repository-automation.md)；内容审查相关流程变化也走内容 PR 审查。
- **责任**：PR 作者负责同步受影响的文档与 skills；维护者在技术审查时检查；内容审查者检查内容 PR 的事实与表述。不要只改代码或只改文档。
- [DESIGN.md](../DESIGN.md) 是设计基线与决策记录；四篇主题指南是操作说明；三篇角色文档是协作流程；`AGENTS.md`/`.agents/skills/` 是 AI 入口；[spec](../../spec/spec-process-cicd-repository-automation.md) 是 GitHub/Cloudflare 自动化规范。改动之间保持交叉链接。
- README 的「当前实现/测试计数」和页面数量断言会随真实内容变化；有意的行为变化同步更新测试与 README，不要为通过测试删弱断言或随意改写夹具。

## 校验与提交前检查

| 命令                                    | 作用                                                                                  | 何时运行                                                               |
| --------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `pnpm check`                            | 生成 registry → 独立 preflight（`astro sync` 复用 loader/SiteModel）→ `astro check`   | 任何改动至少运行；CI 运行                                              |
| `pnpm test`                             | Vitest 单元/构建/契约/媒体与大小策略测试，以及 `.agents/skills` 与 `AGENTS.md` 校验   | 契约、模板、组件、内容、构建相关改动；CI 运行（生产部署不单独运行）    |
| `pnpm build`                            | `pnpm check` + 静态构建到 `dist/`                                                     | 构建或部署相关改动；CI、生产部署与预览部署运行                         |
| `pnpm format`                           | Prettier 格式化仓库                                                                   | 提交前手动整理；pre-commit 也会对暂存文本文件跑 lint-staged            |
| `actionlint`                            | 本地检查 `.github/workflows/*.yml` 的语法/表达式                                      | 改动 workflow 时在本地运行（仓库不把它作为 npm 依赖，CI 目前也不运行） |
| `pnpm validate` / `pnpm check:examples` | 仅运行 preflight 的独立命令（`scripts/validate.ts` → `astro sync`；示例始终参与校验） | 需要单独复现 preflight 诊断时                                          |
| `pnpm dev`                              | 本地开发预览；Astro 配置钩子会自动生成 registry                                       | 本地检查页面与内容渲染                                                 |

- **CI**：`.github/workflows/ci.yml` 在 push/PR 到 `main`、每周计划与手动触发时执行 `pnpm check`、`pnpm test`、`pnpm build`；必需检查名是 `Verify site`。CodeQL 由 `.github/workflows/codeql.yml` 单独运行；部署由 Cloudflare Workers Builds 负责。
- **提交钩子**：`pnpm install` 通过 `prepare` 启用 `.githooks`（已有克隆可运行 `pnpm run hooks:install`）。pre-commit 依次检查暂存媒体的 `.gitallowed` 白名单、拒绝达到或超过 25 MiB 的文件，再由 lint-staged 跑 Prettier。不要使用 `--no-verify` 绕过；钩子不替代 `pnpm check`/`pnpm test`。媒体规则见 [资源指南](../ASSET_GUIDE.md)。
- **新增 npm 依赖**：部署使用 Cloudflare Workers Builds 的 `npx wrangler`，不在仓库新增 Wrangler 依赖；actionlint 在本地安装使用。依赖升级按契约变更处理，Dependabot 负责提案，仍需 CI 与人工审查。
- **不手改 registry**：`src/generated/registry.ts` 由 `pnpm check`/配置钩子生成；如生成失败，先修复契约/模板/组件，而不是手改生成物。

## 合并前检查清单

- [ ] PR 类型正确（内容 / 维护 / 混合按内容 PR）；分支与目标分支正确。
- [ ] 内容 PR 的「内容审查者」与「内容审查结论（通过 / 需修改）」已记录；结论为通过后再合并。
- [ ] 必需检查 `Verify site` 通过；分支已与 `main` 同步（落后时先 merge 并推送）；当前启用的批准要求满足（当前暂不要求必需批准）；推送新提交后已重新取得批准，内容有实质变化时已重新确认。
- [ ] 维护者已完成技术审查；如触及 `.github/workflows/`、`package.json`、`scripts/` 等可执行内容，已单独仔细审查（见[安全边界](#安全边界)）。
- [ ] 内容审查者/维护者已检查预览（内容 PR）；fork/Dependabot PR 采用本地或文件审查。
- [ ] 文档与 skills 已同步，或 PR 中说明无需同步。
- [ ] 合并使用 merge commit；来自 `club/<slug>` 的 PR 合入后在社团分支回并 `main`；来自 `maint/<topic>` 的 PR 合入后删除分支和 worktree（不按 PR 类型判断）。
- [ ] 合并后观察 Cloudflare 生产构建；失败时按[失败处理与回滚](#失败处理与回滚)处理。
