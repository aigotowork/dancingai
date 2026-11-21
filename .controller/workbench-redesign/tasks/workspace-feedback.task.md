---
schema: task
status: completed
description: 实现正式反馈处理的紧凑队列、主体、材料和原请求就地核对闭环。
agents: [{"scope":"/home/long/.agentx","generation":"de88b405-d20d-486d-b330-867671858429","participant":{"canonical_name":"kavumo","incarnation_bits":4745315417961346441}}]
---

按[正式批次](../workspace-evolution.delivery.md)、[共同场景](../workspace-design.delivery.md)和[Block/能力设计](../../../workbench/.docs/workspace-blocks.design.md)完整交付 WB-1、WB-4 的反馈内部。拥有 `application/feedback*.ts(x)`、`mutations.tsx`、`handling-controller.ts`、`submission-controller.ts`、`model/feedback.ts` 及反馈专属呈现；其他范围先与 mezu 确认。导航、旧路由和项目源码归 mezu；请及早约定如何从精确 Context 深链打开匹配的材料（明确不匹配或不可读必须保留精确兼容读者）。保留独立处理/人工确认、附件原归属、关联材料自动预览、紧凑单行标题、两种复制、加号上传、Toast、状态语义、同一范围读者不丢草稿或焦点。补齐样本演练之外的真只读、失败、unknown 原样保留、受限计数、追加 create+reply；无新全局审计、无重发。

使用共享 UI；不要重写原 native controller 或搭第二套服务。独立准备反馈范围内的测试与证据，6237 只读，不碰正在跑的监督实例。指出原型差异和服务影响。无须另分派。

当前组合：App 将原 `fromFeedback` 映射为 `feedbackId`，保留 `resource`，传 `contextFallback` 兼容读者。反馈由唯一选中详情读核对显式关系；失效地址不替换为另一条评论或材料。队列、原地址草稿和写操作回执保持独立；关闭材料返回原触发点。验证由此任务运行定向 UI 套件；mezu 持有 6237 宽窄屏及真实服务组合验收。

已接入的反馈内部：
- `ProductFeedback` 保持同一准入/Space 的队列挂载，集合读取最多 200；筛选只报本次载入匹配与覆盖，失败不是空列表。普通状态为待处理/已处理/已解决，自定义值原样保留；人工确认来自独立处理记录。
- 同一评论的 Context 往返只读一次反馈；`linkedFeedbackContext` 核对原显式关联后打开原 `resource`。不匹配/反馈读失败使用 App 的 `contextFallback`；匹配但 lane 不可读仍由同一个精确 reader 说明原地址、原因与返回，不换材料。关闭材料恢复触发焦点与原回复；窄屏保留队列、主体、材料三层，返回队列不丢筛选/滚动。
- `feedback-evidence.tsx` 只读取当前所选附件/Context，关闭会取消在途字节请求；同一读者内已读附件重开/切类可复用。回复材料以原 Response 为读取 owner，父评论仅为返回目的地。
- 回复/状态 unknown 在原主体显示冻结原输入与“核对结果”，not-found/错配保留 unknown，绝不重发；处理与批次保留分步 saved/none/unknown 和独立核对意图。追加按钮与 controller 均需 create + reply。
- `ProductSubmission` 支持移除草稿会话/评论/材料、加号附件、局部失败、完整/部分回执。complete 主按钮使用所选评论及其实际返回会话地址，释放活跃产品草稿；partial/unknown 原批次保持冻结。旧消费者默认保留原 controller 行为（`releaseCompleted=false`），正式局部表单显式开启完成释放。

原型差异与影响：真实覆盖/准入/自定义状态/原回执错误均由原生合同观测供给，未改为原型成功样本；新增未知请求就地核对和材料读取错误为持久局部结果，Toast 仅作提示。没有服务协议、存储或授权策略变更；没有新服务、代理、全局审计或业务写入。只向 6237 做一次无状态 HTTP 可达性读取（localhost 返回 403），未改监督进程、运行数据、资产目录或端口。正式运行访问、真实写入回读及 1440/390 几何/视觉组合仍交给 mezu 的原验收范围。

验证（本轮已执行）：`pnpm exec vitest run --config workbench/test/service-feedback/vitest.materials.config.ts` 17/17；`node workbench/test/service-feedback/run-unified.mjs` 8/8；`node workbench/src/product/model/projections.check.mjs` 通过；`pnpm exec tsc --noEmit -p workbench/tsconfig.product.json --pretty false` 通过；反馈入口 strict compile 通过；改动 `git diff --check` 通过。早期整页类型检查遇到并行 App/Source 的过渡错误，owner 修复后整页通过。UI 场景是实际 React/controller+受控 client，不冒充真实 provider/浏览器写入证据。

模型合并交接：mezu 将上列反馈状态语义、精确深链组合、只读/追加准入及 complete 释放写入 `workbench/.docs/domain-model.md` 的当前应用小节；各调用合同已同步在源码。本任务反馈内部及声明的交接边界完成；正式运行/视觉组合验收与当前模型合并由 mezu 在原批次继续。

独立交付检查：`node workbench/scripts/build-current.mjs --out /tmp/workbench-feedback-kavumo-20261118` 成功，生成 `index.html` 与 `closure.json`，声明和浏览器依赖无 Node/归档入口；构建只写上述新目录，未替换服务资产。Vite 保留现有大 chunk 与重复静态/动态导入警告，不影响本轮闭包通过。最终受影响组件套件仍为 17/17，未启动预览或持久进程。
