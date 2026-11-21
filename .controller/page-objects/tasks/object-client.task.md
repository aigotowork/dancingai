---
schema: task
status: completed
agent: lili
description: 原生统一对象合同、真实provider路由、Canvas材料复用与浏览器消费。
---

贡献于[统一对象交付](../page-objects.delivery.md)。原生方法和字段由Page合同与Inspection Canvas schema拥有，设计合入[页面能力模型](../../../.docs/designs/page-capabilities.md)。

设计决定：来源发现→有范围的JSON句柄→对象观察/冻结→可用方法发现→原策略调用。句柄是引用，不是授权token或业务实例；来源表示一个原provider/scene/generation。对象操作保留原领域语义，不能用函数名任意执行。现有领域client保留专门能力，不复制第二个可编辑方法registry。状态和资源可参与发现与读取；编辑、CSS lease、Notes持久保存仍归原领域接口。

验证问题：同名/同局部ID跨场景不串用；旧scope/删除/注销/导航不能读新对象；异步截图后对象失效拒绝；Canvas无操作时拒绝而非空成功；原组件revision/policy结果保留；材料经原Notes保存读回。读取预算、过滤及截断必须明确。

## 实现与设计收敛

- 原生`objectContract`新增8个procedure，统一入口`page.objects`及同对象别名`window.dancingai.objects`；六类kind为html、component、local-component、canvas-object、state-source、resource。
- 句柄采用kind/documentId/sourceId/scopeId/id。来源解析保留原HTML provider、Runtime session、local observer、Canvas注册与state context generation，不缓存业务实例，不跨Document解释ID。状态来源发现失败保留gap，未接入的操作明确unsupported。
- `read`按kind判别并复用原输出schema；Canvas node/detail/library值由Inspection contracts的Zod声明拥有，adapter类型从其派生。`getOperations/invokeOperation`保留原component revision、参数校验、确认、policy与trace；没有第二份操作schema。
- `capture`返回原Notes resource input，通用JSON包装为handle/capturedAt/observation；Canvas UI/API共用`captureCanvasResource`。原UI格式保留，异步结束复核原对象；像素不可用保留事实和gap。
- `query`每页最多200，HTML原清单最多1000、Canvas最多2000，原生预算与offset新观察的限制写入文档；不推断跨来源亲子关系或原子快照。资源句柄读取元数据，字节继续走原resources方法。
- 合同导出保留有名的domain/objects类型边界，避免TypeScript声明推导过大；原operation参数通过原shape派生并保留refinement，兼容Zod4对已refine对象的限制。JSDOM测试先建立真实realm再加载React，避免与并行Composer JSX更改的模块初始化顺序冲突。

## 验证与消费者

1. Inspection contracts、Inspection、Page完整TypeScript编译到自有`/tmp/lili-objects-*`目录通过；仅以暂存文件重命名方式同步本任务模块，未清空共享dist或覆盖并行Composer/iframe产物。
2. `pnpm check:page-client` 29/29通过，含包外SDK声明、原Notes/Session及3项新增对象场景。新增场景覆盖同局部ID跨场景、foreign Document、删除、注销/重注册、异步截图撤销、导航、不支持的操作和无像素事实保留。
3. `pnpm exec vitest run packages/page/test/canvas.test.ts --environment jsdom` 6/6通过，验证原Canvas冻结路径与Notes派发边界。
4. `PLAYWRIGHT_CHROME_EXECUTABLE=/opt/google/chrome/chrome pnpm verify:page-client` 1/1通过，包含本地React统一句柄读取与unsupported operations；`pnpm verify:page-agent`在相同Chrome设置下1/1通过，包含真实Vite/API/WS/React、状态/资源句柄、Konva/Fabric命中/PNG→原Notes、objects公开组件操作、删除/注销和原重连/HMR/导航。无pageerror。
5. 浏览器ESM/global及API同版托管产物构建通过；运行中的5460模块导入恢复，四库原adapter验收由原Canvas交付记录。根`pnpm generate`与`pnpm generate --check`通过，生成143个方法；native import/projection检查确认8个objects方法且输出与原生描述一致。

使用机制已写入[统一对象文档](../../../packages/page/docs/agents/object-handles.md)，由[Agent目录](../../../packages/page/docs/agents/README.md)、[当前模型](../../../.docs/designs/page-capabilities.md)及根artifact map索引；[验收文档](../../../packages/page/docs/agents/verification.md)区分前一阶段独立agent探索与本次Objects自动化。9个修改文档的相对文件链接检查通过。

边界：没有新增Canvas业务operation、自动注册、跨DOM/Canvas映射、永久句柄、跨来源原子读取、跨机器部署/生产认证或SPA自动scope重建验收。Objects浏览器用例逐库覆盖Konva/Fabric；Pixi/Three复用同一Canvas路由，其原adapter证据归原交付。未更改用户运行端口、数据或profile，没有发布或git提交。
