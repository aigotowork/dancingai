---
schema: document
status: active
description: 隔离首版的实现边界与后续收敛路径。
---

# 首版及演进

第一版在 `examples/object-inspection`。独立内核不导入框架或现有Canvas实现；Konva桥接adapter单向复用原Canvas adapter。实验不被现有runtime导入；同一个演示consumer使用Konva桥接provider和无视觉的地图数据provider。现有5432/5460实例和Page合同保持原归属。

## 选定范围

- 类型合同、可撤销注册、范围化身份、有界对象查询、JSON观察、跨来源关系解析。
- 按对象发现几何、高亮、截图和显式方法；异步结果校验和写入未知结果明确处理。
- 已有Konva场景真实点选、自己的overlay高亮、整画布PNG和角色移动；地图配置的读取、循环/共享关系导航。
- 独立页面及可下载观察/图片，证明consumer无需按框架分支。

不在首版接管现有Inspection UI、Notes或服务端；不交付Cocos、Konva/Fabric正式迁移、React映射、事件订阅、远程RPC、图数据库或任意代码执行。数据导出是实验观察，不称作已发送到反馈。

## 后续顺序与进入条件

1. 本轮验证独立对象协议能解释可视与非可视对象、真实能力以及失效。
2. 在已验证的Konva实验桥接基础上，为Fabric补桥接adapter，复用原实例/截图，不复制引擎实现；确认对象identity、坐标和scope能无损表达。
3. 与原Page objects合同owner合并确认后的语义，继续原Zod/oRPC及生成链，避免并行正式API。新provider走注册扩展，现有入口兼容。
4. 用同一consumer桥接现有树/属性/能力UI，再接原Notes冻结资源，验证截图、保存恢复和原请求核对。
5. 按真实消费者扩展Cocos、自定义renderer映射、订阅/diff与跨文档/跨进程。

迭代时先记录模型不匹配与真实证据，再修改合同；不为单个框架加隐藏特例。每批只声明实际版本/consumer验证过的支持。

## 本轮证据

Konva 10.9.1实际消费验证通过：新旧对象id/属性相同、命中复用且阻断业务点击、同PNG原字节、真实移动、非视觉对象能力隐藏、跨来源循环导航、未解析关系、注销重注册旧ref拒绝及删除失效。TypeScript独立检查和7项内核测试通过；真实Chrome桌面/390px验证完成，页面无横向溢出、无pageerror。报告与界面记录在`.local/object-inspection/`，命令见示例README。

首版UI为来源对象列表、属性和关系跳转，不把一般关系图强制展开为树。原Konvacontains边仍可导航。坐标为当前viewport CSS像素；截图默认按选中对象轴对齐外框裁剪原场景图片（保留背景/遮挡、裁去画布外部分）；整场景使用显式captureScene能力与独立按钮。不是透明节点导出。

执行状态见[首版任务](../../../.controller/object-inspection/tasks/prototype.task.md)。

后续对象截图修正：`capture.browser.mjs`实际验证默认对象裁剪、显式原整图、旋转、stage变换、CSS缩放、分组、边界截断及完全画布外拒绝；裁剪与对应原场景区域逐像素一致，默认角色78×66，而整场景520×320。独立tsc与原7项内核检查通过。

独立UI与本轮完整性阶段已完成，见[界面当前支持](interface.md)与[整体检查](completeness.md)。新增Konva独立透明PNG为可选能力，多材料与结构视图仅在实验目录；不改变已有Page/Canvas正式入口。
