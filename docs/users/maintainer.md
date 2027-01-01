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
| 部署                  | `.github/workflows/deploy.yml`                                                                                                                                      | Cloudflare Pages 生产部署与 PR 预览；详见 [部署与预览](#部署与预览)                                                                                                                                                                                                     |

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

- 角色是职责划分，不是 GitHub 权限的自动映射。仓库协作者 write、分支保护、Cloudflare Access、secrets/vars 均由维护者在 GitHub/Cloudflare 设置中手工配置，不在仓库文件中。
- 站点页与社团 about 是维护者操作：内容创作者不改它们，AI 仅在维护者明确委托时可协助；社团新增/移除由维护者执行。分支上，社团 about 属于社团内容改动（`club/<slug>`），站点页属于站点级维护改动（`maint/<topic>`）；PR 类型仍按改动文件判断（见下）。
- 内容审查者与批准：内容审查者不合并 PR；**有 write 权限时，其 GitHub Approve 可计入分支保护要求的 1 个必需批准**；没有 write 权限或没有 GitHub 账号时，其结论只作为内容审查记录，由维护者记录并给出 GitHub 必需批准。维护者始终做技术审查并执行合并；如果内容审查者的 Approve 已经满足必需批准，维护者完成技术审查后即可合并，不必再点第二个 Approve。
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
- `main` 保护的必需批准只认有 write 权限者的 Approve：内容审查者有 write 权限时可以满足；没有 write 权限或没有 GitHub 账号时，由维护者在 PR 记录审查者结论并正式批准。维护者始终负责技术审查并执行合并。
- PR 模板/描述记录内容审查者与内容审查结论；维护者的技术审查通过 GitHub Review、批准与合并记录体现。
- 合并前分支必须最新：若落后 `main`，先在当前分支执行 `git fetch origin && git merge origin/main` 并推送（不 force-push）；维护分支同理从 `main` 同步。推送新提交会使过期批准失效，需要重新批准；内容有实质变化时重新请内容审查者确认，维护者不要用旧结论合并。

### PR 流程

1. 从正确的分支开始：内容改动更新 `club/<slug>`；维护改动从 `main` 切 `maint/<topic>`。
2. 本地完成改动，按[校验与提交前检查](#校验与提交前检查)运行相应命令。
3. 提交并推送；不 force-push。按 [PR 模板](../../.github/pull_request_template.md) 向 `main` 开 PR，填写改动类型（内容 / 维护 / 混合）、改动摘要、内容审查者、内容审查结论（通过 / 需修改）和自查清单。
4. 等 CI 的必需检查 `Verify site` 通过；同仓库、非 Dependabot 的 PR 会由 Deploy 工作流生成预览并在 PR 评论中更新同一条链接（见[部署与预览](#部署与预览)）。
5. 内容 PR：内容审查者完成事实/文风审查并记录结论；有 write 权限的内容审查者可以用 Approve 满足必需批准，否则由维护者记录结论并批准。维护 PR：由维护者审查。若推送了新提交，过期批准会失效，内容有实质变化时重新请内容审查者确认。
6. 合并前确认分支已与 `main` 同步（落后时先 merge `main` 并推送，不 force-push）、技术审查、内容审查记录（内容 PR）与必需批准都满足，再以 **merge commit** 合并；不使用 squash/rebase 改写历史。
7. 合并后按分支处理：来自 `club/<slug>` 的 PR 在社团分支执行 `git fetch origin && git merge origin/main`（不 force-push）；来自 `maint/<topic>` 的 PR 删除分支和 worktree（无论 PR 类型是内容还是维护）。`main` 上的新提交会自动触发生产部署。

## 分支保护清单（`main`）

以下是在 GitHub 仓库 Settings → Branches（或 Rulesets）中**手工配置**的，不在仓库文件中；具体 UI 名称可能随 GitHub 版本变化，语义如下：

- [ ] Require a pull request before merging（必须通过 PR）
- [ ] Require approvals：**1** 个批准；GitHub 只统计有 write 权限者的批准（内容审查者有 write 时可满足，否则由维护者批准）
- [ ] Require status checks to pass before merging：必需检查为 CI 的 **`Verify site`**（`.github/workflows/ci.yml` 的 `verify` job）
- [ ] Require branches to be up to date before merging（要求分支最新）
- [ ] Dismiss stale pull request approvals when new commits are pushed（过期批准失效）
- [ ] Do not allow force pushes（禁止强推）
- [ ] Do not allow deletions（禁止删除）
- [ ] Do not allow bypassing the above settings / include administrators（管理员不可绕过）
- [ ] **不要**启用 Require linear history（合并方式是 merge commit）
- [ ] **不要**添加 `CODEOWNERS` 或要求 code owner 审查；内容审查者由 PR 模板指定

补充：

- 必需检查只配 CI 的 `Verify site`；Deploy 的预览不是合并门槛，CodeQL 结果由 GitHub Security 查看（是否阻断取决于仓库规则设置）。
- 如果 `Verify site` 还不在 Status checks 列表中，先让 CI 在该仓库运行一次，再回来配置。
- 保护只配置在 `main`；`club/<slug>` 和 `maint/<topic>` 靠约定维护（不 force-push、内容分支回并、维护分支合入后删除）。
- 如果不带 PR 的直接推送仍到达 `main`，生产工作流可能运行；应记为事件，恢复分支保护、审查已部署的提交。分支保护和规则集不在工作流中创建或修改。
- 内容 PR 在内容审查记录完成前不合并；分支保护只检查 GitHub 批准与 CI，内容审查记录由维护者在合并前确认。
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
| 部署/workflow/依赖                          | `.github/workflows/**`、`spec/`、`package.json` 等                                                                             | [spec](../../spec/spec-process-cicd-repository-automation.md)、[部署与预览](#部署与预览)           | 先更新 spec；本地 actionlint；Dependabot 管依赖更新；不要为 actionlint/wrangler 新增 npm 依赖                                                                                                     |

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

部署使用 **Cloudflare Pages + GitHub Actions + `cloudflare/wrangler-action@v4`**，工作流是 [.github/workflows/deploy.yml](../../.github/workflows/deploy.yml)；行为规范见 [GitHub 自动化规范](../../spec/spec-process-cicd-repository-automation.md)。不支持 GitHub Pages 或其它部署目标。

### 工作流行为

| Job                                 | 触发                                                              | 步骤                                                                                                                                                                                               | 结果                                                               |
| ----------------------------------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `Deploy production`（`production`） | push 到 `main`；在 `main` 上手动 `workflow_dispatch`              | 检查 4 项部署配置 → `pnpm install --frozen-lockfile` → `pnpm test` → `pnpm build` → `wrangler pages deploy dist --branch=main`                                                                     | 部署到 Cloudflare Pages 生产分支 `main`；测试或构建失败则不部署    |
| `Deploy preview`（`preview`）       | 同仓库、非 Dependabot 的 PR 到 `main`；fork 与 Dependabot PR 跳过 | 检查 4 项部署配置 → `pnpm install --frozen-lockfile` → `pnpm build`（内部先跑 `pnpm check`，不单独跑 `pnpm test`）→ `wrangler pages deploy dist --branch=<PR head branch>` → 创建/更新 PR 预览评论 | 生成 Cloudflare Pages 预览；评论写入预览地址、分支、提交与访问说明 |

- 生产 job 自己运行 `pnpm test` 和 `pnpm build`，不等待 push 的 CI 运行；测试或构建失败会阻止发布。CI 的 `Verify site` 仍是合并门槛。
- 预览 job 使用 PR 分支（`github.head_ref`）作为 Cloudflare Pages 的分支；预览评论按隐藏标记 `<!-- cloudflare-pages-preview -->` 和 `github-actions[bot]` 作者查找同一条评论，存在则更新、否则创建，不重复发帖。
- 触发条件：`workflow_dispatch` 从非 `main` 分支手动触发时，两个 job 都跳过，不部署。
- 权限：顶层 `contents: read`；预览 job 额外有 `pull-requests: write` 用于写 PR 评论；生产 job 只有 `contents: read`；工作流不创建 GitHub Deployment，不使用 `pull_request_target`。
- 并发：预览按 PR 分组取消旧运行；生产使用单一分组，新运行取代旧运行；Cloudflare 在新部署完成前保留最后一个成功部署。每个 job 超时 30 分钟。

### 必须配置的变量与 secret

| 名称                    | 类型（GitHub）      | 用途                                                                      |
| ----------------------- | ------------------- | ------------------------------------------------------------------------- |
| `SITE_URL`              | Repository variable | 生产站点 URL；生产与预览构建都用它，必须非空、按当前约定不带 base 路径    |
| `CF_PAGES_PROJECT`      | Repository variable | Cloudflare Pages 项目名                                                   |
| `CLOUDFLARE_ACCOUNT_ID` | Repository variable | 拥有 Pages 项目的 Cloudflare 账号 ID                                      |
| `CLOUDFLARE_API_TOKEN`  | Repository secret   | 供 Wrangler 部署的 API token；需要 Account → Cloudflare Pages → Edit 权限 |

- 两个 job 都在构建/部署前做配置检查：`SITE_URL`、`CF_PAGES_PROJECT`、`CLOUDFLARE_ACCOUNT_ID`、`CLOUDFLARE_API_TOKEN` 任一为空都会失败，并指出缺少的变量或 secret（不打印值）。
- 预览与生产构建都使用 `SITE_URL`，所以预览页面的 canonical、绝对 `og:image` 等仍指向生产 URL，这是预期行为。`SITE_URL` 协议非法会在构建期被 `resolveSiteUrl()` 拒绝；本地/开发构建未设置时回退 `https://example.com`，但部署工作流在构建前拒绝空值。
- 预览 job 通过内置 `GITHUB_TOKEN`（`pull-requests: write`）更新评论；不要把任何 token、Access 白名单或部署密钥写入仓库、skills 或 PR。

### 预览访问（Cloudflare Access）

- 预览部署置于 Cloudflare Access 后：维护者用自己的 Cloudflare 账号访问；内容审查者、PR 提交者等由维护者在 Cloudflare Access 中**手动**加入邮箱白名单，使用邮箱一次性验证码（OTP）登录。
- Access 策略/邮箱白名单、Pages 项目的预览访问策略都在 Cloudflare 设置中维护；**workflow 不会创建或修改 Access**。访问者打不开预览时，由维护者更新白名单或改用文件审查。
- 预览链接由 PR 评论提供，同一条评论随新提交更新。预览受 Access 保护；Cloudflare Pages 预览部署默认返回 `X-Robots-Tag: noindex`（平台默认，不是 workflow 或站点代码注入），生产站点保持公开。
- 同仓库、非 Dependabot 的 PR 才有预览；fork 和 Dependabot PR 会被跳过（无法使用部署 secrets）。需要查看这类 PR 的渲染效果时，由维护者在本地或同仓库分支验证。
- 预览不是合并门槛：必需检查是 CI 的 `Verify site`。但维护者在合并内容 PR 前仍应检查预览中的内容。

### 外部手工配置（不在仓库文件中）

- **GitHub**：
  - 仓库变量 `SITE_URL`、`CF_PAGES_PROJECT`、`CLOUDFLARE_ACCOUNT_ID`；secret `CLOUDFLARE_API_TOKEN`（Settings → Secrets and variables → Actions）。
  - 协作者 write 权限：只授予可信的内容创作者/维护者（见[安全边界](#安全边界)）。
  - `main` 分支保护：按[分支保护清单](#分支保护清单main)配置；不添加 `CODEOWNERS`。
  - GitHub Actions 可用；CodeQL code scanning 与 Dependabot 安全更新按仓库设置启用（见 [GitHub 自动化规范](../../spec/spec-process-cicd-repository-automation.md)）。
- **Cloudflare**：
  - Pages 项目（Direct Upload，生产分支 `main`）与生产域名；项目名与 `CF_PAGES_PROJECT` 一致。
  - 预览访问策略启用，Access 应用覆盖预览域名；维护者 Cloudflare 账号与内容审查者/PR 提交者邮箱 OTP 白名单手动维护。
  - API token 至少具备 Account → Cloudflare Pages → Edit 权限。
- **当前状态**：仓库 checkout 没有 remote 与 Cloudflare 凭据，部署工作流尚未在真实 Cloudflare 项目上验证；首次接入时按上面的清单部署一次并检查预览、生产与 Access。

### 失败处理与回滚

- **配置缺失/为空**：job 在构建/部署前的配置检查失败；在 GitHub 仓库变量/secret 中补齐后重跑。`SITE_URL` 协议非法时构建期失败，改为合法生产 URL。
- **测试/构建失败**：生产 job 或预览 job 在部署前失败；按 Actions 日志修复并推送，或重跑失败的工作流。CI 的 `Verify site` 失败同样先修 CI。
- **Cloudflare 认证/部署失败**：检查 API token 的 Pages 权限、`CLOUDFLARE_ACCOUNT_ID`、`CF_PAGES_PROJECT` 与 Cloudflare 状态；修复后重跑。Cloudflare Pages 保留上一个成功部署。
- **预览评论无法创建/更新**：预览可能已存在但没有链接；检查 job 日志与 `pull-requests: write` 权限，修复后重跑。
- **预览打不开**：确认访问者的邮箱是否已在 Cloudflare Access 白名单、使用的是邮箱 OTP；维护者可用自己的 Cloudflare 账号验证。需要时改用维护者提供的文件审查。
- **手动触发**：在 Actions 的 Deploy 工作流选择 `main` 分支后运行，可重新部署生产；从其它分支触发不会部署。
- **回滚**：在 Cloudflare Pages 控制台选择上一个成功部署执行回滚；生产恢复后，在仓库通过 PR 修复问题，再在 `main` 上重跑 Deploy 或等待下一次 push。不要通过绕过分支保护来修复。
- **直接推送到 `main`**：若保护配置失效导致直接推送，生产工作流可能运行；按事件处理：恢复分支保护、审查已部署的修订，再决定是否需要回滚。

## 安全边界

- **fork 与 Dependabot PR 会跳过预览**，但这不是完整的隔离：**同仓库 write 协作者（包括自提交的内容创作者）在 PR 中触发预览时，工作流会运行 PR 分支上的 workflow 代码，并可使用部署 secrets**。因此只应把 write 权限授予可信的内容创作者；不要为了“方便提交”给不信任的人开 write。
- 维护者必须审查 PR 对可执行内容的改动，尤其是 `.github/workflows/`、`package.json`、`scripts/`、`astro.config.ts`、`src/lib/**` 等可能运行代码或接触 secrets 的文件；不能因为 PR 标为内容 PR 就跳过这些审查。内容审查者的内容结论不覆盖技术风险。
- 预览 job 使用 `pull_request` 事件，不使用 `pull_request_target`；fork 与 Dependabot PR 在 job 条件处跳过，拿不到 secrets。仍应遵循最小权限：预览 job 只额外申请 `pull-requests: write`，生产 job 只读。
- Cloudflare API token、仓库变量/secret、Cloudflare Access 白名单和部署密钥只在 GitHub/Cloudflare 设置中配置；不写入仓库文件、skills、PR 评论或提交。不要打印或转发 secret。
- 仓库按公开仓库使用：PR 描述、PR 评论（包括 workflow 自动贴的预览链接评论）与 diff 对公众可见；预览页面本身由 Cloudflare Access 保护。不要在公开 PR 评论、描述或提交里写邮箱、Access 白名单、token、部署密钥或敏感内容。
- 内容审查者、PR 提交者和维护者都应确认预览是 Access 保护的预览，不是生产站点；预览链接会出现在公开 PR 评论中，但预览内容不要当作公开内容传播，也不要绕过 Access。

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

- **规格先行**：改变 workflow 触发、权限、secrets/vars、计划任务、部署门槛或预览访问模型前，先更新 [GitHub 自动化规范](../../spec/spec-process-cicd-repository-automation.md)；内容审查相关流程变化也走内容 PR 审查。
- **责任**：PR 作者负责同步受影响的文档与 skills；维护者在技术审查时检查；内容审查者检查内容 PR 的事实与表述。不要只改代码或只改文档。
- [DESIGN.md](../DESIGN.md) 是设计基线与决策记录；四篇主题指南是操作说明；三篇角色文档是协作流程；`AGENTS.md`/`.agents/skills/` 是 AI 入口；[spec](../../spec/spec-process-cicd-repository-automation.md) 是 GitHub/Cloudflare 自动化规范。改动之间保持交叉链接。
- README 的「当前实现/测试计数」和页面数量断言会随真实内容变化；有意的行为变化同步更新测试与 README，不要为通过测试删弱断言或随意改写夹具。

## 校验与提交前检查

| 命令                                    | 作用                                                                                  | 何时运行                                                               |
| --------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `pnpm check`                            | 生成 registry → 独立 preflight（`astro sync` 复用 loader/SiteModel）→ `astro check`   | 任何改动至少运行；CI 运行                                              |
| `pnpm test`                             | Vitest 单元/构建/契约/媒体与大小策略测试，以及 `.agents/skills` 与 `AGENTS.md` 校验   | 契约、模板、组件、内容、构建相关改动；CI 与生产部署运行                |
| `pnpm build`                            | `pnpm check` + 静态构建到 `dist/`                                                     | 构建或部署相关改动；CI、生产部署与预览部署运行                         |
| `pnpm format`                           | Prettier 格式化仓库                                                                   | 提交前手动整理；pre-commit 也会对暂存文本文件跑 lint-staged            |
| `actionlint`                            | 本地检查 `.github/workflows/*.yml` 的语法/表达式                                      | 改动 workflow 时在本地运行（仓库不把它作为 npm 依赖，CI 目前也不运行） |
| `pnpm validate` / `pnpm check:examples` | 仅运行 preflight 的独立命令（`scripts/validate.ts` → `astro sync`；示例始终参与校验） | 需要单独复现 preflight 诊断时                                          |
| `pnpm dev`                              | 本地开发预览；Astro 配置钩子会自动生成 registry                                       | 本地检查页面与内容渲染                                                 |

- **CI**：`.github/workflows/ci.yml` 在 push/PR 到 `main`、每周计划与手动触发时执行 `pnpm check`、`pnpm test`、`pnpm build`；必需检查名是 `Verify site`。CodeQL 由 `.github/workflows/codeql.yml` 单独运行；部署由 `.github/workflows/deploy.yml` 单独运行。
- **提交钩子**：`pnpm install` 通过 `prepare` 启用 `.githooks`（已有克隆可运行 `pnpm run hooks:install`）。pre-commit 依次检查暂存媒体的 `.gitallowed` 白名单、拒绝达到或超过 25 MiB 的文件，再由 lint-staged 跑 Prettier。不要使用 `--no-verify` 绕过；钩子不替代 `pnpm check`/`pnpm test`。媒体规则见 [资源指南](../ASSET_GUIDE.md)。
- **新增 npm 依赖**：部署使用 `cloudflare/wrangler-action@v4` 的默认 Wrangler，不在仓库新增 Wrangler 依赖；actionlint 在本地安装使用。依赖升级按契约变更处理，Dependabot 负责提案，仍需 CI 与人工审查。
- **不手改 registry**：`src/generated/registry.ts` 由 `pnpm check`/配置钩子生成；如生成失败，先修复契约/模板/组件，而不是手改生成物。

## 合并前检查清单

- [ ] PR 类型正确（内容 / 维护 / 混合按内容 PR）；分支与目标分支正确。
- [ ] 内容 PR 的「内容审查者」与「内容审查结论（通过 / 需修改）」已记录；结论为通过后再合并。
- [ ] 必需检查 `Verify site` 通过；分支已与 `main` 同步（落后时先 merge 并推送）；1 个必需批准有效（内容审查者有 write 时的 Approve，或维护者的批准）；推送新提交后已重新取得批准，内容有实质变化时已重新确认。
- [ ] 维护者已完成技术审查；如触及 `.github/workflows/`、`package.json`、`scripts/` 等可执行内容，已单独仔细审查（见[安全边界](#安全边界)）。
- [ ] 内容审查者/维护者已检查预览（内容 PR）；fork/Dependabot PR 采用本地或文件审查。
- [ ] 文档与 skills 已同步，或 PR 中说明无需同步。
- [ ] 合并使用 merge commit；来自 `club/<slug>` 的 PR 合入后在社团分支回并 `main`；来自 `maint/<topic>` 的 PR 合入后删除分支和 worktree（不按 PR 类型判断）。
- [ ] 合并后观察 Deploy 生产部署；失败时按[失败处理与回滚](#失败处理与回滚)处理。
