/** @aiPurpose Keep original work and current authoring destinations explicit in the native recovery entry. */
export const recoveryHelp = `原工作只读恢复

选择本扩展原 capture-queue/v1、product-actions/v1，或完整关闭后的副本。
原请求、完整目标、派发与本地结果分别保留。没有回执不表示没有执行；这里不能重试、补写回执、清理队列或转投新项目。
原路径只说明历史身份，不会自动打开原 provider 或授予当前评审范围。

现在怎样继续工作

• 普通文件、dirty buffer、未命名文本：iComment → 添加评论。保存前固定选中文本与原 buffer，材料独立读取。
• Git 双侧 hunk：iComment → 打开 Git 比较 → 评论 Git hunk；保存的原材料支持双侧读取。
• 继续讨论：iComment → 打开意见与回复；编辑正文也可使用 icomment files edit RECORD，回复用 files reply RECORD。
• 本轮成员与下一轮：Workbench → 评审；命令 icomment files review create / review members / review get。
• 明确提交与固定分享：Workbench → 评审分享；命令 icomment files share preview / share submit / share inspect / share html。
• 处理声明与人的核对：Workbench → 处理与核对；命令 icomment files handling observe / report / decide / read / compare。
• 已存历史：Workbench 历史入口使用原 source、project、kind、id、version；历史版本和当前文件不是同一份资料。

旧未执行或结果未知的操作，只能按原 key、requestSignature 和原 provider 的关闭副本核对。新工作不会恢复或替代它。
所有 CLI 文件操作显式选择 --workspace；这里不运行命令，不转换旧 Project/Actor 数据。
`;

/** Old invocations remain an explanatory destination; none dispatches an original mutation. */
export const legacyRecoveryCommands = [
  'icomment.previewSelection', 'icomment.previewWholeDocument', 'icomment.associateLocalProject',
  'icomment.captureLocalSelection', 'icomment.setCaptureBody', 'icomment.saveLocalCapture',
  'icomment.showLocalCaptureQueue', 'icomment.recoverLocalCaptureLock', 'icomment.connectProject', 'icomment.deliverCapture',
  'icomment.nativeReview.open', 'icomment.nativeReview.refresh', 'icomment.nativeReview.showHistory',
  'icomment.nativeReview.editBody', 'icomment.nativeReview.reply', 'icomment.nativeReview.chooseMembers',
  'icomment.nativeReview.submit', 'icomment.nativeReview.startNextRound', 'icomment.nativeReview.recoverPending',
  'icomment.workflow.selectResponse', 'icomment.workflow.process', 'icomment.workflow.verify', 'icomment.workflow.reopen', 'icomment.workflow.recover',
  'icomment.openAnnotationHistory', 'icomment.associateCurrentAnnotationResource',
  'icomment.openCurrentAnnotationResource', 'icomment.chooseCurrentAnnotationCandidate',
];
