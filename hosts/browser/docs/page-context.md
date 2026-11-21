# 单 Feedback 会话与独立 Inspection 来源

原生扩展按钮打开 Page 公开 `mountToolWorkspaceHost`：工具栏、精简模式、面板标题栏和布局直接复用 Runtime 的组件。各按钮再次点击关闭原面板；标题栏关闭同步按钮状态。Browser 提供原生内容和回调，不再绘制另一套工具栏或可拖动面板头部。只打开 Inspection 不实例化共享正文编辑器、不读取或写入草稿。HTML 与 Runtime Inspection 可以同时打开、独立关闭，不关闭 Feedback。Launcher 根据 instrumentation 提示决定是否显示 Runtime 入口；每次进入仍通过 Worker 对原 Document 的证明与 finite grant，不把提示当作权限。Sidebar 提供反馈讨论、已存上下文和独立设置入口。

## Feedback

同一 Document 的真实工具经 `@dancingai/feedback-ui/session/browser` 共享 MAIN-world 协调点。Browser 仅注入固定 `feedback-session-main.js`，不传代码或凭据；首次显式 Feedback show/add 才 connect 并固定 owner，另一宿主只代理 show/add-retained，不读取或迁移另一份旧草稿。桥失联不创建第二个编辑器；未知追加只核对原 requestId。

唯一新正文表单来自 `@dancingai/feedback-ui/context-composer`：正文、多引用、复制／导出和提交。Browser 注入原 DOM picker、Chrome 草稿 CAS、独立 Context 留存端口，以及附件／提交恢复 footer。普通编辑不需要 Runtime、服务器或所选对象。每五秒合并保存；关闭/离开尽力flush，Worker 休眠后继续编辑。跨页旧 revision 不能覆盖新稿；unknown 保留本地文字并禁止重放。

提交通过用户明确连接并选择的原目录 client `submitFeedback`，不附造假的 observation/Document/page target。完整冻结 references JSON 与用户附件作为 materials；共享编辑器保持唯一正文。Browser 在网络发送前持久保存原 requestId、正文、引用、目录和 canonical compact material intent；结果带回原 native materials/steps。提交结果未知跨 Worker 重启仍禁止重发，重新打开编辑器不会绕过原journal。未绑定目录可复制/导出并进入设置，不能声称提交成功。原文件 draft、parked、mutation 与 feature-attempt 在 Feedback 恢复区可读，原编辑／讨论入口继续保留。

## Inspection

Inspection面板嵌入共享结构树和节点数、焦点/层级控制、选中节点元数据。HTML显示真实tag/role/children，不显示没有供应能力的源码/状态模块；获准Runtime使用原finite picker grant、exact Document/session查询组件来源、源码和状态。结构树不是第三个浮窗，页面几何轮廓保持透明。默认一层，深度、technical过滤、树展开和聚焦互相独立。

树和所选对象详情分别滚动。Runtime选择后自动读取状态；源码是带完整位置tooltip的复制icon，状态不再受140px小视口裁切。显式采集后，所选对象、父对象、可见页面的截图缩略图直接显示，点击通过共享Dialog预览原图，并提供独立复制/下载icon。预览不重新采集、不保存，切换对象或退出会清除原预览。

HTML、Runtime 与 CSS 可在展开、紧凑和关闭间切换。紧凑模式以单行工具栏保留来源图标、选择、结构轮廓、深度、聚焦、展开和关闭；窄屏仅在需要时局部换行。原结构控件移动到紧凑槽位，保留所选对象、过滤、树展开和聚焦状态；切换展示模式不重新读取结构。紧凑选择只更新身份，展开后才读取所选 HTML 内容或 Runtime Props、渲染内容与状态。关闭 HTML/Runtime 停止结构观察并取消自己的选择，不追加 Feedback。

CSS 复用同一 Document 的 HTML 选择器；HTML 尚未打开时仅创建隐藏的 provider，不展开完整 Inspection。Runtime 有 instrumentation 提示时可从 CSS 直接选择：沿用工具原有 `prepare-runtime` 证明和 `open-overview` finite grant，新增 overview 保持隐藏、停止结构观察，再借用其原选择器。取消会阻止迟到的证明或激活展开 Inspector；已有 grant 也可直接复用。提示仅决定入口展示，不代替权限验证。CSS 选择时临时收成工具栏，露出窄屏页面目标；完成或取消后恢复原展示并将焦点返回 CSS。选择成功切换至「选中样式」，取消保留原目标。选择器在同一 Document 内互斥，关闭 CSS 会取消它发起的选择。CSS 紧凑模式保留原工作区、预览、标签和搜索状态；选择能力变更仅更新回调，关闭或范围撤销还原所拥有的临时预览。HTML 属性详情展示 Capture 提供的匹配声明与变量引用，不宣称判定最终 cascade winner。

