# Workbench 站点结构与设计身份

[sitemap.json](sitemap.json) 是本产品的正式页面结构源；使用当前UIUX原生`Sitemap version:1`，不作为生产路由、领域协议或组件实现注册表。完整组件/parts/源映射由[Workbench组合设计](systems/product/workbench-composition.design.md)拥有；原生接口、类型与输入供给由[领域模型](../workbench/.docs/domain-model.md)拥有。当前工作归[UIUX方法对齐交付](../.controller/workbench-redesign/uiux-alignment.delivery.md)。

## 页面与路径

服务版从「反馈处理」进入，已准入范围可打开「现场材料」与「源码版本」。同源发现只读 Source 时显示「项目源码」，认证历史仍要求唯一项目绑定。独立在线检查页已移除。目标页面内的检查工具保持独立。侧栏、窄屏抽屉及快捷导航消费同一份可用入口。「连接设置」在顶部，提供当前身份、权限、可用来源和本窗口操作回执入口。以下路径仍可解析，是设计身份和兼容入口；总览显示反馈，资源目录转文档或设置，精确现场和原回执保留可读路径。本机配置模式的评审和副本保有各自的读写能力。

保留的设计身份各自映射到其能力与兼容地址；服务工作区新增「源码版本」，只读取所选范围的发布目录。Sitemap 中旧总览、保存/评审和独立资源目录组合保留为本机及历史设计供给，不作为当前 service 已实现的承诺；当前组合由[工作区 Block 设计](../workbench/.docs/workspace-blocks.design.md)和[领域模型当前服务工作区](../workbench/.docs/domain-model.md#当前服务工作区)拥有。Context 和附件仍有独立原件身份，局部披露不改变其领域归属。Sitemap 的 `path` 表示设计路径；现有宿主继续使用原 router 和准入。

| 设计入口 | 原型fragment | service fragment | local pathname |
| --- | --- | --- | --- |
| `/overview` | `#/overview` | `#/overview` | `/overview`（`/`也进入总览） |
| `/feedback` | `#/feedback` | `#/feedback` | `/feedback`；原文件讨论继续接受`/reviews`及明确的来源/目标 |
| `/contexts` | `#/contexts` | `#/contexts` | `/contexts`展示此profile未提供服务目录的边界与继续入口 |
| `/files` | `#/files` | `#/files`读取已发现的项目源码，携当前快照发起反馈；未提供时显示真实边界 | `/files`；原`/current`、`#workbench/v1/`继续解析 |
| `/source-builds` | — | `#/source-builds`按当前工作范围查看发布目录，支持 `build` 精确查询 | — |
| `/history` | `#/history` | `#/history`使用认证Native历史 | `/history`；原`/projects/...`深链保留原版本约束 |
| `/recovery` | `#/recovery` | `#/recovery`核对本窗口原请求 | `/recovery`区分原journal、浏览器原输入与本窗口Source保存 |
| `/resources` | `#/resources` | `#/resources` | `/resources` |
| `/connections` | `#/settings` | `#/connections` | `/connections` |

旧 `#/service-inspection` 迁移到同范围反馈队列，显式历史模式迁移到历史；它不属于当前 Sitemap。精确地址组成继续归`workbench/src/service-feedback/navigation.ts`和local `FocusedWorkbench.tsx`及原reader。service的mount、`space`、literal `resource`、`feedback`、`conversation`、队列/搜索/页码与`fromFeedback`不是Sitemap的通用路由参数。工具`links.params`只用于其声明的path参数，本设计不往其中塞业务query。返回原反馈必须有显式原关系；资源页方法入口只导航到实际工作区，不授予权限或自动执行操作。

## ID和组件表达

- Page、Layout、Block、关键Component分别表达入口、空间责任、业务区域、局部交互；使用稳定的语义kebab-case ID。具体词表集中在正式Sitemap和组合映射，不维护第二套常量注册表。
- 保留既有`contexts-workspace`、`context-directory`、`context-reader`、`context-reading`身份。加载、空集、错误、缺失侧面和窄屏披露不会改变其责任ID。样本资源地址、标题、序号或DOM位置均不参与设计ID。
- 定义ID用于复用某一责任；composition里的实例ID用于标识某页某slot的一次放置，以页面范围命名，且与定义ID不同。同一关键Component在多处使用时可重复定义引用，但实例各自独立。
- `data-ui-page/layout/block/component`定位实际已有根；`data-ui-instance`属于结构候选实例。标记不能代替组件封装或调用供给，也不为携带标记添加改变几何/焦点/滚动的wrapper。未加标记的现有区域保留显式selector/source映射，不冒称全站运行资产已换版。
- 菜单、处理表单、图片放大、材料披露、连接设置及原始记录披露继续归所属页面或公共壳，隐藏仅是初始状态；其触发、关闭和返回见组合设计，不另造独立页面。

Feedback完整流程按实际组件再次对齐：`feedback-conversation`位于主体header内、原Annotation对象头之前；`feedback-discussion`保持关键Component，原回复/状态结果`feedback-operation-results`是`feedback-reply`的Component parts，与编辑共同位于SubjectLayout editor。对应源码标记使用相同层级，无新增wrapper；在服产物的具体marker版本由集成Task说明，Sitemap编辑不等于替换其bundle。

## Layout、slot与滚动

公共壳拥有主导航、范围/快捷操作和任务内容；Page保留标题与剩余空间。反馈工作区拥有队列、主体/固定回复和就近材料；目录类页面拥有目录与读者。Overview按关注任务、当前连接、工作路径和最近留存组织；连接页按HTTP、Space、Native与Source各自权威分区。

Sitemap内建`sidebar/vertical/stack/tabs`是结构编排的基础表达，保留slot归属、顺序和隐藏实例；精确比例、断点、局部滚动、固定编辑和容器连续性仍由具名Layout及`@dancingai/ui`实现。结构预览与生成骨架不建立正式产品的视觉还原结论；真实场景绑定存在时消费原组件及fixture，不用结构占位证明该Block已运行。

目录/读者在窄屏局部切换，选中主体与同一reader保留，返回目录恢复原行焦点；反馈材料使用原局部模态并返回触发器。关系导航和局部披露是两种边，`links`只记录跨工作区目的地；状态转换继续由所属组件和原生操作合同表达。

跨页导航边从页面实际composition实例出发，公共主导航在各页分别引用同一定义；局部关键组件的动作归属其当前包含Block实例。这样UIUX结构预览能直接导航，关系图也不会把共享主导航的所有出发点误归第一个页面。快速导航目的地与主导航一致，不重复维护两套等价边；原生业务query与权限仍留给产品adapter。

## 使用和继续推进

运行当前工具：`uiux dev . --host 0.0.0.0 --port 6196`；站点结构入口为`http://192.168.2.178:6196/#sitemap`。保留已有产品与认可原型服务。后续可在UIUX保存`uiux/sitemap.draft.json`并比较/应用，也可直接版本化编辑正式文件；文件草稿、本机恢复和正式source含义按`uiux docs sitemap`。

当前正式实现与验收归[工作区演进](../.controller/workbench-redesign/workspace-evolution.delivery.md)，访问既有 [6237 Workbench](http://192.168.2.178:6237/dancingai/ui/)。当前服务工作区以已验原型 WB-1～WB-4 为依据，保留 [独立原型](../workbench/prototype/workspace-review/README.md)作设计参考；原型本地样本、受控 client 检查与实际 provider/浏览器结果分别记录。

此前[Context 对齐](../.controller/workbench-redesign/uiux-alignment.delivery.md)和[Feedback 完整流程](../.controller/workbench-redesign/feedback-flow.delivery.md)保留历史同数据证据。旧验证地址不作为本轮运行入口，也不由单个 Context/Feedback 场景推导全站已验收。后续变更维护实际 provider、兼容地址、权限与返回关系，并在本轮 Delivery 中记录已执行范围。
