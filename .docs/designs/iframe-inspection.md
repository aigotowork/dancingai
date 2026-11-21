---
schema: document
description: 外层唯一工作区、文档级检查执行端及iframe准入和失效边界。
---

# iframe 检查与反馈

用户要求：Inspection、想法、工具栏始终留在可协作的最外层；进入小 iframe 只改变检查目标，保留面板布局、草稿和材料。沿用原完整 HTML、React、Runtime、Canvas、CSS 界面。

## 对象与职责

| 对象 | 责任与不变量 |
| --- | --- |
| 外层 Workspace | 唯一可见工具界面，原 Notes 会话、草稿、服务连接、复制和导出；切换目标不重建编辑器 |
| 目标 Document | 原 DOM/Fiber/Canvas、viewport、截图、CSS 预览和 Runtime 执行范围；坐标只用于该文档 |
| FrameTarget | 文档身份、逐层路由路径与 generation；导航、移除、peer 撤回后不可继续读写 |
| Execution | 使用目标原生 Page API，执行受控选取、高亮和可撤销 CSS/Runtime 租约；不向父级暴露凭证 |
| FrameContext | 实际来源和可确认的祖先链；跨域祖先由已准入父级声明，不是独立浏览器证明 |

```mermaid
flowchart LR
  W[外层 Workspace + Notes] --> T[FrameTarget]
  T --> P[直接父子 Peer / MessagePort]
  P --> E[目标 Document Execution]
  E --> A[原 Page API / Runtime / Canvas]
  A --> E
  E -->|原始观察与图片| W
```

公开 `window.dancingai.page` 始终描述它自己所在的原 Document，不跟随 UI 当前目标。这样外层 API 不会伪装成子文档，也不发生递归代理。UI 使用单独的目标适配器；保存在外层 Notes 的材料仍携带真实目标的 URL 和 frame 路径。

## 接入和能力

同源默认发现并自动接入，已有主动接入优先复用；`frames:false` 关闭。业务文档完成加载后才自动安装，等待已启动的增强 Runtime 接入，避免抢占其浏览器宿主。自动租约由安装者持有；导航、移除或父级撤回会释放。主动子页实例保留原所有者。

只有内层接入时，自动为最高可访问的同源祖先创建外层宿主。遇到不能访问的跨域祖先即停止；想把 UI 放到更外层，需要那层主动接入或由有权限的插件注入。不能突破浏览器同源策略把面板绘制到任意第三方父页。

跨域需要双方明确允许精确 origin（协议、主机、端口），验证直接 parent/child Window 后交换私有 MessagePort。支持嵌套路由；每一跳独立验证 generation。opaque origin 不参与协作，内部允许脚本时仍可独立使用。未接入或未允许的 frame 显示原因，不把 iframe 外壳冒充内部对象。

通道允许原 HTML/React/Canvas/CSS 读取和采集，以及受控 picker、高亮、预览与 Runtime 检查。拒绝 Notes、Feedback、任意代码、账户/凭证管理与提交代理。Runtime 请求沿用原生 schema、目标 session 和 interaction lease 校验；会话发现仅返回该目标。内层原服务可以供给增强检查，最终反馈使用外层原 Notes 的服务连接。

同源直接函数调用也做结构化克隆，使其与 MessagePort 一样是值边界，避免另一 JavaScript realm 的原型导致原生合同校验失败。

React 已有可访问 Fiber 时可读组件树、Props、状态槽位；没有源码插桩则没有源码位置和具名 Hook。增强 Runtime 继续使用原面板和原能力。Canvas 继续使用注册框架适配器的场景、对象和原生命中，图片读取目标文档；不把外层坐标发给子文档命中器。

Canvas已接入新版统一对象面板，外层使用与本地相同的概览、数据、关系、结构、能力及原Notes材料入口。原通道新增具名Canvas呈现动作，只提供有界观察、原生截图和可撤销高亮/结构租约。外部标签在目标文档测量/避让，滚动重新测量、点击回传对象选择；复制和加入遵循同一结构范围。JSON材料及PNG保留目标URL/frame来源。原生实例与任意JavaScript执行没有加入通道；方法代码须在所属页面运行。具体映射及同源/跨源四库证据见[Inspection Studio](inspection-studio.md#iframe-canvas)。

## 交互和生命周期

左下角“检查页面”切换目标；原面板仍在外层。HTML 连续选取可在已接入父子文档间确认目标；同源和已准入跨域使用目标原 picker，高亮画在目标文档中，点击业务事件只在选取期间被拦截。检查器自己的 Shadow DOM 和工具根排除，管理后台业务 DOM 仍可选择。

悬停候选与已确认选中分开：指针进入 iframe 时清除父文档临时悬停框，内部负责当前候选；离开文档或窗口失焦也清除临时悬停，不取消选取。确认后的选中不因鼠标进入内部而清除。

容器和内容使用明确的不同入口：“检查页面”选择内容 Document；当前内部目标旁的“选中 iframe 容器”切换到其父 Document，展开原 HTML 面板并选中真实 `<iframe>`。当前为外层时，“iframe 容器”菜单列出外壳，包括内容未接入或不可访问的容器。原 HTML 结构树与边框点击仍可选择容器。

容器注册只由直接父文档的原 HTML provider 执行，受控 `frame-element` 动作使用原 generation key；嵌套沿已准入路径请求父文档，DOM 不跨通道。等待注册期间的导航、移除或新检查意图使旧结果失效。选择容器不自动添加材料，沿原“添加到反馈”流程；保存的 URL/frame 路径归属于父文档。HTML 高亮随 provider 切换重建，不能沿用上一目标的绘制层。

外层 UI 发布全局选取意图，执行端不重复发布 UI 生命周期；选中对象的高亮清理只执行 clear-paint，只有明确取消或撤回才结束 picker，避免旧高亮清理中断新选择。

CSS 界面等待远端真实 apply/reset 结果，串行管理原目标的 preview lease。关闭、切换、导航和断连释放旧租约，compare-and-restore 保留业务并发修改。异步取得的过期租约立即释放。Runtime 租约和高亮也跟随原目标撤回，迟到结果不能选中新页面。

每个嵌入文档仍保留自己的原生 API 和主动安装生命周期，但被外层接管时工具隐藏。外层保存新增材料和想法，不迁移子页已有独立草稿。浏览器禁止持久存储时沿用原内存模式提示。

每层最多64个直接 iframe，发现最多64个 DOM 根、10000个元素；目录最多128个目标、路径最多32跳、配置最多32个来源。协作消息上限32 MiB，原独立小型协作通道默认仍为1 MiB；原资源大小校验继续适用。closed Shadow DOM、完全隔离且禁止脚本的 sandbox、无权限第三方文档不支持。

## 验证入口

[iframe 示例](../../examples/iframes/README.md)覆盖同源、跨域、嵌套、动态、仅内层、srcdoc/blank/blob、sandbox、拒绝和选取。`packages/page/test/frames` 验证原合同、导航/迟到失效、准入、挂载生命周期；真实浏览器配方验证外层原界面、同一 Notes、图片和服务附件回读。执行结果以[本轮任务](../../.controller/iframe-support/tasks/outer-workspace.task.md)为准。
