# 首屏加载优化记录

## 结论

同样的问题页（20 条回答、25 张图），同一台机器、同一个登录态 Edge：

| 指标 | 3.0.1（改前） | 3.0.2（改后） |
| --- | --- | --- |
| LCP（冷缓存，3 次均值） | ~1647ms | ~1039ms |
| LCP（暖缓存） | ~1496ms | ~1190ms |
| 首屏回答出现（冷） | ~1663ms | ~1047ms |
| CLS | ~1.0 | ~0.0001 |

冷缓存约快 600ms（37%），暖缓存约快 300ms，整页重排基本消失。导航本身的 TTFB 有 600~1000ms（知乎服务端），这部分脚本改不了。

## 怎么测的

`tests/perf-probe.mjs` 通过 CDP 注入脚本、导航到固定问题页，每 25ms 采样 DOM，并用 `PerformanceObserver` 收集 LCP / layout-shift，同时记录资源时间线。

```bash
node tests/perf-probe.mjs ./v3.js --nocache --settle=2000 opt-cold
```

- `--nocache`：`Network.setCacheDisabled(true)`，模拟首次访问；
- 不加：暖缓存；
- 输出里的 `seen` 是各阶段首次出现的 `performance.now()`（boot/ans1/ans20/shell/css），`perf.clsList` 会标出每次位移的来源节点。

对比时要**交替跑多轮**：单次 TTFB、`/log` 抖动都很大；并且确认没有别的注入会话（`Page.addScriptToEvaluateOnNewDocument` 是会话级的，重复注入会互相顶掉）。

## 瓶颈与处理

### 1. 首屏等 `/log` 外壳（最大头，~400ms）

`/log` 返回 2014 年的服务端页面，只用来取页头、页脚、标题和 CSS 文件名，实测 630~750ms；回答接口只要 250~310ms。旧代码 `Promise.race([logP, 1500ms])` 一定要等它，等于白等一个 RTT 起。

现在回答一到就画，外壳晚到再补：

- 页头位置先放 46px 等高占位（实测 `.zu-top` 高度就是 46px，第一条回答仍在 151px，不产生位移）；
- `/log` 回来后原位替换；失败则移除占位；
- 兜底常量 CSS 加载失败时，才用 `/log` 里的真实文件名换 `<link>`。

代价：多了一个占位元素和一段后补逻辑；如果知乎把页头高度改掉，会有 1px 级的小位移。

### 2. CSS 晚到导致整页重排（CLS 0.3~1.0）

`document.write` 出来的新文档里，`<link rel=stylesheet>` **不会**可靠地挡住首屏：先按内联样式画一版，CSS 到了再整页重排。而且骨架和正页各挂一个 `<link>`，同一份 60KB CSS 会下两遍（实测 `fromDiskCache=false` 两次）。

现在骨架阶段 `fetch(CSS_URL)` 取文本，正页直接内联 `<style>`：

- 一次请求、首屏一次成型，CLS 降到 ~0；
- 文本 >1000 字符且含 `{` 才内联，否则退回外链；
- 内联避免了 `url(...)` 相对路径问题——这份 CSS 的 126 个 `url()` 全是根相对或 `//` 绝对路径，`www.zhihu.com` 与 `static.zhihu.com` 都能正常返回（已验证）。

代价：页面字符串多 293KB（内存），解析样式多十几毫秒；`CSS_URL` 过期时走外链兜底。

### 3. 图片没有真正懒加载

`fixImages()` 原来先赋 `src` 再挂 `loading=lazy`，浏览器在赋 `src` 时就开始下载，属性等于没加。25 张图（长回答上百张）会一起抢首屏带宽。

现在两处一起改：

- `lazyContentImgs()` 在正文/评论 HTML **解析前**就给 `<img>` 插 `loading="lazy" decoding="async"`；
- `fixImages()` 里先设属性、后设 `src`；
- 头像同样懒加载。

实测首屏只加载视口附近的 2~7 张，滚动到底后底部图片才加载。

### 4. 首屏渲染后又排序（一次多余重排）

旧代码先用接口顺序生成 HTML，`document.write` 后再 `sortAnswers()` 把 20 个节点搬一遍。现在直接 `sortedAnswers().map(makeAnswerHtml)`，渲染前就排好，去掉这次 DOM 移动。

### 5. 图片 CDN 提前建连

骨架里给 `pic1/pic2/picx/pica.zhimg.com` 加 `preconnect`，回答数据回来时图片可以直接开下，不用再等 DNS/TLS。

### 6. 主页热榜不再挡首屏

`zhOldHome` 原来 `await fetchHotList(15)` 之后才 `document.write`。热榜只是侧栏装饰，现在先画信息流，热榜回来后补进 `#zh-hot-slot`，省一个 RTT。

## 复测注意

- 对比必须用同一份账号/网络环境；`/log` 和回答接口的抖动比优化本身还大。
- 暖缓存测试前清掉 `static.zhihu.com` 的 CSS 缓存，否则冷/暖会混在一起。
- 如果改了 `CSS_URL`、占位高度或排序逻辑，重跑 `pnpm test` 和一轮冷/暖测量。
- 已知不可优化：导航 TTFB（600~1000ms）、回答接口（250~310ms）、20 条回答的 HTML 解析（一次性）。
