# 知乎旧版阅读器

Tampermonkey 用户脚本。把知乎问题页换回旧版直排阅读：打开即接管，不再加载原站页面。

## 安装

https://raw.githubusercontent.com/n9isw274rt/zhihu-old-reader/dist/zhihu-old-reader.user.js

装一次即可，之后由 Tampermonkey 按 `@version` 自动更新。

## 用法

| 场景 | 进入方式 |
| --- | --- |
| 问题页 | 打开即接管，自动拉取回答 |
| 首页 | 右下角点「旧版主页」（不自动，手动进） |
| 临时看原版 | 地址后加 `?zh_raw=1` |
| 退出旧版 | 侧栏「退出旧版（看原页面）」 |

旧版主页点出来的问题链接会带 `?zh_old=1`，目标页据此自动进入旧版。

功能：图片放大、楼中楼、评论分页、按质量/时间排序、竖排阅读导航、视频弹层。

## 项目结构

```
v3.js                 # 用户脚本源码（唯一源文件）
scripts/build.mjs     # 构建 dist/
tests/                # jsdom 回归 + 真机性能探针
doc/                  # 架构、加载优化、测试、发版文档
.github/workflows/    # tag 发版流水线
archive/              # 本地一次性调试脚本（gitignore，可删）
```

详细说明见 [doc/](doc/README.md)。

## 开发

```bash
pnpm install                  # 只装 jsdom（测试用）
npm test                      # jsdom 回归
npm run build                 # 生成 dist/zhihu-old-reader.user.js
npm run perf                  # 真机首屏测量（需先拉起调试用 Edge）
```

发版：改 `v3.js` 的 `@version` → `git tag v3.0.2` → push tag，CI 构建并推 `dist` 分支。详见 [doc/release.md](doc/release.md)。

## 文档

- [架构与代码地图](doc/architecture.md)
- [首屏加载优化记录](doc/loading.md)
- [测试与手动验收](doc/testing.md)
- [发版流程](doc/release.md)

## 说明

脚本按当前知乎页面结构（`#js-initialData`、`.TopstoryItem`、`/api/v4/questions/*/answers`）实现，知乎改版后可能需要跟着调整。`@name` / `@namespace` 不要改，否则会被当成另一个脚本。
