# Changelog

本文件记录所有值得用户/维护者注意的变化。格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
版本号遵循 [SemVer](https://semver.org/lang/zh-CN/)。`main` 分支的 3.0.x 为遗留线。

## [Unreleased]

## [3.1.4] - 2026-12-29

### Fixed

- 分享按钮现在复制带 question 的完整链接（`/question/<qid>/answer/<aid>`）。原来复制的短链
  `/answer/<aid>` 不在脚本的 `@match` 与 `routeKind()` 范围内，收到链接的人会落到知乎原版页面，
  旧版阅读器接不上，也就定位不到被分享的那条回答。
- 赞同/反对/感谢/收藏/时间按钮保持短链不变：它们的语义是「在原站操作（需登录）」，必须落到原版页面。
- z.css 地址校验收紧：`readLearnedCssUrl()` / `healCssUrl()` 原来的正则只挡空格和尖括号，
  外域绝对地址、协议相对地址、`javascript:` 协议都能通过，而 `tryFetchCss()` 会把这个地址
  fetch 回来**内联进 `<style>`**，等于往页面注入任意 CSS。现在统一走 `SAFE_CSS_URL`，
  只接受站内根相对路径。
- 正文清洗补齐（审计 C5）：`safeContent()` 现在整段摘掉 `iframe`/`object`/`embed`/`applet`/
  `base`/`form`/`link`/`meta`/`svg`，摘掉 `srcdoc`，作废 `vbscript:`/`data:` 协议
  （`src` 上仍放行 `data:image`），摘掉 `style` 里的 `expression()`。仍是黑名单，白名单化未做。
- 定位偏移：从 `/answer/<id>` 永久链接进来时，目标上方的图若缺 `data-rawwidth`/`data-rawheight`，
  加载完上方内容会下移、位置就偏了（真机实测偏 456px）。现在**只监听目标上方的图**、加载完校正一次
  （100ms 防抖，窗口 5s）；「用户有没有滚走」改用**显式输入信号**判断（`wheel`/`touchmove`/滚动键/`mousedown`）——
  原来拿 scrollY 差值判断，而上方布局变化本身就会改 scrollY（实测被滚动锚定顺带改了 141px），
  于是恰好在最需要校正时误判成「用户已滚走」而不校正。
- 主页轮询清理：`bootHome()` 的两个 `setInterval`（1500ms / 800ms）原来转换完成后只是提前 return、
  一直挂在 window 上空转，现在 `converted` 后 `clearHomeTimers()`；转换失败时保留（按钮要能重试）。
- 减少动态效果：`navGo()`、加载更多后定位、回到顶部三处平滑滚动统一走 `scrollSmoothTo()`，
  命中 `prefers-reduced-motion: reduce` 时改用瞬时滚动。
- 复制链接不再把内容挂到 `window.__zhLastCopied`（没有任何读取方，同页面脚本都读得到，没必要暴露）。

### Added

- `tests/repro-sanitize.mjs`：正文清洗回归，24 条断言（危险标签/属性/协议全部摘掉，正常段落、链接、
  图片、`data:image`、内联样式、`data-*` 属性原样保留，且页面脚本未被执行）；已接入 `pnpm test`。
- `tests/repro-shell.mjs` 新增分享链接断言：分享按钮的 `data-url`/`href` 带 question 且指向当前回答，
  其余按钮仍为短链（两种 CSS 模式各 3 条）。
- `tests/repro-anchor.mjs`：定位校正回归，9 条断言（上方图片加载完会校正、用户滚走不拽回、
  目标下方与目标自身内部的图不触发、普通按键不算滚走）；已接入 `pnpm test`。
- `AGENTS.md`：给 AI 编码代理的入口说明——文档索引 + 不可逆/易错约束清单。细节仍以 `CONTRIBUTING.md` 为准。
- `scripts/release-check.mjs`（`pnpm run release:check`）：发版自检。校验版本号没被发过（本地 + 远端 tag）、
  大于最新 tag、CHANGELOG 有对应版本段、`package.json` 引用的脚本都已入库、`@name`/`@namespace`/
  `@updateURL`/`@downloadURL` 与上个 tag 一致、`dist/` 未入库。
- `release.yml` 新增「版本号必须大于已发布版本」一步：拦重发同版本号。

### Changed

- 发版文档补上「发版前确认目标 tag 未被占用」与「不要用 `workflow_dispatch` 重发已存在的版本号」：
  `build.mjs` 的 CI 校验只比对 tag/`--version` 与源码 `@version`，重发同版本会校验通过但老用户收不到更新。
  同时提醒本地 tag/远端引用可能陈旧，先 `git fetch --tags origin`。
- `CONTRIBUTING.md` 的「改行为时同时补」补上 `doc/audit.md`（历史快照，只补后续状态不改结论），
  并写明新测试文件是 untracked、`git commit -am` 会漏掉它；测试清单从 3 个同步到 5 个。
- `doc/README.md` 的 `tests/` 清单补齐（`repro-video` / `repro-sanitize` / `bench-startup` / `bench-server`）；
  `tests/bench-server.mjs` 头部残留的 `archive/` 路径已修正。
- 版本号规则落到 `doc/release.md`「该动第几位」：按 CHANGELOG 段落判 PATCH / MINOR / MAJOR
  （判据是"用户能不能看出来"，不是改动量），第 4 段只用于「同一版本需要老用户重新拉一遍」；
  `build.mjs` 只接受 1~4 段纯数字，不接受 `-rc` 之类后缀。`release-check.mjs --suggest` 按规则给建议，
  常规自检会报「CHANGELOG 段落与实际升的位数不自洽」。**版本号由维护者决定，代理只给建议和理由。**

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
