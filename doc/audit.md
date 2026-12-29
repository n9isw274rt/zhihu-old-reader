# 开发流程与规范审计记录

> 本文自 `main` 分支同步；`builtin-nav` 的楼中楼修复、回归测试与 CI/构建门禁同样已同步。
> 两分支的差异说明见 [README.md](README.md) 顶部；下文涉及的 `main` 版本号/基线仅描述审计时的对象。

- 日期：2026-12-16
- 范围：`zhihu-old-reader` 的 `main` 分支（基线 `c9bb20e`，v3.0.3）及本地未入库的 `archive/`、`dist/`
- 方法：读源码/测试/文档/CI，对比 `builtin-nav` 分支，并用登录态 Edge + CDP 在真实知乎问题页复现问题、验证修复
- 结论：主流程与代码可用，**最大的流程风险是发布链路没有测试门禁**；**最大的功能问题是楼中楼旧接口已失效**。
  本轮修掉 2 个高优先级流程问题、1 个高优先级功能问题，并做了目录/文档清理；剩余建议见第四节。

> 审计后的治理决定（2026-12-16）：`builtin-nav` 设为仓库默认分支与唯一主力方向，`main` 冻结为旧版页头遗留分支；
> 默认分支启用分支保护（必须走 PR、必需 `test` 检查、线性历史）。具体流程见 [CONTRIBUTING.md](../CONTRIBUTING.md)。

## 一、开发流程问题

| # | 级别 | 问题 | 证据 | 处理 |
| --- | --- | --- | --- | --- |
| F1 | 高 | 发布链路不跑测试，也没有 push/PR 的 CI 门禁 | `release.yml` 原来只有 build 一步；测试只能在本地记得跑 | **已修**：新增 `.github/workflows/test.yml`（push/PR 跑 lint + `pnpm test` + build）；`release.yml` 发布前也先 lint/test |
| F2 | 高 | `workflow_dispatch` 的 `inputs.version` 直接拼进 shell | `node scripts/build.mjs --version "${{ inputs.version }}"` 是表达式注入点 | **已修**：改走 `env: INPUT_VERSION`，由 shell 变量引用 |
| F3 | 中 | 构建只做字符串/元数据校验，不检查 JS 语法 | `build.mjs` 只看第一行、`@version` 等，语法错误也会生成产物 | **已修**：构建前 `node --check v3.js`，失败即中止 |
| F4 | 中 | CI 用 Node 20，但 jsdom 31 要求 `^20.19` / `^22.12`，CDP 测试文档要求 Node ≥ 22 | `release.yml` 的 `node-version: 20`；`doc/testing.md` | **已修**：CI 改 Node 22；`package.json` 增加 `engines.node >=22.12` |
| F5 | 中 | 包管理器混用：有 `pnpm-lock.yaml`，文档和命令却用 `npm test` / `pnpm install`，CI 也没装 pnpm | `package.json`、`doc/release.md`、`doc/testing.md` | **已修**：`packageManager: pnpm@11.28.5`，文档与 CI 统一 pnpm，CI 用 `--frozen-lockfile` |
| F6 | 中 | 两条发布线已分叉，文档却说「同一份源码，只有页头来源不同」 | `git diff --stat main builtin-nav`：`v3.js` 约 330 行差异（审计时 335 行）；`builtin-nav` 多出首屏优化、去掉 `/log` 外壳 | **已修文档 + 已同步楼中楼修复到 `builtin-nav`**；彻底收敛成构建开关是后续建议 |
| F7 | 中 | 修复没有对应回归测试；原来只有 2 个 jsdom 回归，评论/楼中楼无覆盖 | `package.json` 的 `test` 原为 2 个脚本 | **已修**：新增 `tests/repro-replies.mjs` 并加入 `test` |
| F8 | 中 | 真机测试靠手工准备 Edge，CDP 端口写死（默认 9222、e2e 用 9444），本机 9222 被 DSH Desktop 占用时跑不了 | `tests/cdp.mjs`、`tests/perf-probe.mjs`、`tests/e2e-exit.mjs` | **部分修**：支持 `ZH_CDP_PORT` 覆盖并写进文档；真机环境准备仍是手工步骤 |
| F9 | 低 | GitHub Actions 用浮动大版本 tag，未钉 commit SHA | `actions/checkout@v4` 等 | **已修（审计后）**：workflows 全部固定到 commit SHA，Dependabot 每周提更新 |
| F10 | 低 | 没有 LICENSE | GitHub license API 返回 404 | **已修**：补 MIT `LICENSE` |
| F11 | 低 | 没有 PR 模板 / 分支保护说明；历史提交直接进 `main` | 本地仓库无 `.github/PULL_REQUEST_TEMPLATE.md`；分支保护无法从本地确认 | **已修（审计后）**：PR/Issue 模板 + `CONTRIBUTING.md`；默认分支 `builtin-nav` 开启分支保护（必须走 PR、必需 `test`、线性历史） |
| F12 | 低 | 版本重复发布只告警不失败 | `build.mjs` 的 `version === headerVersion` 分支 | **已修**：CI 强制 `@version` 与 tag/`--version` 一致，分支 push 不再把分支名当版本 |

