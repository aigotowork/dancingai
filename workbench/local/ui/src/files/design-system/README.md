# 工作台设计系统

从 `index.ts` 导入组件和类型，入口自动载入局部 CSS。宿主包需要 React 19 和 `@dancingai/feedback-ui`。本层不依赖 application、Feedback providers 或 预览工具 SDK。生产与普通场景消费同一实现。

视觉与空间采用现有工作台结构：208px对象导航，紧凑范围/上下文条，中性灰底、白色工作面、紫色强调。ObjectHeader的身份与动作分列，领域将其放在正文滚动区外；WorkspaceFrame负责独立步骤/正文/检查器阅读。1200px以下以明确分区选择延续同一对象，620px以下压缩外壳；不会因断点重挂载领域组件。详细理由见[界面设计](../../../../products/.docs/governance-workbench/interface-refinement.md)。

## 立即消费

```tsx
import { AppFrame, WorkspaceFrame, ObjectHeader, Button, Notice } from './design-system/index.js';

<AppFrame brand="治理工作台" scope={scopeControl} navigation={navigation}>
  <WorkspaceFrame
    list={runList} listLabel="运行列表"
    main={<><ObjectHeader title={title} status={originalStatus} />{stepListAndMaterials}</>}
    related={originalRelations} relatedLabel="关联资料"
    activePane={pane} onActivePaneChange={setPane}
    relatedOpen={relatedOpen} onRelatedOpenChange={setRelatedOpen}
  />
</AppFrame>
```

Frame只接收具名React slots和可丢弃视图值。主区内部的Step列表、讨论或资料预览由领域组合，不规定四级通用资源模型。没有列表/关联时省略对应slot。`AppFrame`填满父容器，host负责确定可用高度；独立组件场景用`WorkbenchRoot`建立主题范围。

| 公共入口 | 使用与责任 |
| --- | --- |
| `Icon` | 单一线形SVG语汇；图标只辅助识别，操作名称由所属按钮提供 |
| `Button` / `TextArea` | 直接调用原Feedback公开Button/Textarea，局部薄样式适配；业务请求、草稿和结果由父层持有 |
| `TextField` / `SelectField` | native input/select；可见label、hint、error和原生props |
| `Link` / `Disclosure` | native anchor/details，原地址与展开状态不产生业务效果 |
| `ObjectHeader` / `Section` | 对象身份、原状态、元信息、动作及连续阅读分区 |
| `ObjectList` / `ObjectRow` | 可组合筛选slot及受控选择；row slots只放非交互文本/badge，避免嵌套按钮 |
| `RelationList` / `MaterialList` | 有限展示投影，closure持原locator；不会查找关系、读取字节或产生新关系真相 |
| `Notice` / `StatusBadge` | tone只表示视觉强调，具体pending/partial/unknown/conflict文案由owner提供；自动播报需明确announcement |
| `PathText` / `Reading` | 完整长路径和安全React正文，无HTML/JSON万能解释器 |

精确props以同目录TS声明为准。`Button`使用primary/secondary/quiet/danger；`pending`禁止重复激活并可显示`pendingLabel`，区别于普通disabled。不会自动完成、清空、重试或解释业务结果。

## 视觉、复用和范围

采用安静浅色背景、紧凑导航、白色主工作面与细分隔线；主体先于元信息、状态文字保留原意义。正文14px、列表13px、辅助12px；长中文/路径自动换行。颜色/字体/空间只在`styles.css`的`.gw-root`定义。所有组件规则以`.gw-root`及自己的`gw-*`类限定，没有`:root`、body、全局元素选择器或Tailwind import。iframe及其他域class不被重置；原语义颜色值与Feedback现有主题相容。

复用比较：原Button提供native/Radix Slot和variant机制、原Textarea保留native props，可直接使用；这里**不复制其源码**。原tokens.css同时引入Tailwind4、全局body及通配规则，UI Preview使用Tailwind3，所以不载入该全局资源，而在`gw-button/gw-input`上完整定义消费样式。原Field强依赖其utility组合，对本首片采用简单native label及aria-describedby即可；原ReviewWorkspaceFrame固定评审队列/导航结构，不扩成平台万能Frame。当前没有Dialog/Popover/Tabs需求，未自建复杂交互或增加另一套行为库。

## 可见性与焦点协议

```text
host activePane / relatedOpen → Frame可见区 → 浏览器焦点
点击返回/关联 → 请求host更新受控值 → 新区恢复原焦点或聚焦区标题边界
折叠/变窄 → hidden，DOM保留 → 没有服务停止/草稿删除/请求重发
```

1024px以上展示列表/主体/可折叠关联；以下只展示`activePane`，顶部提供原列表、主体和关联入口。hidden区退出Tab序及可访问树，子组件持续挂载。恢复各区最后焦点，首次进入聚焦具名section。领域可在同一slot内替换内容，须按原对象身份管理key/会话及草稿，不能把另一个对象沿用为同一输入；不得以Frame折叠回调代替scope撤权。viewport变化也不代表离开原业务对象。业务对象切换、刷新后恢复和未知回执由其owner单独处理。

场景、动作顺序及实际验证见[普通消费场景](../../examples/design-system/README.md)。这些展示输入没有Feedback transport，不构成真实接入证据；真实运行及评论由各领域feature消费并由host验收。
