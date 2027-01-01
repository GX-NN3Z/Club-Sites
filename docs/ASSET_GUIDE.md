# 资源指南

## 归属层级

| 层级 | 位置 | 引用写法 | 作用范围 |
|---|---|---|---|
| 条目私有 | `clubs/{club}/content/assets/entries/{id}/` | 裸名，如 `cover.png`、`gallery/a.png` | 仅该条目 |
| 社团共享 | `clubs/{club}/content/assets/shared/` | `club:logo.svg` | 该社团全部页面 |
| 全站共享 | `site/content/assets/` | `site:brand/icon.svg` | 全站 |

- **没有跨层回退**。裸名只查条目私有；共享必须写前缀。
- 图库图片也在条目私有层：`assets/entries/{gallery-id}/`。
- 同一逻辑名只在同一层内查找；不要靠“就近命中”猜路径。

## 结构资源（按约定名）

- 社团：`logo.*`、`banner.*`、`default-cover.*`、`members/{id}.*`（`meta.members[].avatar` 缺省时自动绑定，显式 `avatar` 优先）
- 站点：`brand/*`
- 这些资源由布局/元信息消费，不参与“共享层至少两个引用方”的内容计数。站点 `brand/icon.*` 会被自动用作 favicon。
- 结构资源也检查图片格式、大小上限（`MAX_IMAGE_BYTES`）和同名多扩展名冲突（例如同时存在 `logo.svg` 与 `logo.png`）。
- `cover` 不是固定文件名；条目 `cover` 是显式 `ImageRef`。默认封面使用 `assets/shared/default-cover.*`，alt 来自 `club-meta.defaultCoverAlt`。

## 外链图片

- `ImageRef.src` 可以是 `https://...`。
- 仅 https；`http://` 报错。
- `site/content/meta.yaml` 的 `externalImageHosts` 可限制 host；为空表示任意 https。
- 外链不参与归属与共享计数；`alt` 必填；不进行本地存在性/格式/大小校验。
- 本地图走 Astro 图片优化；外链图用普通 `<img>`。
- 外链图片可给可选 `width`/`height`；正文 `<Image width={...} height={...} />` 也支持这两个字段。
- `seo.ogImage` 使用同一 `ImageRef` 规则，输出为页面的 `og:image`。

## 附件（attachments）

- 附件只能是本地资源：`{ src, label? }`，`src` 使用裸名 / `club:` / `site:`。
- 附件不要求图片扩展名；构建期会生成下载链接。附件不参与图片优化。
- 附件若写在共享层，同样按内容引用计数；不可写 `http(s)://` 外链。

## 视频（videos）

- 视频使用 https 外链：`{ src, title?, poster? }`。
- `poster` 是 `ImageRef`，按图片规则校验和解析。
- 视频目前渲染为外链卡片/链接，不下载到站点。

## 站点图标与社交图

- `site/content/assets/brand/icon.*` 自动作为 favicon。
- `site/content/meta.yaml`、社团 `meta.yaml`、条目 frontmatter 的 `seo.ogImage` 按 site → club → entry/page 继承，输出为绝对 `og:image`。

## 校验

- 本地图片必须存在、扩展名在白名单、大小不超过 `MAX_IMAGE_BYTES`；缺少 Vite metadata 时报错。
- 图片扩展名必须全小写或全大写（`cover.PNG`、`logo.SVG` 等）；图片索引同时匹配两种大小写，混合大小写（如 `Cover.Png`）会在 preflight 报错。
- 结构资源（logo/banner/default-cover/member avatar/brand）同样检查格式与大小。
- 共享层内容资源若只有 0 或 1 个内容引用方会警告；结构资源豁免。
- `assets/entries/{id}` 没有对应已校验条目（含 `_examples`）会警告（可能是删除/归档残留）。
- 格式、大小上限、结构资源命名在 `src/schemas/assets.ts` 与 `src/lib/asset-resolver.ts` 中维护。
