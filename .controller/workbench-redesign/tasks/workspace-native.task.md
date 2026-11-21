---
schema: task
status: completed
description: 实现开发工具的在线文档到组件状态和源码、允许时携材料发起反馈的实际链。
agents: [{"scope":"/home/long/.agentx","generation":"de88b405-d20d-486d-b330-867671858429","participant":{"canonical_name":"magizo","incarnation_bits":4745315418669897360}}]
---

依据[工作区设计 WB-3](../workspace-design.delivery.md)和[Block/能力方案](../../../workbench/.docs/workspace-blocks.design.md)，拥有 `application/native.tsx` 及新专属 Native 模块/样式、必要的 `service-feedback/native-transport.ts` 接线。可阅读原组件/状态/源码公共协议，复用可行能力，保证连接代次、唯一 Space→Project 准入、能力、迟到请求、选择/返回、本地空和连接失败。Native 发布仅在明确目标 Space 和允许带出的内容有依据时启用，通过原 FeedbackDraft 及附件进入反馈；缺映射/策略保持只读，绝不把远程读冒充固定 Context。若默认本地挂载可以从既有同源宿主合同取得明确证据，提出给 mezu 评估；不能从同源地址推导授权。若协议变动必要先对齐 owner，别碰 App/反馈共享编辑文件。无须再分派；用 6237 只读和定向协议/边界验证。不得另启实例、污染数据或重启进程。


## 已实现

WB-3现接通在线文档→组件树→源码位置/具名状态→显式字段选择→普通JSON附件→现有ProductSubmission。canonical Page组件reader负责树分页、展开和组件读的slot freshness；NativeSession负责原project/session/connectedAt与连接代次，前后复核原会话，切换或撤回会丢弃旧结果。状态只在有hook-state且用户读取时派发；组件卸载清除可用材料。local直接发现，认证模式仍要求独立凭据及唯一映射。连接失败、拒绝、空列表和原文档失效分别呈现。

mezu #260460扩展了默认local发布链，#260725给出五处共享写窗口；已完成并释放，未改App/反馈共享编辑文件或duluza的读取函数。精确增量：
- feedback-service/schema.ts：local inspection新增可选feedbackExport（真实projectId、spaceId、identity/state/source字段集合）；旧无策略响应仍有效。
- feedback-service/provider.ts：仅discovery投影在目标Space获准create时公布策略。
- hosted/binding/service.mjs：仅显式local opt-in，从宿主实际project及Feedback space配置拼策略并检查字段。
- hosted/binding/local-service.mjs：专用createDancingAI默认显式供给三个字段。
- hosted/binding/index.d.ts：复用原生discovery类型公开opt-in。

Native私有实现为application/native.tsx、native-session.ts、native-inspector.tsx、native-feedback.ts及native.css；service-feedback/native-transport.ts补当前Space准入、拒绝分类及认证连接代次检查。每个材料动作从当前已读reader值开始，复核原连接、选择、policy和create后同步冻结。未选源码时不带组件摘要/Hook中的源码位置；附件保留server/project/原session代次/component/目标Space/采集时间与覆盖限制。新选择不改已生成附件；准备中切换/撤权不能落入草稿。普通Feedback服务仍执行create grant和原请求处理。

## 验证与交接

- API源码：pnpm exec tsc -p packages/api/tsconfig.json --noEmit --pretty false，通过。
- Product：pnpm exec tsc -p workbench/tsconfig.product.json --pretty false，通过（已使用自然构建后的新API dist）。
- node --test workbench/test/service-feedback/native-boundaries.test.mjs：8/8通过。包括旧discovery/无策略/错项目/撤create、认证唯一映射及独立凭据、原会话代次、迟到组件结果、字段隔离、准备中撤销。临时真实Feedback通过原submitFeedback与readAttachment回读原JSON，未启动listener，测试数据及编译临时目录已清理。
- Chrome：WORKBENCH_TEST_FIXTURE=1 WORKBENCH_TEST_EXPORT=1 WORKBENCH_TEST_ENDPOINT=http://192.168.2.178:6237/dancingai/ WORKBENCH_TEST_SPACE=dancingai-development CHROME_EXECUTABLE=/usr/bin/google-chrome node workbench/test/service-feedback/native-readonly.browser.mjs，通过。浏览器路由内供给实际Native组件及显式模拟Runtime，无网络写入；覆盖空文档、源码位置、状态、卸载、能力缺失、迟到源码、字段选择→附件→原草稿、390px与返回。此前无策略只读fixture也通过。
- 最初真实6237只读discovery/list_sessions成功：local、一个Space、0文档且无当时的发布策略。随后原dev进入构建/不可读窗口，本人未重启、另启或写入实例。

边界：源码合同只提供位置，未读取或声称持有运行构建文件正文；无远程截图/组件操作/固定Context。只有明确local策略及当前create的同一目标可带出字段；认证/旧provider/缺策略均只读。当前Workspace改动未提交为独立commit。mezu #260991接收最终组合、真实6237 Runtime与宽窄验收及统一合同/OpenAPI/Agent docs生成；这些不属于本Task已执行证据。
