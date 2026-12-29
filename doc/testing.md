# 测试与调试

## 自动化回归（jsdom）

```bash
pnpm install --frozen-lockfile
pnpm run lint         # ESLint 静态检查（不加 --fix，CI 同款）
pnpm test             # 六个 jsdom 回归
pnpm run verify       # lint + test + build 一起跑
# 等价于
node tests/repro-exit.mjs ./v3.js
node tests/repro-shell.mjs ./v3.js
node tests/repro-replies.mjs ./v3.js
node tests/repro-video.mjs ./v3.js
node tests/repro-sanitize.mjs ./v3.js
node tests/repro-anchor.mjs ./v3.js
```

| 脚本 | 覆盖点 |
| --- | --- |
| `tests/repro-exit.mjs` | 卡片链接带 `?zh_old=1` 时点卡片不会被当成「退出旧版」；主页/问题页的退出入口存在（导航部分在 jsdom 里标 SKIP） |
| `tests/repro-shell.mjs` | 骨架阶段没有页头；整页渲染时页头/页脚跟正文同时到位、且是 `body` 直接子元素；页头是蓝底白字（`#0e6eb8` + 白字）、有搜索框和导航、没有提问按钮；渲染完成后 body 结构不再变化（无位移）；正常访问一次 `/log` 都不发；z.css 常量 404 时退回外链 + `BASE_CSS` 并用 `/log` 学到正确地址；正文图片带 `lazy`；分享按钮的 `data-url`/`href` 带 question 且指向当前回答，其余按钮仍是短链 |
| `tests/repro-replies.mjs` | 楼中楼走 `comment_v5` 接口；`paging.next` 游标翻页；v5 作者/`reply_to_author`/`like_count` 结构；追加顺序与去重；空页提示失败并可重试；旧 `child_comments` 接口不再被请求；`<p>` 正文的前缀同行与 `<br>` 保留；根评论/楼中楼 IP 属地与缺省不占位 |
| `tests/repro-video.mjs` | `video-box` 识别为视频卡片；点击后 `POST /api/v4/video/play_info`（r 参数与 JSON body 正确）；优先选 H.264 FHD；`<video controls>` + poster；播放报错回退下一个候选；接口失败提示与关闭 |
| `tests/repro-sanitize.mjs` | 正文清洗：摘掉 `script`/`style`/`iframe`/`object`/`embed`/`base`/`form`/`link`/`meta`/`svg`；摘掉 `on*` 事件属性与 `srcdoc`；作废 `javascript:`/`vbscript:`/`data:text/html` 链接与 `src`；摘掉 `style` 里的 `expression()`；同时确认正常段落/链接/图片/`data:image`/内联样式/`data-*` 属性都原样保留、且没有任何脚本被执行 |
| `tests/repro-anchor.mjs` | `/answer/<id>` 定位校正：目标上方的图加载完会再校正一次；用户滚走（wheel/touchmove/滚动键/mousedown）后不拽回去；目标下方与目标自身内部的图不触发校正；普通按键不算滚走 |
| `tests/e2e-exit.mjs` | 真实浏览器（需 CDP）验证退出旧版/点卡片行为；用本地桩页面跑，不依赖登录 |
| `tests/bench-startup.mjs` | 离线启动耗时 A/B（见下节），桩服务由它自己拉起 |

说明：

- `repro-exit.mjs` 里「退出是否真的导航」依赖改写 `location`，当前 jsdom 不支持，相关断言会标 `SKIP`（不是失败）；真机上另有手动验收项。
- `repro-sanitize.mjs` 的断言要认**属性名**而不是任意文本：测试元素的 `id` 里就带着 `onerror`/`srcdoc` 这些字样，用 `/onerror/i.test(html)` 会误判成没摘掉。
- jsdom 不会触发 `<link rel=stylesheet>` 的 load 事件，所以「CSS 内联成功/退回外链」这两个分支要靠 `fetch` 桩来区分（见脚本里的 `mode`）。
- 测试脚本从仓库根目录运行，默认读 `./v3.js`，可传别的路径。

