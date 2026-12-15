# 已知问题与取舍

这里记录“知道、但暂时不修”的问题，以及一些设计上的硬约束。改动前先看一遍，避免踩回同一个坑。

## 待修（暂不修）

### 根评论仍走旧接口，分页靠“这一页满没满”猜

- **现状**：根评论仍用 `/api/v4/answers/<aid>/root_comments`，它的 `paging.totals` / `is_end` 都不可信
  （实测 31 条根评论返回 `totals=1, is_end=true`），所以只能按“这一页是不是满 20 条”判断还有没有更多。
- **建议**：迁到 `/api/v4/comment_v5/answers/<aid>/root_comment`，`counts.total_counts` 准确，
  `paging.next` 是游标地址（和楼中楼同一套机制）。
- **为什么不现在修**：本轮只修楼中楼；根评论当前仍可用，迁移会改动评论区主流程，留作单独改动并补回归。

### 根评论“加载更多”没有空页保护

- `loadComments()` 在 `offsetIn > 0` 且返回全是重复（或空数组）时，只要 `list.length >= LIMIT` 就会继续挂
  “加载更多评论”，用户点了没反应。楼中楼已加空页保护，根评论建议同样处理。

## 已修复（2026-12-16，v3.0.4）

### 楼中楼「展开 N 条回复」加载不出内容

- **现象**：点击后变成「加载中…」再变成「展开更多回复（还有 N 条）」，一条回复也不出现，反复点也一样。
- **原因**：旧接口 `/api/v4/comments/<cid>/child_comments?order_by=time&limit=20&offset=0` 在
  `child_comment_count > 0` 时仍返回 `data: []`，而 `paging.totals` 仍是真实数量、`is_end` 还是 `true`；
  旧代码把“空数组 + totals 有值”当成了“还有更多”，于是永远原地打转。
- **修法**：改用知乎网页当前使用的 `/api/v4/comment_v5/comment/<cid>/child_comment?order_by=ts&limit=20&offset=`
  （`comment_v5`），翻页直接跟随响应里的 `paging.next` 游标地址（不是数字 offset）；`commentRow()` 兼容
  v5 的 `author` 顶层结构和 `like_count`；空页不再当成“还有更多”，而是提示失败并保留重试入口。
- **回归**：`tests/repro-replies.mjs` 覆盖了 v5 请求、游标翻页、作者/`reply_to_author`、去重、空页重试。

### `/log` 请求没有超时，顶栏占位可能一直空着

- **原因**：`fetchText()` 原来没有 `AbortController`（只有 `fetchJSON()` 有 `CFG.TIMEOUT`）。
- **修法**：`fetchText()` 增加超时（`CFG.TEXT_TIMEOUT = 8000ms`）；超时走和失败相同的分支，
  由 `applyShell()` 撤掉占位。已知问题关闭。

## 设计硬约束

- **楼中楼必须走 `comment_v5` + `paging.next` 游标**：旧 `child_comments` 接口的 `data: []` 不代表没有回复；
  `paging.totals` / `is_end` 也不能单独当依据。改评论接口前先看 `tests/repro-replies.mjs`。
- **`CSS_URL` 是硬编码的带 hash 文件名**：主站换文件名后会先走“取不到 → 外链兜底 → `/log` 回来再更正”的路径，页面可读但样式会晚到一下。发版前建议用登录态打开一次 `/log` 核对。
- **内联 CSS 依赖 `url()` 是根相对/协议相对**：当前 126 个 `url()` 都满足（`/static/...` 或 `//...`），内联到页面后仍能正确解析；如果知乎改成 CSS 文件相对路径，内联会 404，需退回外链方案。
- **页头占位高度硬编码 46px**：与旧版 `.zu-top` 实测一致；如果站方改页头高度，补入时会有 1px 级以上的位移。
- **`@version` 只能升不能降**：Tampermonkey 不降级，回滚只能发更高版本。
- **`main` 与 `builtin-nav` 已经分叉**：不是“只有页头不同”，修 bug 时要么两分支同步改，要么尽快把差异收敛成构建开关。

## 可选优化（做不做都行）

- 外壳（页头/页脚）用 `sessionStorage` 缓存 10 分钟，二次访问时顶栏立刻出现，`/log` 回来再比对替换。
- `navGo()` 尊重 `prefers-reduced-motion`，命中时用 `behavior:'auto'` 代替平滑滚动。
- 把 `builtin-nav` 的首屏优化与页头差异收敛成构建开关，两条发布线从同一份 `v3.js` 产出，避免修复漏同步。
