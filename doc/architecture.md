# 架构

## 一句话

Tampermonkey 脚本，`@run-at document-start` 在知乎问题页最早时机把文档换成自己的骨架，再用接口数据重建一个 2014 年风格的直排阅读页（页头/页脚内置，不再依赖 `/log`）；首页默认不动，只提供一个手动入口。

## 入口与路由

`boot()` 读 `location.pathname`：

- `/question/<qid>`（含 `/answer/<aid>` 永久链接）→ 自动接管
  - 带 `?zh_raw=1` 时完全不接管，只加一个「进旧版阅读」悬浮按钮（逃生口）
  - 否则 `startReader()`：先 `loadBootCss()`，再 `writeBootSkeleton()`
- `/` 或 `/index` → 只装链接守卫，等 DOM 就绪后显示「旧版主页」按钮（**不自动转换**）
  - 旧版主页点出去的卡片链接带 `?zh_old=1`，目标页据此自动进入旧版

`routeKind()` 之外的 URL 直接 `hideBtn()`，不动页面。

### 链接守卫

知乎原站是 SPA，点问题/回答链接不会产生新文档，`document-start` 就没机会接管。所以首页会在捕获阶段拦截指向 `/question/<数字>`、`/answer/<数字>` 的左键点击，强制整页跳转。

## 问题页流程

```
document-start
  ├─ prefetchFirstPage()  先发首屏请求（fetch 不依赖 DOM），再写骨架
  │     └─ fetchAnswerPage(0, 20)   唯一的关键请求（正文/赞同/作者/问题标题）
  ├─ loadBootCss()        fetch 主站 z.css 文本（约 60KB gzip / 293KB 文本）
  └─ writeBootSkeleton()  document.open/write：只有「正在加载」，**不画页头**
        │
        数据齐 → 拼整页字符串（CSS 内联 + 内置页头/页脚 + 回答按当前排序）
              │
        document.open/write  →  fixImages → buildNav → observeAnswers(false) → bindEvents
              │
        requestIdleCallback 里 fillCommentCounts()  评论数后补，不挡首屏
```

页头/页脚（`SHELL_TOP` / `SHELL_FOOTER`）是脚本自带的常量，跟整页一起出现，
所以骨架到正文是**一次换页**，不存在「页头先出来、正文后到」或「页头晚到把正文顶下去」。
`z.css` 地址失效时的自愈见下面「CSS 内联」。


### 为什么要 document.write 两次

- 第一次（骨架）：在 `document-start` 立刻 `document.open()/write()/close()`，原文档的解析器被中止，知乎的 bundle 不会执行。实测在这里调 `window.stop()` 会把本次导航一起掐掉，文档变空白，所以只用 `document.write`。
- 第二次（正页）：拿到回答后整页重写。代价是文档上原有的监听器、扩展样式都会失效，因此 `bindEvents()` 重新绑定，并把扩展注入的字体 `<style>`（如 `Force_Custom_Fonts`）抄回新文档。

### 页头 / 页脚内置

3.1.0 之前这两个区块是抓 `/question/<qid>/log`（2014 年的服务端页面）里的 `.zu-top` / `#zh-footer`，
为一个装饰性页头付一次 630~750ms 的源站往返，还带来「先摆 46px 空占位、等它回来再替换」那套逻辑
（占位高度、宽屏 fixed 与切除、窄屏溢出，都是为它服务的）。现在改成脚本自带的常量：

- `SHELL_TOP` / `SHELL_FOOTER` 沿旧版类名（`.zu-top` / `.zg-wrap`），观感照 2014：
  **顶蓝底（`#0e6eb8`）、白字、白底搜索框**，和 `extraCss` 里阅读器的配色同源；
- 骨架阶段**不画页头**：先给一版干净的「正在加载」，整页渲染时页头/页脚跟正文一起出现，
  视觉上只有一次换页，没有后补、没有位移；
- 页头里的「退出旧版」带 `.zh-exit`，复用同一个事件委托。

### CSS 内联

主站 CSS 在 `document.write` 出来的文档里**不会可靠地挡首屏**，晚到会让整页重排（CLS 0.3~1.0），而且骨架/正页各挂一个 `<link>` 会把同一份 CSS 下载两遍。现在的做法：

