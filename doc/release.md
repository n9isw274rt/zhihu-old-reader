# 发版

## 版本规则

- 版本号写点分数字（`3.0.2`），**只能变大**：Tampermonkey 不会降级；
- `@name` / `@namespace` 不能改，改了就是另一个脚本，老用户收不到更新；
- 源码里的 `@version` 与 tag 保持一致（CI 会用 tag 覆盖，但保持一致可以避免本地构建的告警）；
- `dist/` 不入库，由 CI 推到 `dist` 分支；
- 依赖与命令统一用 pnpm（`packageManager` 已固定版本，CI 也用它）。

## 发版步骤

```bash
# 1. 改 v3.js 里的 @version（例如 3.0.2），更新 README/doc（如有必要）
# 2. 本地校验
pnpm install
pnpm test
pnpm run build -- --version 3.0.2     # 会检查 JS 语法、元数据、BOM、@version
# 3. 提交源码
git add v3.js README.md doc tests package.json pnpm-lock.yaml .gitignore
git commit -m "feat: 加载优化 + 文档整理 (v3.0.2)"
git push origin main

# 4. 打 tag 触发 CI（tag 必须带 v 前缀）
git tag v3.0.2
git push origin v3.0.2
```

`.github/workflows/test.yml` 在每次 push / PR 时跑 `pnpm test` 和构建，作为发布前门禁。

CI（`.github/workflows/release.yml`）在 tag push / workflow_dispatch 时：

1. 安装依赖并跑 `pnpm test`（测试不过不发布）；
2. `node scripts/build.mjs` 构建，tag 名去掉 `v` 作为版本；
3. 用 `peaceiris/actions-gh-pages` 把 `dist/` 强制推成 `dist` 分支（orphan）；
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
- [ ] 如果修的是功能代码：确认 `builtin-nav` 分支是否需要同步（两分支已分叉）
