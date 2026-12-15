# 发版

## 两条产品线

本仓库 `main` 与 `builtin-nav` 两个分支各发一个脚本，**tag 打在哪个分支，就只有哪个分支的 workflow 会跑**：

| 分支 | 版本线 | 产物发布到 | 脚本名 |
| --- | --- | --- | --- |
| `main` | 3.0.x（原版页头） | `dist` 分支 | `知乎旧版阅读器` |
| `builtin-nav` | 3.1.x（自建导航条） | `dist-nav` 分支 | `知乎旧版阅读器 · 自建导航条版` |

两条线的 tag 不能重号（3.0.x / 3.1.x 天然分开）。两个脚本的 `@name` 不同，所以对 Tampermonkey 来说是两个脚本，
可以共存但不要同时启用。

## 版本规则

- 版本号写点分数字（`3.0.2`），**只能变大**：Tampermonkey 不会降级；
- `@name` / `@namespace` 不能改，改了就是另一个脚本，老用户收不到更新
  （唯一例外：`builtin-nav` 分支相对 `main` 新增了“· 自建导航条版”后缀，那是刻意的区分）；
- 源码里的 `@version` 与 tag 保持一致（CI 会用 tag 覆盖，但保持一致可以避免本地构建的告警）；
- `dist/` 不入库，由 CI 推到对应分支（`dist` / `dist-nav`）。

## 发版步骤

```bash
# 1. 改 v3.js 里的 @version（例如 3.1.0），更新 README/doc（如有必要）
# 2. 本地校验
pnpm install
pnpm test
pnpm run build -- --version 3.1.0     # 会检查 JS 语法、元数据、BOM、@version
# 3. 提交源码（注意在哪个分支）
git add v3.js README.md doc tests package.json pnpm-lock.yaml .gitignore .github
git commit -m "feat: 页头内置 + 文档整理 (v3.1.0)"
git push origin builtin-nav

# 4. 打 tag 触发 CI（tag 必须带 v 前缀）
git tag v3.1.0
git push origin v3.1.0
```

`.github/workflows/test.yml` 在每次 push / PR 时跑 `pnpm test` 和构建，作为发布前门禁。

CI（`.github/workflows/release.yml`）在 tag push / workflow_dispatch 时：

1. 安装依赖并跑 `pnpm test`（测试不过不发布）；
2. `node scripts/build.mjs` 构建，tag 名去掉 `v` 作为版本；
3. 用 `peaceiris/actions-gh-pages` 把 `dist/` 强制推成该分支配置的 dist 分支（orphan）；
4. 打一个 GitHub Release，附上 `.user.js` 和安装地址。

## 发布后验证

- `https://raw.githubusercontent.com/<owner>/zhihu-old-reader/dist/zhihu-old-reader.user.js` 能打开，且 `@version` 是新版本；
- GitHub Actions 的 release 任务为绿；
- Tampermonkey 里点「检查更新」能收到新版本（首次安装用的就是这个 raw 地址）；
- 真机重新过一遍 [testing.md](testing.md) 的关键项（至少：问题页接管、页头补入、排序、评论、`?zh_raw=1`、主页）。

## 回滚

不能发更低的版本号。出问题时：

1. 用 `git revert` 恢复代码；
2. 把 `@version` 再 +1（例如 3.0.3），重新打 tag 发布；
3. 用户下一次自动更新会覆盖到修复版。

## 发版前 checklist

- [ ] `pnpm test` 全 PASS（SKIP 项是真机验收项）
- [ ] `pnpm run build -- --version X.Y.Z` 成功，产物无 BOM、第一行是元数据
- [ ] 真机冷/暖各跑一轮 `tests/perf-probe.mjs`，确认首屏没有明显退化
- [ ] 手动验收清单关键项通过
- [ ] `@version` 与 tag 一致，`@name` / `@namespace` 未改
- [ ] `doc/`、README 与实际行为一致（尤其 `CSS_URL`、占位高度等常量）
- [ ] 如果修的是功能代码：确认 `main` 分支是否需要同步（两分支已分叉）
