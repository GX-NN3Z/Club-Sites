# 资源指南

> 角色与工作流：内容创作者请先读 [内容创作者指南](users/content-creator.md)；维护者的编辑、审查与发布流程见 [维护者指南](users/maintainer.md)。全部文档入口见 [docs/README.md](README.md)。

## 归属层级

| 层级     | 位置                                            | 引用写法                              | 作用范围       |
| -------- | ----------------------------------------------- | ------------------------------------- | -------------- |
| 条目私有 | `src/clubs/{club}/content/assets/entries/{id}/` | 裸名，如 `cover.png`、`gallery/a.png` | 仅该条目       |
| 社团共享 | `src/clubs/{club}/content/assets/shared/`       | `club:logo.svg`                       | 该社团全部页面 |
| 全站共享 | `src/site/content/assets/`                      | `site:brand/icon.svg`                 | 全站           |

- **没有跨层回退**。裸名只查条目私有；共享必须写前缀。
- 图库图片也在条目私有层：`assets/entries/{gallery-id}/`。
- 同一逻辑名只在同一层内查找；不要靠“就近命中”猜路径。
- 条目 id 在社团内唯一（跨 type 同名会报 `ENTRY_ID_COLLISION`），所以 `assets/entries/{id}/` 归该社团的唯一 id 所有；目录名使用 id（保留大小写，可叫 `sitemap.xml`/`robots.txt`/`404`/`index.html`/`404.html` 等，条目名不受保留字限制），不使用 slug。社团目录名（club slug）不能是 `about`、`clubs`、`404`、`index.html`、`404.html`、`sitemap.xml`、`robots.txt`（`index` 允许），type URL 段不能是 `about`、`index`、`404`、`index.html`、`404.html`、`sitemap.xml`、`robots.txt`。
- 站点共享层当前预置 `site/content/assets/brand/`（`icon.svg`、`og.png`）与 `shared/`（`site-cover.png`）；`index` 与 `about` 两个站点页的 `cover` 都引用 `site:shared/site-cover.png`，因此该图片有 2 个内容引用方、不触发 `SHARED_UNUSED`/`SHARED_SINGLE_REF` 警告（`cover` 只校验，不渲染）；`clubs` 站点页不引用 cover。
- 当前仓库**没有 `src/clubs/`**；演示社团的资源（含 `_examples`、`_archive` 的资源）在 `tests/fixtures/site/clubs/` 下，只被测试夹具使用，不进入站点构建。
- 社团 about 富文本页（`clubs/{club}/content/pages/about.(md|mdx)`）的 `cover`、正文 `<Image>` 与 `seo.ogImage` 使用 club scope：只能写 `club:`、`site:` 或 `https://` 外链，裸名不允许（报 `ASSET_BARE_REF_SCOPE`）；真实页面均计入共享内容引用方，`clubs/{club}/content/_examples/pages/about.*` 不计。

## 结构资源（按约定名）

- 社团固定图：`logo.*`、`banner.*`、`default-cover.*` —— 基名精确、只匹配单扩展名（大小写不敏感）；`logo.old.png` 是普通共享资源，不是结构资源。
- 社团成员头像：`members/{id}.*` —— `members/` 前缀大小写敏感（`Members/alice.png` 不算结构资源）；扩展名取最后一个点之后的部分；`id` 与文件名精确匹配。`members/foo.bar.png` 不会绑定成员 `foo`；成员 `a.b` 对应 `members/a.b.png`。`meta.members[].avatar` 缺省时自动绑定，显式 `avatar` 优先。
- 站点：`brand/*` —— `brand/` 前缀大小写不敏感，`brand/` 下所有文件都按结构资源校验；`brand/icon.*`（单扩展名精确匹配）自动作为 favicon，`brand/icon.old.png` 不作为 favicon；`brand/og.png` 是默认 `seo.ogImage` 的 1200×630 栅格 PNG。
- 这些资源由布局/元信息消费，不参与“共享层至少两个内容引用方”的内容计数。
- 结构资源也检查图片格式（扩展名白名单、全小写或全大写）、大小上限（`MAX_IMAGE_BYTES`）和同名歧义：固定名（`logo.*`/`banner.*`/`default-cover.*`）与站点 `brand/` 按大小写不敏感的 stem 分组（`logo.png` 与 `Logo.png`、`brand/icon.png` 与 `Brand/icon.svg` 冲突）；`members/` 因成员 id 大小写敏感而按大小写敏感的 stem 分组（`members/Foo.png` 与 `members/foo.png` 不冲突，`members/Foo.png` 与 `members/Foo.PNG` 冲突）。冲突均报 `STRUCTURAL_AMBIGUOUS`。
- `cover` 不是固定文件名；条目/站点页 `cover` 是显式 `ImageRef`。默认封面使用社团共享层 `clubs/{club}/content/assets/shared/default-cover.*`，alt 来自 `club-meta.defaultCoverAlt`。

