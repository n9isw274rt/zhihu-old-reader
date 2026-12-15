# 架构

## 一句话

Tampermonkey 脚本，`@run-at document-start` 在知乎问题页最早时机把文档换成自己的骨架，再用接口数据重建一个 2014 年风格的直排阅读页；首页默认不动，只提供一个手动入口。

> 本文件描述 `main` 分支（原版页头版，3.0.x）。`builtin-nav` 分支（3.1.x）已改用内置页头并带有额外首屏优化，
> 两分支源码已经分叉，差异与同步注意事项见 [README.md](README.md) 顶部。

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
  ├─ loadBootCss()        fetch 主站 z.css 文本（约 60KB gzip / 293KB 文本）
  └─ writeBootSkeleton()  document.open/write：骨架 + 46px 占位思路的来源
        │
        ├─ fetchAnswerPage(0, 20)   首屏关键路径（正文/赞同/作者）
        ├─ fetchText('/question/<qid>/log')  外壳（页头/页脚/标题/CSS 文件名），不挡首屏
        └─ bootCssTextP
              │
        数据齐 → 拼整页字符串（CSS 内联、回答按当前排序）
              │
        document.open/write  →  fixImages → buildNav → observeAnswers → bindEvents
              │
        /log 晚到 → applyShell()  填等高占位；CSS 常量加载失败时才改用 /log 的地址
              │
        fillCommentCounts()  评论数后补，不挡首屏
```

### 为什么要 document.write 两次

- 第一次（骨架）：在 `document-start` 立刻 `document.open()/write()/close()`，原文档的解析器被中止，知乎的 bundle 不会执行。实测在这里调 `window.stop()` 会把本次导航一起掐掉，文档变空白，所以只用 `document.write`。
- 第二次（正页）：拿到回答后整页重写。代价是文档上原有的监听器、扩展样式都会失效，因此 `bindEvents()` 重新绑定，并把扩展注入的字体 `<style>`（如 `Force_Custom_Fonts`）抄回新文档。

### 外壳后补

`/log` 是 2014 年的服务端页面，慢且只是装饰。首屏不再等它：

- 页头位置先放 `<div id="zh-shell-top" class="zh-shell-top">`，高度 46px，与真实 `.zu-top` 实测一致；
- `/log` 回来后用 `replaceSlot()` 原位替换成 `.zu-top` / `#zh-footer`，保持它们直接挂在 `body` 下（不套 wrapper，避免破坏旧 CSS 选择器）；
- `/log` 失败就把占位移除，正文不动。

### CSS 内联

主站 CSS 在 `document.write` 出来的文档里**不会可靠地挡首屏**，晚到会让整页重排（CLS 0.3~1.0），而且骨架/正页各挂一个 `<link>` 会把同一份 CSS 下载两遍。现在的做法：

1. 骨架阶段 `fetch(CSS_URL)` 取文本；
2. 正页里内联成 `<style data-zh-main-css>`；
3. 取不到（404/超时/内容不像 CSS）→ 退回外链 `<link data-zh-css>` + `ensureBaseCss()` 兜底；
4. 外链真的加载失败（`data-zh-css-failed`）时，才在 `applyShell()` 里换成 `/log` 给的真实文件名。

`CSS_URL` 是硬编码的带 hash 文件名，站方改版后可能过期；兜底路径保证过期时页面仍可读（结构样式 + 晚到的真实 CSS）。

## 数据接口

| 用途 | 接口 |
| --- | --- |
| 回答列表 | `/api/v4/questions/<qid>/answers?limit=20&offset=N&include=...` |
| 评论数 | 同上，`include=data[*].comment_count`（单独一条） |
| 根评论 | `/api/v4/answers/<aid>/root_comments?order_by=time&limit=20&offset=` |
| 楼中楼 | `/api/v4/comment_v5/comment/<cid>/child_comment?order_by=ts&limit=20&offset=<游标>`（下一页跟随 `paging.next`） |
| 旧版外壳 | `/question/<qid>/log`（服务端渲染的 2014 页面） |
| 首页信息流 | `/api/v3/feed/topstory/recommend?...&page_number=N` |
| 热榜 | `/api/v3/feed/topstory/hot-lists/total?limit=15` |

