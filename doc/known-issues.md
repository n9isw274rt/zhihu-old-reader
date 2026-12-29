# 已知问题与取舍

这里记录“知道、但暂时不修”的问题，以及一些设计上的硬约束。改动前先看一遍，避免踩回同一个坑。

## 已修

### 3.1.1：楼中楼「展开 N 条回复」加载不出内容

- **原因**：旧接口 `/api/v4/comments/<cid>/child_comments` 在 `child_comment_count > 0` 时仍返回 `data: []`，
  而 `paging.totals` 仍是真实数量、`is_end` 还是 `true`；旧代码把「空数组 + totals 有值」当成「还有更多」，
  于是一直显示「展开更多回复（还有 N 条）」却加载不出任何内容。
- **修法**：改用 `/api/v4/comment_v5/comment/<cid>/child_comment?order_by=ts&limit=20&offset=`，翻页跟随
  `paging.next` 游标；`commentRow()` 兼容 v5 的 `author`/`like_count`/`reply_to_author`；空页提示失败并保留重试入口。
- **回归**：`tests/repro-replies.mjs`。同一修复已于 2026-12-16 同步到 `main`（v3.0.4）。

### 3.1.0：页头/页脚不再抓 `/log`

- **原问题**：`/question/<qid>/log`（2014 年的服务端页面，实测 630~750ms）只用来取页头、页脚、标题和 z.css 文件名。
  它不挡首屏，但页头会晚 0.3~0.7s 才补上，还要维护「46px 等高占位 + 宽屏 fixed 切换」那套逻辑。
- **修法**：页头/页脚改成脚本自带常量（`SHELL_TOP` / `SHELL_FOOTER`），骨架阶段不画，整页渲染时跟正文一起出现。
  标题改用 `include=data[*].question.title`。z.css 文件名改成「`localStorage` 学到的 → 写死的常量」两级尝试，
  都失效才去 `/log` 学一次并记住。
- **代价**：页头不再带登录态（头像/消息入口）；**知乎换 z.css 文件名后，第一次访问会退到 `BASE_CSS`**，
  之后自愈（见下面硬约束）。

### 3.0.4：`/log` 请求没有超时，顶栏占位可能一直空着

- 3.0.4 给 `fetchText()` 加了 `AbortController` 超时。3.1.0 之后 `/log` 只在 CSS 自愈路径上出现（带超时），
  页头占位那套东西已经删掉。

### 3.1.4：分享链接、z.css 地址校验、正文清洗、定位与定时器

- **分享链接**：原来复制的是短链 `/answer/<aid>`，不在 `@match` 与 `routeKind()` 范围内，
  收到链接的人会落到知乎原版页面。改成 `/question/<qid>/answer/<aid>`；
  其余按钮（赞同/反对/感谢/收藏/时间）保持短链，因为它们要跳原站操作。
- **z.css 地址校验收紧**：`readLearnedCssUrl()` / `healCssUrl()` 原来的正则
  `/^[^"'\s<>]*z\.[0-9a-f]+\.css$/` 只挡空格和尖括号，外域绝对地址、协议相对地址、
  `javascript:` 协议都能通过；而 `tryFetchCss` 会把这个地址 fetch 回来**内联进 `<style>`**。
  现在统一走 `SAFE_CSS_URL = /^\/(?!\/)[\w/.-]*z\.[0-9a-f]+\.css$/i`，只接受站内根相对路径。
- **正文清洗补齐**（审计 C5）：`safeContent()` 从「只摘 `script`/`style`/`on*`/`javascript:`」扩到
  整段摘掉 `iframe`/`object`/`embed`/`applet`/`base`/`form`/`link`/`meta`/`svg`，
  摘掉 `srcdoc`，作废 `vbscript:`/`data:`（`src` 上放行 `data:image`），摘掉 `style` 里的 `expression()`。
  **仍是黑名单**，白名单化（DOMPurify / allowlist）没做。回归：`tests/repro-sanitize.mjs`。
- **定位偏移**：从 `/answer/<id>` 永久链接进来时，目标上方的图如果缺 `data-rawwidth`/`data-rawheight`，
  `applyImgSize()` 不会写死宽高，图加载完上方内容整体下移、位置就偏了（真机实测偏了 456px）。
  现在**只监听目标上方的图**，加载完校正一次（100ms 防抖，窗口 5s）。
  「用户有没有滚走」用**显式输入信号**判断（`wheel`/`touchmove`/滚动键/`mousedown`），
  **不能拿 scrollY 差值判断**——上方布局变化本身就会改 scrollY（实测滚动锚定把 scrollY 顺带改了 141px），
  那样恰好在最需要校正的时候误判成「用户已滚走」而不校正。回归：`tests/repro-anchor.mjs`。
