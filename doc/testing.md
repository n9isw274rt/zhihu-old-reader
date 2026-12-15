# 测试与调试

## 自动化回归（jsdom）

```bash
pnpm install
pnpm test
# 等价于
node tests/repro-exit.mjs ./v3.js
node tests/repro-shell.mjs ./v3.js
node tests/repro-replies.mjs ./v3.js
```

| 脚本 | 覆盖点 |
| --- | --- |
| `tests/repro-exit.mjs` | 卡片链接带 `?zh_old=1` 时点卡片不会被当成「退出旧版」；主页/问题页的退出入口存在（导航部分在 jsdom 里标 SKIP） |
| `tests/repro-shell.mjs` | `/log` 慢 2.8s 时回答先出现、有 46px 占位；外壳回来后补入且正文位置不变；`/log` 失败撤占位；兜底 CSS 404 时换成 `/log` 的地址；正文图片带 `lazy` |
| `tests/repro-replies.mjs` | 楼中楼走 `comment_v5` 接口；`paging.next` 游标翻页；v5 作者/`reply_to_author`/`like_count` 结构；追加顺序与去重；空页提示失败并可重试；旧 `child_comments` 接口不再被请求 |
| `tests/e2e-exit.mjs` | 真实浏览器（需 CDP）验证退出旧版/点卡片行为；用本地桩页面跑，不依赖登录 |

说明：

- `repro-exit.mjs` 里「退出是否真的导航」依赖改写 `location`，当前 jsdom 不支持，相关断言会标 `SKIP`（不是失败）；真机上另有手动验收项。
- jsdom 不会真正加载样式表，所以 `repro-shell.mjs` 的首屏会等满 1s 的 CSS 上限，测试里的 `/log` 延迟因此设为 2.8s。
- 测试脚本从仓库根目录运行，默认读 `./v3.js`，可传别的路径。

## 真机调试（CDP）

需要 Node ≥ 22（`tests/cdp.mjs` 零依赖，只用内置 WebSocket/fetch）。

> CDP 端口默认 `9222`，可用环境变量 `ZH_CDP_PORT` 覆盖（例如本机 `9222` 被 DSH Desktop 占用时用 `9223`）。
> `tests/e2e-exit.mjs` 用独立端口 `9444`，同样可被该变量覆盖。

1. 用独立 profile 拉起带调试端口的 Edge（不要动日常 profile 的窗口；细节见本机 `edge-cdp-debug` 技能）：
   - 确认 `/json/version` 返回 200；
   - 确认 `/json/list` 里的知乎页面是登录态。
2. 跑测量：

   ```bash
   $env:ZH_CDP_PORT=9223; node tests/perf-probe.mjs ./v3.js --nocache --settle=2000 label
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
- [ ] 页头/页脚正常补入，正文不跳动（滚动位置、首条回答位置稳定）
- [ ] 排序：按质量 / 按时间，切换后位置不跑
- [ ] 阅读导航：上一条/下一条、`1 / N`；停靠后回答顶部留白约 40px，头像完整可见
- [ ] 评论：展开、加载更多、楼中楼「展开 N 条回复」
- [ ] 楼中楼：首屏全部展开、超过 20 条时「展开更多回复」继续加载、加载完入口消失、空响应会提示失败并能重试
- [ ] 图片：点击放大、滚轮缩放、Esc 关闭；长回答滚动后图片才加载
- [ ] 视频卡片：弹层播放、关闭后声音停止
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

2026-12-16 整理时已删除 `archive/` 下约 95 个一次性探针脚本（多为硬编码旧路径和旧版本号的临时代码）。需要复现实验时按上面的 CDP 流程现写，不要再把一次性脚本留在仓库里。
