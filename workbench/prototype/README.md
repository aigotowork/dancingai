# Workbench 管理后台重构原型 v0.1

本轮原型回答：用户能否围绕资源，在一个紧凑工作区完成“找到问题 → 阅读现场 → 回复 / 报告处理 → 人工复核”，并在材料、文件、历史与恢复之间保持上下文？

从根 workspace 启动，无需独立安装：

```sh
DANCINGAI_PUBLIC_ORIGIN=http://192.168.2.178:6213 pnpm exec vite workbench/prototype --config workbench/prototype/vite.config.ts
```

新接入版监听 `0.0.0.0:6213`，局域网入口 `http://192.168.2.178:6213/`；原 `6198` 静态对照和 `dist` 保留。默认打开反馈处理，可直接打开 `/#/overview`、`/#/resources` 或 `/#/feedback/FB-0248`。

固定产物长期预览（避免其他模块重建触发开发热更新）：先执行下文原型构建，再运行 `DANCINGAI_PUBLIC_ORIGIN=http://192.168.2.178:6213 pnpm exec vite preview workbench/prototype --config workbench/prototype/vite.config.ts`。

原型工作区的业务资源与效果仍是明确标识的样本，不读写真实业务来源。回复、反馈和草稿在当前页面会话内保留；刷新会恢复样本；底栏“重置样本”重置样本数据与草稿。文件保存只作用于内存，固定交接可导出当前文件的 Markdown 样本。

页面浮动的 canonical DancingAI 工具通过公共 Vite 插件和 React 组件接入真实服务，用于检查原型当前 Document/组件、采集材料和提交原型评审反馈。该服务同端口挂载在 `/dancingai/`，项目为 `workbench-prototype`，默认数据目录 `/tmp/dancingai-workbench-prototype-6213`；与真实 Workbench 的6211资料独立。**工具中提交的资料持久保存，刷新或重置原型样本不会删除它们。**实际反馈可在同服务 `/dancingai/ui/` 读取。

`WORKBENCH_PROTOTYPE_PORT` 可指定端口；`DANCINGAI_PUBLIC_ORIGIN` 必须与使用的局域网地址/端口一致（未设置时为localhost）；`WORKBENCH_PROTOTYPE_DATA_DIRECTORY` 可指定独立数据目录。开发/预览都监听0.0.0.0且严格占用所选端口。新构建输出到 `dist-inspected`，不会替换原6198正在使用的 `dist`。

## 职能与资源

| 主体 | 任务与方法 | 关系 / 边界 | 源码依据 |
| --- | --- | --- | --- |
| Feedback | 列出、读取、创建、回复、普通状态、观察 / 比较依据、处理声明、独立人工确认 / 继续处理 | 属于 Space；显式引用 Context / 附件；普通状态不是人工确认 | `packages/api/src/feedback-service/contract.ts`、`workbench/src/service-feedback/handling/HandlingPanel.tsx` |
| Context | 目录及 summary / snapshot / structure / source / state / visual 六侧面读取 | 固定采集现场；缺失侧面如实不可用，不授予在线能力 | `packages/inspection-contracts/src/context/contract/schema.ts` |
| Runtime / Document | 文档选择、组件检查、读结构 / 状态、按当前能力采集 | 独立 Native 准入；必须绑定 project / session / connectedAt | `workbench/src/service-feedback/NativeInspection.tsx` |
| Review / Issue | 读取留存检查、Issue、验证和原依据 | 历史不依赖原 Runtime 在线；读取不重放执行 | `packages/inspection-contracts/src/protocol/service/history.ts` |
| File / Review / Handoff | 来源内浏览、阅读、评审、按权限保存、固定交接 | Source 明确目录、路径和权限；只读不能写；导出不代表发送 | `workbench/local/README.md` |
| Request / Receipt | 原请求、原输入、回执核对及部分 / 未知结果 | 未知冻结原输入，只查询原回执；not-found 不授权重发 | `workbench/src/service-feedback/recovery/results.ts` |
| Space / Project / Source | 选择准入范围、查看身份 / 能力 / 绑定与来源 | 三者身份独立；显式关联，不互换、不从导航授予权限 | `workbench/src/service-feedback/admission.tsx`、`workbench/README.md` |

附件归反馈证据区域，回复与处理依据归反馈上下文；组件与元素是现场 / 在线文档的目标，未另设全局管理菜单。项目凭据、服务配置、来源配置继续由原管理合同和宿主负责。本轮只读呈现准入，不虚构一个“所有资源都可增删改”的后台。

## 信息架构与交互决定