## 二、规范 / 代码问题

| # | 级别 | 问题 | 说明 | 处理 |
| --- | --- | --- | --- | --- |
| C1 | 高 | 楼中楼旧接口已失效 | `/api/v4/comments/<cid>/child_comments` 返回 `data: []`，但 `paging.totals` 仍是真实数量且 `is_end: true`；旧代码把它当「还有更多」，页面只显示「展开更多回复（还有 N 条）」 | **已修**：改走 `comment_v5` + `paging.next` 游标，兼容 v5 数据结构，空页提示失败并可重试 |
| C2 | 中 | `/log` 的 `fetchText()` 没有超时（known-issues 原待修项） | 外壳一卡住，46px 占位就长期空着 | **已修**：`CFG.TEXT_TIMEOUT = 8000`，AbortController 超时后走失败分支 |
| C3 | 中 | 根评论「加载更多」没有空页/无新增保护 | 返回全是重复项且 `list.length >= LIMIT` 时会反复挂同一个「加载更多评论」 | 保留建议，见 `known-issues.md` |
| C4 | 中 | 单文件 2300+ 行，工具/骨架/问题页/主页/样式/入口全在一个 `v3.js`；没有 ESLint/Prettier/EditorConfig | `v3.js` 用 2 空格 + `var`，`scripts/`、`package.json` 用 tab + `const`；缺少统一风格约束 | 保留建议：按需拆模块或至少补 lint/format；本轮不动大结构以免混入行为变更 |
| C5 | 中 | `safeContent()` 是黑名单清洗 | 只删 `script`/`style`/`on*`/`javascript:`，未处理 `iframe`/`object`/`embed`/`data:`/`vbscript:` 等；正文来自知乎服务端，风险有限 | 保留建议：换成白名单清洗（如 DOMPurify）或至少补齐黑名单。**后续（3.1.4）**：黑名单已补齐并加回归 `tests/repro-sanitize.mjs`；白名单化仍未做 |
| C6 | 低 | 文档与实现漂移 | `doc/README.md` 说 `builtin-nav` 带「3.0.4 的首屏优化」、说两线「功能代码一致」；known-issues 的 `/log`、CI、archive 仍是待办 | **已修**：更新 README/testing/known-issues/architecture/release 与本文；删除过期表述 |
| C7 | 低 | 冗余目录：`archive/` 95 个一次性脚本（约 178 KB）+ 过期的本地 `dist/` | 其中大量脚本硬编码 `D:/桌面/...`、旧版本号，早已不可运行 | **已修**：删除 `archive/` 和过期 `dist/`，重新构建；`.gitignore` 去掉 archive 规则 |
| C8 | 低 | 楼中楼链接残留无用的 `data-offset` / `data-count`，重试错误文案会叠加 | `expandReplies()` 原来每次都把「加载失败」拼在上一轮文案后 | **已修**：移除无用属性；用 `data-label` 固定原始文案 |
| C9 | 低 | 版本号是手工维护，`@version` 与 tag 可能不一致 | 文档要求一致，但构建只告警 | 保留建议：发布流程加校验（见 F12） |

## 三、本轮改动

- **修复楼中楼加载**（`v3.js`）：
  - `commentRow()` 同时兼容旧 `root_comments` 的 `author.member` 和 v5 的顶层 `author`、`like_count`、`reply_to_author`；
  - `expandReplies()` 改用 `/api/v4/comment_v5/comment/<cid>/child_comment?order_by=ts&limit=20&offset=`，后续页直接跟随 `paging.next`；
  - 空响应不再被当成「还有更多」，改为提示「加载失败，点我重试」并保留链接；
  - 回复行不渲染嵌套的「展开」入口；按 `data-cid` 去重；按页追加到父评论之后。
