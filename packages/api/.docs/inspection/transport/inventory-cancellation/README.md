# Page 所属库存的 scoped-v1 取消交接

状态：source-ready；本owner未执行测试、type、format、build或浏览器。fila已报告14TS format0/emit AST等义、Protocol public ESM/DTS及fixture修复后strict均0；当前transport ESM成功、DTS失败，完整provider不接受。最新源码增量见下；用户现优先LAN例，收到修正也不自动恢复任何检查或浏览器。原native-prefix Task保持active；历史已接受贡献保持completed。本交接只让所属Page能撤回自己不再需要的旧库存，不替代zeno的选中资料前置准入，也不承诺延迟预算。

基底唯一来自 `/home/long/.cache/inspection-integration/fila-20261112-eLosWt/state/selection-priority-cancel-source-baselines.json`。三patch的路径相对该记录的 `candidate/before`，对应 `capabilities/inspection/{protocol,client-transport,server,runtime-ws-client}` 原sourceBaseline。实际变更只涉及前三包，Runtime WS生产源为零差异。原public provider在 `recovery/row-preparation-2300/runtime-before/capabilities/inspection/`；实际control transport在Page的node_modules下。不得以作者树整包覆盖冻结图；作者另有已接受prefix/observation与格式增量，均未混入这些patch。

| 精确增量 | 文件组 | 消费次序 |
| --- | --- | --- |
| [native-product.patch](native-product.patch) | Protocol 5、transport 3、Server 2个源文件 | 在冻结before源应用，再准备同一公共闭包 |
| [native-cases.patch](native-cases.patch) | Protocol新5例、transport新4例、Server新3例及旧catalog数量fixture | 同product；before数量75→77，作者对应76→78，只更新数量断言 |
| [native-docs.patch](native-docs.patch) | Protocol wire/executable、transport README/authentication、Server README | 与product一起交付；不带其它作者文档历史差异 |
| [native-review-fixture.patch](native-review-fixture.patch) | 原Review fixture的两行类型修正，作者树已有 | 原candidate等同before；三正式patch之外单独补接，只续失败strict |
| [native-transport-inventory-narrowing.patch](native-transport-inventory-narrowing.patch) | transport私有unknown校验边界及原第1例technical两值 | 相对当前已格式化scoped-inventory-cancellation候选；原3patch/Review补丁不改，暂不恢复运行 |

原生稳定源：

- `protocol/src/{transport/catalog.ts,schema/inventory-cancellation.ts,component/inventory-cancellation.ts,contracts.ts,index.ts}`。
- `client-transport/src/{contracts.ts,index.ts,websocket.ts}`。
- `server/src/{transport/connection-authority.ts,runtime/relay.ts}`。

公共端口为原 `request(request, options?: DevtoolsRequestOptions)`，canonical options仅 `readonly signal?: AbortSignal`，以及可选 `inventoryCancellation: 'scoped-v1'` marker。signal只收strict旧 `get_component_exploration {kind:'inventory',technical?}` 与规范session；其它读、detail、state、高亮、写及操作拒绝，preabort不发送，无signal走完全旧路径。marker只证明该port正确支持选项/显式wire，不能证明Server或Runtime已停止。

新增Server-owned `get_cancellable_component_inventory {requestKey,technical?}` 转回旧Runtime inventory；`cancel_component_inventory {requestId,requestKey}` 仅匹配同socket/session/originalID/key的pending，再复用原 `runtime.cancel_request` 的唯一forward ID。原Runtime能力和方法不变。支持旧Server普通unknown/permission拒绝且无fallback；不把旧结构host忽略第2参当取消成功。key是每次新建的cryptographic correlation，不是授权；原ID可复用但key不得复用。迟到旧key/forward响应、其它owner或session、旧无key读均不能影响新读。

`REQUEST_TIMEOUT` / transport `stage:'cancel'` 只结束本地Promise；Server `status:'requested'` 只接受匹配的取消意图，`not-pending` 不证明之前没执行。原Runtime executor仍保active直到dispatch Promise实际settle；不协作的handler仍占槽。Client已有入口/每目标/yield后/高亮后/结果前signal检查，不能抢占同步DFS/visitor，可能完成当前目标才停。未改fresh/Document/权限/effects/unknown或进行回滚。

## fila 的有限验证与装配接点

只由fila运行，相关失败回原owner；本owner没有执行或代写任何运行结论。