1. 骨架阶段按顺序试候选地址取文本：上次学到的（`localStorage.zh_old_css_url`）→ 写死的 `CSS_URL`；
2. 正页里内联成 `<style data-zh-main-css>`；
3. 都取不到（404/超时/内容不像 CSS）→ 退回外链 `<link data-zh-css>`，并 `ensureBaseCss()` 补 `BASE_CSS`；
4. 外链也加载失败（`data-zh-css-failed`）→ `healCssUrl()` 去 `/log` 学一次当前文件名，换到 `<link>` 上并记住。

`CSS_URL` 是硬编码的带 hash 文件名，站方改版后会过期。正常访问**一次 `/log` 都不发**；
只有写死地址失效时才走第 4 步，学到的地址下次直接命中。

## 数据接口

| 用途 | 接口 |
| --- | --- |
| 回答列表 | `/api/v4/questions/<qid>/answers?limit=20&offset=N&include=...` |
| 评论数 | 同上，`include=data[*].comment_count`（单独一条） |
| 根评论 | `/api/v4/answers/<aid>/root_comments?order_by=time&limit=20&offset=` |
| 楼中楼 | `/api/v4/comment_v5/comment/<cid>/child_comment?order_by=ts&limit=20&offset=<游标>`（下一页跟随 `paging.next`） |
| 旧版外壳 `/log` | `/question/<qid>/log` —— **只在 z.css 地址失效时**用来学当前文件名，平时不请求 |
| 首页信息流 | `/api/v3/feed/topstory/recommend?...&page_number=N` |
| 热榜 | `/api/v3/feed/topstory/hot-lists/total?limit=15` |

几个已踩过的坑：

- `/answers` 的 `include` 里同时要 `voteup_count` 和 `comment_count`，后者会被吞掉，所以评论数另发一条只带 `comment_count` 的请求，按 id 并回内存和 DOM。
- `root_comments` 的 `paging.totals` / `is_end` 不可信（实测 31 条根评论返回 `totals=1, is_end=true`），「还有更多」只能按「这一页是否满 20 条」判断。
- 旧楼中楼接口 `/api/v4/comments/<cid>/child_comments` 会在 `data: []` 的同时返回真实的 `paging.totals`
  和 `is_end: true`；知乎网页已改用 `comment_v5`，分页用 `paging.next` 里的游标串（不是数字 offset）。
  这是 v3.1.1 修复的「展开 N 条回复加载不出来」，详情见 [known-issues.md](known-issues.md)。
- **评论正文是 HTML，不一定是纯文本**：根评论多为纯文本或 `<p>`，v5 楼中楼常见 `<p>…</p>` 与内嵌 `<br>`。
  回复前缀若拼在 `<p>` 前面，块级段落会把「回复 @某人：」挤到单独一行；`withReplyPrefix()` 会把它放进第一个
  `<p>`/`<blockquote>`/`<div>` 内（无块级元素时保持行内）。评论正文的 `<p>` 在 extraCss 里显式 `margin:0`。
- **IP 归属地有两套字段**：根评论（v4 `root_comments`）用 `address_text`；楼中楼（v5 `comment_v5`）
  放在 `comment_tag` 数组中 `type: 'ip_info'` 项的 `text`。统一由 `commentIpText()` 读取，缺失时不占位。
  回答列表/详情接口不返回 IP 属地，所以只显示在评论与楼中楼上。

## 问题页内部状态

- `loadedAnswers`：全部已加载回答（接口顺序），DOM 顺序单独由 `sortMode` 决定；
- `nextOffset`：只在请求成功时推进，避免加载更多失败后错位；
- `seenIds`：去重，接口偶发重复；
- `reachedEnd`：接口 `is_end` 或空页；
- 加载更多**只排序这一批再追加到末尾**，不并进全表重排——否则新回答可能插到视口上方，配合滚动锚点看起来像「点了没反应」；
- 排序切换只移动现有 DOM 节点（保留评论、展开状态、图片），结构对不上才整段重绘。

### 阅读导航的停靠位置

`navGo()` 统一用三个常量控制，均可在函数上方直接调：

| 常量 | 当前值 | 作用 |
| --- | --- | --- |
| `NAV_TOP_GAP` | 40 | 回答顶部距视口顶的留白（头像、作者行不会贴边）；加载更多后的定位、`/answer/<id>` 永久链接定位复用同一个值 |
| `NAV_CURRENT_LINE` | 64 | 判定「当前读到哪条」的扫描线，比停靠位低 24px，短回答也不会误判 |
| `NAV_BACK_TOLERANCE` | 160 | 已经滚进当前回答超过这个距离，点「上一条」才先回到本条顶部；否则直接跳上一条（等效滚进约 136px） |

## 图片与媒体

