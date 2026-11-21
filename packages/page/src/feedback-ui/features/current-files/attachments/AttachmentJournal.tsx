/** @aiPurpose Explain resource imports and message links as separately observed effects. */
import {Button} from '../presentation.js';
import type {AttachmentAttempt} from './recovery.js';

/** @aiPurpose Keep partial and unknown outcomes visible beside the original message. @aiUsage Only known outcomes can be dismissed; read-current does not change an attempt's knowledge. */
export function AttachmentJournal({attempts, onInspect, onClear, busy}: {attempts: readonly AttachmentAttempt[]; onInspect: () => void; onClear?: () => void; busy: boolean}) {
  if (!attempts.length) return null;
  const unknown = attempts.some(attempt => attempt.state === 'unknown');
  const names = {import: '导入附件', attach: '关联资源', detach: '解除关联', reply: '资源回复', annotation: '创建意见'};
  return <section className="attachment-journal" aria-label="附件操作结果">
    <h4>{unknown ? '附件操作结果未知' : '附件操作结果'}</h4>
    <ul>{attempts.map(attempt => <li key={attempt.requestId}>
      <strong>{names[attempt.operation]}：{attempt.state === 'saved' ? '已完成' : attempt.state === 'refused' ? '未完成' : attempt.state === 'partial' ? '部分保存' : '结果未知'}</strong>
      {attempt.resource && <p>Resource：{attempt.resource}</p>}{attempt.address && <p>位置：{attempt.address}</p>}{attempt.message && <p>{attempt.message}</p>}
      <details><summary>原操作与已知效果</summary><pre>{JSON.stringify(attempt, null, 2)}</pre></details>
    </li>)}</ul>
    <p>导入文件与关联消息分别保存。解除关联不会删除共享文件。</p>
    {attempts.some(attempt => attempt.state === 'partial') && <p role="alert">部分文件已保存，但操作未完成。请按已知路径核对；这些文件没有被自动删除。</p>}
    {unknown && <p role="alert">不会自动重传或重试。原 requestId、文件信息和摘要已保留；离开此页后浏览器不会保留大文件字节。刷新只核对当前内容。</p>}
    <div className="file-actions"><Button type="button" variant="outline" disabled={busy} onClick={onInspect}>刷新附件与讨论</Button>{!unknown && onClear && <Button type="button" variant="outline" disabled={busy} onClick={onClear}>开始另一项附件操作</Button>}</div>
  </section>;
}
