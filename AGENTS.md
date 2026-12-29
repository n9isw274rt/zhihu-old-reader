# AGENTS.md

给 AI 编码代理的入口说明。**细节以 [CONTRIBUTING.md](CONTRIBUTING.md) 为准**，本文只列「先读哪个文件」和「容易踩、且踩了不可逆」的约束。

## 这是什么

知乎旧版阅读器（Tampermonkey 油猴脚本），把问题页换回 2014 旧版直排阅读界面。

- **唯一源文件是 `v3.js`**（单文件，约 2500 行）。`dist/zhihu-old-reader.user.js` 是构建产物，
  已被 gitignore，只由 CI 推到 `dist-nav` 分支——**不要手改、不要提交**。
- 主力分支是 `builtin-nav`（3.1.x → `dist-nav`）；`main`（3.0.x）自 2026-12-16 起冻结为遗留分支，不要往上加功能。
- 纯 JS + ESLint + jsdom，pnpm 管理，无运行时依赖。

## 动手前先读

| 要做的事 | 先读 |
| --- | --- |
| 改行为 / 碰网络内容 / 碰样式 | [doc/known-issues.md](doc/known-issues.md) 的「设计硬约束」 |
| 改首屏加载、渲染时机 | [doc/loading.md](doc/loading.md) |
| 找某块逻辑在哪、动结构 | [doc/architecture.md](doc/architecture.md) 的代码地图 |
| 加/改测试、真机验证 | [doc/testing.md](doc/testing.md) |
| 发版 | [doc/release.md](doc/release.md) |
| 想知道历史上踩过什么 | [doc/audit.md](doc/audit.md)（2026-12-16 的快照，结论可能已过时，别当最新状态） |

## 命令

```bash
pnpm install --frozen-lockfile
pnpm run verify          # lint + 5 个 jsdom 回归 + build，提交前必跑
pnpm run release:check   # 发版自检：版本号没发过 / CHANGELOG 有对应段 / 没有漏提交的脚本
```

`pnpm run e2e` / `perf` / `bench` 需要**已登录知乎的 Edge + CDP**（默认端口 9222，`ZH_CDP_PORT` 可覆盖）。
没有登录态就跑不了——涉及这类验证的改动，代理只能交由人在真机上确认。

## 不可逆 / 容易踩

- **版本号是发布决策，不要自己拍。** 把这一版的 CHANGELOG 段落摆出来，按
  [doc/release.md](doc/release.md)「该动第几位」给建议和理由（`node scripts/release-check.mjs --suggest`），
  由维护者确认后再改 `@version`。判据是**用户能不能看出来**，不是改动量大小。
- **`@version` 只能升**，发版前必须确认目标 tag 没被发过。本地 tag 与远端引用可能陈旧，先 `git fetch --tags origin` 再判断；
  重发同版本号时 `build.mjs` 的校验会通过，但产物 `@version` 没变，**老用户收不到更新**。用 `pnpm run release:check` 兜底。
- **`@name` / `@namespace` / `@updateURL` / `@downloadURL` 不能改**：改了就是另一个脚本，老用户收不到更新。
- **新增 `tests/*.mjs` 必须 `git add`**：`git commit -am` / `git add -u` 不会带上 untracked 文件，
  而 `package.json` 的 `test` 已经引用它 → CI 的 `pnpm test` 直接失败。提交前 `git status --short` 确认没有 `??`。
- **渲染网络内容必须走 `safeContent()`**；`SAFE_CSS_URL` 正则不许放宽——它决定 `tryFetchCss()`
  会把哪个地址 fetch 回来内联进 `<style>`，放宽等于开一个 CSS 注入口。
- **jsdom 覆盖不到图片加载、媒体查询、SPA 路由**。改定位/滚动/定时器/无障碍这类东西，回归测试给不了保证。
- **不要在同一个 PR 里顺手格式化**；ESLint 只查规则，不强制风格。
- 注释、文档、提交说明用简体中文；提交用 Conventional Commits（`fix:` / `feat:` / `docs:` / `ci:`）。
- 不提交 Cookie、token、profile、调试产物；一次性脚本留在仓库外。
- `doc/audit.md` 是历史快照，不要改写其中结论，只在对应条目上补「后续（x.y.z）」。

## 验证不了就直说

`doc/testing.md` 的真机清单需要登录态浏览器。做不到时，**在交付说明里写清哪些项没验、为什么**，
不要把「jsdom 回归全绿」说成「功能已验证」。
