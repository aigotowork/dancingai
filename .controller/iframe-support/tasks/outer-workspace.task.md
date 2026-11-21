---
schema: task
status: complete
agent: hero
description: 将可协作文档的完整Inspection与想法固定在最外层，目标文档只执行检查。
---

用户已授权实施。沿用[iframe模型](../../../.docs/designs/iframe-inspection.md)，本次拆分UI宿主与采集目标；原5432、原.local与并行图片能力保持。

设计：最外层拥有唯一Workspace/Notes；每个目标保留Document generation、原生Page API与受控picker/runtime/CSS租约。父子通过精确origin+Window来源协商私有MessagePort，允许原生检查操作，不代理Notes、Feedback或凭证。嵌套路径逐层验证；旧文档迟到结果拒绝。单内层同源安装可访问顶层宿主；无法接入的跨域祖先保留明确限制。

实施顺序：目标发现/路由及独立执行端 → 原HTML/React/Canvas/CSS界面适配 → 顶层统一会话与接入生命周期 → 消费验证和发布。

决定性案例：小iframe同源自动接入；跨域允许/拒绝；内有外无同源自动宿主；嵌套跨域路由；DOM/React/Canvas选择及真实图像加入同一想法；CSS预览/撤销；切换目标不换草稿或面板；导航/移除/异步结果失效；导出与临时服务回读原frame归属/图片字节。复用现有样例与Chrome配方，构建仅/tmp及精确发布，不重启5432。

实施与诊断结果：
- 新FrameTarget执行边界承载原Page API，外层复用完整HTML/React/Runtime/Canvas/CSS面板。原Document公开API语义保持。
- 同源直接调用显式结构化克隆；MessagePort也按原JSON合同验证。仅子页接入时通过原外层Document安装的私有端口连接Notes，不放宽Window消息来源检查，不创建fallback编辑器。
- 切换/断连释放picker、高亮、Runtime和CSS租约。连接退出递增generation，旧目标不能在重连后复活。自动安装等业务文档加载，优先等待已启动的Runtime工作区。

已执行证据（候选5546/5547与临时独立Runtime；未写5432反馈）：
- Page隔离tsc通过；Inspection CSS隔离tsc通过。frames/mount/controller 43项、原Workspace/CSS 12项、Feedback会话19项通过。
- Chrome原界面：same/both/cross/nested/shadow/srcdoc/blank/blob/child-only/denied/cross-empty/sandbox/sandbox-denied/opaque/disabled/dynamic/auto-pick通过；追加跨域三层nested-cross通过。200×100iframe的面板尺寸不受子viewport限制，编辑器DOM和草稿保留；截图字节导出、CSS应用/还原与导航失效通过。
- 完整增强Runtime：原CounterPanel详情及源码位置、组件截图、Konva/Fabric/Three/Pixi四场景JSON与图片共9份材料进入外层Notes，子页Notes保持空；无pageerror。
- 临时API真实提交同源和跨域各一条，回读JSON原子页路径、两层frame链和PNG字节通过。路径遵循原合同去除query/hash；完整导出不做紧凑摘要裁剪。
- 真实复制摘要170字、React Props/状态、HTML定位和原资源导出通过。
- 临时Chrome扩展真实action、已授权跨域注入、外层原picker、业务点击抑制、重复action不重复挂载通过。未授权子站点不注入、外层仍可用通过。

最终消费检查：5432直接地址可加载，公开API Runtime available、新frame peer及单工具根均确认，Chrome无pageerror或失败请求。5446的child-only已用发布产物复验；5432作为跨域子页接入5446后，原ReadingRoom/ArticleReader结构在外层原Runtime显示，子工作区实际不可见。未重启5432，未提交其反馈或改动持久数据。

补充诊断：已有选中对象时，原高亮Effect的清理与新picker争用同一个cancel动作；将clear-paint与cancel分离，复用HTML/React/Canvas/增强组件高亮。另将受控执行端picker的UI生命周期通知关闭，避免外层执行端先发结束通知而取消自己尚未返回的选取结果；只有外层UI发起全局选取生命周期。新增回归及跨iframe→兄弟iframe→外层真实选择验证此区分。

产物更新：精确原子同步Page拥有模块、Page browser ESM/IIFE、API同版浏览器资产、Browser扩展page.js以及原5446示例的私有bundle；未清共享dist、未覆盖client新方法。最终global SHA256 `555244a8612875f5703dccb7c40232cc1c317c68931dc77b7ea1cb87426f4d96`，本机收据 `/tmp/dancingai-outer-release-ogpgxj5q/final-receipt.json`。原43项后追加clear-paint回归；最后workspace 10项、隔离tsc、完整Runtime/四Canvas、跨域兄弟选择及返回外层、auto-pick均通过。

当前进程边界：已有5432的组件入口已加载新模块并验证；其旧进程 `/dancingai/dancingai.js` 返回404，本次未为静态服务路由重启用户应用。仓库API资产已同步，5446脚本示例直接供应同版bundle；不宣称旧进程的静态脚本路由已变更。

