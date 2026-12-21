# Changelog

本文件记录所有值得用户/维护者注意的变化。格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
版本号遵循 [SemVer](https://semver.org/lang/zh-CN/)。`main` 分支的 3.0.x 为遗留线。

## [Unreleased]

## [3.1.3] - 2026-12-22

### Fixed

- 视频播放：旧 iframe（`video.zhihu.com/video/<id>`）现在只加载播放器脚本、整块黑屏；
  改为调用 `POST /api/v4/video/play_info?r=<videoId><answerId>` 获取 `video_play.playlist.mp4[]`，
  用原生 `<video controls>` 在弹层内播放。
- 选源优先 H.264（兼容性最好），同编码按 FHD > HD > SD；某个地址报错时自动回退到下一个候选。
- 接口失败或没有可用地址时，弹层内显示可读错误（403 提示登录）；关闭时暂停并清空 src 再移除节点。
- `video-box` 链接缺少 `video/<id>` 时，用 `data-lens-id` / `data-video-id` 兜底识别视频 id。

### Added

- `tests/repro-video.mjs`：覆盖视频卡片识别、play_info POST 参数、H.264 优先选源、播放出错回退、失败提示与关闭；已接入 `pnpm test`。

## [3.1.2] - 2026-12-17

### Fixed

- 楼中楼回复正文以 `<p>` 开头时，「回复 @某人：」不再被块级段落挤到单独一行；前缀移进首段，与正文同行。
- `<br>` 换行保持原样；评论正文的 `<p>` 显式归零外边距，避免不同 z.css 下段落间距异常。
- 根评论与楼中楼都显示 IP 属地：根评论取 `address_text`，楼中楼取 `comment_tag` 里的 `ip_info`；缺失时不显示空占位。
- 评论正文的 `<br><br>` 空行保留（与 `<p>` 段落同属正文结构，不做合并）。

### Added

- `tests/repro-replies.mjs` 新增 `<p>` 前缀同行、`<br>` 保留、根评论与楼中楼 IP 归属地（含缺省）断言。

## [3.1.1] - 2026-12-16

### Fixed

- 楼中楼回复加载：旧 `/api/v4/comments/<cid>/child_comments` 会返回空 `data`（`totals` 却 >0），
  改用知乎当前使用的 `comment_v5` 接口并跟随 `paging.next` 游标翻页；兼容 v5 的
  `author` / `like_count` / `reply_to_author` 结构；空页会提示失败并可重试。
- 回复行不再渲染嵌套的「展开」入口，追加时按 comment id 去重，错误重试文案不再叠加。
- `scripts/build.mjs` 在 CI 里强制 tag/`--version` 与源码 `@version` 一致；分支 push 不再把分支名当版本号。
- `tests/perf-probe.mjs` 的 `--settle` 参数此前未生效，现在会作用于最终等待时间。

### Added

- `tests/repro-replies.mjs`：覆盖 v5 请求、游标翻页、数据结构、去重、追加顺序与空页重试。
- `.github/workflows/test.yml`：push/PR 自动跑 ESLint、jsdom 回归与构建。
- ESLint 10 扁平配置（`eslint.config.mjs`）、`.editorconfig`、PR/Issue 模板、Dependabot 配置。
- `CONTRIBUTING.md`、`CHANGELOG.md`、`SECURITY.md`、MIT `LICENSE`。
- `pnpm run lint` / `pnpm run verify`。

### Changed

- `builtin-nav` 设为仓库默认分支与主力开发方向；`main` 冻结为旧版页头遗留分支。
- 依赖和文档命令统一为 pnpm；CI 使用 Node 22 + `pnpm install --frozen-lockfile`。
- GitHub Actions 固定到 commit SHA；发布 workflow 先 lint/test 再构建发布，`workflow_dispatch` 的版本输入改走环境变量。
- 删除 `archive/` 下一次性调试脚本；同步更新 README、开发文档与 `doc/audit.md`。
- `package.json` 固定 `packageManager` 与 `engines`。

## [3.1.0] - 2026-12-01

### Changed

- 页头/页脚改为脚本自带（`SHELL_TOP` / `SHELL_FOOTER`），不再抓 `/log`；首屏优化
  （`prefetchFirstPage` / `observeAnswers(false)` / 评论数延到空闲）。
- 3.1.0 起为独立发布线，产物发布到 `dist-nav`。

## [3.0.4] - 2026-12-16 (main 遗留线)

### Fixed

- 同步楼中楼 `comment_v5` 修复、`/log` 请求 8 秒超时、`fetchText` 超时与文档/审计整理。
- 仅 `main` 源码；未单独打 tag 发布。

## [3.0.3] - 2026-11-30

### Fixed

- 宽屏固定页头占位不占流，窄屏隐藏溢出的搜索/导航，避免页头补入时正文跳动。
- 阅读导航停靠留白与当前回答判定线调整。

## [3.0.2] - 2026-11-30

### Changed

- 首屏加载优化：CSS 内联、`/log` 外壳后补、图片懒加载、排序前移、图片 CDN preconnect。
- 文档、目录整理。

## [3.0.1] - 2026-11-24

### Added

- 知乎旧版阅读器首个公开版本：问题页接管、楼中楼/评论分页、排序、竖排阅读导航、视频弹层、
  图片放大、旧版主页入口、自动更新流水线。
