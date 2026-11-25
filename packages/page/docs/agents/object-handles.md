# 统一对象句柄和能力使用

对外传输 JSON 结果时，统一入口为 `window.dancingai.page.objects`。HTML、插桩React、本地只读React、注册Canvas、具名状态来源和冻结资源使用同一条“来源发现→查询句柄→读取/采集→发现操作→原策略调用”路径。精确参数、结果和错误来自原生oRPC/Zod合同，通过现有describe/invoke和SDK消费。

页面内需要探索真实 JavaScript 对象或第三方适配器时，使用 `window.dancingai.inspection`；它的原生入口是 `inspection.objects`，不是本页的 JSON `objects`，句柄不能互换。Inspection 与 Runtime 原生访问共享 Document 内核；本页 JSON 路由保留自己的类型和领域合同，不会自动投影新 provider。完整的 Agent 探索顺序和边界见[全局 Inspection 门面](../../../../docs/guides/global-inspection.md)。

## 句柄和来源

```ts
type ObjectHandle = {
  kind: 'html' | 'component' | 'local-component' | 'canvas-object' | 'state-source' | 'resource';
  documentId: string;
  sourceId: string;
  scopeId: string;
  id: string;
};
```

这是结构示意，准确类型从 `@dancingai/inspection-page/client` 导入 `ObjectHandle`、`ObjectSourceRef`、`ObjectDescriptor`。不要自行复制类型或拼接ID。`listSources().items[].source` 提供除对象id外的范围字段，`query().items[].handle` 提供完整句柄。

documentId标识当前Document中的Page宿主；sourceId选择原provider/观察器/已注册场景；scopeId保留原Runtime、场景注册或状态context generation的生命周期；id只在该来源范围内解释。相同的 `object-1` 可以存在于不同Canvas中。句柄是JSON引用，不是业务实例、授权token、永久定位符或可持久恢复的选择器。

本地React来源仅在原观察器实际发现业务组件且当前没有增强Runtime时列出，工具自身的React根由原观察器排除；纯HTML页面不会仅因安装了工具而显示React来源。原`runtime.local`接口仍保留，已取得句柄继续受原observer范围与对象存在性约束。

跨iframe时通过Playwright的目标frame获取该Document自己的client。顶层页面client不会因为拿到子frame的JSON句柄就获得它的访问权限。导航、宿主重建、Runtime重连、场景注销/删除或状态context替换后要重新发现；旧scope不可用同名对象代替。

## 获取和使用

```js
const sources = await page.evaluate(() => window.dancingai.page.objects.listSources({}));
// 依据来源label/library/kind选择当前要探索的唯一来源，保留truncated/gaps。
const source = sources.items.find(item => item.library === 'konva')?.source;
if (!source) throw Error('目标画布尚未注册');
const observation = await page.evaluate(async source => {
  const api = window.dancingai.page;
  const found = await api.objects.query({source, text:'Canvas rectangle', limit:20});
  if (found.truncated || found.items.length !== 1) return {status:'ambiguous', found};
  const {handle} = found.items[0];
  return {status:'observed', handle, descriptor:await api.objects.describe({handle}),
    observation:await api.objects.read({handle})};
}, source);
```

Canvas来源由应用使用原 `inspectKonva/inspectFabric/inspectPixi/inspectThree` 注册已有实例。检查客户端不创建第二份画布，也不要求服务或React插桩才能读取Canvas。注册示例见 [Canvas接入](../../../../examples/canvas/README.md)。

## 通用方法

| 方法 | 含义和边界 |
| --- | --- |
| `listSources({})` | 最多64个当前来源，返回label、kind、可选library、source范围、适用methods及truncated/gaps |
| `query({source,...})` | 在一个来源中获取句柄、名称、类型、可用父引用/box与methods；支持text、offset/limit以及同来源parent；selector仅HTML支持 |
| `describe({handle})` | 校验原对象并返回当前描述及适用方法ID，方法的完整schema仍从根describe读取 |
| `read({handle})` | 返回handle、kind、capturedAt和类型化原领域value；不返回DOM/Fiber或绘图库实例 |
| `capture({handle,screenshot?})` | 冻结为原Notes资源输入，保持scope和时间；不自动写入Notes。resource本身已经冻结，不能再次capture |
| `captureImage({handle})` | 返回独立图片资源，支持HTML/插桩React/本地React/四库Canvas；缺少图片明确失败，成功后可用原notes.addResource加入草稿 |
| `getAtPoint({source,x,y})` | 使用HTML/插桩或本地React/Canvas的原生命中，坐标为该Document视口CSS像素；不以外框代替命中 |
| `getOperations({handle})` | 插桩React返回原发现结果/revision；其他kind明确返回unsupported |
| `invokeOperation({handle,operation})` | 复用原component operation协议和执行策略，其他kind拒绝；不支持任意函数名调用 |

描述中的methods是这同一份原生合同的方法ID，不是第二份操作schema。使用 `api.describe({method:'objects.read'})` 或动态 `api.invoke({method:'objects.read',input:{handle}})`；直接调用与invoke共用原生输入/输出验证。

