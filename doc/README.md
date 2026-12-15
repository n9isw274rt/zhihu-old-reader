# 文档索引

> 本仓库有两条产品线，**功能相同，但源码已经分叉**（不只是页头）：
>
> | 分支 | 版本 | 页头 | 发布到 | 脚本名 |
> | --- | --- | --- | --- | --- |
> | `main`（本分支） | 3.0.x | 抓 `/question/<id>/log` 的真实旧版页头 | `dist` 分支 | `知乎旧版阅读器` |
> | `builtin-nav` | 3.1.x | 脚本自带的 2014 蓝色导航条 | `dist-nav` 分支 | `知乎旧版阅读器 · 自建导航条版` |
>
> 截止 2026-12-16，两分支的 `v3.js` 相差约 330 行：`builtin-nav` 用内置的 `SHELL_TOP` / `SHELL_FOOTER`
> 替代 `/log` 外壳，并带上首屏优化（`prefetchFirstPage` / `observeAnswers(false)` / 评论数延到空闲），
> 这些 **没有** 同步回 `main`。**修 bug 时要确认是否也要往另一个分支同步**；后续建议把差异收敛为构建开关，
> 两条线从同一份源码产出，否则每次修复都要 cherry-pick 两遍。
> 发版时注意：tag 打在哪个分支，就只有那个分支的 workflow 会把产物推到它自己的 dist 分支。

| 文档 | 内容 |
| --- | --- |
| [architecture.md](architecture.md) | 整体架构、问题页/主页流程、关键设计取舍、代码地图 |
| [loading.md](loading.md) | 首屏加载优化：实测数据、每个优化的原因与代价、如何复测 |
| [testing.md](testing.md) | jsdom 回归测试、真机 CDP 调试、手动验收清单 |
| [known-issues.md](known-issues.md) | 已知问题、暂不修的取舍、设计硬约束 |
| [release.md](release.md) | 版本号规则、tag 发版、CI 行为、回滚方式 |
| [audit.md](audit.md) | 2026-12-16 开发流程与规范审计、已修复项与后续建议 |

## 项目结构

```
.
├── v3.js                     # 用户脚本源码（唯一源文件，改这里）
├── scripts/build.mjs         # 构建 dist/zhihu-old-reader.user.js
├── tests/                    # 可重复跑的测试/测量脚本（入 git）
│   ├── cdp.mjs               # 零依赖 CDP 客户端（Node >= 22）
│   ├── repro-exit.mjs        # 「退出旧版」误触发回归
│   ├── repro-shell.mjs       # 首屏不等页头 / CSS 内联与兜底回归
│   ├── repro-replies.mjs     # 楼中楼回复：v5 接口 / 游标分页 / 空页重试
│   ├── e2e-exit.mjs          # 真实浏览器退出行为回归（需 CDP）
│   └── perf-probe.mjs        # 首屏性能探针（LCP/CLS/网络）
├── doc/                      # 本目录
├── dist/                     # 构建产物（gitignore，CI 推 dist 分支）
└── .github/workflows/        # test.yml（push/PR 门禁）、release.yml（tag 发布）
```

## 快速开始

```bash
pnpm install          # 只装 jsdom，测试用
pnpm test             # jsdom 回归（退出误触发 / 首屏外壳 / 楼中楼回复）
pnpm run build        # 生成 dist/
pnpm run perf         # 真机首屏测量（需要先拉起调试用 Edge）
```

安装/使用方式见根目录 [README](../README.md)。