1. 应用三份精确patch，按实际importer准备Protocol→client-transport/Server公共ESM/DTS、各自必要type和严格公共声明。Protocol仍需无DOM声明、transport需真实browser消费者声明、Server需NodeES2022严格消费；strict/exactOptional与既定skipLibCheck:false公共检查保持。catalog只验证本次增加的两项及原数量fixture，不重跑历史Protocol9/WS5/Server1、prefix或766矩阵。不手写生成产物；如原canonical脚本有必须生成差异，仅fila生成并披露。
2. 新例仅 `protocol/test/component/inventory-cancellation.test.ts` 5例、`client-transport/test/inventory-cancellation.test.ts` 4例、`server/test/transport/inventory-cancellation.test.ts` 3例。Server是实际认证双WS、受控wire peer，不声称真实Client handler/browser取消已证明。新fixture拒绝坏输入、其它owner/session/key、duplicate live id/key，证明精确forward映射、迟到响应、settled/重连清理及viewer inspect不扩大operate。必要定向format由fila检查，失败回vime；不展开旧源全树格式清理。
3. 原Runtime WS `test/inbound-request-executor.test.ts` 仅复用 `bounds admission and frees cancelled waiting capacity without starting commands` 与 `suppresses a late success after cancellation and starts new work only after release` 两个focused案例。它们检验queued取消与active transport提前terminal后实际handler仍保槽，不是新Runtime实现或旧WS矩阵重验。保留原before instrumentation；无需重建或整拷Runtime WS、Client、Runtime React源。
4. zeno的Page基底是接受的初始化Page401；门控patch先于其取消patch。见 [Page有限交接](../../../../../apps/inspection-page/.docs/selection-priority/README.md)。其PageControl引用这里唯一的canonical options；**page-control的client-transport纯类型依赖、同版DTS与所有manifest/锁/安装/打包只归fila**，本增量未改manifest。borrowed port穿marker/options且保scope；iframe不标并明确拒signal。按Page原有限case与已授权功能旅程验证，不为本交接新增性能capture/部署或改前台评阅服务。

混版本拒绝、本地撤回、真实Server映射、Runtime handler settle与Page实际等待改善须分别记结果。没有完整功能图的实际结果之前，不能从native12或原executor2外推真实Page已取消/达到性能要求。已有S4/旧984unknown/固定发行均保持。

## 原Review fixture的strict停止续接

fila的`checks/scoped-inventory-cancellation/protocol-strict.log`与
`state/scoped-inventory-cancellation-protocol-strict-stop.json`保留TS2375原件。
`AuditFinding.metadata`域类型为`Record<string,unknown>`，wire结果只允许JSON。
这个finding字面量实际不含metadata，但旧`: AuditFinding`注解使类型包含可能的
unknown metadata，无法作为schema推导的`GetAuditRunResult.findings`元素。
作者源已用`satisfies AuditFinding`保留实际值的省略事实，同时校验domain形状。

补充patch只带同一fixture的这两行现有修正，未改值、生产类型/schema/guard或任何
strict选项；不是断言转换或接纳非JSON值。原三patch冻结内容保持。
只由fila续失败strict；纯fixture不重已过Protocol build/14TS格式组，后续仍为
原未跑transport/Server build、新12/catalog/executor2和必要公共消费。
本owner未执行，不能据补丁宣称strict或取消行为已通过。

## 当前transport DTS源码修正：不自动恢复检查

Review fixture补丁已精确消费，fixture format0、仅续Protocol strict0，未重复
Protocol public build/14格式。随后真实transport build的ESM成功30.70KB，DTS
在websocket.ts:295/326的kind比较TS2367与:327的technical/never TS2339停止。
完整日志为`checks/scoped-inventory-cancellation/client-transport-public-build.log`；
当前结果为`state/scoped-inventory-cancellation-closeout/result.json`。
这次ESM不是已接受的完整provider，也未执行native12或任何真实组合。

泛型request中的`RpcMethodParams<NoInfer<M>>`与前序JSON/authority流类型叠加，
在直接探索guard后没有保住inventory分支。增量只把原guard移到私有
`readInventoryParams(value:unknown)`边界，返回canonical inventory分支或undefined，
request复用这一已验证结果读取technical。原方法/kind/session限制不变，
不改public port/Protocol/guard/schema/strict，不用assertion/any，不移除拒绝。
同文件既有第1例增加technical false/true实际wrapper投影，缺省路径原例仍保留，
总12不变。这是对类型所有者接点的修正，不把ESM成功当DTS通过。

补丁相对已格式化的`candidate/scoped-inventory-cancellation`，只含transport
`src/websocket.ts`和`test/inventory-cancellation.test.ts`的必要差异；未写该私有
candidate、manifest、锁或派生物。原三patch与fixture补丁不替换，后续消费按顺序
叠加。此增量已交fila/meha/zeno，仅source-ready，未运行。

用户现在优先LAN完整例，当前无检查/浏览器恢复授权。收到补丁也不自动恢复；
未来若重新释放此有限执行，先失败transport公共DTS/strict及原受影响4例，
后续仍按原未跑Server/native12其余/catalog/executor2/publicDTS/Page9/真实组合，
不重已过Protocol或旧矩阵。六服务、已接受S4、旧984unknown与固定发行保持。
