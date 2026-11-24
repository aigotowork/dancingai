# 页面探索验收

页面能力已通过真实 Runtime 浏览器自动化，并由独立探索 agent 仅凭本目录文档、describe 和公开客户端完成定位、读取、操作及 Notes 保存；完整独立观察见 [探索记录](exploration-report.md)。后续统一Objects扩展另经真实浏览器链路验证，覆盖六类对象句柄、四库Canvas、独立图片与同名本地React定位；不把前一阶段的独立探索报告当作Objects的独立验收。

复现应用位于 `packages/page/test/agent-app`。服务helper会复制到临时目录，使用新端口和新数据目录，启动真实Vite/API/WebSocket、插桩React、两个真实Zustand store、实际QueryClient，以及已注册的Konva/Fabric/Pixi/Three画布。模板及运行数据分离，HMR只修改临时副本。原5432与用户profile不参与。

## 复现

在已按根维护命令构建依赖后运行：

```sh
pnpm check:runtime-queries
pnpm check:page-client
PLAYWRIGHT_CHROME_EXECUTABLE=/opt/google/chrome/chrome pnpm verify:page-client
PLAYWRIGHT_CHROME_EXECUTABLE=/opt/google/chrome/chrome pnpm verify:page-agent
pnpm generate --check
```

Chrome 路径按环境设置；未设置时使用项目的 browser executable 预检。真实 Runtime 用例为 [client.runtime.browser.test.mjs](../../test/client.runtime.browser.test.mjs)，自有服务和临时数据随测试结束清理。需要独立手工探索时可运行 `node packages/page/test/agent-server.mjs` 获取 JSON 中的新 URL，结束后 Ctrl-C 关闭自有服务。

## 实际完成的链路

| 场景 | 已观察结果 |
| --- | --- |
| 同名组件发现 | 搜索两个 CounterPanel，通过实际公开 getSnapshot、状态及位置区分；不能依赖结果顺序 |
| 状态与来源 | 两个 Zustand store 分别返回2和11，QueryClient返回真实 inventory 缓存；选中来源修改后读回，另一个保持11 |
| 布局 | 同次采集返回 boxes/relations、CSS viewport坐标；小预算结果明确截断；独立agent识别水平对齐与32px间距 |
| 组件操作 | 发现 setValue 及 revision，调用后检查 succeeded/trace；重新观察UI与store；旧revision和非法参数拒绝 |
| 浏览器输入 | Playwright真实点击按钮后，UI和相应store同步变化 |
| 原Notes | Runtime capture与状态/布局JSON加入原编辑器，flush.saved，reload后引用和材料恢复 |
| 统一来源与句柄 | DOM、插桩React、状态来源及冻结资源经objects发现/查询/读取；无服务Chrome另验证本地React句柄和只读边界 |
| 统一组件操作 | 使用objects.getOperations发现原revision，经objects.invokeOperation调用setValue；原非法参数、旧revision及UI/store核对继续有效 |
| 真实Canvas | 四库原对象经统一句柄查询、describe、读取、原生命中和PNG采集；解码确认PNG有实际绘制像素，冻结JSON与独立图片进入原Notes，删除/注销后旧句柄拒绝 |
| 独立图片 | objects.captureImage直接调用与invoke均走原合同；HTML/插桩React/本地React/四库Canvas返回原图片资源，Notes保存及reload后图片原字节一致 |
| 本地同名组件 | 两个Counter以原observer命中区分，state分别为7/11；原getAtPoint/readBox、同次list.boxes及统一对象描述/命中一致，foreign scope拒绝；纯HTML不列出工具自身React来源 |
| 范围与恢复 | 第二页面session不同，foreign session拒绝；主动重连更换session，旧scope采集拒绝；真实HMR后重新发现；pushState后旧client拒绝 |
| 无服务页面 | 原HTML、未插桩React观察、CSS预览、Console、Notes、IndexedDB恢复、面板选取与事件通过独立Chrome验收 |

独立agent不读取实现或测试，也不直接访问store、Fiber或ref。它将主面板改为6，用UI、具名Hook和独立来源三者确认，对照面板仍11；旧operation revision实际返回stale-discovery。将79271字节冻结JSON保存到Notes后，从原笔记资源读回并验证SHA256完全一致，保存队列dirty/pending/blocked均为false。共享dist热更新曾两次重建页面；它实际遇到STALE_SCOPE并重新发现，没有把旧成功结果当作新页面现状或盲目重试。

