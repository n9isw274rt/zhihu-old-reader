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
- **发版前必须确认目标版本号还没被发过**：`git tag -l v<版本>` 与 `git ls-remote --tags origin` 都要为空。
  本地的远端引用可能陈旧（`origin/dist-nav`、`origin/builtin-nav` 停在上次 fetch），先 `git fetch --tags origin` 再判断，
  否则会出现"本地看着没发过、其实线上已经是这个版本"的情况；
- `@name` / `@namespace` 不能改，改了就是另一个脚本，老用户收不到更新；
- 源码里的 `@version` **必须与 tag 一致**；CI 会强制校验，对不上直接失败；
- `dist/` 不入库，由 CI 推到对应分支（`dist-nav` / `dist`）。

### 格式约束（`scripts/build.mjs` 强制）

版本号必须匹配 `^\d+(\.\d+){0,3}$`：**1~4 段纯数字**。

- 4 段是允许的（`3.1.4.1`），用途见下面「第 4 段」；
- **不允许预发布后缀**：`3.1.4-rc.1`、`3.1.4-beta` 会被 build 直接拒掉。灰度只能靠"先发 patch、观察、再发 minor"。

### 该动第几位

判据是**用户能不能看出来**，但要看清是"修坏了"还是"给新东西"。看 `CHANGELOG.md` 里这一版落进去的段落：

| 这一版落了什么 | 动第几位 | 例子 |
| --- | --- | --- |
| 只有 `Fixed` / `Security`：修缺陷、加固、优化——**即使修完之后用户看到的行为变了**（原来就是坏的，现在修对了） | **PATCH** `3.1.3 → 3.1.4` | 修楼中楼接口、收紧 z.css 校验、分享按钮原来复制的是脚本自己都不认的短链 |
| 有**用户可见的 `Added`**：用户之前做不到的事，现在能做了 | **MINOR** `3.1.3 → 3.2.0` | 加键盘快捷键、加深色模式、新增接管的页面类型 |
| 有 `Removed`，或**不兼容**的 `Changed`：老用户升级后原有习惯失效、要重新适应 | **MAJOR** `3.1.3 → 4.0.0` | 缩小 `@match` 接管范围、默认不再接管问题页 |
| 版本已经发过，但需要老用户**重新拉一遍**（打包出错、产物里的常量写错了） | **第 4 段** `3.1.4 → 3.1.4.1` | 发版后发现产物里某个常量写错了 |

几条容易判错的：

- **"修 bug 导致的可见变化"仍算 PATCH**。3.1.3 的视频播放改造（换接口 + 换播放器）、3.1.4 的分享链接
  （产出格式变了）都是这一类——用户看到的行为确实变了，但变的是"原来坏着"的部分。**MINOR 留给"新增能力"**。
- **纯开发侧改动不要升 MINOR**。加测试、加 `AGENTS.md`、加 `release-check`、改 CI、改文档，用户一点感觉不到，
  PATCH 就够。`node scripts/release-check.mjs --suggest` 会自动把这类条目识别成开发侧。
- **同一版里既有修复又有新功能，按最高的那一档算**（有用户可见的 `Added` 就升 MINOR，不要拆成两次发）。
- **拿不准就升高一档**。版本号跳多了没有代价（Tampermonkey 只要求递增），跳少了会让"用户没收到该有的更新提示"。

本仓库的实际惯例：3.1.1 ~ 3.1.4 都是"修复 + 加固"，所以 patch 用得最多；到现在还没发过 minor/major。

### 版本号由维护者决定

代理/协作者**不要自己拍版本号**。做法是：把这一版的 CHANGELOG 段落摆出来，按上表给出建议和理由，
由维护者确认后再改 `@version`。`pnpm run release:check` 会把「CHANGELOG 段落 vs 实际升的位数」是否自洽报出来，
`node scripts/release-check.mjs --suggest` 直接给建议。

### 不要用 `workflow_dispatch` 重发已存在的版本号

`scripts/build.mjs` 的 CI 校验只是「tag / `--version` 与源码 `@version` 相等」，**它不检查这个版本是否已经发过**。
所以 `workflow_dispatch` 填一个已经发过的版本号时：校验通过 → 新代码被推上 `dist-nav` → 但产物里的 `@version` 没变 →
**Tampermonkey 认为没有新版本，老用户一条更新都收不到**，而 raw 地址上的"同版本号"从此对应两份不同代码。
`release.yml` 里已有「版本号必须大于 `dist-nav` 现有版本」的一步守卫来拦这个，但别依赖它兜底——发版前自己先确认。

## 发版步骤

```bash
# 1. 先走 PR 把要发布的改动合进 builtin-nav
#    改 v3.js 的 @version（例如 3.1.1）、更新 CHANGELOG.md 和受影响的文档
pnpm install --frozen-lockfile
pnpm run verify                       # lint + jsdom 回归 + build
pnpm run release:check                # 发版自检：版本号没发过 / CHANGELOG 有对应段 / 没有漏提交的测试文件

# 2. 合并后，在 builtin-nav 上打 tag（tag 必须带 v 前缀）
git checkout builtin-nav
git pull --ff-only
git fetch --tags origin               # 本地 tag 与远端引用可能陈旧，先同步再确认这个版本没发过
git tag v3.1.1
git push origin v3.1.1
```

`.github/workflows/test.yml` 在每次 push / PR 时跑 `pnpm run lint`、`pnpm test` 和 `pnpm run build`，是合并前的必需检查。

CI（`.github/workflows/release.yml`）在 tag push / workflow_dispatch 时：

1. 安装依赖、跑 `pnpm run lint` 与 `pnpm test`（不过不发布）；
2. **校验版本号大于 `dist-nav` 上已发布的版本**：拦「重发同版本号」——那种情况第 3 步的 build 校验会通过，
   但产物 `@version` 没变，老用户收不到更新；
3. `node scripts/build.mjs` 构建，校验 tag/`--version` 与 `v3.js` 的 `@version` 一致；
4. 用 `peaceiris/actions-gh-pages` 把 `dist/` 强制推成对应 dist 分支（orphan）；
5. 为 tag 创建 GitHub Release，附上 `.user.js` 和安装地址。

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

- [ ] `pnpm run verify` 全绿（lint + 5 个 jsdom 回归 + build）
- [ ] `pnpm run release:check` 通过（版本号没发过、CHANGELOG 有对应版本段、没有漏提交的测试文件）
- [ ] `CHANGELOG.md` 已把 `Unreleased` 落到新版本
- [ ] 真机冷/暖或手动关键项已验证（涉及首屏/交互时）。jsdom 覆盖不到图片加载、媒体查询、SPA 路由，
      定位/滚动/定时器/无障碍这类改动**必须**真机过一遍，见 [testing.md](testing.md)
- [ ] `@version` 与 tag 一致，`@name` / `@namespace` 未改（`builtin-nav` 的脚本名后缀是刻意区分）
- [ ] `doc/`、README 与实际行为一致（尤其 `CSS_URL`、占位高度等常量）
- [ ] 默认只面向 `builtin-nav`；若确实要修遗留 `main`，说明原因并单独发 3.0.x
