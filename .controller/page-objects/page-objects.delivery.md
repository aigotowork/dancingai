---
schema: delivery
status: completed
description: 统一页面对象来源、范围句柄、能力发现和调用，并接入Canvas。
stages:
  integration:
    status: completed
    tasks: [./tasks/object-client.task.md]
  coverage:
    status: completed
    tasks: [./tasks/coverage-refresh.task.md]
---

来源：用户要求各种对象主体通过同一套方案获取句柄和使用，所有接口同源构建。沿用[页面能力提案](../proposals/page-capabilities.md)和[当前模型](../../.docs/designs/page-capabilities.md)，扩展实际对象consumer；不是把业务对象或绘图库实例暴露成任意全局对象。

完成边界：DOM、插桩/本地React、注册Canvas、具名状态来源和冻结资源可通过统一objects入口发现/取得范围句柄，读取和采集复用原provider；组件公开方法复用原operation发现/执行策略。统一句柄验证精确Document、来源及原scope，失效与不支持有稳定错误；原接口兼容。原生oRPC/Zod派生typed client/describe/invoke/schema/docs，Canvas UI/API复用冻结逻辑；真实浏览器验证Canvas与React/Notes及失效分支。仅自有临时服务，不动5432/5446/5447/5542。

首次交付已完成上述边界：新增objects 8个原生方法，当时共143个；六类对象使用同一范围句柄及类型化读取链路。真实Chrome消费DOM、插桩/本地React、状态来源、冻结资源，以及Konva/Fabric对象；公开组件操作继续使用原revision/policy/trace，Canvas PNG与事实经原Notes接纳并保存。异步截图失效、删除/注销、相同局部ID跨场景、foreign Document和导航拒绝均有检查。

验证：三个相关包完整TypeScript编译、浏览器产物构建、客户端/原会话/包外声明29项、Canvas 6项、独立Chrome与真实Runtime浏览器场景各1项通过。根`pnpm generate`及`pnpm generate --check`通过，原生与生成描述均为143方法、objects为8方法。构建只同步自有产物，保留并行工作和5432/5446/5447/5542/5460实例，没有发布或git提交。

后续补齐已完成：新增objects.captureImage、runtime.local.getAtPoint/readBox，当前146个原生方法、Objects 9个；本地React来源按实际业务组件发现，统一对象描述保留同次后代DOM外框。四库真实统一client读取/原命中、JSON+原生图片保存与reload字节核对通过，独立Chrome另验证HTML/local图片与两个同名Counter身份；客户端/原会话/SDK30项、两类Chrome各1项、定向client声明编译、browser构建及根生成一致性通过。缺失Page输出从已验闭包原子恢复，公共exports齐全；没有打包并行iframe半成品接线。详见[补齐任务](./tasks/coverage-refresh.task.md)。

使用及扩展规则见[统一对象文档](../../packages/page/docs/agents/object-handles.md)与[图片机制](../../packages/page/docs/agents/capturing-images.md)，实际范围见[验收说明](../../packages/page/docs/agents/verification.md)，实施细节见本交付Tasks。四库adapter及图片UI原生验证仍归原Canvas交付。Canvas业务方法、自动注册、跨DOM/Canvas映射、永久引用、跨机器部署/生产认证和所有宿主的SPA自动scope恢复不在本次完成范围；iframe外层面板复用本次基础查询，其UI/协作另验。
