---
name: manage-clubs-and-entries
description: 在 club-site 中添加/移除社团，移除或批量移动条目，编辑社团 meta 与共享资源；删除需用户明确确认，并遵循 maint/club 分支模型。
whenToUse: 用户要新增或移除社团、编辑社团 meta.yaml/共享资源、删除/归档条目，或批量移动条目、修改条目 id/slug 时。
---

# 社团与条目管理

本 skill 处理社团级与破坏性操作：添加/移除社团、编辑社团 meta 与共享资源、移除条目、批量移动条目或改 id/slug。新增/修改单条内容使用 [create-content](../create-content/SKILL.md)；新增 type 使用 [add-content-type](../add-content-type/SKILL.md)。

## 权限、确认与分支

- 执行权限：**社团新增/移除、编辑 `meta.yaml`/共享资源、站点页/模板/组件/契约等由维护者执行**，或由维护者明确委托的 AI 执行。**条目归档/删除**可由内容创作者在自己社团范围内执行，但必须先得到用户明确确认；内容创作者场景的 AI 不得自行归档/删除，必须先得到用户明确确认，再按本 skill 执行。内容创作者 AI 不得改社团 `meta.yaml`/共享资源。
- **删除条目或社团前，必须得到用户明确确认**：先说明确切的 club/type/id 或 slug、将删除/归档的路径与引用清理范围；含义不清时先追问，不要把“整理一下”当作删除授权。
- 分支按**改动类型**选择（分支由改动类型决定，不由是否“内容 PR”决定）：
  - **内容改动**（`src/clubs/<slug>/content/entries/**`、`src/clubs/<slug>/content/pages/**`、`src/clubs/<slug>/content/assets/entries/**`）走 `club/<slug>`，worktree 为 `../club-site-<club>`；合入后 `git fetch origin && git merge origin/main` 回社团分支，不 force-push。**移除/归档已发布条目**改的是条目与私有资源，属于内容改动，走 `club/<slug>`。
  - **维护改动**（`meta.yaml`、共享资源、站点页、模板、组件、契约、文档、部署、新增/移除社团）从 `main` 切 `maint/<topic>`，worktree 为 `../club-site-maint-<topic>`；合入后删除分支与 worktree，不需要 merge main 回长期分支。
- **内容 PR 与分支是两件事**：内容 PR 指改动了已发布条目/页面或社团 `meta.yaml` 的 PR。内容审查者只审事实/文风，不改技术；维护者做技术审查并合并。内容审查者不合并 PR；有 write 权限时其 GitHub Approve 可计入 1 个必需批准；无 write/无账号时其结论由维护者在 PR 记录并正式批准。
- **归档已发布条目的 PR 仍属于内容 PR**（因为它改动了已发布条目文件与资源），即使它同时新增 `_archive/` 下的文件、即使该 PR 走 `club/<slug>`；不能按“只是归档”跳过内容审查。
- 不要直推 `main`，不要合并 PR，不要 force-push，不要使用 `--no-verify`。AI 不充当内容审查者。
- 如果一次操作既改内容又改维护文件（如删条目同时清理共享资源、改站点导航），拆成内容 PR 与维护 PR；不要让 `club/<slug>` 分支修改共享资源/meta/站点页/模板。

## 添加社团

社团由目录发现，**不需要在 `types.yaml` 或其它中心文件登记 type**；站点首页会自动列出 `src/clubs/*` 中的社团（按 `meta.order` 升序、slug 次序）。步骤：

1. **确认 slug 与元信息**：slug 就是目录名，必须是规范化小写 slug；不能是 `about`、`clubs`、`404`、`index.html`、`404.html`、`sitemap.xml`、`robots.txt`（`index` 允许）。目录名不是规范化小写会报 `CLUB_SLUG_NOT_NORMALIZED`，非法/保留字会报 `CLUB_SLUG`/`CLUB_SLUG_RESERVED`。`meta.yaml` 不写 slug。
2. **创建 `src/clubs/<slug>/meta.yaml`**，至少包含：
   ```yaml
   name: 社团名称
   intro: 一句话简介
   nav:
     - label: 首页
       to:
         to: club-index
     - label: 关于
       to:
         to: club-about
   members:
     - id: alice
       name: 爱丽丝
       role: 社长
   links:
     - label: 社团官网
       href: https://example.com/club
   order: 1
   defaultCoverAlt: 社团默认封面
   ```
   必填：`name`、`intro`、`nav`（数组，可为空）、`members`（数组，可为空）、`links`（数组，可为空）。可选：`theme`（主题 token 覆盖）、`order`、`defaultCoverAlt`、`seo`（`title`/`description`/`ogImage`/`noindex`）。
   - `nav[].to` 使用 `LinkTarget`：`site-index`、`site-about`、`club-index`、`club-about`、`type-list`、`entry`、`external`。社团自己的导航可省略 `club`；站点导航（`src/site/content/meta.yaml`）指向社团时必须写 `club`。
   - `type-list` 导航项若该 `(club, type)` 没有已发布条目，会被自动省略（不报错）；显式内容链接仍严格校验。
   - `links[].href` 必须是 http/https/mailto 外链，否则 `CLUB_LINK`。
   - `members[].id` 在社团内唯一（`MEMBER_DUPLICATE`）；`avatar` 显式优先，否则自动绑定 `content/assets/shared/members/{id}.*`。