## 元信息里的图片引用

- `site/content/meta.yaml`、社团 `meta.yaml` 中的 `seo.ogImage` 与 `members[].avatar` 只做存在性/格式/大小校验，**不计入共享内容引用方**。
- 共享层非结构图片如果只被 meta 引用，按 0 个内容引用方处理，会产生 `SHARED_UNUSED` 警告（meta 引用不会让它变成“已使用”）。
- 条目 frontmatter、站点页 frontmatter 与社团 about 页 frontmatter 的 `seo.ogImage` 会计入内容引用方；社团 about 页的 `cover` 与正文 `<Image>` 也计入，`_examples/pages` 不计。
- `seo.ogImage` 按 site → club → entry/page 继承，输出为绝对 `og:image`。
- site meta 默认 `seo.ogImage` 指向 `site:brand/og.png`（1200×630 PNG）；favicon 仍来自 `brand/icon.*`。

## 外链图片

- `ImageRef.src` 可以是 `https://...`。
- 仅 https；`http://` 报错。
- `site/content/meta.yaml` 的 `externalImageHosts` 可限制 host；为空表示任意 https。
- 外链不参与归属与共享计数；`alt` 必填；不进行本地存在性/格式/大小校验。
- 本地非 SVG 图走 Astro 图片优化；本地 SVG 以 `<img>` 直通原图 URL；外链图用普通 `<img>`。
- 外链图片可给可选 `width`/`height`；正文 `<Image width={...} height={...} />` 也支持这两个字段。
- `seo.ogImage` 使用同一 `ImageRef` 规则，输出为页面的 `og:image`。

## 图片输出与 `_astro`

- 本地非 SVG 图片走 Astro 图片优化；本地 SVG 以原图 URL 直出 `<img>`（保留可选 `width`/`height`），不经优化管线。
- 图片附件不参与非图片附件的 `?url&no-inline` glob；`resolveFileRef` 回退到图片 metadata 的 `src`，仍生成下载链接。
- 构建测试断言 `_astro/` 中每个文件都被至少一个 HTML 或 CSS 引用；字体子集由页面内联字体 CSS 与 preload 引用（生成在 `generated/fonts/`，不进入 `_astro/`）；未被引用的原图副本不再保留。

## 附件（attachments）

- 附件只能是本地资源：`{ src, label? }`，`src` 使用裸名 / `club:` / `site:`。
- 附件不要求图片扩展名；非图片附件构建期经 `?url&no-inline` 输出为 `/_astro/...` 静态文件（带哈希文件名，**不会**内联成 `data:` URL）；图片附件回退到图片 metadata 的 `src`；页面用 `<a href="/_astro/..." download>` 下载。附件不参与图片优化。
- 附件若写在共享层，同样按内容引用计数；不可写 `http(s)://` 外链。

## 视频（videos）

- 视频使用 https 外链：`{ src, title?, poster? }`。
- `poster` 是 `ImageRef`，按图片规则校验和解析。
- 视频目前渲染为外链卡片/链接，不下载到站点。

## 站点图标与社交图

- `site/content/assets/brand/icon.*`（单扩展名精确匹配）自动作为 favicon；默认 `seo.ogImage` 使用 `site:brand/og.png`（1200×630 栅格 PNG）。
- `site/content/meta.yaml`、社团 `meta.yaml`、条目 frontmatter、站点页 frontmatter 的 `seo.ogImage` 按 site → club → entry/page 继承，输出为绝对 `og:image`。