三个已踩过的坑：

- `/answers` 的 `include` 里同时要 `voteup_count` 和 `comment_count`，后者会被吞掉，所以评论数另发一条只带 `comment_count` 的请求，按 id 并回内存和 DOM。
- `root_comments` 的 `paging.totals` / `is_end` 不可信（实测 31 条根评论返回 `totals=1, is_end=true`），「还有更多」只能按「这一页是否满 20 条」判断。
- 旧楼中楼接口 `/api/v4/comments/<cid>/child_comments` 会在 `data: []` 的同时返回真实的 `paging.totals`
  和 `is_end: true`；知乎网页已改用 `comment_v5`，分页用 `paging.next` 里的游标串（不是数字 offset）。
  这正是 v3.0.4 修复的「展开 N 条回复加载不出来」；详情见 [known-issues.md](known-issues.md)。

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
- 视频卡片：识别 `video/<id>` 链接，点击用弹层 iframe 播放，关闭时移除 iframe 停止播放；
- 灯箱：滚轮缩放、Esc/点击关闭、锁滚动。

## 主页

- 手动点击「旧版主页」或带 `?zh_old=1` 自动进入；
- 信息流优先走 `recommend` 接口（并发两页），拿不到再退回 `#js-initialData`，再退回已渲染的 `.TopstoryItem`；
- 热榜异步后补，不再挡首屏；
- 卡片链接统一加 `?zh_old=1`；「退出旧版」去掉标记刷新（主页路径无 query 时用 `reload()` 兜底）。

## 代码地图（v3.js）

| 区段 | 关键函数 |
| --- | --- |
| 通用工具 | `fetchJSON` / `fetchText` / `safeContent` / `lazyContentImgs` / `fetchAnswerPage` / `fillCommentCounts` / `parseOldShell` |
| 骨架 | `loadBootCss` / `writeBootSkeleton` / `renderBootError` |
| 问题页主流程 | `zhOldReader`（内部：`fixImages` / `buildNav` / `observeAnswers` / `loadMore` / `sortAnswers` / `makeAnswerHtml` / `commentRow` / `loadComments` / `expandReplies` / `applyShell`） |
| 入口 | `routeKind` / `exitOld` / `startReader` / `installLinkGuard` / `boot` |
| 主页 | `zhOldHome` / `fromInitial` / `fromDom` / `fetchFeedPage` / `fetchHotList` / `loadHomeMore` |
| 悬浮入口 | `ensureBtn` / `showBtn` / `busyBadge` / `startManual` |

## 兼容性约束

- 元数据 `@name` / `@namespace` 不能改，否则 Tampermonkey 视为另一个脚本，老用户收不到更新；
- 脚本依赖的页面结构：`.TopstoryItem`、`#js-initialData`、`/api/v4/...`；知乎改版后需要跟着调整；
- 内联 `<style>` 依赖文档允许 inline style（当前知乎页面允许；若将来加 CSP 需改回外链）；
- 旧版页头是定宽设计：`.zu-top` 高度固定 46px，但窄屏下搜索/导航的浮动会溢出。`.zu-main` 带 `clear:both`，会把溢出部分算成额外高度，导致页头补入时正文整体下跳。因此 `@media (max-width:900px)` 隐藏站内搜索，`≤430px` 再隐藏站内导航；改这块时务必保持页头实际高度仍是 46px（与占位一致）；
- 页头有两种定位模式：`>1024px` 时 z.css 把 `.zu-top` 设为 `position:fixed`，并用 `body.zhi{padding-top:46px}` 预留高度；`≤1024px` 时是 `static`、body 无 padding。`zh-shell-top` 占位必须跟着切换——宽屏用 `position:fixed` 覆盖那块预留区域（不参与文档流），窄屏才用 46px 静态占位。否则宽屏下会多占 46px，页头补入时正文上跳；
- 2026-12-16 已删除 `archive/` 下一次性调试脚本；新的一次性实验留在仓库外，别把调试脚本提交进来。
