# 独立采样与 Native 构建

从仓库根执行，先按[维护地图](../../../.docs/maintenance.md#命令与验证边界)准备公共包。为每种 profile 使用尚不存在的输出目录：

```sh
node hosts/browser/scripts/build-feedback-host.mjs /absolute/new-capture-preview --capture-preview
pnpm build:hosts feedback-native
node hosts/browser/scripts/build-feedback-host.mjs /absolute/new-native-current --native-current
```

省略模式、同时指定两种模式、旧 `--native` 和未知参数都会在创建输出前拒绝。两种构建都不覆盖现有输出，也不进入[默认浏览器 ZIP](../README.md#下载并安装)。

| 用户工作 | 当前入口 |
| --- | --- |
| 无 Project 的选文、元素、许可视口/区域截图、隐私遮挡与未保存正文 | `--capture-preview`；原 background → isolated content-script → review-view 保持，权限仍仅 activeTab/scripting |
| 查看冻结本地片段；按显式已有 association/target/revision 阅读供应的历史和选择当前候选 | 预览 `src/index.js` 的 `createBrowserSource/createBrowserHistory/createBrowserNavigation/startBrowserReview`；不获取 provider，不隐式保存 |
| 网页服务反馈 | 使用[默认浏览器入口](../README.md)唤起 Page，并选择现有反馈服务 |
| 保存本机文件反馈、读回原记录和材料 | `--native-current` 的 [current-view](../../feedback-native/docs/current-native-session.md)，显式选择已配置的原目录 |
| 核对原 Native Product plan 与回执 | `--native-current` 的 [legacy-recovery](../../feedback-native/docs/original-recovery.md)，沿用原宿主身份和明确配置的关闭副本 |

预览的 `extension/project-capture.js` 名称来自原公共 Chrome 采样合同，内容只有原文档采样/显式导航；名称不代表 Project 写权限。`feedback-host/capture.ts` 继续消费公共 `@icomment/sources/browser/chrome`，不复制采样或权限策略。公开 page entry 显式列出纯采样/历史/导航出口，不再 wildcard 导出 Project history/session。

旧 Project worker/view/html 不进入任何当前 builder。旧源码与专属测试的精确归档由 archive owner 承接；混合 feedback-host 目录、采样宿主、current/recovery 和 native-runtime 不能整包移动。构建写入 `host-build.json`，区分解析输入和实际输出字节；未输出的旧 public 模块不算运行依赖。

有限检查：`node --test hosts/browser/test/feedback-host-build.test.mjs` 验证模式拒绝、两种真实构建、输出闭包、权限/身份保留，以及受控 DOM 下公开 Capture 的冻结事实与释放。它不启动 Chrome，不证明截图或系统已注册 Native 宿主；原独立 Capture 与 Native/MV3 实证保持各自历史范围。