3. **添加可选内容目录**：`content/entries/{type-dir}/`、`content/assets/entries/{id}/`、`content/assets/shared/`、`content/_drafts/`、`content/_examples/`（可选）。社团 about 富文本页固定为 `content/pages/about.(md|mdx)`；同目录其它文件名会报 `CONTENT_UNKNOWN`，不会新增路由。
4. **结构资源**（自由约定名，见 `docs/ASSET_GUIDE.md`）：`content/assets/shared/logo.*`、`banner.*`、`default-cover.*`（固定基名、单扩展名）、`members/{id}.*`（成员头像）。有默认封面但没有 `defaultCoverAlt` 会警告 `DEFAULT_COVER_ALT`。`site/` 与社团 `meta.yaml` 的 `seo.ogImage`/`members[].avatar` 只校验、不计共享内容引用方。
5. **站点导航（可选）**：站点首页自动显示新社团；若要加入全站导航，由站点维护者在 `src/site/content/meta.yaml` 增加 `club-index`/`club-about`/`type-list` 项（含 `club`），并运行校验。
6. **分支与 PR**：新增社团属于维护改动，走 `maint/add-club-<slug>`；`meta.yaml` 是已发布内容，PR 仍按内容 PR 记录内容审查者（审事实/文风），维护者技术审查并合并。**默认不在同一个 PR 中夹带已发布条目/社团 about**：社团骨架合入后，再在 `club/<slug>` 分支添加条目或 about 页（`content/pages/about` 属于内容改动路径）。
7. **校验**：`pnpm check` 检查 meta/导航/链接/资源/结构资源/模板；`pnpm test`、`pnpm build` 检查页面生成、站点索引与导航。当前仓库没有 `src/clubs/`；演示社团（`robotics`、`photography`）只是 `tests/fixtures/site/clubs/` 里的测试夹具。构建测试会复制 `src/` 再叠加夹具，所以新增真实社团会进入测试构建，改变页面/sitemap/description 与无社团断言时，按有意变化更新测试，不要删弱断言。

## 编辑社团 meta 与共享资源

- 编辑 `src/clubs/{club}/meta.yaml`、`content/assets/shared/**`、社团 about 中的 `content:` 资源等属于维护改动或维护者操作：
  - `meta.yaml`、共享资源、站点页 → `maint/<topic>`；
  - 社团 about 富文本页的文件本身在 `content/pages/`，路径上走 `club/<slug>`，但只有维护者（或获明确委托的 AI）可改。
- 改 `meta.yaml` 后检查：名称/简介、`order`、主题 token（只允许已有 token 的十六进制颜色）、`nav` 目标、`members`、`links`、`defaultCoverAlt`、`seo`。`nav`/`members` 不继承站点层；`theme`/`seo` 可继承/覆盖。
- 共享资源规则：只用 `club:`（社团共享）或裸名（条目私有）明确引用；共享层内容资源 0 个内容引用方报 `SHARED_UNUSED`，1 个报 `SHARED_SINGLE_REF`（警告）；结构资源（logo/banner/default-cover/member avatar）豁免。meta 里的 `seo.ogImage`/`avatar` 不计内容引用方。
- 结构资源同名歧义、格式、大小限制与命名规则见 `docs/ASSET_GUIDE.md`；成员 id 大小写敏感（`members/Foo.png` 与 `members/foo.png` 不冲突）。
- 改社团 meta 是内容 PR（`meta.yaml` 路径），内容审查者只审事实/文风；主题/资源/SEO 等仍由维护者技术审查。若同时新增共享资源文件，PR 分支走 `maint/<topic>`；但只要改了社团 `meta.yaml`（或已发布条目/页面），仍按内容 PR 审查并记录内容审查者。
- 重命名社团 slug（目录名）是破坏性改动：所有链接、test/docs、`.gitallowed`、site nav 都要改，旧 URL 不保留；按“添加新社团 + 移除旧社团”处理并确认，不要当作普通 meta 编辑。

## 移除社团

必须取得用户明确确认，并记录在 PR 中。建议先与用户确认是“从站点移除”还是“仓库中彻底删除”；两者最终都会删除目录，但确认范围必须明确。

