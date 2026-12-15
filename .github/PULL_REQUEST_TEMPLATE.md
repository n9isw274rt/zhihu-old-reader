## 改了什么

<!-- 一两句话说明问题与修复；关联 Issue 写 Refs #123 / Fixes #123 -->

## 为什么

<!-- 根因、取舍、对现有行为的影响 -->

## 怎么验证

- [ ] `pnpm run verify`（lint + jsdom 回归 + build）通过
- [ ] 如涉及真机行为，已在登录态 Edge 验证，并在下方写明步骤/结果
- [ ] 如涉及界面变化，已附前后截图

## 影响面

- [ ] 只影响 `builtin-nav`（默认主线）；不需要同步 `main`
- [ ] 需要同步 `main` 遗留线（说明原因）
- [ ] 更新了 `CHANGELOG.md` 的 `Unreleased`
- [ ] 更新了对应测试；`package.json` 的 `test` 已包含新脚本
- [ ] 更新了相关文档（`doc/architecture.md` / `known-issues.md` / `testing.md` 等）

## 发版

<!-- 需要发版？则说明新版本号（@version + tag）与发布后要核对的地址 -->
- [ ] 不涉及发版
- [ ] 已升 `@version` 并写好 CHANGELOG，合并后由维护者打 tag
