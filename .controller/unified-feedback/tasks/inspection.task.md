---
schema: task
status: completed
description: Inspection Issue 迁移到共同反馈事实与类型化证据，保留旧协议和数据读取。
---

贡献于[交付](../unified-feedback.delivery.md)，依据[模型](../../../.docs/designs/unified-feedback.md)。负责 packages/inspection、packages/inspection-contracts、packages/api/src/inspection 的 Issue 领域、持久化和兼容投影及定向测试。实际业务意见/状态使用公共 Annotation 内核，原 Issue 只作兼容投影或历史材料；保留采集范围、时间、证据覆盖、修订、并发和请求恢复。需要明确旧持久数据的非破坏兼容读取/显式迁移路径，不能仅添加未被调用的 mapper。package manifests/build order 变更交给 kanoza 汇总。

## 执行（unified-feedback-inspection-nikaze）

当前决定：复用 Feedback 的 `FeedbackRecord<FeedbackAnnotation>`；`metadata.status` 是唯一处理状态。Inspection 保存类型化、不可变采集 Context 与原始版本/时间，Issue 仅作兼容 DTO。Runtime store 和 retained memory authority 均使用该表示；文件/SQLite 序列化兼容读取旧 Issue 并写共同记录，不改旧请求结果。公共 Feedback model export 和依赖/构建顺序由 hinu/kanoza 提供。当前 CBM 仅索引另一 checkout，以下定位以源码为准。

验证场景：旧记录往返不丢身份/修订/证据；canonical 持久记录无第二状态；resolve/reopen 和 stale revision；相同请求恢复；会话切换与 retained scope/资源保留。定向测试和 /tmp 类型检查，根构建由 kanoza 集成。

已实现：共享可执行 envelope + retained Context schema；Inspection aggregate 委托 FeedbackAnnotationState；Runtime canonical store、bus.getAnnotation/handleAnnotation；retained canonical memory/file/foundation/SQLite、事务读写和原 Issue 历史投影。处理 Response 保留所据 Annotation/revision，target/context/原图片 Resource 与旧 byte reader 使用同一身份。旧独立文件 read 不改写；下一次成功提交写 canonical，foundation/SQLite 支持混合旧 payload；旧收据保持原 DTO。

原 Issue 二态协议将 addressed/custom 等未关闭状态投影 open；exact status 由 common read 提供。native handling 用共享 report/confirm/reopen guards；legacy resolve/reopen 作为兼容命令。泛型 Feedback facade 不自动接管 Runtime 地址/生命周期，Host 必须绑定拥有 scope 的 read/handle ports，不能复制出第二个可写状态。此消费者接入边界已发 kanoza。

已执行首轮：5 个既有 scoped 文件 / 24 tests 通过；新的 Runtime/真实文件/SQLite 5 个回归通过。正在完成 logical legacy ID/custom status 回归、最终定向 capture/retention 组合和 /tmp source typecheck。没有 root/dist 写入。依赖只需 inspection-contracts -> feedback；根顺序交 kanoza。

追加一致性修正：server capture receipt 导出前冻结 Runtime 原 Annotation 的处理权限；该副本只保留 immutable capture/replay，不再充当当前反馈。未知/拒绝留存不被当成功，仍保留原证据等待原请求核对。服务端 native read/handle/reply 只路由 retained authority。新增原生 oRPC/Zod 三操作、Runtime handler、授权 storage/live service adapter 与契约派生 client。

公开消费者完成：inspectionContract 三方法 get/handle/reply；契约派生 InspectionClient/API SDK 无独立注册表。Runtime lifecycle 注册；server IssueRpcApplication 截获并经授权 live/storage adapter 委托 retained authority；service.live native methods 可按存储 binding 离线消费；read-only retained reader 新增 common read。Response 支持稳定 ID、原意见/回复 ancestry、现有材料和新增 URI/data URI Resource，复用同 ID 不同内容拒绝；追加回复递增 aggregate revision 不改 status，防止旧处理依据关闭新讨论。

可选 canonical capture receipt 传原业务记录、Responses、Resources 与 retained typed Context；旧严格收据仍可读。Runtime handoff 后 current getter 不再返回历史状态，兼容 getter 仍读 immutable capture；已派发/未知不自动恢复第二 writer。任何 freeze 都不等于持久化成功。实现/消费者/迁移细节见 packages/inspection/docs/runtime/core/issue-timeline.md。


## 完成交接

执行者 unified-feedback-inspection-nikaze；接收者 kanoza。最终 /tmp source-alias TypeScript 检查通过；19 个 scoped test 文件、134 tests 全部通过（`/tmp/inspection-unified-final-tests.log`）。覆盖 legacy 无重写读取、file/SQLite canonical 持久化和跨事务回复、原始 receipt/stale/scope/retention、共享 native workflow、public typed caller/handler 注册、材料回复 replay/冲突/ancestry、capture handoff/freeze 与共同事实 seed、原始图像/参考图/组合 sampling restart。完整 root build/生成/跨包验收由 kanoza 负责，未作为本任务已执行证据。

仅 contracts 新增 Feedback 依赖；kanoza 已接收依赖和顺序并独占 shared dist build。没有修改 Feedback/feedback-service、root/manifests 或运行数据。source 已在共享 workspace，无需 cherry-pick。现有 Runtime/retained 实例保持自己的生命周期；generic file facade 不建立第二 writable model。无本任务遗留实现项；Delivery 的最终集成和部署读取/写入顺序仍归 kanoza。
