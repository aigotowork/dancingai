# 首次连接文案修正

2026-09-30，响应集成反馈 HCOM #21741。`local/view.ts` 根据真实 `disconnected` 状态显示“输入本机服务地址并连接，即可评审当前页面。”，不再直接呈现 Worker 英文 notice。组件概览源位置已经包含在上一候选中，集成负责人 #21754 确认该问题来自较早 preview。

最终组装选择 [full-provenance.json](full-provenance.json)：包含完整 `artifact/source/producerOutputs/artifacts`，合并原 source 与此次 sourceChanges；96 个 source、10 个 artifact、11 个 producer output 当前文件哈希均吻合。增量记录和此前完整证据保持不变。

本次唯一生产源变更是 `src/local/view.ts`；[provenance.json](provenance.json)记录差异哈希和当前完整候选。仍为 10 文件，845,577 字节；仅 `sidepanel.js` 输出变化。上级目录的完整真实评论旅程证据保持原字节，当前产品验收由 levi 消费此次候选。

相关 Local view 测试及 Browser 构建通过。一次有限的[真实 Chrome probe](probe.mjs)加载当前完整候选，通过普通本地 HTML 页的原生扩展 action 打开首次设置；[结果](result.json)和[实际截图](first-use-settings-360.png)确认中文首用提示。最初 probe 在新 Worker 注册 action listener 前触发按钮，修正等待真实 listener 后通过；未修改应用行为。

临时 Chrome profile、HTML listener 与目录全部关闭／删除。没有启动 API、创建项目或写入评论。没有重跑已通过且未受影响的完整评论旅程或测试套件。
