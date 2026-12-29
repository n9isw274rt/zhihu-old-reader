# 贡献指南

## 分支模型

| 分支 | 角色 | 版本线 | 发布产物 |
| --- | --- | --- | --- |
| `builtin-nav`（默认分支） | **主力开发分支**，功能/修复/文档都往这里提 | 3.1.x | `dist-nav` |
| `main` | 旧的原版页头版，已冻结为遗留分支，不再主推 | 3.0.x | `dist` |
| `dist` / `dist-nav` | 只由 CI 写入的发布产物，禁手改 | — | — |

新 PR 一律以 `builtin-nav` 为 base；只有明确要维护旧版页头时才动 `main`，并记得把通用修复同步到两边。

## 本地开发

- Node.js ≥ 22.12（`engines` 已声明）
- pnpm 11.28.5（`packageManager` 已固定，可用 `corepack enable`）

```bash
pnpm install --frozen-lockfile
pnpm run lint        # ESLint（正确性/可维护性规则，不做风格格式化）
pnpm test            # 6 个 jsdom 回归：退出误触发 / 首屏外壳 / 楼中楼 / 视频 / 正文清洗 / 定位校正
pnpm run build       # 生成 dist/zhihu-old-reader.user.js
pnpm run verify      # 以上三步一起跑，提交前请跑这个
```

真实浏览器验证需要已登录知乎的 Edge + CDP（默认端口 `9222`，可用 `ZH_CDP_PORT` 覆盖），
步骤和验收清单见 [doc/testing.md](doc/testing.md)。`pnpm run e2e` / `pnpm run perf` / `pnpm run bench`
是可选的真机/性能脚本，不依赖在 CI 里跑。

## 提交与 PR

1. 从 `builtin-nav` 开短分支：`fix/...`、`feat/...`、`docs/...`；
2. 提交信息使用 Conventional Commits：`fix: ...` / `feat: ...` / `docs: ...` / `ci: ...`；
3. 开 PR 到 `builtin-nav`，按 [PR 模板](.github/PULL_REQUEST_TEMPLATE.md) 写清改动与验证；
4. 必须通过 `test` 检查（lint + jsdom + build）；仓库默认要求线性历史、禁止强推/删除分支；
5. 用 Squash merge 合并，合并后删除 head 分支。

改行为时请同时补：

- 对应回归测试（`tests/repro-*.mjs`）并加入 `package.json` 的 `test`（如适用）；
  **新测试文件是 untracked，`git commit -am` / `git add -u` 不会带上它**——漏掉的话 `package.json`
  已经引用了它，CI 的 `pnpm test` 会直接失败。提交前用 `git status --short` 确认没有 `??`。
- 受影响的文档（`doc/architecture.md`、`known-issues.md`、`testing.md`、`audit.md` 等）；
  `doc/audit.md` 是 2026-12-16 的审计快照，不要改写历史结论，只在对应条目上补「后续（x.y.z）」。
- `CHANGELOG.md` 的 `Unreleased`，发版时再落到版本号。

**不要在同一个 PR 里顺手做格式化**。ESLint 只检查规则，不要求统一格式；大范围重排请单独开 PR。

## 发布流程

1. 确认 `pnpm run verify` 全绿；
2. 修改 `v3.js` 里的 `@version`（SemVer，只能升）+ 更新 `CHANGELOG.md`；
3. 跑 `pnpm run release:check`：确认这个版本号没被发过（本地 + 远端 tag）、CHANGELOG 有对应版本段、
   没有漏提交的脚本文件、更新通道字段没被改；
4. PR 合并后，由维护者打 tag 并推送：

   ```bash
   git checkout builtin-nav
   git pull --ff-only
   git fetch --tags origin   # 本地 tag 可能陈旧，先同步
   git tag v3.1.2
   git push origin v3.1.2
   ```

5. `release.yml` 会跑 lint/test、校验版本号大于已发布版本、构建，推 `dist-nav` 分支并创建 GitHub Release；
6. 发布后核对 `https://raw.githubusercontent.com/n9isw274rt/zhihu-old-reader/dist-nav/zhihu-old-reader.user.js` 的 `@version`。

CI 会强制 **tag 版本 = `v3.js` 的 `@version`**；对不上直接失败。版本号不能回退（Tampermonkey 不降级），
回滚只能 revert 后再发更高版本。

## 代码约定

- 注释、文档、提交说明用简体中文；标识符沿用现有风格；
- 不提交 Cookie、token、个人 profile 或调试产物；`archive/` 之类的一次性脚本不进库；
- 渲染网络内容仍走 `safeContent()`；新增 HTML 注入前先确认已消毒；
- 依赖和脚本统一通过 pnpm；GitHub Actions 固定到 commit SHA，由 Dependabot 每周提更新 PR；
- 新功能/行为变化要能说清「为什么」与「怎么测」，性能结论请附测量方法。

## 安全

不要把 Cookie、token、私信内容贴到公开 Issue。发现安全问题请按 [SECURITY.md](SECURITY.md) 里的方式私密报告。
