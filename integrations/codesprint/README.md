# CodeSprint 静态接入

`/codesprint/` 使用 [CodeSprint CDSPR2.0](https://github.com/cwklurks/codesprint/tree/d7a3889a7a685a3470bd5987fcff24b0d064d9ca)，提交为 `d7a3889a7a685a3470bd5987fcff24b0d064d9ca`。门户只组装它的静态导出。原项目的编辑器主题、训练界面、题目和浏览器存储仍由 CodeSprint 管理。

## 构建本地预览

准备 Node.js 24 和 Bun 1.3.10。将锁定提交的源码独立检出到门户的 `.work/codesprint`，或将对应源码包解压到该目录，使 `package.json` 位于 `.work/codesprint/package.json`。以下命令从门户根目录开始。

```sh
cd .work/codesprint
bun install --frozen-lockfile --ignore-scripts
cd ../..
node integrations/codesprint/prepare.mjs .work/codesprint
cd .work/codesprint
bun scripts/build-snippets.ts
node node_modules/next/dist/bin/next build
```

默认构建路径为 `/codesprint/`。GitHub Pages 仓库子路径部署时，在调用 `next build` 前设置 `PORTAL_BASE_PATH`，例如 `/wu_m1ng-platform`，并让门户用同一前缀。生成 `out/` 后回到门户根目录，运行 `node scripts/build.mjs` 生成完整门户。子路径构建时额外传入 `--base-path /wu_m1ng-platform`。片段生成只处理暂存目录中的现有题库快照。

适配器接受 `.work/` 下的已安装源码副本。它启用 Next.js 静态导出，复制锁定依赖中的 Monaco 浏览器资源和许可文件，并加入随门户主题显示的导航条。编辑器主题仍由 CodeSprint 自己管理。暂存产物中的 Monaco AMD 入口兼容锁定加载器的导出格式，浏览器直接从站内加载编辑器。

## 浏览器验收

在装配好的静态预览中运行以下命令，地址替换为实际 CodeSprint 预览 URL。Playwright 可使用安装的 Chromium，也可用 `PORTAL_CHROMIUM_EXECUTABLE` 指向已有的 Chromium 浏览器。

```sh
node integrations/codesprint/smoke.mjs http://127.0.0.1:4173/codesprint/
```

测试关闭外部网络资源，验证同源 Monaco、C++ 练习完成及计分、IndexedDB 结果在刷新后的保留和返回门户导航。
