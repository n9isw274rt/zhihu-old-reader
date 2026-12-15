# 发版

## 分支与发布线

**默认分支与主力方向是 `builtin-nav`（3.1.x，发布到 `dist-nav`）。**
`main`（3.0.x，原版页头）自 2026-12-16 起冻结为遗留分支，不再主推、不再接收新功能。

| 分支 | 角色 | 版本线 | 产物发布到 | 脚本名 |
| --- | --- | --- | --- | --- |
| `builtin-nav`（默认） | 主力开发/发布 | 3.1.x（自建导航条） | `dist-nav` | `知乎旧版阅读器 · 自建导航条版` |
| `main` | 旧版页头，遗留冻结 | 3.0.x | `dist` | `知乎旧版阅读器` |

tag 打在哪个分支，就只有那个分支的 workflow 会跑。两个脚本的 `@name` 不同，对 Tampermonkey 来说是两个脚本，
可以共存但不要同时启用。

## 版本规则

- 版本号用 SemVer 点分数字（如 `3.1.1`），**只能变大**：Tampermonkey 不会降级；
- `@name` / `@namespace` 不能改，改了就是另一个脚本，老用户收不到更新；
- 源码里的 `@version` **必须与 tag 一致**；CI 会强制校验，对不上直接失败；
- `dist/` 不入库，由 CI 推到对应分支（`dist-nav` / `dist`）。

## 发版步骤

```bash
# 1. 先走 PR 把要发布的改动合进 builtin-nav
#    改 v3.js 的 @version（例如 3.1.1）、更新 CHANGELOG.md 和受影响的文档
pnpm install --frozen-lockfile
pnpm run verify                       # lint + jsdom 回归 + build

# 2. 合并后，在 builtin-nav 上打 tag（tag 必须带 v 前缀）
git checkout builtin-nav
git pull --ff-only
git tag v3.1.1
git push origin v3.1.1
```

`.github/workflows/test.yml` 在每次 push / PR 时跑 `pnpm run lint`、`pnpm test` 和 `pnpm run build`，是合并前的必需检查。

CI（`.github/workflows/release.yml`）在 tag push / workflow_dispatch 时：

1. 安装依赖、跑 `pnpm run lint` 与 `pnpm test`（不过不发布）；
2. `node scripts/build.mjs` 构建，校验 tag/`--version` 与 `v3.js` 的 `@version` 一致；
3. 用 `peaceiris/actions-gh-pages` 把 `dist/` 强制推成对应 dist 分支（orphan）；
4. 为 tag 创建 GitHub Release，附上 `.user.js` 和安装地址。

## 发布后验证

- **默认（builtin-nav）**：`https://raw.githubusercontent.com/n9isw274rt/zhihu-old-reader/dist-nav/zhihu-old-reader.user.js`
  能打开，且 `@version` 等于新 tag；
- 遗留 `main`：`https://raw.githubusercontent.com/n9isw274rt/zhihu-old-reader/dist/zhihu-old-reader.user.js`；
- GitHub Actions 的 test 与 release 任务都为绿；
- Tampermonkey 里点「检查更新」能收到新版本（首次安装用的就是这个 raw 地址）；
- 真机过一遍 [testing.md](testing.md) 的关键项（至少：问题页接管、页头、排序、评论、楼中楼、`?zh_raw=1`、主页）。

## 回滚

不能发更低的版本号。出问题时：

1. 用 `git revert` 恢复代码（走 PR 合入 `builtin-nav`）；
2. 把 `@version` 再 +1（例如 3.1.2），重新打 tag 发布；
3. 用户下一次自动更新会覆盖到修复版。

## 发版前 checklist

- [ ] `pnpm run verify` 全绿（lint + 三个 jsdom 回归 + build）
- [ ] `CHANGELOG.md` 已把 `Unreleased` 落到新版本
- [ ] 真机冷/暖或手动关键项已验证（涉及首屏/交互时）
- [ ] `@version` 与 tag 一致，`@name` / `@namespace` 未改（`builtin-nav` 的脚本名后缀是刻意区分）
- [ ] `doc/`、README 与实际行为一致（尤其 `CSS_URL`、占位高度等常量）
- [ ] 默认只面向 `builtin-nav`；若确实要修遗留 `main`，说明原因并单独发 3.0.x