### jsdom 覆盖不到什么（回归全绿 ≠ 功能已验证）

jsdom 只跑 DOM 与脚本逻辑。下面这些**必须**在真机（登录态 Edge + CDP，或手动）确认：

- **图片加载**：`load`/`error` 事件、懒加载图、缺 `data-rawwidth`/`data-rawheight` 时的布局变化。
  jsdom 不下载图片，所以「定位到某条回答后会不会被上方图片顶偏」这类回归测不出来。
- **滚动与布局**：jsdom 里 `getBoundingClientRect()` 恒为 0、`scrollTo` 不产生真实滚动，
  任何「滚到哪、停在哪、会不会把用户拽回去」的判定都验不了。
- **媒体查询**：`prefers-reduced-motion` 这类命中判定。
- **SPA 路由与定时器**：`history`/`popstate` 之后的行为、`setInterval` 的清理时机、整页导航后的状态。
- **网络时序**：真实 TTFB、接口限流、登录态差异（未登录更容易被限流）。
- **视觉**：页头/正文的实际观感与 CLS。

改到上面这些时，交付说明里要写清「哪些项没验、为什么」，不要把回归全绿说成功能已验证。

## 离线启动耗时 A/B（不联网、不需要登录）

改首屏逻辑时用它：本地桩服务把「TTFB / 回答接口 / `/log` / CSS」四段延迟固定住，只比较脚本自身开销，
同一浏览器会话里交替跑改前改后两份脚本，抵消机器漂移。

```bash
# 1) 拉起带调试端口的 headless 浏览器（不要动日常 profile）
msedge --headless=new --remote-debugging-port=9444 \
       --user-data-dir="%TEMP%\zhbench" --no-first-run --disable-extensions about:blank

# 2) 交替跑两份脚本，各 8 轮
node tests/bench-startup.mjs --scripts=v3.base.js,v3.js --runs=8 --instrument --log-fail
```

- `--instrument`：自动给两份脚本插阶段打点（`answersDone` / `pageBuilt` / `pageWritten` / `bootDone`），
  两边的插桩开销一致才公平；
- `--body-kb=12`：把单条回答正文放到 12KB，模拟重内容页；`--answers=` / `--css-kb=` 同理；
- `--log-fail`：让 `/log` 500。3.1.0 起正常流程已经不发 `/log`，这个开关现在只影响「CSS 自愈」那条路径；
  想看 `/log` 对页头的影响，就不加它，桩里的 `/log` 会按 `--log-delay`（默认 650ms）返回；
- 输出里 `requests` / `reqKb` 是子资源请求数和体积，`shellAt` 是页头出现时刻，`paired` 是逐轮配对差（负值 = 第二份更快）；
- 桩服务由探针自己拉起，不用手动开。

注意：单次墙钟抖动可达 ±50ms，**只看 8~10 轮的配对中位数**，不要看单轮。

## 真机调试（CDP）

需要 Node ≥ 22（`tests/cdp.mjs` 零依赖，只用内置 WebSocket/fetch）。
`tests/cdp.mjs` 默认连 `9222` 端口，可用环境变量 `ZH_CDP_PORT` 覆盖（`tests/e2e-exit.mjs` 默认 9444，同样可覆盖）。

1. 用独立 profile 拉起带调试端口的 Edge（不要动日常 profile 的窗口）：

   ```powershell
   msedge --remote-debugging-port=9222 --user-data-dir="$env:TEMP\edge-cdp-profile" --no-first-run https://www.zhihu.com/
   ```

   需要登录态时，可在该 profile 里手动登录；Edge ≤ 135 也可直接用日常 profile 开调试端口（更高版本
   需复制 `Local State`、`Default/Network/Cookies`、`Default/Preferences` 到临时目录后再启动）。
   - 确认 `/json/version` 返回 200；
   - 确认 `/json/list` 里的知乎页面是登录态。