query每页最多200项。HTML底层最多1000个匹配元素、Canvas底层最多2000个节点，其他来源保留原预算。offset分页每次重新观察当前页面，不是稳定快照；页面变化时重新核对唯一对象。nextOffset=null也可能伴随底层truncated=true，表示无法从这个预算继续，不能据此证明对象不存在。parent只表达同来源的父子关系；几何包含与跨DOM/React/Canvas映射不作为已证实的对象关联。

## 各种对象保留自己的语义

| kind | read.value | 当前方法范围 |
| --- | --- | --- |
| html | 原HTML ContextSnapshot | 读取、JSON/图片采集、原DOM命中；DOM事件仍用Playwright |
| component | `{detail,state}`，原探索/状态结果及其状态分支 | 读取、JSON/图片采集、原组件命中、公开operation发现/调用 |
| local-component | 原观察器的props/state/slots/gaps | 只读、后代DOM外框/原命中、JSON与可见后代DOM范围截图，没有源码身份或operation |
| canvas-object | 原node/properties/gaps，包含可用视口box | 只读、JSON/整画布图片采集、原绘图库命中，没有业务方法协议 |
| state-source | 原get_global_state的captured/unavailable结果 | 显式来源只读快照、JSON采集；不执行action/fetcher |
| resource | 原资源元数据，不带附件字节 | 查询/读取元数据；用resources.read/readBytes按原id获取冻结内容 |

read.capturedAt是本次通用观察时间；value里的原领域采集时间继续保留。React detail和state并行读取，不承诺原子一致性；不同来源之间也没有原子快照。布局查询、源码、CSS预览、Notes编辑与提交继续使用原领域client；通用入口保留其原身份和结果，没有复制领域规则。HTML/component句柄的kind/id/scopeId可按精确schema映射为原PageTarget；local/Canvas/state/resource不能伪装成该目标。

本地React的descriptor.box来自原observer同次explore的后代DOM范围，缺少可测宿主时省略；它是位置观察，不是命中证明。需要原领域接口时，`runtime.local.getAtPoint({x,y})`返回scope/id，`runtime.local.readBox({scopeId,id})`返回box或null，`runtime.local.list().snapshot.boxes`按componentId关联同次清单。所有路径使用同一个宿主observer；禁止在新observer中按displayName关联，因为同名多实例并不共享身份。

## 操作和冻结材料

```js
// handle已经由当前来源query并确认唯一。
const operations = await api.objects.getOperations({handle});
if (operations.status === 'supported' &&
    ['found','truncated'].includes(operations.discovery.status)) {
  const found = operations.discovery;
  const choices = found.operations.filter(operation => operation.name === 'setValue');
  if (choices.length !== 1 || found.truncated) throw Error('需要进一步确认操作');
  const result = await api.objects.invokeOperation({handle, operation:{
    operationId:choices[0].id, discoveryRevision:found.revision,
    args:[7], confirmed:false, initiator:'ai',
  }});
  // 检查原status/policy/trace，并在React commit后重新观察UI/状态。
}
const resource = await api.objects.capture({handle, screenshot:false});
await api.notes.addResource({requestId:crypto.randomUUID(), resource});
const saved = await api.notes.flush({requestId:crypto.randomUUID()});
```

示例operation值域以该应用公开说明和实际descriptor为准；unknown不是接受任意业务值的承诺。只有真实已有确认才能填confirmed:true。错误、超时、stale-discovery和未知效果按[原恢复机制](automation-and-recovery.md)核对，不自动重试修改。

所有objects.capture的JSON材料采用 `{handle,capturedAt,observation}` 包装，observation保留原领域冻结内容；Canvas截图位于 `observation.screenshot`，是整画布PNG，不是单对象裁剪。原Canvas面板与API复用同一个capture函数，API增加通用句柄外层。screenshot:false可省略图片；缺图时仍保留属性和gaps。异步截图结束再次验证对象/场景，期间注销或删除则拒绝返回材料。对象后续失效不撤回已经冻结并保存的Notes材料。

独立图片使用`objects.captureImage`，结果为`source:file`及真实image媒体类型和base64；不使用JSON句柄包装，也不读写系统剪贴板。HTML/增强React只接纳原采集的selected图像，本地React使用当前可见的后代DOM范围，Canvas使用原整画布截图。图片方法没有无图降级成功；完整保存、字节读取与恢复机制见[图片采集](capturing-images.md)。

## 扩展一种对象

扩展本文的 Page JSON 路由时，先定义原领域的Zod值schema和真实provider，再在统一来源/句柄kind与类型化路由中接入；声明适用方法和明确的不支持分支，更新实际consumer与范围失效检查。所有公开procedure继续由原生oRPC声明派生类型、describe/invoke及根generate资产。原生字段与状态语义归所属领域，不能再维护独立的全局方法注册表、JSON schema副本或另一份业务对象。

仅需页面内原生探索的自定义适配器，直接实现并注册 Inspection provider 即可，不需要为了发现它修改上述 Page kind/schema。接入示例和原生 JS 使用见[全局对象探索](../../../../docs/guides/global-inspection.md)。
