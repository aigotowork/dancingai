/** @aiPurpose Maps a proven Git selection into the existing multi-revision capture graph and durable local intent UI. */
import { randomUUID } from 'node:crypto';
import type * as Vscode from 'vscode';
import { asIsoDateTime } from '@dancingai/feedback/history-model';
import type { CaptureFacts, CapturePolicy, RevisionFact } from '@icomment/sources';
import { captureFrozenTextNode } from '@icomment/sources/node';
import { createVscodeGitComparison } from './git-comparison.js';
import type { GitSelection, GitSideRequest, VscodeGitComparison } from './git-comparison.js';
import type { LocalCaptureSession } from './project-session.js';
import { readEditorSelection } from './index.js';

function offsets(text: string, from: number, to: number): [number, number] {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  return [starts[from - 1]!, starts[to] ?? text.length];
}

/** @aiPurpose Captures exact independent base/head bytes using accepted frozen-text acquisition. @aiUsage Selection must be issued and revalidated by its controller; no save, stage or canonical identity allocation occurs here. */
export async function captureGitSelection(controller: VscodeGitComparison, selection: GitSelection, policy: CapturePolicy): Promise<CaptureFacts> {
  await controller.validate(selection);
  if (policy.context !== 'full') throw new Error('Git 双侧捕获需要完整上下文策略；请明确选择普通文字降级。');
  const c = selection.comparison, chosen = c[selection.side], other = c[selection.side === 'base' ? 'head' : 'base'];
  if (Buffer.byteLength(c.base.text) + Buffer.byteLength(c.head.text) > policy.maxCaptureBytes) throw new Error('Git 双侧超出捕获预算；正文已保留。');
  const capturedAt = asIsoDateTime(new Date().toISOString()), captureId = randomUUID();
  const selectedRange = selection.side === 'base' ? selection.hunk.oldRange! : selection.hunk.newRange!;
  const [anchor, active] = offsets(chosen.text, selectedRange.startLine, selectedRange.endLine);
  const selectedBytes = Buffer.byteLength(chosen.text.slice(anchor, active));
  if (Buffer.byteLength(c.base.text) + Buffer.byteLength(c.head.text) + selectedBytes > policy.maxCaptureBytes) throw new Error('两侧和所选片段的总证据超过预算；正文已保留。');
  const captures: CaptureFacts[] = [];
  for (const side of [chosen, other]) {
    const result = await captureFrozenTextNode({
      descriptor: controller.descriptor, captureId, capturedAt, text: side.text, mediaType: 'text/plain; charset=utf-8',
      resourceHint: { kind: 'file', label: chosen.input.path, addresses: [{ kind: 'path', value: chosen.input.path, redactions: [] }] },
      identity: { kind: 'snapshot', mediaType: 'text/plain; charset=utf-8' },
      selection: side === chosen ? { kind: 'range', anchor, active } : { kind: 'whole' },
      policy: { ...policy, maxCaptureBytes: Buffer.byteLength(side.text) + (side === chosen ? selectedBytes : 0) },
    });
    if (!result.ok) throw new Error(result.error.message);
    const f = result.value, prefix = `${side.side}-`;
    const identity: RevisionFact['identity'] = side.commit
      ? { kind: 'git', repository: c.repository, path: side.input.path, side: side.side, commit: side.commit, ...(c.base.commit ? { base: c.base.commit } : {}), ...(c.head.commit ? { head: c.head.commit } : {}) }
      : { kind: 'snapshot', mediaType: 'text/plain; charset=utf-8', snapshotEvidenceKey: prefix + 'full' };
    captures.push({
      ...f,
      revisionFacts: f.revisionFacts.map(r => ({ ...r, revisionKey: side.side, identity })),
      evidenceFacts: f.evidenceFacts.map(e => ({ ...e, evidenceKey: prefix + e.evidenceKey, revisionKey: side.side, ...(side === other ? { role: 'context' as const } : {}) })),
      attachments: f.attachments.map(a => ({ ...a, evidenceKey: prefix + a.evidenceKey })),
      targetFact: { ...f.targetFact, revisionKey: side.side },
      ...(f.textRepresentation ? { textRepresentation: { ...f.textRepresentation, evidenceKey: prefix + f.textRepresentation.evidenceKey } } : {}),
    });
  }
  const first = captures[0]!, second = captures[1]!;
  const facts: CaptureFacts = {
    ...first,
    revisionFacts: [...first.revisionFacts, ...second.revisionFacts],
    evidenceFacts: [...first.evidenceFacts, ...second.evidenceFacts, ...([c.base, c.head].map(side => ({
      evidenceKey: `git-side-${side.side}`, revisionKey: side.side, capturedAt, role: 'environment' as const, mediaType: 'application/json', state: 'inline' as const, completeness: 'complete' as const,
      content: { kind: 'structured' as const, value: { schema: 'icomment.git-side/1', comparisonId: c.id, side: side.side, path: side.input.path, kind: side.input.kind, commit: side.commit ?? null, blob: side.blob ?? null, fingerprint: side.fingerprint, representation: side.representation } },
    }))), {
      evidenceKey: 'git-comparison', revisionKey: selection.side, capturedAt, role: 'environment', mediaType: 'application/json', state: 'inline', completeness: 'complete',
      content: { kind: 'structured', value: { schema: 'icomment.git-comparison/1', comparisonId: c.id, repository: c.repository, selectedSide: selection.side, hunkKey: selection.hunk.key, sameResourceConfirmed: true, atomicPair: false,
        base: { kind: c.base.input.kind, path: c.base.input.path, commit: c.base.commit ?? null, fingerprint: c.base.fingerprint, representation: c.base.representation },
        head: { kind: c.head.input.kind, path: c.head.input.path, commit: c.head.commit ?? null, fingerprint: c.head.fingerprint, representation: c.head.representation } } },
    }],
    attachments: [...first.attachments, ...second.attachments],
    gaps: [...first.gaps, ...second.gaps],
    targetFact: { ...first.targetFact, kind: 'diff', selectors: [
      ...first.targetFact.selectors.map(s => s.type === 'line-range' ? { type: 'line-range' as const, ...selectedRange, side: selection.side } : s),
      { type: 'path', path: chosen.input.path, side: selection.side, ...(chosen.commit ? { commit: chosen.commit } : {}) },
      { type: 'diff-hunk', hunk: selection.hunk.text, oldPath: c.base.input.path, newPath: c.head.input.path, ...(selection.hunk.oldRange ? { oldRange: selection.hunk.oldRange } : {}), ...(selection.hunk.newRange ? { newRange: selection.hunk.newRange } : {}) },
    ] },
  };
  await controller.validate(selection);
  return facts;
}

