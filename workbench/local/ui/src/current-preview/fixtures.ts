/** @aiPurpose Supply finite demonstration values in canonical current Feedback contracts; no provider or persistence. */
import type {CurrentQueryResult, CurrentRead, CurrentRecordSummary} from '@dancingai/feedback/service';

/** @aiPurpose Select a visible simulated read state. @aiUsage These cases describe presentation only, never an actual query observation. */
export type PreviewCase = 'loaded' | 'empty' | 'loading' | 'error' | 'partial';
const examples = [
  {name: 'navigation', title: '返回列表时保留筛选', status: 'open', body: '选择意见后再返回，搜索条件应当保留，方便继续阅读。'},
  {name: 'contrast', title: '核对辅助文字对比度', status: 'addressed', body: '已调整辅助文字，仍需要在窄屏下核对阅读效果。'},
  {name: 'keyboard', title: '支持键盘关闭对话框', status: 'resolved', body: 'Escape 关闭后，焦点应回到原来的打开按钮。'},
  {name: 'wording', title: '说明未完成的读取范围', status: 'needs-context', body: '保留原状态文字；演示样例不说明任何真实文件的完整性。'},
];

/** @aiPurpose Borrow actual summary values for public collection rendering. @aiUsage Synthetic addresses are never supplied to a filesystem or API. */
export const summaries: CurrentRecordSummary[] = examples.map(item => ({
  kind: 'summary', address: `preview-only-current/${item.name}.md`, schema: 'feedback-annotation', model: 'supported',
  description: item.title, status: item.status, author: '展示样例', created_at: '2026-10-10T08:00:00Z',
  preview: {text: item.body, truncated: false}, omittedFields: [],
  target: {kind: 'file', ref: 'demo/screen.tsx', resolution: 'unchecked'},
}));

/** @aiPurpose Present canonical finite coverage and preserve an explicit partial-read example. @aiUsage This is labelled simulation, not an index or provider adapter. */
export function sampleResult(scene: PreviewCase): CurrentQueryResult<CurrentRecordSummary> {
  return {
    items: scene === 'empty' ? [] : scene === 'partial' ? summaries.slice(0, 2) : summaries,
    coverage: {selection: {include: ['preview-only-current/**'], exclude: []}, complete: scene !== 'partial',
      truncated: scene === 'partial', observation: 'per-file', formats: ['markdown'],
      omissions: scene === 'partial' ? [{reason: 'demonstration-limit', detail: '展示样例：另外两条未读取'}] : [],
      ignore: {policy: 'none', sources: []}, freshness: 'content-verified', change_detection: 'filesystem'},
    diagnostics: [], relations: {validity: 'unchecked'},
  };
}

/** @aiPurpose Supply the original demonstration body for a selected synthetic address. @aiUsage No fallback to another record when the address is absent. */
export function sampleRead(address: string): CurrentRead {
  const item = summaries.find(item => item.address === address);
  if (!item) return {state: 'unavailable', address, reason: '展示样例中没有这个地址'};
  return {state: 'valid', record: {address, metadata: {schema: 'feedback-annotation',
    target: {kind: 'file', ref: 'demo/screen.tsx'}, status: item.status!, description: item.description!, author: '展示样例'},
    content: item.preview!.text}};
}
