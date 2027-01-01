# 文档索引

本目录是仓库的用户文档入口。设计基线 [DESIGN.md](DESIGN.md) 规定页面模型、契约与实现决策；四篇主题指南说明具体怎么写；三篇角色文档说明谁负责什么、如何审查与合并。AI 入口是仓库根目录的 [AGENTS.md](../AGENTS.md)。

## 我是什么角色 → 读什么

| 我的角色                                                    | 先读                                       | 再读 / 按需                                                                                                                                                             |
| ----------------------------------------------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 内容创作者（对应设计基线的「宣传成员」）                    | [内容创作者指南](users/content-creator.md) | [内容作者指南](CONTENT_GUIDE.md)、[资源指南](ASSET_GUIDE.md)；用 AI 时读 [AGENTS.md](../AGENTS.md) 与 [create-content skill](../.agents/skills/create-content/SKILL.md) |
| 内容审查者                                                  | [内容审查者指南](users/reviewer.md)        | [内容作者指南](CONTENT_GUIDE.md)、[资源指南](ASSET_GUIDE.md) 中与被审内容相关的规则                                                                                     |
| 仓库维护者（站点维护者、模板/组件维护者、社团维护者的统称） | [仓库维护者指南](users/maintainer.md)      | 四篇主题指南、[设计基线](DESIGN.md)、[GitHub 自动化规范](../spec/spec-process-cicd-repository-automation.md)、AI skills                                                 |
| 第一次接触仓库 / 只想先把项目跑起来                         | [仓库 README](../README.md)                | [设计基线](DESIGN.md) 的目录与实现状态                                                                                                                                  |

> 角色是职责划分，不是 GitHub 权限的自动映射：仓库协作者 write、GitHub 分支保护、Cloudflare Workers Builds 的 Worker/构建环境与 Access 均由维护者在 GitHub/Cloudflare 设置中手工配置，不在仓库文件中。

## 我是主题 → 读什么

| 主题                                                                                    | 文档                                                                                  |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| 本地命令、目录结构、当前实现状态与已知边界                                              | [仓库 README](../README.md)                                                           |
| 页面模型、契约、引用规则、决策记录                                                      | [设计基线](DESIGN.md)                                                                 |
| 写/改条目与页面：frontmatter、MDX/GFM、标题层级、草稿/示例                              | [内容作者指南](CONTENT_GUIDE.md)                                                      |
| 资源层级、媒体格式、外链、附件、转码与 `.gitallowed`                                    | [资源指南](ASSET_GUIDE.md)                                                            |
| 模板、页面数据、社团覆盖、标题层级                                                      | [模板指南](TEMPLATE_GUIDE.md)                                                         |
| 组件 Props、全站组件、社团覆盖/专属组件                                                 | [组件指南](COMPONENT_GUIDE.md)                                                        |
| 内容创作者：范围、资源与媒体、AI 转换、提交与审查                                       | [内容创作者指南](users/content-creator.md)                                            |
| 内容审查：事实/文风清单、预览查看、反馈与结论记录                                       | [内容审查者指南](users/reviewer.md)                                                   |
| 维护者：架构、分支/worktree、PR/审查/合并、分支保护、部署/预览/回滚、文档与 skills 同步 | [仓库维护者指南](users/maintainer.md)                                                 |
| CI、CodeQL、Dependabot、Cloudflare Workers Builds 生产部署与 PR 预览的规范              | [GitHub 自动化规范](../spec/spec-process-cicd-repository-automation.md)               |
| AI skills 入口与索引                                                                    | [AGENTS.md](../AGENTS.md)、[club-site 主 skill](../.agents/skills/club-site/SKILL.md) |
| 仓库里所有可用 skills                                                                   | [.agents/skills/](../.agents/skills/)                                                 |

## AI skills 速查

| skill                                                                             | 用途                                                                            |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| [`club-site`](../.agents/skills/club-site/SKILL.md)                               | 任何本仓库改动前的总入口：结构、约束、角色、流程、校验与 skills 索引            |
| [`create-content`](../.agents/skills/create-content/SKILL.md)                     | 按 type 创建/修改条目与条目私有资源，包括把已有文章/素材转成合规条目            |
| [`manage-clubs-and-entries`](../.agents/skills/manage-clubs-and-entries/SKILL.md) | 添加/移除社团、移除/批量移动条目、编辑社团 meta 与共享资源                      |
| [`add-content-type`](../.agents/skills/add-content-type/SKILL.md)                 | 以代码契约新增内容 type（registry、schema、types.yaml、模板、校验、测试、文档） |
| [`add-component`](../.agents/skills/add-component/SKILL.md)                       | 新增全站组件，或社团覆盖/专属组件                                               |

入口 [AGENTS.md](../AGENTS.md) 会先引导阅读 `club-site`；具体 skill 位于 `.agents/skills/<name>/SKILL.md`。

## 先记住的几条

- 当前仓库**没有演示社团**：`src/clubs/` 不存在，站点只有站点页；演示社团（robotics、photography）只作为 `tests/fixtures/site/clubs/` 的测试夹具，由测试在临时副本里叠加。Cloudflare Workers Builds 的构建环境用 `SITE_URL` 指定生产 URL（本地/CI 未设置时构建会回退 `https://example.com`）。
- 三种内容 type：`activity`（活动，有时间/地点等事件字段）、`workshop`（显示名**文创**，无事件字段，可填 `authors`，不参与 latest/upcoming）、`gallery`（图库，YAML、无正文）。
- 内容以仓库为唯一来源；不手工修改 `src/generated/registry.ts`，不绕过契约、pre-commit 或 CI。
- `main` 只通过 PR 合入；不直推、不强推、不使用 `--no-verify`；合并由维护者执行。
- 仓库按公开仓库使用：PR、PR 评论（包括 Cloudflare GitHub App 自动贴的 Preview 评论）对公众可见；预览内容本身由 Cloudflare Access 保护。不要在公开 PR 评论、描述或提交里写邮箱、Access 白名单、token 或敏感内容。
- 内容改动（社团条目、社团 about、条目私有资源）走长期分支 `club/<slug>`；维护改动（站点页、社团 meta、共享资源、模板、组件、契约、文档、部署、新增/移除社团等）走短生命周期分支 `maint/<topic>`。PR 类型按改动文件判断：站点页、社团 `meta.yaml`、新增/移除社团即使来自 `maint/<topic>` 也按内容 PR 记录内容审查；社团 about/条目走 `club/<slug>`，同样是内容 PR。Cloudflare Workers Builds 的 Worker/构建环境、Access 策略与邮箱白名单、GitHub 分支保护都在 GitHub/Cloudflare 设置中手工配置，不在仓库文件里。