- **主页轮询清理**：`bootHome()` 的两个 `setInterval`（1500ms / 800ms）原来转换完成后只是提前 return，
  一直挂在 window 上空转；现在 `converted` 后 `clearHomeTimers()`。转换失败时保留（按钮要能重试）。
- **减少动态效果**：`navGo()` / 加载更多后定位 / 回到顶部三处平滑滚动统一走 `scrollSmoothTo()`，
  命中 `prefers-reduced-motion: reduce` 时改用瞬时滚动。

## 待修（暂不修）

暂无。

## 设计硬约束

- **z.css 地址只接受站内根相对路径**（`SAFE_CSS_URL`）：这个值来自 `localStorage`（同源可写）
  和 `/log` 的返回内容（页面决定），一旦被换成外域地址，`tryFetchCss()` 会把它 fetch 回来
  **内联进 `<style>`**，等于往页面注入任意 CSS。别为了「兼容知乎改版」把正则放宽。
- **`CSS_URL` 是硬编码的带 hash 文件名**：知乎换文件名后，本次访问会走「`localStorage` 学到的地址 → 写死常量 →
  外链 → `BASE_CSS`」，并在外链失败时用 `/log` 学一次正确地址（成功则记住，下次直接命中）。
  也就是说**换文件名后的第一次访问样式会退化**，发版前建议用登录态打开一次 `/log` 顺手核对常量。
- **内联 CSS 依赖 `url()` 是根相对/协议相对**：当前 126 个 `url()` 都满足（`/static/...` 或 `//...`），内联到页面后仍能正确解析；如果知乎改成 CSS 文件相对路径，内联会 404，需退回外链方案。
- **页头是自绘的 46px 单行布局**：高度必须与 z.css 的 `body.zhi{padding-top:46px}` 预留高度一致，否则宽屏下正文会错位。
  页头内部类名（`.zu-top-nav` / `.zu-top-search`）和旧版 z.css 撞车，靠「extraCss 在 z.css 之后 + `.zu-top` 前缀拼特异性」压过它，
  别调整注入顺序。
- **页面标题只有回答接口一个来源**：`data[*].question.title` 要是被知乎从 include 里吞掉（历史上 `comment_count` 被吞过），
  标题会退化成「知乎问题」。
- **`@version` 只能升不能降**：Tampermonkey 不降级，回滚只能发更高版本。
- **楼中楼必须走 `comment_v5` + `paging.next` 游标**：旧 `child_comments` 接口的 `data: []` 不代表没有回复，
  `paging.totals` / `is_end` 也不能单独当依据。
- **评论正文可能是 `<p>` / `<br>` HTML**：回复前缀不能直接拼在块级段落前面，否则「回复 @某人：」会被挤到单独一行
  （`withReplyPrefix()` 会把前缀塞进首段）；根评论 `address_text`、楼中楼 `comment_tag[].ip_info.text`
  是两套 IP 属地字段，统一走 `commentIpText()`。
- **`main` 已冻结为遗留分支**：2026-12-16 起默认分支是 `builtin-nav`，新功能只在 `builtin-nav` 做。
- **视频播放走 `POST /api/v4/video/play_info`**：旧 `video.zhihu.com/video/<id>` iframe 已不出播放器（黑屏），
  必须用 `video_play.playlist.mp4[]` 的直链 + 原生 `<video>`。`r` 参数是 `<videoId><answerId>` 拼接；
  body 需要 `content_id` / `content_type_str:'answer'` / `video_id` / `scene_code:'answer_detail_web'` / `is_only_video:true`。

## 可选优化（做不做都行）

- 旧版主页点卡片时**就地接管**（`history.pushState` + 直接 `document.write` 阅读页），省掉整段导航 TTFB（实测 600~1000ms）。
  代价：返回键要重新加载旧版主页、主页的 `setInterval` 要清掉（现已会随 `converted` 自动清，见上面已修条目）。详见 `loading.md` 最后一节。
- 正文清洗**白名单化**（DOMPurify 或自写 allowlist）：黑名单已补齐，但白名单更稳。
- 目标回答不在首屏 20 条内时**自动翻页定位**：现在从 `/answer/<id>` 进来只找首屏，找不到就静默停在页顶。
  要做的话得先定翻页上限，否则几千回答的问题会一次性拉爆。