## 校验与发现后修正

前一阶段通过：原生状态/布局2项；Runtime RPC、adapter context和生态adapter26项；Visual上下文25项；Vite组件Runtime2项及原生合同8项；Page便携面板/交互47项。

首次Objects扩展通过29项客户端检查与原Canvas 6项，相关三个包TypeScript编译通过。本次补齐后`pnpm check:page-client`共30项通过，含原共享Notes会话、包外TypeScript声明消费及4项对象场景；独立Chrome与真实Runtime浏览器场景各1项。对象场景覆盖跨场景相同局部ID、foreign Document、注销后重注册、导航、无像素保留事实、不支持的操作、独立图片原字节和异步采集期间失效。新增图片UI与Canvas 9项的独立证据归[图片任务](../../../../.controller/canvas-inspection/tasks/source-images.task.md)。Page完整源码编译、后续定向client声明编译及浏览器构建通过；根命令检查原生与生成描述一致，当前146方法、Objects 9方法。使用见[统一对象句柄](object-handles.md)和[图片采集](capturing-images.md)。

实际消费者发现并推动修正：标准Vite的adapterContextEntry和projectId传递、默认describe遗漏隐藏错误schema导致体积过大、搜索text的投影缺少非空约束、面板打开需等React提交后才启动原picker、布局ResizeObserver同步修改引发的浏览器循环通知。describe摘要在同一独立消费者中从637391字节降至105871字节；精确方法仍可按需读取完整schema。

使用文档同时补充语义结构过滤/technical:true、通用ref参数unknown、DOM属性与推导role差异、序列化缺口和trace视觉引用的证据边界。方法返回成功后仍以新的UI/状态观察核对渲染结果。

当前证据覆盖同机真实HTTP/WebSocket和嵌入式服务，不代表跨机器独立部署或生产认证已验收。pushState只验证旧入口失效，恢复使用完整导航重载；未验证所有宿主的SPA自动范围重建。没有新增其他语言SDK、独立HTML布局关系查询或任意业务方法的自动参数推断。

统一句柄及独立图片浏览器自动化当前逐库覆盖Konva/Fabric/Pixi/Three。Canvas仍需应用显式注册，没有新增业务方法执行、跨DOM/Canvas对象映射或永久句柄。每次分页和跨来源读取都是有预算的新观察，不构成全页面原子快照。正在推进的iframe外层面板复用新增本地React查询，其UI/跨文档协作另由iframe交付验收；本说明不以本地client通过替代该验收。

## 全局 Inspection 原生探索

上述 Page JSON 验收与原生 JS 探索是不同边界；上文“没有新增业务方法执行”指 Page Canvas 路由，不限制 `inspection.objects.get` 取得原生对象后按业务合同调用。原生入口的设计、公共包和生命周期验证见[全局门面设计](../../../../.docs/designs/object-inspection/global.md)。可复现其原有浏览器场景：

```sh
node examples/object-inspection/test/global-registration.browser.mjs
node examples/object-inspection/test/global-script.browser.mjs
```

它们使用临时回环端口、关闭文件监听并启动独立 Chrome，覆盖扩展/Page 先后加载、Runtime 后打开、同一原生实例、独立注册寿命和独立 script 产物；不操作已安装扩展或用户 profile。这些是门面实现阶段的既有证据，本次文档维护没有重跑整个 Runtime/Page 验收。

本次额外直接抽取[全局对象探索](../../../../docs/guides/global-inspection.md)的全部 5 个 JS 代码块，在真实 Chrome 依次执行：临时页面使用 `examples/object-inspection/test/bare.html`，先确认入口缺失，再通过公开包加载 `injected-adapter.ts`。实际观察为来源发现 → 唯一服务句柄 → 标准结构和非视觉 owns-state 关系 → 显式/反射 describe → getState 返回对象 → retain 跨次读取及 release。补充核对原生 increment 将同一状态的 count 从 0 改为 1、未知对象 NOT_FOUND、缺少高亮 UNAVAILABLE、歧义 CONFLICT、注销及释放后 STALE，页面无异常。

本地证据为 `.local/object-inspection/agent-guide-report.json`，测试结束关闭自有浏览器和临时服务。该结果是维护者按文档执行的浏览器证据，不是新一轮独立 Agent 验收；也未证明自定义 provider 已进入旧 UI/Page JSON/Notes、iframe 跨文档协作或 llms.txt 的线上发布。当前没有新增反射参数推导或通用 JS 执行服务。
