---
schema: task
status: completed
agent: lazu
description: 统一全局Inspection门面与第三方provider注册发现，兼容Page已有JSON别名。
---

用户已接受设计并授权推进。依据.docs/designs/object-inspection/global.md与正式objects合同。维护Inspection objects/client namespace与安装接入；不改UI、Notes。发现Page已有根objects是JSON接口，native正式入口固定inspection.objects，不因加载顺序改语义；保留Runtime旧访问。复用Document内核，不新建第二份对象目录。

执行：先定义版本校验、描述元数据和订阅，再实现懒全局门面/扩展独立借用，接Runtime，验证Page互操作。场景/状态/拒绝分支见设计表；编译和实际Chrome验证后更新结果。不重启5432/5460/5462；目前kanoza已释放Inspection shared输出构建，可以隔离编译后更新明确owned输出，保留其他并行产物。


## 已交付

- 正式 `ObjectInspectionFacade` 和唯一 `DancingaiNamespace` 归objects/browser所有；client与Page通过原有声明合并扩展自己的slot，包外TS已验证。新native入口固定inspection.objects，不改变既有Page根objects JSON语义。
- `defineObjectInspectionProvider`接受v1/旧无版本provider，校验版本、必需/可选方法、非空有界id/label，不执行属性getter；固定注册标识与方法、保持原实现this。原内核register同样使用它，内置和第三方无第二套注册规则。浏览器扩展入口拒绝内置保留ID。
- `defineObjectDescription`约束方法名来自真实对象接口；native.describe()与inspection.describe()使用同一符号协议自描述，无read/invoke或eval层。
- `registerObjectInspectionProvider`独立持有publication与Document注册寿命；全局register走同一条路径。Runtime先/后打开均可发现。已有订阅者时，后来的Runtime公开API会立即登记并产生真实事件；冷安装保持懒加载。
- registry注册/注销/disposed订阅、提交后通知和订阅异常隔离。任一工具highlight清理失败仍释放其他资源，注销借用不调用业务destroy。
- Document借用新增isCurrent，检测URL变化后失效不可复活；旧原生入口在已观察到的URL往返后仍拒绝，门面可重建新范围。未拦截history去推断未观察到的中间状态。
- Page publication最小接入同一global借用，覆盖纯组件、脚本和插件Page-only模式。UI/Notes未修改；旧UI本轮尚未迁移消费自定义provider。
- 实际示例examples/object-inspection/injected-adapter.ts实现非视觉来源、关系、原生service/state和typed describe，无Runtime/服务/UI要求。

## 验证与交付

- Inspection、Page及example严格tsc通过；包外正式exports的JS和声明消费通过，包括client/Page namespace增强、原生实例===、注册事件、无Document拒绝、描述方法名拼错的编译期拒绝。证据.local/object-inspection/global-consumer-report.json。
- 48项scoped测试通过：global9、objects7、React observer7、React operation23、Page publication2；实验原有15项通过。
- Chrome global-registration.browser.mjs通过两种Page/扩展加载顺序，Runtime后打开事件、晚注入来源、独立借用、原对象调用、旧句柄失效、JSON/native分离与退出清理。证据.local/object-inspection/global-registration-report.json。
- Chrome global-script.browser.mjs用正式自包含script产物与独立第三方ESM两份实现，正反顺序、纯本地无Runtime、工具卸载后扩展存活、最后清理全部通过。遵循Page既有microtask最终释放边界；未改其StrictMode/HMR生命周期。证据.local/object-inspection/global-script-report.json。未操作已安装插件或用户profile。
- 原formal-runtime.browser.mjs再次通过四库原生identity/方法/PNG、React公开ref、Runtime public API和失效流程。无页面错误。
- 各自编译到/tmp后，仅原子替换owned Inspection objects/client、Page publication和两份browser产物，同时同步API hosted browser和已存在host browser/page.js。没有删除共享dist，也没有重启5432/5460/5462或改用户数据。kanoza已明确释放共享写窗口（#24705）。

最终设计与用法：.docs/designs/object-inspection/global.md。剩余视觉能力和Page/Notes/UI迁移仍按原formal-core边界，未混入本轮。

## Agent 探索文档维护

用户后续要求检查既有 Page Agent 文章，说明新全局体系如何支持 Agent 探索，并维护为未来 llms.txt 的能力介绍。阅读 Page client、agents 入口/JSON句柄/操作/恢复文档，对照 global/native/describe/registry 及实际 provider 原生实现；发现需要区分 Page JSON 与原生对象句柄、缺省浅反射与显式描述、来源列表与对象预算、可选图像语义和返回对象跨次寿命。

已在 `packages/page/docs/agents/global-inspection.md` 维护完整原生探索 recipe；原 Agent 入口按任务路由，client/JSON句柄/定位/operation/恢复页面补充边界互链，设计目录和项目artifact map指向同一使用入口。没有改运行接口、UI、Notes或新增llms.txt发布机制。Page自定义kind迁移仍是独立工作，不能把provider自动发现等同于旧JSON路由已支持。

直接抽取指南全部5个JS代码块，在临时回环Vite+独立Chrome执行；缺失入口、实际扩展、唯一发现、关系、describe、原生方法与返回对象、retain/release及错误/注销验证通过，无页面异常。证据 `.local/object-inspection/agent-guide-report.json`；范围与既有验证命令统一见 `packages/page/docs/agents/verification.md`。这是文档驱动维护者执行，不重签前期独立Agent报告。自有临时服务/浏览器已关闭，没有修改用户实例、共享构建或线上发布。

文档收尾检查覆盖11篇相关Markdown、71条本地链接、代码围栏配对及尾随空白，全部通过。