HTML选择的是实际DOM目标；默认语义树和technical开关只控制结构浏览，不限制选取。DOM可访问名称、角色和描述由`dom-accessibility-api`从有界、去除表单值的投影计算，连同明确ARIA属性、隐藏/可聚焦事实写入同一Context snapshot。详情、复制摘要、导出与服务保存消费同一份观察；不将其描述为原生浏览器Accessibility Tree。

打开并聚焦Inspection后，`Alt+Shift+C`开始选择，`Esc`取消。快捷键只由当前前景面板响应，编辑输入、IME和重复按键不触发；HTML元素选择的标记层不参与命中测试，保留hover内容。工具状态和节点操作菜单使用共享锚定popover，在原ShadowRoot保留样式，通过native top layer避开树裁切，并根据视口翻转位置。复制成功用两秒气泡；真实错误和未确认保存保留在对应操作区。

`@dancingai/inspection-context`拥有统一ContextCapture/Provider；Capture只实现HTML provider。HTML host查询depth=2000（节点预算），拒绝跨路由采样，排除所有工具根。Runtime每次显式capture在原证明scope前后核验，结构和状态顺序读取，不冒充原子快照。浏览/悬停不capture、不写草稿。

Inspection自己的「保存上下文」冻结并保留原capture及真实服务receipt，不初始化Feedback。复制引用只复制原成功readURL，不重采或重存；改变live焦点不改变原saved引用。只有明确「添加到反馈」才lazy打开共享composer，等待ready并调用addRetainedCapture，沿用相同URL且不再次retain。失败/unknown显示在Inspection自身，不自动重试；Feedback拒绝接纳也保留Inspection原结果。

## 留存权限与范围

页面消息只发送capture，不选择Server、目录或凭据。Worker只借用已明确连接的Server origin调用`@dancingai/api/context`，不要求选择Feedback目录。服务端独立配置Context Resource根目录和Origin白名单。未连接时可在本地组织和复制上下文；保存失败不声明已存服务。只有真实成功结果包含可读取服务地址，数字[#N]不是远程ID。只有显式capture才采集截图；浏览或悬停不截图，原native截图quota与文件反馈图片路径保持。

原native注入与sidebar明确tab重开以Chrome当前Document为目标，不从URL发现Runtime、不查无关前台tab。导航撤销inspection provider；SPA保留Feedback正文。关闭面板只隐藏，不销毁未知状态；真实Document退出释放listeners/工具并尽力flush。

## 验证入口

`test/page-context-browser.mjs`使用隔离Chrome、真实原生action、HTML结构和loopback API：验证Chrome草稿/CAS/Worker停止、两个面板、独立Inspection保存复制和lazy handoff、原目录提交/读回、关页后按readURL读取。`src/page-context/**/*.test.ts`覆盖事务、元数据、未知提交恢复与不重放。当前验收与历史尝试见[验证记录](../.docs/context-workspace/validation.md)。不修改已安装profile；实际Runtime完整流由产品集成验收。

紧凑工具的维护场景为 `test/compact-tools-browser.mjs`，只消费显式候选，不构建或修改已安装 profile。在本应用目录执行 `BROWSER_COMPACT_ARTIFACT=/absolute/fresh-browser-dist BROWSER_COMPACT_EVIDENCE=/absolute/new-evidence node test/compact-tools-browser.mjs`。它保留 HTML 紧凑选择/层级/聚焦、CSS 首次隐藏选择、取消与焦点恢复、宽/窄屏预览和还原的 DOM/状态 JSON 与真实截图；Runtime 原 grant 集成及精确读取次数由 `src/page-context/inspection-panels.test.ts` 的受控测试覆盖，普通页面场景不声称具备 Runtime。

配置的反馈管理地址由原 Worker 状态提供，显示在共用工具栏中。Browser 的服务、Chrome 权限和数据所有权不迁入展示宿主。真实注入、模式、按钮、手机宽度、选择退出和重注入的操作及截图见[维护场景](../test/page-tools/README.md)。
