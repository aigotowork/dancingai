# iframe 内检查与完整反馈

根目录执行 `node examples/iframes/dev.mjs`，打开 http://127.0.0.1:5446/ 。5447 是用于验证跨域的同一示例，不是 DancingAI 后端；整个示例 `service:false`，没有反馈服务。

服务器监听局域网，当前机器也可打开 http://192.168.2.178:5446/ 。跨域示例沿用访问时的主机名，只改变端口。

页面左下角“检查页面”选择内部业务页面，只改变检查目标；从原工具栏打开 HTML/React/CSS 或直接选取，面板和想法一直留在最外层。切回“当前页面”继续检查外层。小 iframe 不裁剪工具面板，切换不换草稿和材料。DOM/React/CSS、想法、复制和资源导出复用现有能力，不另做简版检查器。

检查内部时，旁边的“选中 iframe 容器”直接在原 HTML 检查器选中它所在父页面的 `<iframe>`；检查外层时，展开“iframe 容器”选择外壳。即使跨域内部未接入或被禁止，仍能反馈父页里的容器。嵌套 iframe 的容器属于直接父文档，面板和草稿始终留在最外层。选中后按原“添加到反馈”保存材料。

进入 iframe 时，外层临时悬停高亮消失，内部显示当前候选。明确选中的容器外框会保留，不因鼠标移入内部而取消。

## 最简接入

同源不需要为每个 iframe 再写一份接入：外层 `<DancingAI service={false}/>` 或 `DancingAI.mount({service:false})` 自动发现并安装可访问子文档。内部已有实例时直接复用。`frames:false` 关闭发现和协作。只有内部接入时，自动为最高可访问的同源祖先创建外层宿主；更外层跨域且未接入时，不能强行在那里绘制 UI。

跨域需要双方接入并各自明确允许对应 origin（协议、域名、端口都要匹配）：

```jsx
// 外层
<DancingAI service={false} frames={{allowedChildOrigins:['https://preview.example.com']}} />
// iframe 内部
<DancingAI service={false} frames={{allowedParentOrigins:['https://app.example.com']}} />
```

script 使用相同参数，无需 Vite 配置：

```html
<script src="https://tools.example.com/dancingai.js" data-service="false"
        data-allowed-parent-origins='["https://app.example.com"]'></script>
```

也可加载后 `DancingAI.mount({service:false,frames:{allowedParentOrigins:[...]}})`。主动宿主/扩展可以 `DancingAI.connectFrames(['https://app.example.com','https://preview.example.com'])` 明确允许当前文档与这些来源协作；不会替换服务、授予凭证或提交反馈。

要接服务，在外层按原 `endpoint` 配置反馈服务；材料在外层统一保存和提交。目标已有增强 Runtime 时仍使用其原检查连接。此示例可添加 `&endpoint=https%3A%2F%2Fservice.example.com%2Fdancingai%2F`，显式配置示例父子页面的服务地址；该服务需允许双方实际 origin。自动同源接入只继承公开服务地址，不继承 headers、fetch、credentials 或父页会话。跨域内部需要增强 Runtime 时自行配置其检查连接；父子协作不代理凭证或提交。没有服务照常本地保存/复制/导出。

## 场景

在地址后添加 `?scenario=...`：

| 参数 | 验证内容 |
| --- | --- |
| same（默认） | 外层接入、内部无接入，自动安装；已有 React 只读检查 |
| both | 内外都接入，复用目标执行端；再加 `&outer=false` 验证仅内部接入时自动创建同源外层宿主 |
| cross | 跨端口、双方接入并允许，外层选取内部并统一反馈 |
| denied / cross-empty | 内部未允许来源 / 内部未接入，显示限制 |
| shadow | iframe 位于业务 open Shadow DOM 内，自动发现及原工作区检查 |
| nested | 三层目标在外层统一选择，反馈包含祖先路径 |
| blank / blob | 空白与 blob 嵌入文档，保留实际文档身份 |
| srcdoc | 记录承载地址和实际 `about:srcdoc` 身份 |
| sandbox | 禁止内部脚本但父页同源可访问，通过父页适配器检查 DOM |
| sandbox-denied | 脚本与父页访问都被禁止，显示限制 |
| opaque | 内部脚本可运行但 origin 隔离，只能独立使用；持久存储受限时提醒内存模式 |

按钮验证动态添加、移除和导航；`&frames=false` 验证显式禁用。反馈携带目标页面、frame 祖先链及可得的 frame 定位线索，坐标属于目标文档 viewport。跨域祖先由已准入父级声明；未接入的跨域外层不可读取，所以祖先链可能不完整。

React 存在与 DancingAI 接入是两回事。无源码插桩时仅提供可观察组件树、Props 和状态槽位；源码位置、具名 Hook 仍需增强 Runtime。无法读取 Fiber 时保留 DOM 检查并说明缺口。

浏览器扩展通过 `hosts/browser` 的同一个公开产物接入有权限的 frame。默认 activeTab 仅授权当前站点；跨域 frame 需在扩展设置授予对应网站权限。油猴需要匹配 iframe 的 URL 且不启用 `@noframes`。普通外层 script 不能越过同源策略；CSP 或浏览器限制页也可能阻止注入。没有脚本权限且外层无法访问的 iframe 不可检查。

运行后在根执行 `node examples/test/verify-iframes.mjs`，使用真实 Chrome 验证原 UI 选取、业务点击抑制、React、外层唯一 Notes、原编辑器保持、含截图字节的资源 JSON、CSS应用/撤销、祖先归属、导航与拒绝场景。测试不写运行反馈服务；可用 `IFRAME_SCENARIOS=same,cross` 选择特定场景。

`node examples/test/verify-frame-containers.mjs` 验证同源、跨域、嵌套和内部不可访问时的容器入口、父文档材料归属、选中高亮、草稿保留及窄屏菜单。

完整增强 Runtime 和四种注册 Canvas 可运行 `node packages/page/test/frames/outer-runtime.browser.mjs`。它创建临时应用和服务，验证原组件源码位置、截图和 Konva/Fabric/Pixi/Three 原对象材料统一加入外层想法，不写现有运行服务。

`node examples/test/verify-frame-service.mjs` 会创建临时独立服务和临时数据，验证同源/跨域 iframe 的实际提交及子页地址、祖先归属、截图附件回读，结束后清理测试自有数据，不写现有应用服务。

跨域剪贴板还受 Permissions Policy 限制，受限时使用原手动文本复制回退；sandbox 下载需要 allow-downloads。同源可访问时工具会借用祖先文档执行显式复制/下载，不改变材料归属。

复制给 AI 的紧凑摘要与完整导出可在运行上述样例后执行 `node examples/test/verify-prompt-copy.mjs` 验证：在外层真实选取内部按钮、加入 React 观察、点击复制，再导出 JSON 检查原资源和截图字节；使用独立浏览器存储，不提交服务反馈。

目标文档的公开 `window.dancingai.page` 仍代表它自己；UI 当前检查哪个 iframe 不会改变这个合同。已有子页独立草稿保留，新的采集与反馈统一进入外层想法。
