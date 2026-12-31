# Agent Note: 示例站点静态资源分级长缓存以降低 Vercel CDN 请求

Status: implemented

## Problem

2026-12-27 Vercel Hobby 团队近 30 天滚动 CDN 请求数达 788,466 / 1,000,000（79%），其中 `xiyouji`（`xiyouji.vibecoco.ai`）占 13%，`jinpingmei`（`jinpingmei.vibecoco.ai`）亦托管于同团队。12 小时抽样显示 `xiyouji` 304 占 15%、`jinpingmei` 304 占 20%，原因是两者的 `vercel.json` 均将 `/assets/(.*)` 与 `/(.*)\.(js|css)` 设为 `public, max-age=3600, must-revalidate`（1 小时强制重新校验），回访玩家和爬虫反复触发 304 计费请求。

## Decision

1. **分级缓存头**（`examples/journey-to-the-west/build/app/vercel.json`、`examples/jin-ping-mei/build/app/vercel.json`）：
   - 未版本化的 `/assets/(.*)` 与 `/(.*)\.(js|css)`（无打包器的原生 ES 模块与大量图片/音频资源）调整为 `public, max-age=604800, stale-while-revalidate=2592000`（7 天新鲜缓存 + 30 天后台更新），去掉每小时强制 `must-revalidate`。
   - 文件名带显式版本号的资源（如 `assets/fonts/wenkai-medium-v3.woff2`，匹配 `/(.*)-v\d+\.(woff2|webp|png|jpg|jpeg|svg|mp3|ogg|mp4|js|css)`）以及带 `?v=` 查询参数的静态资源（`/(assets/.*|.*\.(?:js|css))` + `has: [{ type: 'query', key: 'v' }]`）设为 `public, max-age=31536000, immutable`。
   - `index.html` 维持 Vercel 默认 `public, max-age=0, must-revalidate`，不改动 HTML 缓存策略。
2. **入口资源版本化**（两份 `build/app/index.html`）：为入口 CSS、入口 JS 模块（`js/main.js`、`js/app.js`）及首屏图像/图标（`assets/ui/hero.webp`、`assets/ui/gate.webp`）追加 10 位 SHA-256 `?v=<hash>` 查询参数，使入口关键资源立即获得 1 年 `immutable` 缓存且更新时可随时变更哈希生效。

## Alternatives considered

- **把所有无版本号 `/assets/*` 和 `/js/*` 直接设为 `immutable`**：省请求最彻底，但示例为无打包器静态 ES 模块（`import ... from './battle/render-gl.js'`），直接 `immutable` 会导致后续修 bug 后老玩家浏览器在一年内无法拿到更新。采用 7 天 + SWR 兜底、带版本号/`?v=` 才给 1 年 `immutable`，兼顾命中率与可更新性。
- **为两个示例引入 Vite/esbuild 打包器重写所有模块路径**：可对全部子模块与图片生成哈希文件名，但会改变当前零构建、直接可读静态源码的示例定位，改动范围过大，暂不采用。

## Consequences

- **收益**：大幅减少 `xiyouji` 与 `jinpingmei` 1 小时窗口内的 304 重新校验请求；入口 CSS/JS、版本化字体 `wenkai-medium-v3.woff2` 与首屏图片获得 1 年 `immutable` 缓存。
- **代价**：非入口的未版本化子模块 JS 或图片修改后，已缓存客户端最长需约 7 天（或强刷）才会重新拉取；若需即时生效，可在 `index.html` 或对应引用处追加/更新 `?v=`。
- **已知缺口**：入口脚本随 `index.html` 立即更新，它引用的子模块却可能还是 7 天内的旧文件。两者的导出对不上时，回访玩家会打不开页面（本地按线上缓存头复现过：v0.10.0 的缓存遇到 #120 的入口，报 `core/dom.js` 缺少 `pacer`）。改回短缓存收不回已经发出去的旧文件，只有换地址有效。**下一次修改示例脚本之前**，须先让每个模块的地址随内容变化，例如在两份 `index.html` 里用 import map 给 `js/**/*.js` 加内容哈希，并用测试核对哈希。

## Verification

- `python3 scripts/validate_repo.py`
- `python3 -m unittest discover -s tests -v`
- 两个示例的本地 Node 测试（`examples/journey-to-the-west/build/app/test/*.test.mjs`、`examples/jin-ping-mei/build/app/test/*.test.mjs`）
