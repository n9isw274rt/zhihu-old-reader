# 文档索引

> **默认分支与主力方向：`builtin-nav`（3.1.x，发布到 `dist-nav`）。**
> 2026-12-16 起，`main` 的 3.0.x 原版页头版已冻结为遗留分支，不再主推，也不再向它同步新功能；
> 两分支源码已分叉（`builtin-nav` 多了内置页头与首屏优化）。
> 默认分支的 PR 流程、CI 门禁、分支保护与发布方式见 [CONTRIBUTING.md](../CONTRIBUTING.md)；
> 日常改动只需面向 `builtin-nav`，不要再把“双线同步”当成默认动作。

| 文档 | 内容 |
| --- | --- |
| [architecture.md](architecture.md) | 整体架构、问题页/主页流程、关键设计取舍、代码地图 |
| [loading.md](loading.md) | 首屏加载优化：实测数据、每个优化的原因与代价、如何复测 |
| [testing.md](testing.md) | jsdom 回归测试、真机 CDP 调试、手动验收清单 |
| [known-issues.md](known-issues.md) | 已知问题、暂不修的取舍、设计硬约束 |
| [release.md](release.md) | 版本号规则、tag 发版、CI 行为、回滚方式 |
| [audit.md](audit.md) | 2026-12-16 开发流程与规范审计（以 `main` 为审计对象，两份分支共用建议） |

## 项目结构

```
.
├── v3.js                     # 用户脚本源码（唯一源文件，改这里）
├── eslint.config.mjs         # ESLint 10 扁平配置（不强制格式风格）
├── scripts/build.mjs         # 构建 dist/zhihu-old-reader.user.js（CI 校验 tag==@version）
├── tests/                    # 可重复跑的测试/测量脚本（入 git）
│   ├── cdp.mjs               # 零依赖 CDP 客户端（Node >= 22）
│   ├── repro-exit.mjs        # 「退出旧版」误触发回归
│   ├── repro-shell.mjs       # 首屏不等页头 / CSS 内联与兜底回归
│   ├── repro-replies.mjs     # 楼中楼回复：v5 接口 / 游标分页 / 空页重试
│   ├── e2e-exit.mjs          # 真实浏览器退出行为回归（需 CDP）
│   └── perf-probe.mjs        # 首屏性能探针（LCP/CLS/网络）
├── doc/                      # 本目录
├── dist/                     # 构建产物（gitignore，CI 推 dist 分支）
├── CONTRIBUTING.md           # 分支模型、本地流程、PR 与发布规范
├── CHANGELOG.md              # 版本变化记录
├── SECURITY.md / LICENSE     # 安全报告方式与 MIT 许可
└── .github/                  # workflows（test/release）、PR/Issue 模板、dependabot
```

## 快速开始

```bash
pnpm install          # 安装 jsdom + ESLint
pnpm run lint         # ESLint 静态检查
pnpm test             # jsdom 回归（退出误触发 / 首屏外壳 / 楼中楼回复）
pnpm run build        # 生成 dist/
pnpm run verify       # lint + test + build 一起跑（提交前用）
pnpm run perf         # 真机首屏测量（需要先拉起调试用 Edge）
```

安装/使用方式见根目录 [README](../README.md)。
