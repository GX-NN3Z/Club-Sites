## 提交前须知

- 所有改动都通过 PR 提交，请勿直接推送到 `main`。
- 内容改动使用 `club/<slug>` 分支，维护改动使用 `maint/<topic>` 分支；分支与 worktree 约定见 `docs/README.md`。
- 内容 PR 需要内容审查者审查；维护 PR（模板、组件、契约、文档、部署等）由维护者审查。
- 维护者合并后，Cloudflare Pages 的 GitHub App 集成会在 Pages 项目连接后自动部署；PR 预览由 Cloudflare Pages GitHub App 自动评论到本 PR，预览访问保护当前待配置，无需手动填写。

## 改动信息

- **影响范围（社团 / 站点级）**：社团：<!-- 填写社团 slug，如 example-club；站点级改动填“无” -->；站点级：<!-- 是 / 否 -->
- **改动类型**（勾选一项）：
  - [ ] 内容
  - [ ] 维护：模板、组件、契约、文档、部署
  - [ ] 混合（按内容 PR 处理）
- **改动摘要**：
- **内容审查者**（姓名 + GitHub 账号（如有）；无 GitHub 账号请说明并联系维护者代记结论）：
- **内容审查结论**（通过 / 需修改）：
- **关联 issue / 讨论**：

## 内容 PR 范围

修改已发布条目 / 页面（`src/clubs/*/content/entries/**`、`src/clubs/*/content/pages/**`、`src/site/content/pages/**`）、社团 `meta.yaml`，或新增/移除社团的 PR 属于内容 PR；混合 PR 按内容 PR 处理。PR 类型按改动的文件判断，不按分支名判断；内容 PR 请填写上面的“内容审查者”与“内容审查结论”。

## 自查清单

- [ ] 符合对应的 type 与契约（schema、必填字段、路径与命名规则）
- [ ] 资源 scope 正确；图片有 alt；格式与大小符合规范（单文件小于 25 MiB）
- [ ] 已在本地通过 `pnpm check`、`pnpm test`
- [ ] 未直接推送到 `main`，改动只通过本 PR 提交
- [ ] 删除 / 归档相关的改动已确认（不再发布、引用已清理）
- [ ] 文档 / skills 已同步（或说明无需同步）
