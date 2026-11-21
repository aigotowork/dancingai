---
schema: task
status: completed
agent: vomino
description: 将反馈面板的想法及两种历史收敛为草稿和已发送，保留本地内容、材料和原提交恢复。
links: [../../.docs/designs/unified-feedback.md, ../../packages/page/src/feedback-ui/ideas/README.md]
---

# 反馈草稿与已发送

追加反馈已完成：用户指出6248预览有两层“反馈”标题栏。复现表明外层ToolPanel与夹具直接挂载的Ideas各显示一层标题，原6237已通过ContextComposerPanel的onHeading借用合并。反馈ToolPanel现默认启用标题借用，夹具使用实际ContextComposerPanel；新建/记录与专注/关闭在同一个外层标题栏，独立Ideas仍保留自身标题。Chrome实际组件320/380/446px、唯一标题/动作、正文/材料/主题/记录连续性通过；原6237的1440/390px唯一反馈标题和原记录旅程再次通过，errors/writes均[]。前后DOM观察在 `/tmp/feedback-headers-after.log`，最新截图/报告仍在 `.local/studio-responsive/` 和 `.local/feedback-records/`。Page增量emit、browser/API资产、独立Workbench生产闭包和分发边界通过，Workbench先assets后index同步并保留旧资产。6248最新预览已确认HTTP200。

用户已接受移除独立“想法”产品概念。原本本地 IdeaLibrary 与服务端 Feedback 历史是不同权威；不合并存储或推测旧稿已发送。复用原集合、Composer、服务历史 reader、CAS 和 journal，统一反馈记录入口下草稿/已发送两个列表；旧公开 Ideas/Notes API和存储key保持可读。无新增业务实体、无用户运行数据迁移或删除。

设计：标题为反馈，记录覆盖区有草稿/已发送 tabs，返回恢复同一正文/材料/焦点；草稿可新建、打开和多选发送。已发送只读服务列表/详情，提供原反馈管理深链供查看回复/处理。无服务时明确未连接，不把本地草稿当已发送。成功消费对应冻结版本；失败/partial/unknown保留并核对原请求。已有未关联回执的条目保留草稿。原单条 Composer 的成功消费行为保留。

场景：旧稿无损读取；空列表分别表达；新建/切换/刷新保留草稿及多评论材料；单条与批量成功后对应内容消费、后续修改保留；未知/部分结果不重发；历史查看无写入；返回正文保持节点；320px操作可达与键盘返回。复用原6237入口及实际组件预览6248，隔离浏览器验收，不向用户服务发送测试反馈。

实现：唯一反馈记录入口、草稿/已发送 tabs、共享 SentFeedbackReader 与服务深链已接入所有实际页面消费者。嵌入 Composer 隐藏重复历史入口；界面与 Playground 场景名称统一为反馈。关闭记录保留原编辑器，遵守共享提示层先关闭的 Escape 次序。批量直接成功与原请求核对成功走同一消费边界，同时清除选择及防重发状态；CAS冲突仍保留新版草稿。列表操作的disabled状态随切换/原请求待核对更新。

交付验证：原6237曾出现Vite依赖优化504，由lazi恢复原进程，未重启/清用户资料。原入口1440/390px只读验收均通过，真实列表各7条、正文/精确管理深链、全部动作有界、共享提示层与记录分层Escape、入口焦点、原编辑器节点和刷新保留均已核对，errors=[]、writes=[]，见 `.local/feedback-records/report.json` 及 drafts/sent截图。最终截图确认草稿/已发送层级与小屏动作清楚，服务正文可滚动，原内容未被当前编辑区覆盖。

实际组件320/380/446px、主题/材料/正文/记录切换Chrome检查通过，见 `.local/studio-responsive/report.json`。最新Ideas回归23/23通过（包含恢复后选择清空、CAS冲突保留），历史reader2/2和分发边界1/1通过。此前Composer/Ideas/history合计93/93、服务48/48、便携Composer/Workspace26/26通过。Node夹具有既有JSDOM/Radix Event跨realm诊断，便携有既有flushSync warning；不表述为日志无诊断。更早全portable的120/127结果及7个共享控件迁移断言问题已告知madu/lazi，由对应owner收尾；不将其记为本轮全套通过。机械同步的其他消费者脚本不宣称全部运行。

最终Page增量TypeScript emit、独立browser构建均exit0，API browser资产已同步；diff whitespace通过。模型与原生类型/用法已更新，Workbench最终bundle输入已通知madu。原6237可刷新体验；6248实际组件预览保持可用，使用明确样本，不写服务。未提交测试反馈、迁移/删除用户资料或提交git commit。旧批量稿缺少可靠ID映射时仍保留，不能推断为已发送后清除。
