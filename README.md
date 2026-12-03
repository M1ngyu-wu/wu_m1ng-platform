# wu_m1ng

个人学习与成长平台 · Learn · Build · Grow

门户提供模块切换、入口搜索、最近访问、固定入口、首页布局和主题设置。当前版本使用无依赖的静态页面，模块各自运行，原源码和原浏览器存储继续由原项目维护。

## 本地运行

使用 Node.js 24。首次运行时，按 [CodeSprint 接入说明](integrations/codesprint/README.md) 生成 `.work/codesprint/out`。然后在门户目录执行：

```sh
node scripts/build.mjs
node scripts/verify.mjs dist
node scripts/preview.mjs dist
```

预览服务默认只监听 `127.0.0.1:4173`。打开 [工作台](http://127.0.0.1:4173/) 或直接访问 [CodeSprint 训练](http://127.0.0.1:4173/codesprint/)。使用浏览器打开本地源码文件时，CodeSprint 入口也会指向默认 HTTP 预览地址。`--port` 可以选择端口，`--base-path /wu_m1ng-platform` 可以模拟 GitHub Pages 项目站。

如果工作区已有 `.preview/`，可以运行 `node scripts/preview.mjs .preview`，打开包含本地 C++ 工作台的组合预览。

## 当前模块入口

| 路径 | 公开门户 | 本地验证 |
| --- | --- | --- |
| `/ctf/` | 打开现有学习站与公开源码仓库 | 门户验证导航，原站继续维护课程、工具、题解和学习数据 |
| `/cpp/` | 通过浏览器本地保存的 HTTPS 地址打开受限工作台 | 可以将允许访问的静态工作台挂到本地 `/cpp/`，沿用 hash 路由 |
| `/codesprint/` | 直接进入 `CDSPR2.0` 的完整训练应用 | 使用固定提交的 Next.js 静态导出。见 [CodeSprint 接入说明](integrations/codesprint/README.md) |

同时更新公开构建与本地预览时，将 `<workbench-dist>` 替换为获准访问的工作台 `dist` 目录：

```sh
node scripts/build.mjs --pair --local-cpp "<workbench-dist>"
node scripts/verify.mjs dist
node scripts/verify.mjs .preview
node scripts/preview.mjs .preview
```

组装默认使用 `.work/codesprint/out`。可通过 `--codesprint` 选择另一个已导出的目录。CodeSprint 导出必须使用与预览一致的构建前缀。`--pair` 用同一次 CodeSprint 导出验证并更新两个目录，C++ 应用只加入 `.preview/`。仅传入 `--local-cpp` 时单独更新 `.preview/`。重新组装后启动新的预览进程，使它读取新产物的文件清单。公开工作流只上传独立的 `dist/`。

## 检查与发布

- Pages 工作流默认跳过构建和发布。确认随上游导出打包的题目片段可转载后，仓库管理员可以将 Actions 仓库变量 `CODESPRINT_CATALOG_APPROVED` 设为 `true`。启用 **Settings → Pages → GitHub Actions** 后，从默认分支手动运行 **Verify and deploy portal**。工作流构建固定版本 CodeSprint，发布时使用 Pages 返回的实际路径前缀。
- `node scripts/verify.mjs dist` 检查文件清单、链接、CodeSprint 静态资源和部署前缀。验证子路径产物时传入对应的 `--base-path`。
- 浏览器回归脚本为 `node tests/portal-browser.mjs dist`。它需要 Playwright 和可用的 Chromium。可用 `PORTAL_PLAYWRIGHT_MODULE`、`PORTAL_BROWSER_EXECUTABLE` 指向本机已有安装。`node tests/portal-browser.mjs .preview /wu_m1ng-platform` 可额外验证本地 C++ 路由及草稿恢复。

门户的最近访问、固定项、显示设置和自定义地址都留在当前浏览器。项目基线、验收记录和备份保存在维护者的本地工作区。