完成：最终发布后5446跨域真实UI复验（含兄弟iframe React选择及返回外层HTML选择）通过；5432再次确认Runtime available、pageerror空。Canvas原9项回归通过。示例与接入/限制文档已更新。真实技术限制保留：跨域双方接入与精确origin准入；不可访问且禁止脚本的文档、未接入的跨域祖先、closed Shadow DOM不强行跨越。

后续悬停修正：父文档进入iframe时只有pointerout(relatedTarget=iframe)，没有继续的父pointermove；原候选因此残留。picker在移入iframe、离开Document和blur时清除临时hover；iframe边界不覆盖内部候选。确认后的selection在picker结束时移除这些监听，保持原选中语义；HTML树/iframe边框仍可明确选中容器。4项回归与Chrome同源/跨域真实hover交接、原截图/CSS/React和跨iframe选择链通过；隔离tsc通过。精确同步picker和同版Browser资产，5446实际返回JS字节与候选一致；未重启5432或改反馈数据。

容器显式入口补齐（用户授权）：页面导航旁对当前内部目标提供“选中 iframe 容器”；当前为外层时通过“iframe 容器”本地展开列出可选外壳，包括内部未接入/拒绝的直接iframe。容器属于父Document，用父文档原HTML provider注册原Element，不能用屏幕中心命中或临时DOM属性替代。嵌套选择只向已准入父文档请求原容器句柄；主UI只切换原检查目标并打开原HTML面板，不新增Notes、不自动加入材料。

决定性案例：同源/跨域选择后真实tag=iframe与父URL一致；嵌套容器属于中层且两层frame provenance；不可访问内部仍能检查外壳；导航/移除和pending期间换目标拒绝旧结果；已确认容器不会随鼠标进入内容而撤回；原草稿/编辑器与已有材料保留。沿原units和Chrome样例验证，不重启5432、不写运行反馈。

容器入口实施：抽出原导航的私有DOM视图，复用现有UI控件；目标内容与真实外壳入口分离。容器登记接入本地和增强Workspace的原HTML registry；选择命令由generation和intent epoch保护，后续换目标可以立即撤回pending意图。首次从lightweight入口检查容器时打开原标准HTML面板，不创建新编辑器。修复HTML高亮Effect遗漏provider依赖导致远端切回本地没有绘制层；临时hover与确认selection保持独立。390px长标题菜单已实看，修正导航收缩成仅箭头的问题。

本轮验证：原frames/mount/controller扩展到52项通过（workspace新增真实父容器、嵌套登记、导航/移除、pending切换4项）；Workspace/CSS原12项通过。新增lightweight容器开启案例使用固定已发布Composer合同隔离验证。真实Chrome七类容器场景same/cross/nested/nested-cross/cross-empty/denied/sandbox-denied全部通过：原iframe tag、父URL/frame归属、确认高亮、原草稿/材料和编辑器身份、390px菜单边界均验证。原same/cross临时hover交接及原React/CSS/截图库链路通过。完整增强Runtime与四Canvas固定候选验证通过，并追加增强父Workspace中嵌套容器登记/HTML详情检查，共9份原材料保留。

构建与并行边界：本轮早期完整Page tsc两次通过。后续其他工作正在改Notes/service合同，当前源码整包tsc和普通browser builder出现feedbackSchemas/submitFeedback尚未由API dist导出的错误；未修改或覆盖这些并行源文件。最终候选从当前已发布Page dist复制依赖，只叠加本次8个模块，使用同一esbuild配置产出独立browser；这8个模块源码针对固定依赖的严格tsc通过，源码与固定快照逐字节相同。浏览器七场景和增强Runtime均验证此固定候选，不把未完成的其他源码打进当前发布。

精确发布：8组Page JS/declarations及5个同版browser目的地，共21个叶文件原子更新；原字节备份、计划与收据位于 `/tmp/dancingai-frame-container-release-dit2ytc6/`。global SHA256 `97511a2b05e9489587a5b01c55d920e7204de1f11fb19fdbacb72db75ac70f16`。首次原入口复验发现5446端口没有监听，响应核对尚未完成，继续恢复示例并复验。未重启5432，未改.local或运行反馈。发布后原入口复验结果随后记录。

最终交付核对：已恢复5446/5447示例进程，使用私有同版bundle；实际 `192.168.2.178:5446/dancingai.js` 返回 `text/javascript`，SHA与候选一致。发布后原5446的same/cross完整选取/hover/React/CSS链路通过；cross-empty外壳与nested-cross中层真实容器、草稿和390px菜单通过。一次并行Chrome观测中浏览器提前关闭，未当成通过，单独重跑nested-cross已成功。5432直接地址HTTP200、Reading Room Runtime available、pageerror为空；21个发布叶文件仍与收据一致。

共享检查的准确边界：新增lightweight单案例曾打印断言通过，但该runner随后以SIGTERM143退出；再次执行又被并行构建期间Capture缺失history-model产物阻断。因此未宣称最终整仓源码suite全绿；该行为已由固定最终bundle的三类未接入/拒绝场景在真实Chrome完成原入口验证。与本次8模块严格类型检查、此前52项/12项和最终候选完整Runtime四Canvas结果分开记录。用户要求的悬停交接、明确容器选择及外层面板连续性已在实际消费者交付。
