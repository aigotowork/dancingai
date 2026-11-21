---
scope: project-user-documentation
module: runtime-browser
status: current-phase-7
owner: DancingAI maintainers
audience: users-and-integrators
related: ["../README.md", "architecture.md", ../../../../v1/dancingai/docs/runtime-architecture/README.md]
last_updated: 2026-09-14
---

# Runtime Browser：浏览器事件证据

`@dancingai/runtime-browser` 在开发环境中以可撤销方式观察浏览器错误、网络元数据、用户交互和导航，并通过类型化 sink 输出复制且有界的记录。它是证据生产者；Runtime Core 负责保留、排序、查询和 Issue 关联。

## 安装与调用

```bash
pnpm add -D @dancingai/runtime-browser
```

```ts
import { createBrowserCollectors } from "@dancingai/runtime-browser";

const collectors = createBrowserCollectors({
  errorSink: { emit: (record) => timeline.append(record) },
  networkSink: { emit: (record) => timeline.append(record) },
  interactionSink: { emit: (record) => timeline.append(record) },
  resolveComponent: (element) => association.resolve(element),
});

collectors.install();
// 应用停止调试时：
collectors.dispose();
```

`BrowserCollectors` 会以原子顺序安装 error、network、interaction、navigation 四类 collector；任一安装失败都会回滚已安装的 hook。若只需要单一来源，可使用 `createErrorCollector`、`createNetworkRecorder`、`createInteractionRecorder` 或 `createNavigationCollector`。

## 能力范围

- `window` error、unhandled rejection 与 `console.error` 的安全错误归一化。
- fetch/XHR 的 method、脱敏 URL、耗时、状态和失败元数据；正文可显式配置，默认保持摘要；不保存 headers。
- click、double-click、input、change、submit、key-down、pointer-down 的有界交互摘要。
- pushState、replaceState、popstate、hashchange 的导航记录，不保留 history state。
- 可选的当前组件归因：只有同步解析得到有效组件 ID 时才附加 `componentId`。
- 不可变记录、sink/诊断隔离、hook 所有权检查和 terminal、幂等 dispose。

## 边界与限制

本包不遍历 React/Fiber，不拥有组件索引、Timeline/Issue 存储、RPC、Server、Client 组合、视觉异常或 UI。输入值、完整 headers 和原始浏览器对象不进入 sink；请求/响应正文仅按下方显式有限配置采集；敏感 URL 参数、Bearer 值和常见 secret 形态会被脱敏。归因失败会产生诚实的 page-level 记录，不会猜测组件。

Runtime Browser 没有本地 ring buffer、查询 API 或持久化。所有 hook 都是开发期可撤销观察；生产构建必须移除 Client 与调试运行时。完整的开发注入和 production-zero 规则见 [`vite-plugin.md`](../../vite-plugin/docs/usage.md)。

## 按需阅读

- [Runtime Browser 架构、生命周期与隐私边界](architecture.md)
- [Runtime Core 的保留与 Issue 关联](../../runtime-core/docs/usage.md)
- [Runtime React 的组件归因](../../runtime-react/docs/usage.md)
- [浏览器集成工作流](../../docs/integration.md)

## 显式采集请求与响应正文

```ts
const collectors = createBrowserCollectors({
  networkCapture: {
    request: true,
    response: true,
    urlIncludes: ['/api/checkout'],
    methods: ['POST'],
    maxBodyBytes: 32768,
    maxTotalBytes: 262144,
    timeoutMs: 250,
    maxConcurrentReads: 4,
  },
  timelineSink: { emit: record => bus.appendTimelineRecord(record) },
});
```

`NetworkCaptureOptions` 为公开类型；Client 的 `installDebugTools({ networkCapture })` 使用相同配置。省略整个配置保留旧摘要记录；提供配置但省略某方向则该方向 `disabled`。urlIncludes 在脱敏后的绝对 URL 上作子串匹配（任意一项），methods 作大写精确匹配；两者同时提供时须同时匹配，空数组不限。配置复制到每次记录 `bodyCapture.policy`，version 为 1。

每方向 UTF-8 字节默认 4096，可配置至 61440（现有 65536 字节 payload 留 4KiB 常规 envelope）；最终仍按整个 JSON 编码的实际字节数裁剪正文至 65536，转义和两个方向共用预算，裁剪标记 `transport-byte-budget`。lifetime 总采样字节默认 65536、上限 1048576；采样并发默认 4、上限 16；单响应 clone 读取时限默认 250ms、上限 5000ms。非正/非有限预算回落默认，超上限取上限。总字节预算在当前 collector lifetime 内累计，不因读取历史而重置；Client suspend 后重建 collector 是新 lifetime。完整响应无需恰好消耗预算，达到边界又无法确认 EOF 时仍以截断说明。浏览器网络栈交付单个 chunk 的大小与原应用内存不受采样器控制，观察分支只复制预算内 bytes，随后取消；不使用无界 `clone().text()`。

支持字符串/URLSearchParams 请求；响应支持 UTF-8 文本、JSON（含 `+json`）与表单媒体类型。fetch 从 Response.clone 分支读，保留原 Promise、Response、拒绝/abort 和应用消费；Request 或原始 stream 请求标记 unavailable，绝不消费唯一流。XHR 在 loadend 按 text/json/blob 读取；json 已由浏览器解码，保存重编码文本，不声称原始空格/字节；null 无法区分空/解析失败/JSON null，明确 `xhr-json-null-ambiguous`。二进制 arraybuffer、Document、FormData/Blob 请求、非 UTF-8、opaque 与不支持的媒体类型不伪装成空正文。只读取响应 content-type 以选择文本语义，不保存整套 headers。

`NetworkBodyResult.state` 区分 disabled、pending、empty、complete、truncated、unavailable、failed；reason 说明方向关闭、范围排除、容量/时间、无响应、无法读取等。text 是实际本地业务内容（JSON 也是文本），capturedBytes 是保留 text 的 UTF-8 长度；totalBytes 仅已知时出现。采样起止时间与 HTTP 请求起止时间分别保留。

原摘要立即 append；有异步采样时 `phase: summary` 带 pending，完成再 append 新 event id 的 `phase: complete`。`bodyCapture.requestId` 是原 HTTP 请求身份，record/event id 是 emission 身份，两条事件不代表两次请求。按 requestId 聚合，以后续完整事件显示正文；原 summary 不修改，有限前缀若只有 pending，须显式用 resumeCursor 读取后续，不能重发请求。dispose 取消未完观察分支并禁止晚到 emission；已保存 pending 可能永远没有 completion。

正文专用处理保留业务 `body`/`value`/token 等实际文本，不应用通用 preview 的敏感 key 全抹除；URL/错误摘要规则不变。这是显式启用的本地诊断资料，公开分享应由消费者另外选择/投影，不能自动把全部正文发布。收集不等于持久化：原公共 `read_network_evidence` 读取 Timeline 留存窗口，宿主须在关 Runtime 前保存原结果；离线读保存值不会重新采集。旧摘要无 bodyCapture，表示未记载正文采集，不能当作空。

可重复的实际 Chrome/Public API/关端冷读检查：`node capabilities/inspection/client/test/evidence/network-capture.browser.mjs`（仓库根目录）。该 runner 私有端口与临时 source build/storage，不修改服务或安装依赖。