## 校验

- 本地图片必须存在、扩展名在白名单、大小不超过 `MAX_IMAGE_BYTES`；缺少 Vite metadata 时报 `ASSET_IMAGE_METADATA`（不会静默输出坏路径）。
- 图片扩展名必须全小写或全大写：被引用的内容图混合大小写（如 `Cover.Png`）报 `ASSET_IMAGE_EXTENSION_CASE`；结构资源混合大小写报 `STRUCTURAL_IMAGE_FORMAT`；未被引用且非结构的图片不会仅因扩展名大小写报格式错误（共享层仍可能得到 `SHARED_UNUSED`/`SHARED_SINGLE_REF` 警告）。图片索引同时匹配全小写/全大写扩展名。
- 结构资源（logo/banner/default-cover/member avatar/brand）同样检查格式与大小。
- 共享层内容资源若只有 0 或 1 个内容引用方会警告；结构资源豁免；meta 中的 `seo.ogImage`/`members[].avatar` 不计入内容引用方。
- `assets/entries/{id}` 没有对应的已校验条目（含 `_examples`）会警告（可能是删除/归档残留）。
- 资源逻辑名中的 `.` 按字面处理：`photo..png` 是合法文件名，不再误判为路径穿越；`../x` 因找不到资源报 `ASSET_NOT_FOUND`。反斜杠、绝对路径、`data:`/`file:` 等仍是非法的资源逻辑名。
- 格式、大小上限、结构资源命名在 `src/schemas/assets.ts` 与 `src/lib/asset-resolver.ts` 中维护。

## 提交前媒体与大小检查

`.githooks/pre-commit` 会拒绝直接提交未经高度压缩的图片和视频，并限制单个文件的大小，避免仓库与静态产物膨胀：

- 允许的媒体扩展名由 `.gitallowed` 声明，当前为 `.webp`、`.webm`、`.gif`、`.avif`、`.svg`（大小写不敏感）。
- 仓库中已经存在、且受结构契约或夹具约束的 PNG 在 `.gitallowed` 中按**精确路径**逐条列出：站点结构/共享资源 `src/site/content/assets/brand/og.png`、`src/site/content/assets/shared/site-cover.png`，以及 `tests/fixtures/site/clubs/` 下演示夹具的 PNG。它们仍然可以提交该路径的修改，但不能据此新增其它 PNG。
- `.png`、`.jpg`/`.jpeg`、`.bmp`、`.tiff`、`.heic`、`.ico`、`.psd`，以及 `.mp4`、`.mov`、`.avi`、`.mkv` 等会被拒绝；钩子会打印对应文件的转码命令后退出，提交不会产生。
- 任意暂存文件达到或超过 25 MiB（26,214,400 字节）都会被拒绝，以满足 Cloudflare Pages 与 GitHub Pages 的单文件部署限制。该检查读取暂存 blob 的实际字节数；`.gitallowed` 只豁免媒体格式，不豁免大小限制。请压缩、转码或把大文件移到外部存储后重新 `git add`。

图片和视频的常用转码方式：

```bash
magick cover.png -quality 82 cover.webp
ffmpeg -i clip.mp4 -c:v libvpx-vp9 -b:v 0 -crf 32 -c:a libopus -b:a 96k clip.webm
```

转码后替换内容中的引用、删除原文件并重新 `git add`，然后重新提交。确需保留原文件时（例如 `brand/og.png` 这类结构契约要求），把精确路径加入 `.gitallowed`，与媒体文件一起暂存，并在提交说明中解释原因；新增例外还需同步更新本指南。

`pnpm install` 会通过 `prepare` 启用 `.githooks`；已有克隆可运行 `pnpm run hooks:install`。该 Git 策略独立于内容契约：内容图片仍必须落在 `src/schemas/assets.ts` 的 `IMAGE_EXTENSIONS` 内，`webm`/`gif` 等被 Git 策略允许不代表页面渲染器自动支持该格式。
