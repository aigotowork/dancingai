---
schema: delivery
status: completed
description: 新提交反馈的 DOM 锚点采集、服务页面查询及原页面回看闭环。
stages:
  implementation:
    tasks: [./tasks/page-feedback.task.md]
---

来源：[用户接受的方案](../proposals/page-feedback.md)、[设计](../../.docs/designs/page-feedback.md)。单个贯通任务拥有合同、存储查询、Page 集成与真实消费者验证，不额外拆分审批或部署。

完成标准：明确选中唯一 DOM ID 后反馈保存，刷新同一页面后圆标可打开原意见；状态取自原意见。换页/ID重复/元素删除无标，普通无锚点提交兼容；files/SQLite 保留查询覆盖与现有服务空间授权。只用临时数据，不更新运行服务。

已完成上述闭环及HTML/确认单根React采集。80项相关Page/React/API测试、浏览器8条实际流程、分发边界和生成合同检查通过；证据、可复跑命令和执行范围见[实现Task](./tasks/page-feedback.task.md)。当前支持与限量、精确URL、本地SPA重新连接等边界以[设计](../../.docs/designs/page-feedback.md)为准。隔离预览保留给用户评审，未向既有实例部署。
