---
schema: task
status: completed
agent: workbench-uiux-contract-vune
description: 对真实项目从采集提交到新Workbench的数据链进行原生合同与材料关联审查并修复模型映射缺陷。
---

见[流程审查交付](../workflow-audit.delivery.md)。拥有model及原生合同语义审查，不重复运行写入/完整suite。先与zelamo确定观察要求，再消费真实网络请求、回执、独立读取与视图投影。核对项目/服务/空间身份，Feedback/Annotation/Response成员和顺序、Context来源/时间/可用侧面、图片实际媒体/尺寸/bytes、资源引用/权限和partial/unknown语义。覆盖切换项目服务后读取/草稿/回执隔离、复制内容是否完整且与原值一致。

列出caller→native请求→返回/存储→SDK读回→view→UI材料使用的关键字段关系，区分已有合同缺失、mapping损失、UI未呈现和provider未配置；不为适应画面编造类型。发现model缺陷直接修，跨包或application问题交其owner集中修。保留原证据及失败，不子委派。书面数据结论放`workbench/product-preview/evidence/workflow-audit/data-review.md`，更新必要原生模型文档并向lope报告场景覆盖与实际缺口。

交付：[数据审查](../../../workbench/product-preview/evidence/workflow-audit/data-review.md)。两真实隔离项目原提交→freshSDK→当前model→实际UI材料；两成员顺序、非空Response自有75字节材料、显式verification原basis/choice与record/status两步saved、fresh resolved事实均核对通过。本机Source保存/conflict/readonly/unknown→lookup与固定History原版本/BOM/CRLF bytes已实际配置验证。D1–D8交各owner修复并记录分层证据，A→B→A原主体/草稿恢复、失败复制Escape焦点已实测通过；没有我方业务写入或全suite。

typed Mock因FeedbackClient新增两material方法产生的兼容缺口已最小补齐：独立clipboard发布明确failed/无Resource，独立readMaterial明确不可用，绝不假成功；既有Feedback/Context/Reply供给保持。`node workbench/src/service-feedback/feedback/feedback-mock.material-compat.check.mjs`的实际showcase严格声明与有限拒绝/lookup/scope/reset/dispose检查通过。全CSF联合声明另遇已安装Storybook自身d.ts错误，记录为依赖检查限制，没有改skipLibCheck或声称通过。

数据范围无实质未决问题。长basis窄屏呈现最终重验、跨宿主Runtime身份及最终prod构建由原owner/父交付收尾；不将本Task完成等同父交付完成。真实HTTP actor与受托author、固定History非本轮生成、原locator失败后不重发等事实均保留在报告。