1. **确认对象**：精确 slug、社团名称、目录内容和引用范围。确认前不要删除任何文件。
2. **全仓查引用**：
   - `src/site/content/meta.yaml`（站点 `nav` 中的 club-index/club-about/type-list/entry）、`src/site/content/pages/**`（站内链接）；
   - 其它社团 `meta.yaml`、`content/entries/**`、`content/pages/**` 中指向该社团的 `LinkTarget`（含 `club` 字段）；
   - `tests/`（含 `tests/fixtures/site/clubs/` 中的演示夹具）、`docs/`、`README.md`、`.agents/skills/`、`AGENTS.md` 中的演示/引用；
   - `.gitallowed` 中位于该社团目录下的**精确路径**（删除目录后这些行会失效）；
   - 站点/文档中的外链与说明。
3. **删除目录**：删除整个 `src/clubs/<slug>/`（含 meta、entries、pages、assets/shared、assets/entries、模板覆盖、组件覆盖、`_drafts`/`_archive`/`_examples`）。删除后社团共享资源随目录移除，不会再有计数残留；但其它地方对该社团的链接会变 `LINK_TARGET`。
4. **清理引用**：移除站点导航项、其它内容中的社团/条目链接、测试夹具引用、文档说明与 `.gitallowed` 精确路径。`src/clubs/` 的模板/组件覆盖随目录删除；`src/generated/registry.ts` 由 `pnpm check` 重新生成，不手改。
5. **验证**：`pnpm check`；`pnpm test`；`pnpm build`。删除真实社团后测试仍会叠加 `tests/fixtures/site/clubs/` 夹具；若删除对象就是该夹具（或依赖它的断言），必须由维护者决定替换/改写夹具与测试，不能为通过测试删弱断言或只删测试。
6. **分支与 PR**：新增/移除社团属于维护改动，走 `maint/remove-club-<slug>`；但删除的条目/页面/meta 是已发布内容，PR 仍按内容 PR 记录内容审查者（事实/文风）与维护者技术审查。删除确认与引用清理结果写入 PR。
7. 移除后，该社团的长期 `club/<slug>` 分支/worktree 是否删除由维护者确认（不再有内容工作），不要 force-push 或擅自删除远程分支。

## 移除条目（先归档，后物理删除）

已发布条目的移除必须**先归档、确认后再物理删除**；不能只删条目文件而留下私有资源。

### 归档约定

- 归档位置在社团的不可扫描区：`src/clubs/{club}/content/_archive/`。`_archive` 不参与 loader、preflight、构建与资源扫描（与 `_drafts` 一样被忽略），因此可以保留坏 frontmatter/大文件/原始素材；不要放进 `content/entries` 或 `content/assets/entries`。
- 本 skill 约定使用能保留 type 与 id 的结构（代码不强制，但请遵循以便恢复）：
  - 条目文件：`content/_archive/entries/{type-dir}/{id}.{md|mdx|yaml}`；
  - 条目私有资源：`content/_archive/assets/entries/{id}/...`。
  - 现有仓库夹具 `content/_archive/old.mdx` 是扁平示例；新的归档使用上述结构即可。
- 需要时可以在归档目录放一个 `README`/说明文件记录归档日期、原路径与原因（可选；同样不被扫描）。
- 恢复时把条目文件与私有资源目录分别移回 `content/entries/{type-dir}/` 与 `content/assets/entries/{id}/`，再运行校验。

### 步骤

1. **确认**：用户明确指出 `club`、`type`、`id`（或 slug/title）与“从站点移除/永久删除”的意图。确认前不要归档或删除；AI 不得未经用户明确确认自行发起。
2. **检查影响**：
   - 条目 id 是否占用 `assets/entries/{id}/`；私有资源必须一起移动。
   - 是否有其它条目/页面/导航通过 `{ to: 'entry', type, id, club }` 引用它；归档后这些引用会报 `LINK_TARGET`（需要更新链接或在同一内容 PR 中调整，但引用在站点页/meta 时要拆维护 PR）。
   - 它是否是某 `(club, type)` 的最后一条已发布条目：是则类型列表页会消失；`nav` 里的对应 `type-list` 会自动省略，但正文/组件里显式 `type-list` 链接会报 `LINK_TARGET`。
   - 共享资源是否因移除而变成 0/1 个引用（`SHARED_UNUSED`/`SHARED_SINGLE_REF`）；共享资源清理属于维护改动（`maint`），不要塞进 `club/<slug>` 内容 PR。
   - 是否有 `_examples` 中同 id 的示例（示例与已发布条目分开查重；保持夹具一致）。
