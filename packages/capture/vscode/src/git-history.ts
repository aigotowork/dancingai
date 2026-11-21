/** @aiPurpose Reconstructs native dual-side history only from verified exact-basis, context-owned evidence. */
import { randomUUID, createHash } from 'node:crypto';
import type * as Vscode from 'vscode';
import type { JsonObject, Revision } from '@dancingai/feedback/history-model';
import type { VscodeHistory } from './navigation.js';

/** @aiPurpose Distinguishes exact readable sides from unsupported or incomplete historical comparisons. @aiUsage Gap descriptions accompany the existing full history view; never substitute current content. */
export type GitHistoryComparison = { readonly status: 'complete'; readonly base: { readonly text: string; readonly path: string; readonly revision: Revision }; readonly head: { readonly text: string; readonly path: string; readonly revision: Revision } } | { readonly status: 'gap'; readonly description: string } | { readonly status: 'not-git' };

function structured(slot: VscodeHistory['slots'][number]): JsonObject | undefined {
  const value = slot.payload?.status === 'available' && slot.payload.content.kind === 'structured' ? slot.payload.content.value : undefined;
  return value && typeof value === 'object' && !Array.isArray(value) ? value as JsonObject : undefined;
}
function text(slot: VscodeHistory['slots'][number]): string | undefined {
  if (slot.payload?.status === 'available' && slot.payload.content.kind === 'inline-text') return slot.payload.content.text;
  if (slot.payload?.status === 'bytes' && slot.payload.manifest.representation.kind === 'text') return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(slot.payload.bytes);
  return undefined;
}

/** @aiPurpose Verifies each side's revision, path/commit and complete-content digest before pairing. @aiUsage Input must come from readAnnotationHistory, which validates basis, scoped reads and manifests. */
export function gitHistoryComparison(history: VscodeHistory): GitHistoryComparison {
  if (history.context.annotation.target.kind !== 'diff') return { status: 'not-git' };
  const fail = (description: string): GitHistoryComparison => ({ status: 'gap', description });
  const markers = history.slots.filter(s => structured(s)?.schema === 'icomment.git-comparison/1');
  if (markers.length !== 1) return fail('没有唯一的 Git 比较来源；仅显示实际可读历史片段。');
  const marker = structured(markers[0]!)!;
  const sides: Partial<Record<'base' | 'head', { text: string; path: string; revision: Revision }>> = {};
  for (const side of ['base', 'head'] as const) {
    const records = history.slots.filter(s => { const value = structured(s); return value?.schema === 'icomment.git-side/1' && value.comparisonId === marker.comparisonId && value.side === side; });
    const slot = records[0], meta = slot?.metadata, value = slot && structured(slot);
    if (records.length !== 1 || !meta || meta.status !== 'available' || !value || typeof value.path !== 'string' || typeof value.fingerprint !== 'string') return fail(`${side} 来源缺失或不唯一；不伪造对侧。`);
    const revision = meta.revision, identity = revision.identity;
    if (revision.resourceId !== history.context.target.resource.resourceId || revision.contentDigest !== value.fingerprint || revision.availability !== 'available') return fail(`${side} 资源/版本/指纹不一致或仅有片段。`);
    if (value.kind === 'commit') {
      if (identity.kind !== 'git' || identity.side !== side || identity.path !== value.path || identity.commit !== value.commit) return fail(`${side} 提交或捕获路径不一致。`);
    } else if (!['index', 'working-tree'].includes(String(value.kind)) || identity.kind !== 'snapshot') return fail(`${side} 可变输入不是冻结快照。`);
    const candidates = history.slots.filter(s => {
      if (s.metadata.status !== 'available' || s.metadata.summary.revisionId !== revision.revisionId || s.metadata.summary.completeness !== 'complete') return false;
      if (identity.kind === 'snapshot' && identity.snapshotRef.evidenceId !== s.metadata.summary.evidenceId) return false;
      if (identity.kind === 'git' && s.metadata.summary.role !== 'context') return false;
      const content = text(s);
      return content !== undefined && `sha256:${createHash('sha256').update(content).digest('hex')}` === value.fingerprint;
    });
    if (candidates.length !== 1) return fail(`${side} 缺少唯一完整字节；原始片段和缺口仍可查看。`);
    sides[side] = { text: text(candidates[0]!)!, path: value.path, revision };
  }
  if (marker.selectedSide !== 'base' && marker.selectedSide !== 'head') return fail('历史所选侧缺失。');
  if (sides[marker.selectedSide]!.revision.revisionId !== history.context.annotation.target.revisionId) return fail('所选侧与批注 target revision 不一致。');
  const selectors = history.context.annotation.target.selectors;
  const capturedPath = selectors.find(s => s.type === 'path'), hunk = selectors.find(s => s.type === 'diff-hunk');
  if (!capturedPath || capturedPath.side !== marker.selectedSide || capturedPath.path !== sides[marker.selectedSide]!.path || !hunk || hunk.oldPath !== sides.base!.path || hunk.newPath !== sides.head!.path || selectors.some(s => s.type === 'line-range' && s.side !== marker.selectedSide)) return fail('历史 path、hunk 与捕获侧不一致。');
  return { status: 'complete', base: sides.base!, head: sides.head! };
}

/** @aiPurpose Presents exact historical text in owned native readonly URI pairs. @aiUsage Keep the general history view for body, manifests and gaps; close on project invalidation. */
export function createGitHistoryView(api: typeof Vscode): { open(history: VscodeHistory): Promise<GitHistoryComparison>; close(): Promise<void> } {
  const scheme = `icomment-git-history-${randomUUID()}`, contents = new Map<string, string>();
  let closed = false, sequence = 0;
  const provider = api.workspace.registerTextDocumentContentProvider(scheme, { provideTextDocumentContent: uri => contents.get(uri.toString()) ?? '历史会话已关闭。' });
  return {
    async open(history) {
      const result = gitHistoryComparison(history);
      if (closed || result.status !== 'complete') return result;
      const id = ++sequence, original = api.Uri.from({ scheme, path: `/${id}/base/${result.base.path}` }), modified = api.Uri.from({ scheme, path: `/${id}/head/${result.head.path}` });
      contents.set(original.toString(), result.base.text); contents.set(modified.toString(), result.head.text);
      await api.commands.executeCommand('vscode.diff', original, modified, `iComment 精确历史 · ${result.base.path} ↔ ${result.head.path}`, { preview: false });
      if (closed) {
        const tabs = api.window.tabGroups.all.flatMap(g => g.tabs).filter(t => t.input instanceof api.TabInputTextDiff && t.input.original.scheme === scheme);
        if (tabs.length) await api.window.tabGroups.close(tabs, true);
      }
      return result;
    },
    async close() {
      closed = true;
      const tabs = api.window.tabGroups.all.flatMap(g => g.tabs).filter(t => t.input instanceof api.TabInputTextDiff && t.input.original.scheme === scheme);
      if (tabs.length) await api.window.tabGroups.close(tabs, true);
      contents.clear(); provider.dispose();
    },
  };
}
