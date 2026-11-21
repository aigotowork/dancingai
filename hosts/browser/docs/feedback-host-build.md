# 独立采样与 Native 构建

`scripts/build-feedback-host.mjs NEW_OUTPUT` 必须再指定 `--capture-preview` 或 `--native-current`。省略模式、同时指定两种模式、旧 `--native` 和未知参数都会在创建输出前拒绝；已有输出也拒绝覆盖。包脚本分别是 `build:capture-preview` 和 `build:native`。

| 用户工作 | 当前入口 |
| --- | --- |
| 无 Project 的选文、元素、许可视口/区域截图、隐私遮挡与未保存正文 | `--capture-preview`；原 background → isolated content-script → review-view 保持，权限仍仅 activeTab/scripting |
| 查看冻结本地片段；按显式已有 association/target/revision 阅读供应的历史和选择当前候选 | 预览 `src/index.js` 的 `createBrowserSource/createBrowserHistory/createBrowserNavigation/startBrowserReview`；不获取 provider，不隐式保存 |
| 保存网页反馈、材料、读取意见、回复与处理状态 | 普通 Browser 的[文件反馈](file-feedback.md)，单独选择现有目录；无需旧来源登记 |
| 组织成员、明确提交与阅读固定分享 | 当前 Workbench 的公共 current-files/sharing 功能；[实际采用](../../../products/.controller/inspection-feedback-experience/handoffs/sharing-experience.md)拥有证据，不声称 Browser 原按钮协议兼容 |
| 查询原 Browser 本地未知、回执与历史附件 | 设置中的[旧资料与原操作核对](legacy-recovery.md)；原本地状态和 provider 观察分开，读取不重发 |
| 原 Native 当前文件保存、读取、资源与原 Product plan 核对 | `--native-current` 输出 current-view 与 legacy-recovery，使用原固定 native 身份和各自显式配置 |

预览的 `extension/project-capture.js` 名称来自原公共 Chrome 采样合同，内容只有原文档采样/显式导航；名称不代表 Project 写权限。`feedback-host/capture.ts` 继续消费公共 `@icomment/sources/browser/chrome`，不复制采样或权限策略。公开 page entry 显式列出纯采样/历史/导航出口，不再 wildcard 导出 Project history/session。

旧 Project worker/view/html 不进入任何当前 builder。旧源码与专属测试的精确归档由 archive owner 承接；混合 feedback-host 目录、采样宿主、current/recovery 和 native-runtime 不能整包移动。构建写入 `host-build.json`，区分解析输入和实际输出字节；未输出的旧 public 模块不算运行依赖。

有限检查：`node --test apps/browser/test/feedback-host-build.test.mjs` 验证模式拒绝、两种真实构建、输出闭包、权限/身份保留，以及受控 DOM 下公开 Capture 的冻结事实与释放。它不启动 Chrome，不证明截图或 installed native lookup；原独立 Capture 与 Native/MV3 实证保持各自历史范围。