3. **归档**：用 `git mv`（或等价操作）把条目文件移到 `content/_archive/entries/{type-dir}/{id}.{ext}`，把 `content/assets/entries/{id}/` 移到 `content/_archive/assets/entries/{id}/`。确认 `content/entries/` 下不再有该条目、`content/assets/entries/{id}/` 不再存在。
4. **内容 PR**：走 `club/<slug>` 分支。归档已发布条目是内容 PR（改动了已发布条目与资源）；PR 记录用户确认、归档路径、需更新链接/维护 PR 的后续项。内容审查者审事实/文风，维护者技术审查并合并。
5. **验证**：`pnpm check`；`pnpm test`；`pnpm build`。检查 `LINK_TARGET`、`ORPHAN_PRIVATE_ASSET`、共享资源警告与页面/sitemap 变化。清理共享资源/导航/站点页引用的维护改动另开 `maint/<topic>` PR，按该 PR 的规则审查。
6. **确认后物理删除**：归档后先让用户确认归档内容与影响；只有用户明确要求永久删除/确认不再恢复后，才删除 `_archive` 中的条目文件与资源目录。若用户只要求“从站点移除”，可以保留归档。物理删除是破坏性操作，确认记录在 PR/交付说明中。
7. **千万不要**：只删条目文件、忘记移动私有资源；把资源留在 `content/assets/entries/{id}/`（会报 `ORPHAN_PRIVATE_ASSET`，并污染以后同 id 的资源）；从 `content/_drafts` 直接复制占位条目顶替。

## 批量移动条目、修改 id 或 slug

这些操作风险高，默认操作前先确认，优先拆小步并逐步校验。

- **改 slug（只改 URL）**：保留文件名 id 与资源目录，只改 frontmatter `slug`；校验 `(club, type)` 内查重（`SLUG_COLLISION`）。旧 URL 会 404（静态站点无重定向）；在 PR 说明中记录并检查站内链接（`LINK_TARGET` 基于目标存在性，不会检查旧 URL）。
- **改 id**：必须同时重命名文件、移动 `content/assets/entries/{id}/`、更新所有 `{ to: 'entry', type, id }` 链接、测试/文档与示例；id 在社团内跨 type 唯一（`ENTRY_ID_COLLISION`）。旧 URL 失效。
- **跨 type 移动**：文件移到新的 `{type-dir}`，会按新 type schema 校验（`activity` 有事件字段与 `milestones`，`workshop` 是文创：无事件字段、可填 `authors`，`gallery` 无正文且必须有 `images`）；assets 目录仍用同一 id；更新链接中的 `type`。必要时拆为删除+新增，并保留归档。
- **跨社团移动**：id 在新社团必须唯一；私有资源移到新社团的 `content/assets/entries/{id}/`；链接中的 `club` 更新；检查目标社团的模板/组件覆盖与 scope；源社团共享资源计数变化（可能产生警告）。通常按“新社团内容新增 + 旧社团内容归档”分步处理。
- **批量操作**：先建立明确映射（旧路径→新路径、旧 id→新 id、旧 slug→新 slug），一次只做一类；用 `git mv`；每批后运行 `pnpm check`，最后 `pnpm test`/`pnpm build`。不要在一条命令里做不可逆的批量 `rm`；先 `--dry-run`/先列清单并让用户确认。
- **分支**：只改条目/私有资源/社团 about 的内容移动走 `club/<slug>`；若同时改社团 meta、共享资源、站点页或导航，拆成维护 PR。跨社团涉及多个社团分支时，由维护者协调两个 `club/<slug>` 分支/PR，不要在一个社团分支里改另一个社团的内容。
- **PR/审查**：这类 PR 属于内容 PR（改已发布条目/资源），记录内容审查者与维护者对旧 URL/链接/测试的处理；删除/归档部分按上面的确认规则。

## 提交与合并

- 内容 PR 通常来自 `club/<slug>`（条目/页面/私有资源）；改站点页、社团 meta、新增/移除社团的内容 PR 可来自 `maint/<topic>`。内容审查者审事实/文风；维护者技术审查并合并。内容审查者不合并；有 write 权限时其 Approve 可计入 1 个必需批准；无 write/无账号时由维护者记录并正式批准。
- 维护 PR：`maint/<topic>` 分支，维护者技术审查；若改动命中已发布条目/页面或社团 `meta.yaml`，仍按内容 PR 记录内容审查者。
- PR 以 merge commit 合并；`main` 要求至少 1 个必需批准 + 必需 CI，管理员不可绕过；只有维护者合并；AI 不合并、不直推 `main`。
- 合入后：内容分支执行 `git fetch origin && git merge origin/main`（不 force-push）；维护分支删除分支与 worktree，不需要回长期分支。
- 删除/归档的确认、确切路径与不可恢复影响必须写在 PR 说明中；不要用 `--no-verify` 绕过提交/媒体检查。
