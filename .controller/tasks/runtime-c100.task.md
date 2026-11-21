---
schema: task
status: completed
agent: rune
description: 修复 Runtime Playground c100 密集组件名称远移及显式页面截图无图片的问题。
---

用户反馈 c100：在 `http://192.168.2.178:5542/?scene=runtime` 打开轮廓和全部名称后，名称远离组件；点击页面截图却只得到页面上下文。原反馈及两份 JSON 保留在服务，读取副本和证据位于 `.local/runtime-c100/`，原材料没有图片。

沿用 [Playground](../../playground/README.md) 的普通 DOM 开发对象和手动刷新方式。标签布局由 Inspection `overlay/exploration/boundary-labels.ts` 拥有；Page 截图由 `screenshot-provider.ts` 和 `context-workspace/html/provider.ts` 拥有。保留 hero 正在完成的目标 Document/frame 截图修正，不改 frame 合同，不清共享 dist，不改原 5432 服务或用户反馈。

已确认原因：标签避让候选覆盖整个视口；截图 guard 将带 `data-dai-dom-surface` 的可读普通 DOM subject 误判为不可读封闭根；显式截图操作在没有 visual 时仍成功返回上下文。

已交付：名称仅在两行高度范围内就近避让，空间不足时省略概览名称，保留轮廓、当前名称优先与结构树访问；普通 DOM subject 允许 DOM 截图，真正封闭根仍拒绝；显式页面截图必须含 page visual，否则显示可理解的失败原因并保留草稿与已有材料。成功引用明确显示「页面截图」，展开可查看保留的图片。用户追加的默认 390px 已实现，仍可切换自适应，维持关闭 HMR 和手动刷新。

验收证据：

- 原 1908×962 页面复现的最大标签偏移为 1852px；修复后桌面与 390px 浏览器视口最大偏移均为 44px，无名称交叠，密集处省略其余名称。原5个稀疏名称、18个重合边界省略和树焦点优先揭示、省略名称仍保留轮廓、异步选取隔离检查通过：`packages/inspection/test/.local/exploration-interaction-1794770338788/result.json`。
- 普通 DOM 及封闭根 Screenshot provider 10项、显式页面截图与失败保留草稿2项、Context原有13项通过。Inspection、Page完整源码及Playground严格类型检查通过，分别隔离输出到 `/tmp/dancingai-rune-c100-inspection`、`/tmp/dancingai-rune-c100-page-final`，未清共享dist。Page初次编译遇到并行Canvas的JSONType错误，其owner完成JSON转换后最终全量检查通过。
- 独立服务实际 Chrome 完整流程通过：默认390px、桌面/窄屏局部标签、失败不新增引用且正文不变、成功引用及展开预览、JSON导出包含真实图片、1908×962图片解码、提交后通过GET附件接口读回完全相同的图片字节。报告 `.local/playground-feedback/1794770525566/report.json`；自有测试服务和临时数据已清理。新场景已注册到根 `check:playground`，本轮执行上述针对性检查，未重跑完整根命令。
- 原LAN地址独立浏览器复查通过，包含默认390px、桌面/窄屏标签、截图失败恢复与真实图片预览/导出，不向用户服务提交反馈：`.local/playground-feedback/1794770734180/report.json`。原c100反馈fingerprint未变，仍保留原始两份JSON，没有回填虚构的历史截图。

实际消费：精确发布Inspection的boundary-labels.js及Page的Composer blocks/model/layouts三个增量文件；hero发布的截图Document/frame实现保留了本次guard和无图错误。其余应用源码由Playground直接消费。原5542进程缓存新增Canvas前的包exports而返回500，已仅重启自有实例刷新缓存，未改原5432或其他实例。当前PID **4064348**，监听 **0.0.0.0:5542**，PID文件 `/tmp/dancingai-playground-rune-dev.pid`，原数据 `/tmp/dancingai-playground-rune-dev` 保留。

界面观察：名称集中在其组件附近，省略代替长跨屏连线；引用的「页面截图」和折叠预览可让用户确认图片已生成，真实图片中包含普通DOM Runtime区域。截图仍是原DOM渲染能力：已观察到原生details的绘制表现与浏览器截图有差异，不宣称逐像素等同。首次临时服务若发生Vite过期依赖504，测试仅对该确切情况执行一次显式刷新，不改变产品的手动刷新策略；应用500等错误仍直接失败。
