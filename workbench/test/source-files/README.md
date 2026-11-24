# 开发源码文件页验收

根目录先完成 API、Page 构建及独立 Product 候选构建，再运行：

```sh
SOURCE_WORKBENCH_CANDIDATE=/absolute/product-build node workbench/test/source-files/preview.mjs
node workbench/test/source-files/browser.mjs
```

预览使用独立临时目录，默认端口 6289，所有反馈写入该目录。`SOURCE_PREVIEW_PORT` 可换端口；`SOURCE_PREVIEW_STATE` 选择预览状态记录；重启时设置 `SOURCE_PREVIEW_REUSE=1` 使用该记录的原数据。当前原文 fixture 仅用于验收，不进入产品默认值。浏览器验证正式 Product 页目录→源码→反馈附件→提交，以独立公开客户端回读原 Source 实例、路径、版本、摘要及字节。浏览器在 1440/390px 留图到命令输出的临时目录。这个场景只应使用本脚本新建的临时来源。需已安装 `/usr/bin/google-chrome`。

底层验收：`node --test packages/api/test/hosted/source-files.test.mjs workbench/local/test/source-files.test.mjs packages/vite-plugin/test/service-source.test.mjs`。Page 源码位置提交与丢失回执恢复：`node --test packages/page/test/source-feedback.test.mjs`。真实发布构建私有 Source Map 与 Workbench 定位：`node examples/test/verify-source-builds.mjs`。
