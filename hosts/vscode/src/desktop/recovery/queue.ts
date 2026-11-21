/** @aiPurpose Compose the public original VSCode queue reader without loading its mutable queue class. */
import {openVscodeCaptureHistory, type VscodeHistoryRecord} from '@icomment/sources/vscode/history-reading';
import {verifyCaptureReceipt} from '@dancingai/feedback/intent-history';

export const QUEUE_LIMITS = {maxEntries: 8192, maxBytes: 128 * 1024 * 1024};
export function readQueue(directory: string) {
  return openVscodeCaptureHistory({directory, limits: QUEUE_LIMITS,
    verifyReceipt: (request, receipt, target) => verifyCaptureReceipt({projectId: target.projectId, actor: target.actor}, request, receipt)});
}
export function queueText(record: VscodeHistoryRecord, source: {directory: string; snapshotId: string}): string {
  const intent = record.value.intent;
  return `原捕获 · 只读\n\n来源：${source.directory}\n原快照：${source.snapshotId}\n原 intent：${record.reference}\n摘要：${record.digest}\n\n原正文\n${intent.body}\n\n原模板\n${JSON.stringify(intent.template ?? null,null,2)}\n\n原请求关联（${record.targetEvidence === 'requested' ? '未核验；只有 actorId，不推断完整 Actor' : '另有完整目标证据'}）\n${JSON.stringify(intent.association,null,2)}\n\n原 buffer/目标/材料事实\n${JSON.stringify(intent.facts,null,2)}\n\n附件 manifest\n${JSON.stringify(intent.attachments,null,2)}\n\n派发与原本地结果\n${JSON.stringify(record.delivery ?? null,null,2)}\n\n没有原派发记录不证明没有执行。使用“读取原材料”查看已校验原 bytes；有完整原派发目标时，才能选择原 provider 关闭副本核对原回执。`;
}
