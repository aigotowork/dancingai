# Page 自反馈体验入口

`@dancingai/inspection-page/experience-source` 导出 `mountInspectionPageExperience`，把实际 v2 Workspace 和实际 page-control controller 挂为可检查对象。开发宿主用同一个观察 Client 选择该 UI，普通观察工具仍使用 closed ShadowRoot 和原工具排除标记。入口不安装 Client、不建立 WebSocket、不启用 frame cooperation。

```ts
import { mountInspectionPageExperience } from '@dancingai/inspection-page/experience-source';

const subject = mountInspectionPageExperience(parent, {
  bridge, // 宿主准入的当前 Document / session
  transport, // 此 subject 专用；不要借用观察工具的 transport
  initiallyOpen: true, // 默认展开；false 可体验紧凑入口
  // fileFeedback, formatIssueHandoff, onNavigate, onRemove 均可选
});
await subject.ready;
subject.open(); // 展开原工作，不重建 controller
// 宿主卸载时：
subject.dispose();
// 然后由宿主终结自己创建的 transport / 其他服务。
```

controller 可以 connect/disconnect 专用 transport，宿主保留其终结销毁责任。`dispose()` 幂等，释放 root、React 订阅、样式租约、session adapter、草稿订阅和 controller，并移除自己的 element；pagehide 同样释放这些资源。返回的 `controller` 可用于显式准备场景，`ready` 保持 controller 原语义，不保证远程能力可用，也不代表浏览器完成绘制。

源码入口要求 TypeScript/TSX bundler，并与宿主共用 React。Inspection Vite 的 `sourceRoot` 应指向仓库根，instrumentation include 包含 `apps/inspection-page/src/**/*.tsx`；由转换后的实际组件提供 source/component identity，不伪造静态名字。普通构建也提供 `@dancingai/inspection-page/experience`，但打包后的文件不能替代原 TSX instrumentation。启动方式和真实浏览器证据由[自反馈体验宿主 Task](../../../products/.controller/inspection-self-feedback/task.md)维护。

Subject 使用 open ShadowRoot 和 `data-inspection-page-subject`，局部样式把面板放在 parent 内。父容器负责可用宽度和明确的高度（至少 480px，例如 `parent.style.height = '800px'`）；改变 parent 高度立即调整面板，无需重挂载。隐藏只用于浮动工具位置/尺寸调整的拖动柄，保留展开、收起和任务切换；工作区仍可内部滚动。容器查询让窄宽度工具栏适配真实容器，并保留连接状态。所有默认工具挂载仍是原来的 fixed/closed/excluded 形式，运行时的全局工具排除规则没有改变。不要把 subject 放在一个工具排除标记的后代里。

体验草稿与偏好仅保存在本次挂载的内存中，不读取或写入普通工具的 sessionStorage/localStorage，也不恢复原工具的未知提交。页面内文案明确刷新前应复制正文。真实提交仍由传入的 ports 决定：有 fileFeedback 时使用原文件保存流程，未提供时使用原 Runtime Issue 流程；入口没有模拟成功、截图或保存。使用场景 transport 的宿主必须明确标注模拟操作，并对未实现的 RPC 返回明确错误。

“关闭”现在位于顶部工具栏，仍进入原关闭确认；“收起”保持独立。Subject 不包含浮动工具的内部边缘调整控件，父容器选择高度或原生拖动尺寸仍是唯一尺寸入口。底部退出行及版本标签不再占据内容高度；320px 工具栏保留全部操作的图标与可访问名称。

维护场景与焦点检查在 [experience.test.tsx](../test/experience.test.tsx)：

| 步骤 | 期望和检查 |
| --- | --- |
| 已有观察工具草稿时打开 subject | 实际 Workspace 展开，真实 controller 启动整页草稿，不恢复观察工具正文/偏好 |
| 编辑正文，收起后再展开 | 同一 controller 和正文保留；subject 不改写观察工具存储 |
| 同时存在两个 mount，销毁一个 | 仅移除自己的节点、样式和订阅；另一个仍可用；重复销毁无副作用 |
| 普通 v2 mount / pagehide | 原 closed/excluded 和草稿恢复行为不变；页面退出释放 subject |
| 外层观察工具选择 subject、提交反馈 | 宿主实际浏览器验收 source identity、可见布局、截图和独立文件效果；JSDOM 检查不证明这些结果 |

本地焦点命令：在 `apps/inspection-page` 执行 `./node_modules/.bin/vitest run test/experience.test.tsx test/v2-session.test.ts` 和 `./node_modules/.bin/tsc --noEmit`。不要为这组测试重建共享 dist。

宿主已启动后，在仓库根执行 `node apps/inspection-page/test/experience-browser.mjs`，默认访问 `http://127.0.0.1:5440/?dancingai=true`；可用 `EXPERIENCE_URL` 和 `EXPERIENCE_EVIDENCE_DIR` 指定 URL 与独立证据目录。此 runner 只编辑未保存的草稿，检查桌面/手机 viewport、父容器宽高、工具栏可达性、原始源码点选，并断言没有调用文件保存。不同尝试用不同证据目录，保留失败原因。实际保存和 runtime 截图由宿主 integration runner 验收。