材料页现已在源码中明确提取 `ContextCatalogueLayout`（`contexts-workspace`）、`ContextDirectory`（`context-directory`）和 `ContextReader`（`context-reader`）。两侧对应关系与截图试点见 [Layout / UI Block 对照](../../uiux/comparisons/README.md)。组件提取保留原DOM层级、CSS类和原型状态owner；现运行6198静态资产未替换，试点通过显式selector定位其原区域。布局/业务组件对应要求不等于基础组件目录，Agent仍按实际复用选择共享控件。

- **默认反馈处理**：窄主导航 + 对象队列 + 正文 / 固定回复 + 关联证据。高频动作直接可见，普通状态和诊断信息在本地对话框。全文 / 讨论局部滚动，当前对象和回复保留。
- **工作总览**：样本队列、待复核、待核对原操作与继续工作入口；没有无任务依据的趋势图。
- **现场材料**：目录与六侧面读者；显式“返回关联反馈”。材料与当前在线页面分开。
- **在线检查**：项目 / 文档 / 连接身份、组件结构、当前能力、检查与采集，采集后可读固定材料。修改状态保持未授予。
- **文件评审**：明确可写 / 只读来源，文件 / 讨论两侧面与原反馈关联；草稿在根状态保留。
- **历史记录**：只读当时 Review / Issue / 原证据，回到原反馈才能继续当前任务。
- **操作恢复**：一项原尝试对应冻结输入与回执查询，不提供重新提交按钮；回执核对同步更新讨论与待核对计数。
- **资源与能力**：7 类任务资源及方法目录，展示权威来源与边界，方法入口指向对应工作区。
- **连接与权限**：HTTP Space、Native 项目、本地 Source 分开说明；场景控制放在此页的评审控制中。

桌面以 1440×1000 为主要检查尺寸；390×844 / 320×844 为窄屏边界。1270px 以下证据使用 canonical native modal，关闭恢复触发器；580px 以下队列改为局部横向选择，正文、主动作和回复仍属于同一个工作区。触控键盘 / 系统辅助技术尚未独立验证。

视觉采用浅灰画布、白色工作表面、低对比分隔线与紫色主操作；图标统一 Lucide。复用 `@dancingai/ui` 的 Surface、Button、IconButton、Dialog 及 canonical tokens；局部实验布局 / 令牌在 `src/styles.css`，没有修改全局组件系统，也没有独立主题实现。Reading Room 的图像用代码绘制，明确标为“重建示意”，不作为真实采集证据。

## 代表性操作

1. 默认 FB-0248：填写回复草稿 → 打开“现场材料” → 读取状态 / 图像 → 返回反馈，草稿保留 → 发送回复。
2. “报告处理”保存说明 → 进入“复核处理结果” → 独立勾选已对照依据 → 确认解决。普通状态与人工确认事实分别呈现。
3. “连接与权限 → 原型状态”选结果未知，或访问 `?scenario=unknown#/feedback/FB-0248`。发送后冻结输入 → 操作恢复 → 选原请求 → 查询回执 → 返回原反馈，只出现一条回复。
4. `?scenario=readonly`：正文与现场可读，回复和处理不可写。
5. 文件评审编辑草稿 → 其他工作区 → 返回文件，草稿保留；切换只读来源后不能保存；固定交接可实际下载。
6. Command / Ctrl + K 搜索工作区或反馈；窄屏菜单导航、Escape 关闭本地模态并返回焦点。

## 证据与限制

必要检查脚本为 `evidence/walkthrough.mjs`，使用现有 Playwright 与系统 Chrome，不安装另一套测试工具。结果与页面原件保留在 `evidence/`。类型检查和原型构建：

```sh
pnpm exec tsc -p workbench/prototype/tsconfig.json
pnpm exec vite build workbench/prototype --config workbench/prototype/vite.config.ts
node workbench/prototype/evidence/walkthrough.mjs
```

这是 Agent 在固定样本上的设计走查，不是用户研究或真实服务验收。HTTP / Native 授权、持久化、处理部分结果、丢失网络回执及真实来源的写入保证继续由各原生合同承担。未知结果演示采用明确的本地模拟分支；本轮不实现第二套服务规则。真实上线需要将选定界面接回 canonical readers / handling / admission / recovery，继续保留原分步效果与身份边界。

### 本轮实际观察