- **新增回归测试** `tests/repro-replies.mjs`：覆盖 v5 请求、游标翻页、作者/回复对象、赞数、去重、追加顺序、空页重试；并把测试加入 `pnpm test`。
- **流程修复**：新增 `test.yml` 门禁；`release.yml` 先测后发、修复 inputs 注入；`build.mjs` 增加语法检查；`package.json` 固定 packageManager/engines。
- **其它代码修复**：`fetchText()` 增加 `AbortController` 超时；CDP 测试支持 `ZH_CDP_PORT`；楼中楼链接清理与重试文案修正。
- **清理与文档**：删除 `archive/`（95 文件）和过期 `dist/`；重建 `dist/zhihu-old-reader.user.js`；更新 README、doc/README、architecture、known-issues、testing、release；新增本审计文档。
- **版本**：`v3.js` 的 `@version` 升到 `3.0.4`（本次未打 tag、未 push）。

## 四、验证结果

### jsdom 回归（2026-12-16，Node 24.22.3）

`pnpm test` → 3 个脚本全部 exit 0：PASS 70、SKIP 3、FAIL 0。

- `repro-exit.mjs`：4 PASS / 3 SKIP（SKIP 为 jsdom 无法验证的真实导航）
- `repro-shell.mjs`：27 PASS
- `repro-replies.mjs`：39 PASS（含空页重试场景）

### 真机端到端（登录态 Edge + CDP 注入 v3.0.4 源码，不依赖 Tampermonkey）

- 问题 `2115126539155136570`：20 条回答正常渲染；第一条根评论「展开 14 条回复」→ 一次请求加载出 14 条回复、
  其中 5 条带「回复 @某人」、赞数与页面一致，`is_end` 后展开入口消失；再展开另一条根评论得到 15 条，共 29 条回复、无重复。
- 问题 `2115872306731946888` 的 28 条回复楼中楼：第一次点击加载 20 条并显示「展开更多回复（还有 8 条）」，
  第二次跟随 `paging.next` 游标加载剩余 8 条，最终 28 条、去重后仍 28、展开入口消失；网络里只有 2 个 `comment_v5` 请求，
  没有旧 `child_comments` 请求，`Runtime.exceptionThrown` 为 0。
- 真机复现原 bug：旧脚本（Tampermonkey 3.0.3）在同一问题点击「展开 14 条回复」后显示「展开更多回复（还有 14 条）」，一条回复也没有；
  接口探测确认旧 `child_comments` 返回 `data: []`、`paging.totals: 14`、`is_end: true`。
- `v3.0.4` 构建成功：`dist/zhihu-old-reader.user.js`，105,339 B；无 BOM、首行元数据，`node --check` 通过。

> 真机测试期间关闭了 Tampermonkey（`--disable-extensions`）以避免旧注入抢跑；用的是真实登录 profile 的 Cookie。
> 审计当时未在 Tampermonkey 里替换已安装脚本；后续治理中已推送 `builtin-nav` 并发布 `v3.1.1`（`dist-nav` 与 GitHub Release）。

## 五、审计后已落地的治理与工程项

- `builtin-nav` 设为默认分支与唯一主力方向，`main` 冻结为遗留分支（不再双线维护）；
- 默认分支启用分支保护：必须走 PR、必需 `test` 检查、线性历史、禁强推/删除，合并后自动删 head 分支；
- 新增 `eslint.config.mjs` + `pnpm run lint` / `pnpm run verify`，CI 加静态检查；
- 补 `LICENSE`（MIT）、`CONTRIBUTING.md`、`CHANGELOG.md`、`SECURITY.md`、PR/Issue 模板、`.editorconfig`、Dependabot；
- GitHub Actions 全部钉 commit SHA；release 流程校验 tag 与 `@version` 一致，并先 lint/test 再发布。

## 六、剩余建议

1. **根评论迁到 `comment_v5`**：去掉「按页满不满猜分页」和不可信 totals 的旧逻辑，同时补空页保护。
2. **格式化与拆模块**：已加 ESLint（不做风格格式化）；Prettier/Biome 与 `v3.js` 拆分可另开 PR。
3. **清洗函数白名单化**（DOMPurify 或自写 allowlist）。
4. **真机 E2E / 性能探针**脚本化启动 Edge，纳入可选的定时任务，而不是每次手工准备。
5. 若将来要恢复原版页头版，再把页头差异做成构建开关，由同一份 `v3.js` 产出，避免重新陷入双线维护。
