# 知乎旧版阅读器 · 自建导航条版

把知乎问题页换回旧版的直排阅读界面：打开问题就能一直往下读，不用挨个点「展开」，也不会被推荐流打断。
顶部是脚本自带的 2014 蓝色导航条，页头和正文一起出现。

> **当前默认分支是 `builtin-nav`**（3.1.x）：后续功能、修复和发布都以这里为准。
> 抓 `/log` 真实页头的原版页头版（3.0.x）保留在 `main` 分支，已冻结为遗留分支，不再作为主推方向。

## 安装

1. 浏览器先装 [Tampermonkey](https://www.tampermonkey.net/)（油猴）扩展；
2. 点这里安装**自建导航条版**：

   **https://raw.githubusercontent.com/n9isw274rt/zhihu-old-reader/dist-nav/zhihu-old-reader.user.js**

3. 在 Tampermonkey 的安装页点「安装」。

装一次就够了，之后脚本会自动更新。

支持 Edge / Chrome / Firefox 等能装 Tampermonkey 的浏览器。

## 为什么主推自建导航条版

|  | **自建导航条版**（默认，`builtin-nav`） | 原版页头版（遗留，`main`） |
| --- | --- | --- |
| 页面顶部 | 脚本自带：顶蓝底 `#0e6eb8` + 白字，接近 2014 年旧版 | 抓知乎旧版的真实页头（含登录态头像、消息入口） |
| 额外请求 | 没有 | 每次访问多一次 `/question/<id>/log`（实测 0.6~0.8s） |
| 页头出现时机 | 跟正文同时出现，整页一次性换页 | 正文先出，页头约 0.3~0.7s 后才补上 |
| 首屏开销 | 拿到数据后的同步开销少约 15~30ms | 基准 |
| 版本号 | 3.1.x | 3.0.x |
| 安装地址 | [dist-nav 分支](https://raw.githubusercontent.com/n9isw274rt/zhihu-old-reader/dist-nav/zhihu-old-reader.user.js) | [dist 分支](https://raw.githubusercontent.com/n9isw274rt/zhihu-old-reader/dist/zhihu-old-reader.user.js)（遗留） |

![自建导航条版界面](doc/img/nav-builtin.png)

> 两个版本脚本名不同、不会互相覆盖，但不要同时启用；换版本时先把旧的从 Tampermonkey 删掉。

## 怎么用

| 想做什么 | 怎么做 |
| --- | --- |
| 看问题 | 直接打开知乎问题页，脚本会自动接管 |
| 看旧版主页 | 打开知乎首页，点右下角的「旧版主页」 |
| 临时看原版页面 | 在网址后面加 `?zh_raw=1`，例如 `zhihu.com/question/123?zh_raw=1` |
| 退出旧版 | 点顶部右侧或页面侧栏的「退出旧版（看原页面）」 |

从旧版主页点进去的问题，会自动用旧版阅读打开。

## 功能

- 回答直接铺开，滚动阅读，不用逐条展开
- 顶部旧版蓝色导航条：首页 / 话题 / 发现 / 搜索
- 图片点击放大，支持滚轮缩放、Esc 关闭
- 评论区、楼中楼回复（支持超过 20 条时继续加载）、评论分页，评论/回复显示 IP 属地
- 按质量 / 按时间排序
- 右侧阅读导航：上一条 / 下一条、当前位置、加载更多
- 视频卡片在页内弹层播放
- 分享按钮一键复制链接
- 手机 / 窄屏下自动收起搜索框和侧栏，正文占满

## 常见问题

**打开问题页一片空白或一直显示「正在加载」？**
先刷新一次；如果还不行，可能是知乎接口临时限制了请求（未登录时更容易遇到）。可以点错误页上的「重试」，或点「打开原版页面」先看原站。

**想回到知乎原版界面？**
点顶部或侧栏的「退出旧版」，或在网址后加 `?zh_raw=1`。想彻底不用了，在 Tampermonkey 里删除这个脚本即可。

**脚本会收集我的信息吗？**
不会。所有请求都发往知乎自己的接口，脚本不上传任何数据，也没有第三方统计。脚本只在本地记住一个样式文件地址，用于知乎改版后自动恢复界面样式。

**为什么只有问题页和首页？**
旧版阅读只对这两类页面有意义；其他页面（如盐选、直播等）脚本不会干涉。

**知乎改版后不能用了？**
脚本依赖知乎当前的页面结构，改版后可能需要更新。可以到 [Issues](https://github.com/n9isw274rt/zhihu-old-reader/issues) 反馈（请附脚本版本、浏览器和控制台报错，不要贴 Cookie/token）。

## 开发与反馈

- 问题反馈：https://github.com/n9isw274rt/zhihu-old-reader/issues
- 开发文档：[doc/README.md](doc/README.md)
- 贡献指南：[CONTRIBUTING.md](CONTRIBUTING.md)
- 更新记录：[CHANGELOG.md](CHANGELOG.md)
- 审计记录：[doc/audit.md](doc/audit.md)
- 安全报告：[SECURITY.md](SECURITY.md)

## 许可

[MIT](LICENSE) © 2026 n9isw274rt
