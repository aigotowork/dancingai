---
schema: task
status: completed
agent: rune
description: 将写想法拆为可检查的JSX组件、压缩标题与元数据布局，并打通组件截图反馈引用。
---

输入为原5542页面c102反馈与context-3.json（读取副本 `.local/runtime-c102/`）。要求编辑器内部职责可检查，标题左侧/标签和来源右侧同行，减少空白，并能把选中组件截图加入反馈。原反馈只有组件JSON，未伪造或回填历史截图；原始5542数据保留。

实现沿用原模型：Ideas拥有集合/标签/来源，Composer控制器拥有草稿、CAS、材料、保存和提交；呈现改为具名JSX，不复制业务状态。`blocks.tsx`含ComposerTitle/Editor/Materials/Actions/Status/Preview、ContextReference等；`ideas/metadata.tsx`含IdeaMetadata/TagEditor/Source。原DOM挂载与Notes/服务提交接口保留，提交控件和库列表仍有原生DOM实现，不声称整个Page已转换React。

标题32px，标题在左、标签和来源图标在右侧同行；正文高度随视口收紧。标签预设、自定义、移除、来源展开、Escape回焦点保持。元数据样式由自己的`:scope`根拥有，移除工作区里的旧元数据样式。

React根挂在真实header中，使文档内Runtime能发现它；标题和复制操作各有稳定portal target，布局只移动这些target。解决了脱离文档root被Runtime跳过，以及移动React子节点后事件/卸载失效的问题。原草稿、光标和借用生命周期保持。

ProviderCopyActions新增“截图到反馈”和逐张图片添加。只传原snapshot与选定图片，不retain或自动提交。失败不新增无图引用，下一次明确点击重新采集；同一冻结图片复用同一提交对象，沿用原Feedback会话的请求去重。引用可展开预览所选视角，JSON和服务附件保留图片原字节。

额外定位到原生截图自身失效：visual freshness把观察工具host的hidden/style变化计为业务视觉变化，截图因此返回stale-capture。`inspection/src/client/evidence/visual-freshness-lifecycle.ts`复用原isInspectionToolNode边界过滤工具DOM变化；普通DOM subject和包含真实业务变化的混合批次仍会失效。没有放宽registry/session/provider或真实页面变化栅栏；临时诊断日志均已移除。检查稳定截图时先等待subject自动保存完成，真实保存中改变DOM仍可拒绝图片。

验证结果：

- Page与Inspection完整源码分别隔离编译到 `/tmp/dancingai-rune-c102-page`、`/tmp/dancingai-rune-c102-inspection`，最终均通过。中间遇到并行client合同集成错误，由原owner修复后检查通过，未用本Task绕过。只发布明确拥有的Page输出及visual freshness增量，不清dist；保留hero的最新摘要formatter和Ideas view改动。
- portable/composer 8项通过，增加inline移动后标题编辑、Escape、复制事件验证；portable/interactions 40项通过，覆盖截图选定视角、无图拒绝、显式重试、冻结payload复用。提交恢复/页面截图失败7项通过。新增真实MutationObserver视觉边界3项通过，覆盖工具显隐不失效、普通subject变化失效、混合批次业务变化仍失效。
- 完整Chrome独立服务流程通过：390px默认、名称局部避让、页面截图失败恢复/真实图片、紧凑标题/标签/来源和键盘动作、原生选取ComposerTitle与blocks.tsx源码、选中截图引用预览/JSON、实际反馈提交与GET附件图片字节一致。证据 `.local/playground-feedback/1794774697886/report.json`。只清理本测试独占的临时服务和数据，不向用户5542服务提交测试反馈。
- LAN5542独立浏览器也验证了子组件选取、真实选中图片、引用预览/JSON；图片位于 `.local/runtime-c102/component-probe/`。UI设计复核确认标题/图标同行，正文与动作在窄面板内，组件图片确为标题、标签和来源区域；不是逐像素渲染器承诺。

消费入口仍为 `http://192.168.2.178:5542/?scene=runtime`，监听0.0.0.0:5542、默认390px、HMR关闭，手动刷新取最新代码。为清除并行新增合同的Vite缓存，仅重启本人5542实例；当前PID50360，PID文件 `/tmp/dancingai-playground-rune-dev.pid`，数据 `/tmp/dancingai-playground-rune-dev`保留。原5432和其他运行实例未停。后续Canvas/本地React截图扩展已由lazu按新用户要求继续，不属于本Task的已验证范围。
