# 文件意见适配

`index.ts` 导出 `FeedbackWorkspace`、`feedbackModule` 和原 props/selection 类型。正文、回复、独立状态、附件与恢复复用公开 `@dancingai/feedback-ui`；本层仅组合局部呈现、精确地址和原 API。

Host 注入已绑定的 `LocalFeedbackClient`、对应 root 和 admissionKey。根、目录或连接变化时撤回旧 grant、卸载组件并重新绑定。完整 carrier/key 与来源共同定义意见身份；同名编号不合并。

`href/onSelect` 控制宿主导航，`related/returnAction` 是普通展示槽位。原 scope 的草稿和 unknown 不重定向；导入、关联和回复由公共领域 owner 保存独立结果。专用运行材料关系已退役。真实文件与准入检查见 `test/integration/host.test.mjs`。