2. 跑测量：

   ```bash
   node tests/perf-probe.mjs ./v3.js --nocache --settle=2000 label
   ```

   `perf-probe` 自己会 `Page.addScriptToEvaluateOnNewDocument` 注入脚本，并在结束时断开——**注入只对当前会话有效**，会话一断就没了。
3. 要连续做交互测试时，单独起一个常驻注入进程（`Page.addScriptToEvaluateOnNewDocument` + `setInterval` 保活），再用短命脚本导航、`Runtime.evaluate` 断言。

常见坑：

- 多个注入会话同时存在会互相顶掉（脚本有 `__zhOldReaderBooted` 守卫，先跑的赢）；测 A/B 前先关掉常驻注入。
- `Network.setCacheDisabled` 是浏览器级的，会跨会话残留；每次测量显式设置。
- `document.write` 会清掉文档上的所有监听器，所以脚本自己会重绑；测试里别在旧 document 上取引用。
- 页面被重写后 `Runtime.evaluate` 可能报上下文失效，重连一次即可。

## 手动验收清单

发版前在真浏览器（Tampermonkey 安装 dist 产物）过一遍：

**问题页**

- [ ] 打开 `/question/<qid>` 直接进旧版，不闪原页面
- [ ] 骨架只有「正在加载」，页头跟正文一起出现（不是先出一条空条再补），正文不跳动（滚动位置、首条回答位置稳定）
- [ ] 页头：**顶蓝底白字**，知乎 logo / 首页·话题·发现 / 白底搜索框 / 退出旧版；窄屏（<900px）隐藏搜索、≤430px 隐藏导航，页头仍是 46px
- [ ] 页头「退出旧版」可用
- [ ] 排序：按质量 / 按时间，切换后位置不跑
- [ ] 阅读导航：上一条/下一条、`1 / N`；停靠后回答顶部留白约 40px，头像完整可见
- [ ] 评论：展开、加载更多、楼中楼「展开 N 条回复」
- [ ] 楼中楼：首屏全部展开、超过 20 条时「展开更多回复」继续加载、加载完入口消失、空响应会提示失败并能重试
- [ ] 评论/回复：显示 IP 属地（根评论、楼中楼都应有；没有字段时不显示空占位）；带 `<p>` 的回复「回复 @某人：」与首段同行，`<br>` 换行保留
- [ ] 图片：点击放大、滚轮缩放、Esc 关闭；长回答滚动后图片才加载
- [ ] 视频卡片：弹层内原生 `<video>` 播放（不是黑屏 iframe）、清晰度优先 H.264 FHD、关闭后声音停止
- [ ] 加载更多回答：追加到末尾并滚动到第一条新回答
- [ ] `/answer/<aid>` 永久链接能定位到该回答
- [ ] 分享 = 复制链接；感谢/收藏跳原站
- [ ] `?zh_raw=1` 不接管，且悬浮按钮能切回旧版
- [ ] 侧栏「退出旧版」回到原页面
- [ ] 无回答的问题、接口 403/超时：错误页有「重试」「打开原版」两个出口
- [ ] 窄屏（<900px）：侧栏隐藏、正文占满、无横向滚动

**主页**

- [ ] 右下角「旧版主页」按钮出现，点击后信息流渲染
- [ ] 热榜稍后出现，失败时侧栏只剩「说明」
- [ ] 卡片标题跳旧版问题页（带 `?zh_old=1`）
- [ ] 加载更多；失败时给「去原版继续看」
- [ ] 退出旧版恢复原首页

**环境**

- [ ] 未登录/登录失效：接口 403 时有可读提示，不白屏
- [ ] Firefox + Tampermonkey（`loading=lazy`、`animation-timeline` 降级正常）
- [ ] 脚本只在问题页/首页生效，不误伤其他页面

## 历史调试脚本

2026-12-16 整理时已删除 `archive/` 下约 95 个一次性探针脚本。需要复现实验时按上面的 CDP 流程现写，不要再把一次性脚本留在仓库里。
