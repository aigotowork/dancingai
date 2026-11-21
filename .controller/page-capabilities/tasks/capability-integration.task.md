---
schema: task
status: completed
agent: lili
description: 把公共能力客户端接入实际 Page、原编辑器和 provider。
---

范围与合同见[模型](../../../.docs/designs/page-capabilities.md)。负责本地 Page 和 Runtime Page 的实际挂载、释放、HTML/Runtime 采集、CSS 观察/预览、Notes 操作、资源及面板端口。Notes 操作必须复用唯一 session owner；不创建第二个编辑器绕过跨宿主所有权。

已接入实际 Workspace：HTML、原 Runtime scope 与 49 个页面 session procedure、本地 React observer、原 CSS lease、原 Console reader、原 Feedback 连接及原面板交互端口。多宿主发布能恢复之前存活的 client；保留旧 runtime/feedback 槽。释放和导航撤销旧能力，冻结笔记继续由原 owner 保存。

Notes 从 Page Session 经原 MessagePort/coordinator 派发到唯一 Composer/Ideas owner。补齐编辑版本冲突、输入冻结、同 ID 核对/确认、只读请求独立预算、Ideas 切换安全保存与串行版本重查、删除最后一项的原子替换。成功提交后的空想法切换回来仍保留已消费标记，避免重新提交。

Resources 保留冻结 lane 和附件，UTF-8 文本与 base64 字节分块有界；本地导入不隐含添加或上传。真实浏览器已走通 React/HTML/Console → Notes → flush → IndexedDB 重挂载恢复；CSS 后续页面更改在 reset/release 时保留。边界及尚无 provider 的目标见[模型](../../../.docs/designs/page-capabilities.md#条件供给与后续目标)。
