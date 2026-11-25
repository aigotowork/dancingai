# 调用组件公开方法

本页是 Page JSON operation 的发现、策略和 trace 流程。若任务在页面内通过原生 JS 操作已经公开的 ref/业务对象，可从 `dancingai.inspection.objects` 获取并描述对象，再直接调用；该路径不受下述 operation 名称白名单限制，也不自动继承其 policy/trace。见[原生对象探索](../../../../docs/guides/global-inspection.md)。

组件可通过 object ref + `useImperativeHandle` 提供公开方法。React 19 示例：

```tsx
import {useState, useRef, useImperativeHandle, type Ref} from 'react';
type CounterHandle = {getSnapshot(): {count:number}; setValue(value:number): void; reset(): void};
function CounterPanel({ref}: {ref:Ref<CounterHandle>}) {
  const [count, setCount] = useState(0);
  useImperativeHandle(ref, () => ({
    getSnapshot() {return {count};},
    setValue(value) {if (typeof value !== 'number') throw Error('number required'); setCount(value);},
    reset() {setCount(0);},
  }), [count]);
  return <output>{count}</output>;
}
function App() {
  const panelRef = useRef<CounterHandle>(null);
  return <CounterPanel ref={panelRef}/>;
}
```

应用仍需正常插桩和 Runtime 接入。默认 ref 协议支持 blur/close/focus/getSnapshot/open/reset/setValue/submit/validate，参数个数和已定义协议需匹配。名称任意的公开函数不会自动变成可调用 operation；业务自定义方法应通过原组件 adapter 或受支持的专业 operation 协议接入。callback ref、闭包内部函数和未挂载的 ref 不能作为这个供给路径。

通用 ref 协议只能描述它已知的参数协议；例如 setValue 的 value 可能显示为 `unknown`，不会从 TypeScript 类型反推业务校验。此时必须结合应用公开使用说明确定值域；unknown 不表示业务接受任意 JSON。需要精确业务参数说明时由对应 adapter/operation provider 提供，方法实现继续校验。

agent 必须先定位唯一组件，再发现当前操作：

```js
const discovery = await page.evaluate(async ({componentId}) => {
  const api = window.dancingai.page, info = await api.runtime.getInfo({});
  return api.runtime.rpc.get_component_operations({
    sessionId:info.sessionId, params:{componentId},
  });
}, {componentId});
```

成功结果为 `found` 或 `truncated`，包含 `operations`、`revision`、providerErrors 和截断事实；空列表、不可用及错误是独立状态。按 descriptor 的 name/id、source、parameters、safety、availability 选择唯一方法。不要拼接 operationId；`discoveryRevision` 必须来自本次 discovery。

```js
// componentId、operationId 和 discoveryRevision 均来自刚才的实际发现结果。
const result = await page.evaluate(async input => {
  const api = window.dancingai.page, info = await api.runtime.getInfo({});
  return api.runtime.rpc.invoke_component_operation({sessionId:info.sessionId, params:{
    ...input, args:[7], confirmed:false, initiator:'ai',
  }});
}, {componentId, operationId, discoveryRevision});
```

`args` 为有序 SerializedValue 数组，按发现的参数协议提供；复杂值有 serializer marker，不能假定是任意可执行对象。原 operation policy 决定是否执行：read/local-state/network-read、mutation/dangerous 有各自语义；`confirmed` 只表达实际已有确认，不会因 agent 设置它而产生用户确认。以真实返回为准。

调用完成检查 `status`：`succeeded`、`rejected` 或 `error`，并保留 policy、traceId/trace、返回 value 和 before/after 证据。随后重新读取组件状态、全局状态或真实 UI；方法返回成功与浏览器下一次 React commit 是不同观察点。调用或重新渲染后再次发现操作，避免沿用过期 revision。

结果不确定时参见[恢复机制](automation-and-recovery.md)。原 `get_recent_operation_traces` 可读取已完成 trace；无法唯一匹配时保持未知，不自动重试。原生 operation 没有 Notes 的 requestId 去重保证。

同页面控制台也可使用已有 `window.dancingai.runtime.components.readState/discoverOperations/invokeOperation` 便捷入口；其目标、返回和生命周期见客户端类型。跨页面工具和 Playwright 优先使用本文有 JSON schema 的 `page.runtime.rpc` 链路。
