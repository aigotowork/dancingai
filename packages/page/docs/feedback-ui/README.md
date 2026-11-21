# Feedback UI

共享的当前反馈、原资料阅读与呈现基础。宿主提供明确范围、公共 Client、导航和 React 19 生命周期；功能不创建Project、不选择provider、不拥有网络监听或用户权限。

| 公共出口 | 职责 |
| --- | --- |
| `@dancingai/inspection-page/feedback-ui/model` | 纯标题、状态及摘要筛选投影；不加载 React 工作区或检查运行时，供 Workbench 等列表消费者使用 |
| 根 | 当前反馈集合、正文与目标、材料、回复、处理及人的核对、评审与固定分享；[合同](src/features/current-files/README.md) |
| `attempts`、`recovery-storage`、`attachments/*` | 原草稿与未知结果、附件意图的有限合同；不自动重试或改投 |
| `history-reading` | 明确旧来源的独立只读工作区，不把当前正文当历史依据 |
| `session`、`session/browser` | 同Document唯一Feedback owner、有界请求去重与共享MessagePort适配；[合同与使用](src/feedback-session/README.md) |
| `context-composer` | 宿主无关的正文、冻结 DOM/Runtime 引用、5秒草稿保存、复制与 JSON 导出；[合同与使用](src/context-composer/README.md) |
| `ideas` | 想法集合、本站／全部筛选、标签、快速记录与原编辑器组合；[合同与使用](src/ideas/README.md) |
| `query` | 局部请求代次、固定快照分页及失败呈现 |
| `design-system`、`tokens.css` | 通用Frame、Radix控件与主题样式 |
| `attachments.css` | 当前附件呈现样式 |

宿主导入一次 `@dancingai/feedback-ui/tokens.css`，保持一个React runtime。正式生产只消费公共包，不借应用私有源码。准确组件声明在上述入口；新体验以[领域model](../../../products/.docs/inspection-feedback-experience/model.md)为准。

原 annotations/discussion/reviews/packets/resources/verification 及 testing 出口已退出；对应旧实现和专属测试由归档Task精确保留，不能恢复成新默认入口。固定Packet/旧项目资料的有效阅读由独立history、CLI/Packet公共reader及原意图reader承接。

从仓库根运行 `npm run build --workspace @dancingai/feedback-ui --prefix capabilities/feedback`；编译仅选择当前、history、query、context-composer、ideas与design-system，样式复制只遍历这些根且排除 `.archive`，清理仅本包开发dist内已退出的旧feature输出。固定发行不受影响。`npm test --workspace @dancingai/feedback-ui --prefix capabilities/feedback` 运行现役query纯规则与context-composer、ideas DOM回归验证；当前工作区/分享/历史的实际host验证由各应用Task记录，旧feature测试不会被默认为当前覆盖。

公共边界退出证据与原样本保全见[实施Task](../../../products/.controller/inspection-feedback-experience/tasks/feedback-public-retirement.md)。

`@dancingai/inspection-page/feedback-ui/agent-handoff` 提供 inspection 草稿与已保存反馈共用的 `formatAgentHandoff` 文本封装和 `copyText`（含 HTTP fallback）；调用方提供真实正文、原链接与材料权限边界，不隐含上传或权限。