- `lazyContentImgs()`：正文/评论 HTML 在**解析前**插入 `loading="lazy" decoding="async"`，避免 `document.write` 解析到 `<img>` 就开始下所有图；
- `fixImages()`：`noscript` 里的真图抄给隔壁懒加载图；`data-original`/`data-actualsrc` → `src`；按 `data-rawwidth/height` 写死宽高防抖动；清除 `lazy` 类；头像/表情/小图不进灯箱；
- 视频卡片：识别 `video/<id>` 链接（`link.zhihu.com/?target=...` 与 `data-lens-id` 都支持），点击后
  `POST /api/v4/video/play_info?r=<videoId><answerId>`，请求体
  `{content_id, content_type_str:'answer', video_id, scene_code:'answer_detail_web', is_only_video:true}`；
  从 `video_play.playlist.mp4[]` 取直链，优先 H.264、按 FHD>HD>SD 排序，用弹层内 `<video controls>` 播放，
  地址报错自动试下一个候选，关闭时 pause + 清空 src + 移除节点。
  **不要再用 `video.zhihu.com/video/<id>` iframe**：现在只加载播放器脚本、整块黑屏（2026-12-22 实测）；
- 灯箱：滚轮缩放、Esc/点击关闭、锁滚动。

## 主页

- 手动点击「旧版主页」或带 `?zh_old=1` 自动进入；
- 信息流优先走 `recommend` 接口（并发两页），拿不到再退回 `#js-initialData`，再退回已渲染的 `.TopstoryItem`；
- 热榜异步后补，不再挡首屏；
- 卡片链接统一加 `?zh_old=1`；「退出旧版」去掉标记刷新（主页路径无 query 时用 `reload()` 兜底）。

## 代码地图（v3.js）

| 区段 | 关键函数 |
| --- | --- |
| 通用工具 | `fetchJSON` / `fetchText` / `safeContent` / `lazyContentImgs` / `fetchAnswerPage` / `fillCommentCounts` |
| 内置页头页脚 | `SHELL_TOP` / `SHELL_FOOTER` / `readLearnedCssUrl` / `rememberCssUrl` / `healCssUrl` |
| 首屏预取 | `prefetchFirstPage`（先把唯一那条请求发出去，再写骨架） |
| 骨架 | `loadBootCss` / `tryFetchCss` / `writeBootSkeleton` / `renderBootError` |
| 问题页主流程 | `zhOldReader`（内部：`fixImages` / `buildNav` / `observeAnswers` / `loadMore` / `sortAnswers` / `makeAnswerHtml` / `loadComments` / `expandReplies` / `ensureBaseCss`） |
| 入口 | `routeKind` / `exitOld` / `startReader` / `installLinkGuard` / `boot` |
| 主页 | `zhOldHome` / `fromInitial` / `fromDom` / `fetchFeedPage` / `fetchHotList` / `loadHomeMore` |
| 悬浮入口 | `ensureBtn` / `showBtn` / `busyBadge` / `startManual` |

## 兼容性约束

- 元数据 `@name` / `@namespace` 不能改，否则 Tampermonkey 视为另一个脚本，老用户收不到更新；
- 脚本依赖的页面结构：`.TopstoryItem`、`#js-initialData`、`/api/v4/...`；知乎改版后需要跟着调整；
- 内联 `<style>` 依赖文档允许 inline style（当前知乎页面允许；若将来加 CSP 需改回外链）；
- **页头是我们自己的 46px 单行布局**（不再是抓来的旧版定宽带浮动页头）：容器复用 `.zu-top` / `.zg-wrap`，
  内层是 flex 行（`.zh-top-row`）。改这块时保持 `.zu-top` 实际高度 46px，否则宽屏 z.css 的
  `body.zhi{padding-top:46px}` 预留高度会和实际高度对不上；
- 页头内层类名（`.zu-top-nav` / `.zu-top-search`）和旧版 z.css 撞车，所以都在 `extraCss` 里带 `.zu-top` 前缀拼特异性，
  并依赖「extraCss 在 z.css 之后」这个顺序压过它 —— 别把内联 `<style>` 的顺序调反；
- 定位模式仍然交给 z.css：`>1024px` 是 `position:fixed` + `body.zhi` padding，`≤1024px` 是静态；
  我们只覆盖高度/内边距/内部布局，不覆盖 position；
- 2026-12-16 已删除 `archive/` 下一次性调试脚本；新的一次性实验留在仓库外，别把调试脚本提交进来。