- 类型检查与独立构建通过；系统 Chrome 的两份走查结果共 43 项路径 / 状态断言通过，页面脚本错误为 0。原件为 [主路径结果](evidence/results.json) 与 [补充路径结果](evidence/additional-results.json)。两次 driver 的早期失败来自 DOM 名称不精确和读取早于 hash 导航完成；已改为精确定位与等待实际目标，并保留当前有界结果，不把 driver 失败归因于产品。
- 1440×1000 的反馈画面同时显示队列、完整问题三段、主要操作、关联 Context 图像与元信息，正文 / 讨论局部滚动；回复固定。主要报告与材料入口直接到达，普通状态经一次“更多”披露；报告后人工确认仍独立。
- 390×844 的正文仍使用 14px，横向队列保留切换，固定回复可操作；320×844 未出现页面横向溢出。证据模态的 Escape 关闭恢复原触发器及同一回复草稿。其他八个入口在390px做了页面溢出检查；这不等于所有内容的视觉接受。
- 现场状态可读、缺失源码明确不可用、在线断开后禁止采集、采集进入固定材料、实际 Markdown 下载、只读来源禁止保存、全局快捷搜索均已操作。未知核对只产生一条回复，并同步更新恢复计数。
- 原始静态原型服务 PID 3657943，监听 `0.0.0.0:6198`；局域网地址实际返回 HTTP 200。进程日志 `/tmp/dancingai-workbench-prototype-6198.log`。这份原资产继续作为静态对照保留，接入版沿上文6213启动；新配置和`dist-inspected`不替换其原运行资产。停止时只终止实际拥有的原型进程，不清理其他实例。

仍待验证：真实用户对新导航的理解、原型业务各页的真实服务组装与权限 / 持久化、处理的部分效果、触控软键盘及辅助技术。原型业务仍是可评审设计候选；下面记录工具本身的真实接入。

## DancingAI 接入版 · 2026-11-16

实际入口为 `http://192.168.2.178:6213/#/contexts`，固定生产预览使用本目录`dist-inspected`。实际listener PID2879036（launcher PID2878933），监听`0.0.0.0:6213`；日志`/tmp/dancingai-workbench-prototype-6213-preview.log`，运行记录`/tmp/dancingai-workbench-prototype-6213-state.json`。原6198静态对照继续运行。

点击右下角圆形DancingAI入口，可检查原型当前Document/真实组件，打开反馈面板，通过“添加对话材料”采集页面截图，再“提交反馈”。“反馈更多操作”可导出反馈与材料。工具保存的反馈在同服务`/dancingai/ui/`阅读；原型九页中的“发送回复/保存文件”等仍操作样本，原样本Context目录不会混入工具的真实材料。

已在系统Chrome实际检查生产组件树（85组件）、页面图像采集（1440×1000 WebP）、一次原生提交、独立SDK正文/原JSON/字节一致图像回读、原请求found、同服务Workbench打开原反馈、hash路由scope替换和390px单一收起入口。strict types与生产构建通过。公共插件已修复生产中React先于检查器执行导致组件树为空的初始化缺陷；没有使用浏览器诊断注入来通过检查。

原始回执和材料保留在[evidence/self-integration](evidence/self-integration)：[最终主链](evidence/self-integration/report-all.json)、[只读发布核对](evidence/self-integration/publication.json)、[原提交](evidence/self-integration/submission.json)、[独立回读](evidence/self-integration/readback.json)。`self-integration.mjs`发现原提交时复用它，不重复写入；`publication.mjs`始终只读。初始失败报告仍保留，不能作为当前通过或视觉接受证据。图片仅采集/解码和校验字节，没有进行新的截图视觉判定。


### 2026-11-17 Inspection 刷新

用户要求6213使用当前最新版Inspection。已从当前共享Page/UI/Inspection构建新的固定预览产物 `/tmp/dancingai-workbench-prototype-6213-latest-20261117`，通过 Vite preview 的显式 `--outDir` 启用；原 `dist-inspected` 和6198的 `dist` 均保留。6213继续使用 `/tmp/dancingai-workbench-prototype-6213` 数据目录、同一项目和服务地址。

当前listener PID3938720；日志 `/tmp/dancingai-workbench-prototype-6213-latest-preview.log`，当前状态 `/tmp/dancingai-workbench-prototype-6213-state.json`。真实Chrome验证 `/#/feedback` 的完整Runtime、FeedbackWorkspace组件、最新版Studio的Inspector/反馈分区，以及切到contexts再返回时单一工具owner与新scope；页面错误为空，未提交反馈或材料。证据 `.local/workbench-prototype-6213-latest/report.json`。本轮只重建/重启指定预览，没有修改原型业务逻辑。

### 反馈结构的共享消费

反馈页的状态筛选、队列项、对象头和状态文字现分别使用公共ChoiceGroup filters、QueueItem、ObjectHeader subject和StatusIndicator；页面保留筛选/草稿/导航及三栏滚动组合。对应设计与同源演示见[控件设计](../../uiux/systems/product/controls.design.md#从反馈原型提炼的集合与对象结构)。这批源码变更不会自动替换6213现有固定预览资产。
