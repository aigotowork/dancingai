/** @aiPurpose Compose explicit Git comparisons and original saved materials in the current ReviewSession. */
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createVscodeGitComparison, type GitSideRequest} from '@icomment/sources/vscode/current';
import type {ReviewApi, ReviewContext} from './contracts.js';
import type {ReviewSession} from './review-session.js';
import {gitMaterials} from './original-materials.js';

/** @aiPurpose Own native Git/material commands and read-only documents without historical project setup. @aiUsage Source/version validation precedes draft creation; saved reads never reacquire Git or substitute working-tree text. */
export function createGitReview(api: ReviewApi, context: ReviewContext, session: ReviewSession) {
  const comparison = createVscodeGitComparison(api, context.extension.packageJSON.version);
  const scheme = `icomment-original-${randomUUID()}`, documents = new Map<string, string>();
  let serial = 0, stopped = false;
  const disposables = [api.workspace.registerTextDocumentContentProvider(scheme, {provideTextDocumentContent: uri => documents.get(uri.toString()) ?? '原材料已释放。'})];
  const register = (id: string, action: () => Promise<unknown>) => disposables.push(api.commands.registerCommand(id, async () => {
    if (stopped) return;
    try {return await action();} catch (error) {if (!stopped) void api.window.showErrorMessage(error instanceof Error ? error.message : String(error));}
  }));
  register('icomment.files.git.open', async () => {
    const folder = await api.window.showQuickPick((api.workspace.workspaceFolders ?? []).filter(f => f.uri.scheme === 'file').map(f => ({label: f.name, uri: f.uri})), {title: '选择 Git 仓库根'});
    if (!folder || stopped) return;
    async function side(label: string): Promise<GitSideRequest | undefined> {
      const kind = await api.window.showQuickPick(['commit', 'index', 'working-tree'], {title: `${label}：来源`});
      if (kind !== 'commit' && kind !== 'index' && kind !== 'working-tree') return;
      const ref = kind === 'commit' ? await api.window.showInputBox({title: `${label}：提交引用`}) : undefined;
      if (kind === 'commit' && !ref) return;
      const path = await api.window.showInputBox({title: `${label}：仓库相对路径`});
      return !path ? undefined : kind === 'commit' ? {kind, ref: ref!, path} : {kind, path};
    }
    const base = await side('旧侧'), head = base && await side('新侧');
    if (!base || !head || stopped) return;
    if (await api.window.showWarningMessage(`${base.path} ↔ ${head.path}：确认是同一预期资源？两侧为顺序读取。`, {modal: true}, '确认比较') !== '确认比较' || stopped) return;
    await comparison.open({repository: folder.uri, base, head, sameResourceConfirmed: true});
  });
  register('icomment.files.git.comment', async () => {
    const current = comparison.active(); if (!current) throw new Error('请先使用“打开 Git 比较”打开本会话比较。');
    const side = await api.window.showQuickPick([{label: '旧侧', side: 'base' as const}, {label: '新侧', side: 'head' as const}], {title: '选择反馈侧'});
    if (!side || stopped) return;
    const hunk = await api.window.showQuickPick(current.hunks.filter(h => side.side === 'base' ? h.oldRange : h.newRange).map(h => ({label: h.text.split('\n')[0]!, hunk: h})), {title: '选择该侧 hunk'});
    if (!hunk || stopped) return;
    const captured = await gitMaterials(comparison, comparison.select(current, side.side, hunk.hunk.key));
    const source = await api.workspace.openTextDocument(current[side.side].uri);
    if (!stopped) await session.prepareGitDraft({path: join(current.repository, current[side.side].input.path), source, ...captured});
  });
  function retained(name: string, text: string) {
    const uri = api.Uri.from({scheme, path: `/${++serial}/${name}`}); documents.set(uri.toString(), text); return uri;
  }
  register('icomment.files.originals', async () => {
    const generation = session.snapshot().generation, links = await session.originalResources();
    const chosen = await api.window.showQuickPick(links.items.map(item => ({label: item.resource?.record.metadata.name ?? item.ref, description: item.error?.message ?? (item.resource?.record.metadata.source?.schema === 'harness.editor-git/1' ? 'Git 原材料' : '原 buffer'), detail: JSON.stringify(item.resource?.record.metadata.source ?? {}), item})), {title: '读取保存的原材料（不代表当前文件）'});
    if (!chosen || stopped || generation !== session.snapshot().generation) return;
    if (!chosen.item.address || chosen.item.error) throw new Error(chosen.item.error?.message ?? '原材料地址不可用。');
    const result = await session.readOriginal(links.owner, chosen.item.address);
    if (!stopped) await api.window.showTextDocument(retained(result.name, result.text), {preview: false});
  });
  register('icomment.files.git.original', async () => {
    const generation = session.snapshot().generation, links = await session.originalResources();
    const sides = links.items.filter(item => item.resource?.record.metadata.source?.schema === 'harness.editor-git/1');
    const base = sides.find(item => item.resource!.record.metadata.source?.side === 'base'), head = sides.find(item => item.resource!.record.metadata.source?.side === 'head');
    if (!base?.address || !head?.address || base.resource!.record.metadata.source?.comparisonId !== head.resource!.record.metadata.source?.comparisonId) throw new Error('没有同一比较的完整双侧原材料。');
    const a = await session.readOriginal(links.owner, base.address);
    if (generation !== session.snapshot().generation || stopped) return;
    const b = await session.readOriginal(links.owner, head.address);
    if (!stopped) await api.commands.executeCommand('vscode.diff', retained('base.txt', a.text), retained('head.txt', b.text), '保存的 Git 原材料 · 非当前文件', {preview: false});
  });
  return {async close() {
    stopped = true;
    const tabs = api.window.tabGroups.all.flatMap(group => group.tabs).filter(tab =>
      tab.input instanceof api.TabInputText && tab.input.uri.scheme === scheme || tab.input instanceof api.TabInputTextDiff && tab.input.original.scheme === scheme);
    for (const item of disposables) item.dispose(); documents.clear();
    await comparison.close(); if (tabs.length) await api.window.tabGroups.close(tabs, true);
  }};
}
