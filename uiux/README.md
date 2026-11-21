# 产品 UIUX 场景

Workbench的正式站点结构见[sitemap.json](sitemap.json)，设计路径、ID及宿主边界见[站点设计](sitemap.design.md)；九入口的Layout/Block/关键Component/parts与真实源码映射见[组合设计](systems/product/workbench-composition.design.md)，接口与类型源见[领域模型](../workbench/.docs/domain-model.md)。当前补齐和Context首个同数据运行闭环由[UIUX方法对齐](../.controller/workbench-redesign/uiux-alignment.delivery.md)记录，不能由结构声明推导全站组件已同数据验收。

后续[Feedback完整流程](../.controller/workbench-redesign/feedback-flow.delivery.md)已完成可操作的整页与真实服务接入：会话/独立评论、Context往返、回复/处理/人工复核、新建/追加和原回执读取。正式产物及当前数据/进程归[集成Task](../.controller/workbench-redesign/tasks/feedback-integration.task.md)，[最终专业报告](evidence/feedback-native-v2-review-20261116.md)已接受本批整页、披露与最后窄屏修正，业务与专业接受范围分别记录。

当前默认产品源码为 [`workbench/src/product/`](../workbench/src/product/)；实际服务入口由根 workspace 打包到 `/dancingai/ui/`，本机入口由 `workbench/local/ui` 消费。历史真实/受控场景与旧 ServiceShell 仅用于验收记录，见[归档入口](../.archived/workbench/README.md)和[Feedback预览说明](../workbench/feedback-preview/README.md)。[站点结构](http://192.168.2.178:6196/#sitemap)仍保留设计目录。

早期Context独立切片的运行/证据仍见[原preview](../workbench/context-preview/README.md)，交付时曾用6210；最终Feedback发布观察时该端口未监听，本批未替换其资料或重启它，当前Context操作沿6211/6212继续。6196中的无scene定义仍为结构占位；canonical Context代表场景在既有`product/catalogue`目录消费同实际组件与Mock，Feedback完整flow在既有`product/workspace`提供独立宿主入口。

原型到实现的Layout / UI Block对照见[comparisons](comparisons/README.md)：当前使用工具自带`uiux compare`定位具名区域，保留原始几何并做有限平移的像素初筛。旧项目内脚本是历史试点；通用方法与工具归UIUX，业务流程、数据来源证明和专业设计判断由产品owner承担。

唯一正式组件/令牌由 `packages/ui` 维护，设计资源在 [product.design.md](systems/product/product.design.md)。公开使用：

当前默认消费者与共享层尚存的重复、变量和布局边界，见[2026-11-17设计系统收敛审阅](evidence/design-system-audit-20261117/review.md)；清单区分已存在能力与迁移建议，不表示这些重构已完成。

```tsx
import { Surface, WorkbenchShell, TaskPage, WorkspaceLayout, SubjectLayout,
  ObjectHeader, QueueItem, ReplyComposer, StatusIndicator, RelationLink } from '@dancingai/ui';
import '@dancingai/ui/styles.css';
// Surface variant="workbench" density="compact" theme="light"
```

`packages/ui/src/patterns/workbench-layout.tsx` / `workbench-controls.tsx` 是typed props权威。Shell在嵌入已约束高度的host时显式用fit="container"；默认viewport独占100dvh，不与外置摘要叠加。NavigationGroup(label,children)提供任务导航分组。TaskPage放heading，剩余空间放WorkspaceLayout。queue直接提供QueueItem，children放SubjectLayout，editor放ReplyComposer；evidence传实际reader且evidenceOpen/onEvidenceOpenChange由caller持有。主题默认不影响其他Surface消费者。单独布局可在任意Surface使用同一尺寸角色。

根workspace命令：`node packages/ui/scripts/styles.mjs` 和 `pnpm exec tsc -p packages/ui/tsconfig.json` 增量生成公共CSS/JS/types，不清共享dist。`uiux check .` 验资源，`uiux dev . --port 6195` 开UIUX；`uiux build .` 仅输出本owner的uiux/dist。需要Node24+、根React/ReactDOM19和当前安装的UIUX工具。UIUX-only文件中的 `@longwork/uiux` 类型由工具解析，正式产品不导入这些文件；`node uiux/scripts/check-types.mjs` 使用当前CLI的原生类型验证，没有复制schema或把全局工具当产品runtime依赖。

实际浏览/交互证据由Task和 `evidence/` 记录。场景只有显式展示夹具，不能证明真实业务接入。

非反馈组合：[`product/catalogue`](systems/product/catalogue.design.md)，当前预览 `http://192.168.2.178:6196/?system=product#product/catalogue`。画布同时维护“材料目录与六侧面阅读”和“职责、关系、方法与独立身份”两场景；后者可在整体画布聚焦，或通过当前资源场景选择器切换。消费新增 `PanelBody / PanelGrid / CollectionRow / ReaderSurface / CodeBlock / MediaFrame`，扩展原 `ListDetail variant="panels"`、`Panel/Tabs fit="container"` 和 `ObjectHeader headingRef/headingLevel/variant="panel"`，同名Props从`@dancingai/ui`公开。

定向检查 `node uiux/scripts/verify-catalogue.mjs`，原件 `uiux/evidence/catalogue/`。仅验证共享目录/读者与事实组合；不调用产品服务，不模拟业务成功，不代表正式九入口接受。正式消费/代表状态映射见 [产品设计](systems/product/product.design.md)。

Panel对象头增量检查：`node uiux/scripts/verify-panel-header.mjs`，只覆盖新的panel variant对齐/字级及宽窄高度；直接放Panel内，避免外包重复padding。

Studio共用系统：`Surface variant="studio"`、`ToolPanelLayout`、`ValueSummaryList` 和命令式DOM公共布局类见[工具布局](systems/product/layout.design.md#有界工具面板与值摘要)，tokens/主题归[Studio主题](systems/product/theme.design.md#studio-紧凑变体)。现有 `product/layout#toolPanel` 场景可选中长状态、披露完整值并切换主题；Page/Composer实际组合的无服务预览由 `node packages/page/test/experience/studio-responsive.browser.mjs --preview` 提供。