/** @aiPurpose Registers explicit Git open/select/capture and text fallback commands beside the accepted local save flow. @aiUsage Pending opinion text survives failure/cancel; only an explicit fallback command transfers it to an ordinary text capture. */
export function activateGitCapture(api: typeof Vscode, sourceVersion: string, local: LocalCaptureSession): Vscode.Disposable & { close(): Promise<void> } {
  const comparison = createVscodeGitComparison(api, sourceVersion), registrations: Vscode.Disposable[] = [comparison];
  let body = '', disposed = false;
  const command = (name: string, action: () => PromiseLike<unknown>) => registrations.push(api.commands.registerCommand(name, async () => {
    try { return await action(); } catch (error) { const message = error instanceof Error ? error.message : String(error); void api.window.showErrorMessage(`${message} 待写正文仍保留，可执行“复制 Git 待写正文”或显式“普通文字降级”。`); return { ok: false, message }; }
  }));
  command('icomment.git.openComparison', async () => {
    const folder = await api.window.showQuickPick((api.workspace.workspaceFolders ?? []).map(f => ({ label: f.name, uri: f.uri })), { title: '明确选择 Git 仓库根' }); if (!folder) return;
    async function side(label: string): Promise<GitSideRequest | undefined> {
      const kind = await api.window.showQuickPick(['commit', 'index', 'working-tree'], { title: `${label}：输入类型` }); if (kind !== 'commit' && kind !== 'index' && kind !== 'working-tree') return;
      const ref = kind === 'commit' ? await api.window.showInputBox({ title: `${label}：提交引用（打开时解析为不可变对象）` }) : undefined; if (kind === 'commit' && !ref) return;
      const file = await api.window.showInputBox({ title: `${label}：仓库内相对文件路径` }); if (!file) return;
      return kind === 'commit' ? { kind, ref: ref!, path: file } : { kind, path: file };
    }
    const base = await side('旧侧'), head = base && await side('新侧'); if (!base || !head) return;
    if (!await api.window.showWarningMessage(`${base.path} ↔ ${head.path}\n确认这两条路径代表同一预期资源？这不核验或合并规范 ResourceId。`, { modal: true }, '确认比较身份')) return;
    return comparison.open({ repository: folder.uri, base, head, sameResourceConfirmed: true });
  });
  command('icomment.git.associateProject', () => api.commands.executeCommand('icomment.associateLocalProject', comparison.descriptor));
  command('icomment.git.capture', async () => {
    const nextBody = await api.window.showInputBox({ title: 'Git 批注正文（失败或取消后保留）', value: body, ignoreFocusOut: true }); if (nextBody === undefined) return; body = nextBody;
    const current = comparison.active(); if (!current) throw new Error('活动页不是本会话明确打开的 Git 比较；不推断任意 diff 的来源。');
    const side = await api.window.showQuickPick([{ label: `旧侧 · ${current.base.input.path}`, side: 'base' as const }, { label: `新侧 · ${current.head.input.path}`, side: 'head' as const }], { title: '明确选择捕获侧（inline/split 均使用此选择）' }); if (!side) return;
    const hunk = await api.window.showQuickPick(current.hunks.filter(h => side.side === 'base' ? h.oldRange : h.newRange).map(h => ({ label: h.text.split('\n')[0]!, hunk: h })), { title: '选择该侧的 hunk 文字' }); if (!hunk) return;
    const selection = comparison.select(current, side.side, hunk.hunk.key);
    const associations = (await local.queue.associations()).filter(a => (a.descriptor.profile as { version?: string }).version === comparison.descriptor.profile.version && a.folderUri === current.folderUri);
    const picked = await api.window.showQuickPick(associations.map(a => ({ label: a.projectId, description: a.backend, association: a })), { title: '选择 Git 项目关联；没有时先执行“记录 Git 项目关联”' }); if (!picked) return;
    const id = await local.captureGit(comparison, selection, picked.association.id, body);
    body = ''; return id;
  });
  command('icomment.git.copyBody', () => api.env.clipboard.writeText(body));
  command('icomment.git.textFallback', async () => {
    if (!await api.window.showWarningMessage('明确改为普通文字捕获：只读取当前普通文件选区，不声明 Git 来源或双侧证据。待写正文将转入同一保存流程。', { modal: true }, '明确普通文字降级')) return;
    const selected = readEditorSelection(api, 'selection'); if (!selected.ok) throw new Error(selected.error.message);
    const rows = (await local.queue.associations()).filter(a => (a.descriptor.profile as { version?: string }).version === '1');
    const picked = await api.window.showQuickPick(rows.map(a => ({ label: a.projectId, association: a })), { title: '明确选择普通文字项目关联' }); if (!picked) return;
    const id = await local.capture(selected.value, picked.association.id);
    local.editBody({ thread: local.thread(id), text: body }); body = ''; return id;
  });
  function dispose() { if (disposed) return; disposed = true; for (const r of registrations) r.dispose(); }
  return { dispose, close() { dispose(); return comparison.close(); } };
}
