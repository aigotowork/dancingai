# Portable UI 的公开依赖闭包

所属合同：`@dancingai/feedback-ui/current-files` 的正文/材料展示；关联 [Workbench Task](../../../products/.controller/inspection-unified/tasks/workbench.md)。

当前 Workbench 无 local-root、registry、旧历史宿主入口，也不构造 LocalFeedbackRoot。固定候选 `inspection-unified-kazume-candidate-2/service-build.json` 的实际浏览器闭包仍包含 API `dist/local-feedback/{client,resource-transfer,validators}.js`；来源是共享 public UI barrel 的材料辅助依赖。因此“旧宿主入口退出”不能表述为“解析闭包不存在任何 local-feedback 模块”。

本 Task 不修改共享 UI/API 边界或再建一份材料展示。若领域 owner 后续精简依赖，应在公共 UI 导出面拆分 portable 材料能力并由现有调用者消费；当前可调用合同和产品采用不以该精简为前提。
