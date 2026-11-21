/** @aiPurpose Registers trusted native local association, editable Comments and frozen-intent confirmation without pretending unavailable Product calls exist. */
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type * as Vscode from 'vscode';
import type { CaptureFacts, SourceDescriptor } from '@icomment/sources';
import { asClientMutationId, asJsonObject, asSourceId, canonicalJson } from '@dancingai/feedback/history-model';
import type { CallOptions, QueryResult } from '@dancingai/feedback/clients';
import { checkOriginalSelection, readEditorSelection } from './index.js';
import type { VscodeSelection, VscodeSource } from './index.js';
import { declaredStoragePath, verifyExtensionStorage } from './storage-location.js';
import type { ExtensionStorageLocation, StorageLocationWitness } from './storage-location.js';
import { associationDescriptor, checkedProjectTarget, LocalCaptureQueue, LOCAL_QUEUE_LIMITS, prepareLocalIntent } from './delivery.js';
import type { CaptureDelivery, CaptureDeliveryReport, ConfirmedAssociation, LocalAssociation, LocalIntent, PreparedLocalIntent, ReadyCapture, RequestedAssociation } from './delivery.js';
import type { VscodeActionOutcome, VscodeHostDependencies, VscodeProjectActions, VscodeProjectSession, VscodeProjectTarget, VscodeRegistrationIntent } from './host-contract.js';
import { composeCaptureBody } from './capture-template-form.js';
import type { CaptureFormDraft } from './capture-template-form.js';
import { captureGitSelection } from './git-capture.js';
import type { GitSelection, VscodeGitComparison } from './git-comparison.js';

const SCHEME = 'icomment-local-capture';
const POLICY = { context: 'full', maxInlineBytes: 64 * 1024, maxCaptureBytes: 1024 * 1024 } satisfies import('@icomment/sources').CapturePolicy;
type Draft = { readonly id: string; readonly uri: Vscode.Uri; readonly thread: Vscode.CommentThread; readonly facts: CaptureFacts; readonly descriptor: SourceDescriptor; readonly association: LocalAssociation; form: CaptureFormDraft; formAbort?: AbortController; prepared?: PreparedLocalIntent; delivery?: CaptureDeliveryReport; saving: boolean; saved: boolean; attempted: boolean };
/** @aiPurpose Exposes explicit local confirmation as an opaque one-use capability. @aiUsage Only tokens issued by this session can publish its currently frozen intent. */
export type LocalConfirmation = { readonly id: string; readonly text: string };
/** @aiPurpose Gives the native host and local tests the same real bounded workflow. @aiUsage Methods only create local requested mappings and pending intent; they never claim authoritative project save. */
export type LocalCaptureSession = Vscode.Disposable & {
  readonly queue: LocalCaptureQueue;
  verifyStorage(): Promise<StorageLocationWitness>;
  associate(request: RequestedAssociation, descriptor?: SourceDescriptor): Promise<LocalAssociation>;
  capture(original: VscodeSelection, associationId: string): Promise<string>;
  captureGit(comparison: VscodeGitComparison, selection: GitSelection, associationId: string, body: string): Promise<string>;
  editBody(reply: Vscode.CommentReply): void;
  confirm(id: string, resource: LocalIntent['resource'], reviewId: string | null): LocalConfirmation;
  save(confirmation: LocalConfirmation): Promise<LocalIntent>;
  reportDelivery(report: CaptureDeliveryReport): void;
  discard(confirmed: LocalIntent): Promise<void>;
  thread(id: string): Vscode.CommentThread;
  showQueue(): Promise<void>;
};
function description(a: LocalAssociation): string { return `${a.backend} · ${a.dataDir}\n项目（待核验）：${a.projectId} · 用户（待核验）：${a.actorId}\n请求来源：${a.requestedSourceId ?? '待 Product 登记'}\n本机来源身份：${a.id}\n文件夹：${a.folderUri}`; }
function deliveryLabel(delivery?: CaptureDelivery): string {
  if (!delivery) return '已保存在本机 · 尚无项目派发记录';
  if (delivery.phase === 'settled') return delivery.result.status === 'committed' ? '已记录项目回执 · Review 未提交' : '项目已拒绝 · 保留原计划';
  return delivery.phase === 'ready' ? '已确认原计划 · 尚无派发记录' : '项目结果待确认 · 保留原操作';
}
function reportLabel(report: CaptureDeliveryReport): string {
  if (report.localRecord !== 'failed') return deliveryLabel(report.delivery);
  return report.delivery.phase === 'settled' && report.delivery.result.status === 'committed' ? '项目已提交 · 本机回执记录失败' : '本机结果记录失败 · 保留原操作';
}
function captureText(facts: CaptureFacts): string {
  const lines = [`冻结时间：${facts.capturedAt} · ${facts.resourceHint.label}`];
  for (const e of facts.evidenceFacts) {
    lines.push(`\n证据 ${e.evidenceKey} · ${e.role} · ${e.state}`);
    if (e.state === 'inline') lines.push(e.content.kind === 'inline-text' ? e.content.text : JSON.stringify(e.content, null, 2));
    if (e.state === 'acquired') { const a = facts.attachments.find(a => a.evidenceKey === e.evidenceKey); if (a) lines.push(new TextDecoder('utf-8', { fatal: true }).decode(a.bytes)); }
    if (e.state === 'missing') lines.push(e.gap.description);
  }
  for (const g of facts.gaps) lines.push(`缺口：${g.description}`);
  return lines.join('\n');
}
/** @aiPurpose Activates a real native local-only workflow alongside accepted temporary preview. @aiUsage Pass the actual extension storage URI; tests may inject only run-owned file roots. Activation performs no disk or Client work. */
export function activateLocalCapture(api: typeof Vscode, source: VscodeSource, storage: ExtensionStorageLocation): LocalCaptureSession {
  let disposed = false, storageVerified = false;
  let storageCheck: Promise<StorageLocationWitness> | undefined;
  const aborts = new Set<AbortController>(), drafts = new Map<string, Draft>(), confirmations = new Map<LocalConfirmation, Draft>(), documents = new Map<string, string>();
  const updates = new api.EventEmitter<Vscode.Uri>();
  const comments = api.comments.createCommentController('icomment-local-capture', 'iComment 本机待确认');
  comments.options = { prompt: '编辑批注正文；此步骤尚未耐久保存。', placeHolder: '在此输入自由文本批注' };
  const registrations: Vscode.Disposable[] = [comments, updates, api.workspace.registerTextDocumentContentProvider(SCHEME, { onDidChange: updates.event, provideTextDocumentContent: uri => documents.get(uri.toString()) ?? '本机捕获视图已关闭。' })];
  function writable() {
    if (disposed) throw new Error('本机捕获会话已关闭。');
    if (!api.workspace.isTrusted) throw new Error('耐久保存仅支持当前受信任的本机工作区；受限选区预览仍可使用。');
    if (api.env.uiKind !== api.UIKind.Desktop || api.env.remoteName) throw new Error('耐久保存仅支持本机桌面，不支持 Remote 或 Web。');
    declaredStoragePath(storage);
    if (api.workspace.workspaceFolders?.some(f => f.uri.scheme !== 'file' || !!f.uri.authority)) throw new Error('工作区包含非本机 file 文件夹，不能耐久保存。');
  }
  function folderPresent(uri: string) { if (!api.workspace.workspaceFolders?.some(f => f.uri.toString() === uri)) throw new Error('原关联文件夹不在当前工作区；请明确重新关联。'); }
  const queue = new LocalCaptureQueue(path.join(storage.globalStoragePath, 'capture-queue', 'v1'), () => { writable(); if (!storageVerified) throw new Error('请先核验扩展存储位置。'); });
  function ensureStorage(): Promise<StorageLocationWitness> {
    writable();
    storageCheck ??= verifyExtensionStorage(api, storage, writable).then(witness => { storageVerified = true; return witness; }).catch(error => { storageCheck = undefined; throw error; });
    return storageCheck;
  }
  function draft(id: string): Draft { const d = drafts.get(id); if (!d) throw new Error('捕获草稿已释放，请重新选择。'); return d; }
  function refresh(d: Draft) {
    documents.set(d.uri.toString(), `iComment 冻结内容 · ${d.delivery ? reportLabel(d.delivery) : d.saved ? '已保存在本机，尚未写入项目' : '临时草稿，尚未耐久保存'}\n${description(d.association)}\n本机计划：${d.prepared?.intent.id ?? '确认时固定'}\n${d.delivery ? `已核验来源：${d.delivery.delivery.ready.connection.source.sourceId}` : '本机关联请求；项目写入需要独立确认。'}\n\n${captureText(d.facts)}`);
    d.thread.comments = [{ author: { name: 'iComment 本机批注' }, mode: api.CommentMode.Preview, body: d.form.text || '请在下方编辑批注正文，然后执行“更新正文”。', contextValue: 'icomment-local-body' }];
    d.thread.canReply = !d.prepared;
    d.thread.contextValue = d.saved ? 'icomment-local-saved' : 'icomment-local-draft';
    d.thread.label = d.delivery ? reportLabel(d.delivery) : d.saved ? '已保存在本机 · 待核验关联' : d.prepared ? '已固定，等待本机发布' : '临时正文 · 未耐久保存';
    updates.fire(d.uri);
  }
  async function present(facts: CaptureFacts, descriptor: SourceDescriptor, association: LocalAssociation, body = '') {
    writable();
    if (drafts.size >= 8) throw new Error('当前临时草稿达到 8 条，请先关闭已处理的捕获视图。');
    const id = randomUUID(), uri = api.Uri.from({ scheme: SCHEME, path: `/${id}.txt` });
    const thread = comments.createCommentThread(uri, new api.Range(0, 0, 0, 0), []);
    thread.collapsibleState = api.CommentThreadCollapsibleState.Expanded;
    const d: Draft = { id, uri, thread, facts, descriptor, association, form: { text: body, fields: {} }, saving: false, saved: false, attempted: false };
    drafts.set(id, d); refresh(d);
    const document = await api.workspace.openTextDocument(uri);
    if (!disposed) await api.window.showTextDocument(document, { preview: false, viewColumn: api.ViewColumn.Beside });
    return id;
  }
  const session: LocalCaptureSession = {
    queue, verifyStorage: ensureStorage,
    async associate(request, descriptor) { writable(); folderPresent(request.folderUri); const profile = descriptor ?? await source.profile(); writable(); folderPresent(request.folderUri); await ensureStorage(); return queue.associate(request, profile); },
    async captureGit(comparison, selection, associationId, body) {
      writable();
      if (typeof body !== 'string' || Buffer.byteLength(body) > LOCAL_QUEUE_LIMITS.bodyBytes) throw new Error('正文超过 64 KiB；正文已保留。');
      const facts = await captureGitSelection(comparison, selection, POLICY);
      await ensureStorage();
      const a = (await queue.associations()).find(a => a.id === associationId);
      if (!a || a.folderUri !== selection.comparison.folderUri) throw new Error('Git 比较与明确选择的文件夹关联不一致。');
      folderPresent(a.folderUri);
      const descriptor = associationDescriptor(a);
      if (!sameJson(descriptor, comparison.descriptor)) throw new Error('请选择此 Git profile 的明确关联；普通文字关联保持独立。');
      await comparison.validate(selection);
      return present(facts, descriptor, a, body);
    },
    async capture(original, associationId) {
      writable(); if (drafts.size >= 8) throw new Error('当前临时草稿达到 8 条，请先关闭已处理的捕获视图。');
      const abort = new AbortController(); aborts.add(abort);
      try {
        // Start acquisition before the first await; it freezes the original document generation synchronously.
        const captured = await source.capture({ selection: original, policy: POLICY, signal: abort.signal });
        if (!captured.ok) throw new Error(captured.error.message);
        await ensureStorage();
        const all = await queue.associations(), a = all.find(a => a.id === associationId);
        if (!a) throw new Error('本机关联不存在，请明确选择。');
        folderPresent(a.folderUri);
        const folder = api.workspace.getWorkspaceFolder(original.document.uri);
        if (folder && folder.uri.toString() !== a.folderUri) throw new Error('当前文件与明确选择的文件夹关联不一致。');
        const validity = checkOriginalSelection(original); if (!validity.ok) throw new Error(validity.error.message);
        const currentDescriptor = await source.profile(), descriptor = associationDescriptor(a); writable();
        if (currentDescriptor.sourceVersion !== descriptor.sourceVersion || currentDescriptor.sdkContractVersion !== descriptor.sdkContractVersion || currentDescriptor.profile.sourceType !== descriptor.profile.sourceType || currentDescriptor.profile.version !== descriptor.profile.version) throw new Error('来源版本或 profile 已改变，需要明确重新关联。');
        if (abort.signal.aborted) throw new Error('捕获已取消。');
        const finalValidity = checkOriginalSelection(original); if (!finalValidity.ok) throw new Error(finalValidity.error.message);
        return present(captured.value, descriptor, a);
      } finally { aborts.delete(abort); }
    },
    editBody(reply) {
      writable(); const d = [...drafts.values()].find(d => d.thread === reply.thread);
      if (!d || d.prepared || d.formAbort) throw new Error('此正文已经固定或线程已释放；修改需要新的明确捕获意图。');
      if (typeof reply.text !== 'string' || Buffer.byteLength(reply.text) > LOCAL_QUEUE_LIMITS.bodyBytes) throw new Error('正文超过 64 KiB。');
      d.form.text = reply.text; refresh(d);
    },
    confirm(id, resource, reviewId) {
      writable(); const d = draft(id); folderPresent(d.association.folderUri);
      if (d.saved) throw new Error('此本机计划已经保存。');
      if (d.formAbort) throw new Error('请先完成或取消模板输入。');
      for (const [token, owner] of confirmations) if (owner === d) confirmations.delete(token);
      d.prepared ??= prepareLocalIntent({ association: d.association, descriptor: d.descriptor, facts: d.facts, body: d.form.text, template: d.form.template, resource, reviewId });
      refresh(d);
      const i = d.prepared.intent;
      const confirmation = Object.freeze({ id: i.id, text: `${description(i.association)}\n计划：${i.id}\n操作意图：${i.mutationIntentId}\n资源：${i.resource.kind === 'create-new' ? '请求新建资源（尚未核验）' : i.resource.resourceId}\nReview：${i.reviewId ?? '无'}（仅记录意图，不提交）\n正文：\n${i.body}\n${i.template ? `模板 ${i.template.templateId} / ${i.template.templateVersion}：${JSON.stringify(i.template.fields)}` : '自由文本'}\n\n缺口：${i.acceptedGaps.map(g => g.description).join('；') || '无'}\n附件：${i.attachments.length}；本机队列上限 64 条 / 128 MiB。\n仅耐久保存本机固定意图；此确认不执行项目写入或来源登记。` });
      confirmations.set(confirmation, d); return confirmation;
    },
    async save(confirmation) {
      writable(); const d = confirmations.get(confirmation);
      if (!d?.prepared || d.prepared.intent.id !== confirmation.id || d.saving) throw new Error('确认已失效或正在保存。');
      folderPresent(d.association.folderUri); d.saving = true; d.attempted = true;
      try {
        const result = await queue.publish(d.prepared); d.saved = true; confirmations.delete(confirmation);
        if (!disposed) refresh(d); return result;
      } finally { d.saving = false; }
    },
    async discard(confirmed) {
      writable(); await ensureStorage(); await queue.discard(confirmed);
      for (const d of drafts.values()) {
        if (d.prepared?.intent.id !== confirmed.id) continue;
        d.thread.dispose(); drafts.delete(d.id); documents.delete(d.uri.toString()); updates.fire(d.uri);
        for (const [token, owner] of confirmations) if (owner === d) confirmations.delete(token);
        const tabs = api.window.tabGroups.all.flatMap(g => g.tabs).filter(t => t.input instanceof api.TabInputText && t.input.uri.toString() === d.uri.toString());
        if (tabs.length) await api.window.tabGroups.close(tabs, true);
      }
    },
    reportDelivery(report) { if (disposed) return; for (const draft of drafts.values()) if (draft.prepared?.intent.id === report.delivery.ready.intentId) { draft.delivery = report; refresh(draft); } },
    thread(id) { return draft(id).thread; },
    async showQueue() {
      writable(); await ensureStorage(); const entries = await queue.list(); writable();
      const picked = await api.window.showQuickPick(entries.map(e => ({ label: e.status === 'local' ? e.value.intent.id : e.name, description: e.status === 'local' ? deliveryLabel(e.delivery) : `停止：${e.reason}`, entry: e })), { title: 'iComment 本机原始计划 · 64 条 / 128 MiB · 不自动清理' });
      if (!picked || disposed) return;
      if (picked.entry.status === 'stopped') { await api.window.showWarningMessage(picked.entry.reason); return; }
      const i = picked.entry.value.intent;
      const action = await api.window.showQuickPick(['查看原始固定内容', ...(picked.entry.delivery ? [] : ['明确删除此本机未关联意图'])], { title: `本机计划 ${i.id}` });
      if (!action || disposed) return;
      if (action === '明确删除此本机未关联意图') {
        if (await api.window.showWarningMessage(`此意图从未派发到项目。确认删除本机计划和附件？\n${description(i.association)}\n${i.id}\n正文：${i.body}`, { modal: true }, '删除这份本机意图')) await session.discard(i);
        return;
      }
      const uri = api.Uri.from({ scheme: SCHEME, path: `/saved-${i.id}.txt` });
      documents.set(uri.toString(), `${deliveryLabel(picked.entry.delivery)}\n${description(i.association)}\n计划：${i.id}\n固定正文：\n${i.body}\n${i.template ? `模板 ${i.template.templateId} / ${i.template.templateVersion}：\n${JSON.stringify(i.template.fields, null, 2)}` : '自由文本'}\n\n原始捕获事实：\n${JSON.stringify(i.facts, null, 2)}\n\n原始附件：\n${picked.entry.value.bytes.map(b => new TextDecoder('utf-8', { fatal: true }).decode(b)).join('\n')}`);
      await api.window.showTextDocument(await api.workspace.openTextDocument(uri), { preview: true });
    },
    dispose() {
      if (disposed) return; disposed = true;
      for (const a of aborts) a.abort(); aborts.clear();
      for (const d of drafts.values()) { d.formAbort?.abort(); d.thread.dispose(); } drafts.clear(); confirmations.clear(); documents.clear();
      for (const r of registrations) r.dispose();
      const tabs = api.window.tabGroups.all.flatMap(g => g.tabs).filter(t => t.input instanceof api.TabInputText && t.input.uri.scheme === SCHEME);
      if (tabs.length) void api.window.tabGroups.close(tabs, true);
    },
  };
  async function associationCommand(descriptor?: SourceDescriptor) {
    writable();
    const folder = await api.window.showQuickPick((api.workspace.workspaceFolders ?? []).map(f => ({ label: f.name, description: f.uri.fsPath, uri: f.uri })), { title: '明确选择本机关联的工作区文件夹' }); if (!folder) return;
    const backend = await api.window.showQuickPick(['sqlite', 'filesystem'], { title: '选择已有项目的后端（尚未核验）' }); if (backend !== 'sqlite' && backend !== 'filesystem') return;
    const dataDir = await api.window.showInputBox({ title: '已有项目数据目录的绝对路径（尚未核验）', ignoreFocusOut: true }); if (!dataDir) return;
    const projectId = await api.window.showInputBox({ title: '已有项目 ID（不创建项目）', ignoreFocusOut: true }); if (!projectId) return;
    const actorId = await api.window.showInputBox({ title: '明确用户 actor ID（待核验）', ignoreFocusOut: true }); if (!actorId) return;
    const requestedSourceId = await api.window.showInputBox({ title: '请求选择的已有 VSCode source ID；留空等待 Product 登记', ignoreFocusOut: true }); if (requestedSourceId === undefined) return;
    const chosen = await api.window.showWarningMessage(`仅保存本机关联请求；不会核验、登记或创建项目。\n${backend} · ${dataDir}\n${projectId} · ${actorId}\n${folder.uri.fsPath}`, { modal: true }, '记录本机关联'); if (!chosen) return;
    const a = await session.associate({ folderUri: folder.uri.toString(), backend, dataDir, projectId, actorId, requestedSourceId: requestedSourceId || null }, descriptor);
    await api.window.showInformationMessage(`已记录本机关联 ${a.id}；项目来源尚未核验。`);
  }
  async function captureCommand(original: VscodeSelection) {
    writable(); await ensureStorage(); const list = await queue.associations();
    if (!list.length) throw new Error('请先执行“记录本机关联”；目标将保持待核验。');
    const selected = await api.window.showQuickPick(list.map(a => ({ label: a.projectId, description: `${a.backend} · ${a.folderUri} · 未核验`, association: a })), { title: original.document.isUntitled ? '为原未命名文档明确选择关联' : '为原捕获明确选择关联' });
    if (selected) return session.capture(original, selected.association.id);
  }
  async function templateCommand(input?: Vscode.CommentThread | Vscode.CommentReply) {
    writable();
    const thread = input && ('thread' in input ? input.thread : input);
    const d = [...drafts.values()].find(value => thread ? value.thread === thread : value.uri.toString() === api.window.activeTextEditor?.document.uri.toString());
    if (!d) throw new Error('请先打开本机捕获草稿，再选择表达方式。');
    if (d.prepared || d.formAbort) throw new Error('正文已固定或表单正在输入；请完成当前操作。');
    if (input && 'text' in input && input.text) session.editBody(input);
    const abort = new AbortController(); d.formAbort = abort;
    const check = () => { writable(); if (drafts.get(d.id) !== d || d.prepared || abort.signal.aborted) throw new Error('原草稿已关闭或固定。'); };
    try { await composeCaptureBody(api, d.form, abort.signal, check); }
    finally { d.formAbort = undefined; if (!disposed && drafts.get(d.id) === d) refresh(d); }
  }
  async function saveCommand(reply: Vscode.CommentReply) {
    const thread = reply.thread;
    const d = [...drafts.values()].find(d => d.thread === thread); if (!d) throw new Error('请在本机捕获 Comments 线程中确认保存。');
    if (reply.text && !d.prepared) session.editBody(reply);
    let resource: LocalIntent['resource'] = { kind: 'create-new' }; let reviewId: string | null = null;
    if (!d.prepared) {
      const resourceMode = await api.window.showQuickPick(['请求新建资源', '请求选择已有资源'], { title: '明确资源意图（Product 尚未核验）' }); if (!resourceMode) return;
      if (resourceMode === '请求选择已有资源') { const resourceId = await api.window.showInputBox({ title: '已有资源 ID（待核验）' }); if (!resourceId) return; resource = { kind: 'existing', resourceId }; }
      const review = await api.window.showInputBox({ title: 'Review ID；留空不关联（本操作不提交 Review）' }); if (review === undefined) return; reviewId = review || null;
    }
    const confirmation = session.confirm(d.id, resource, reviewId);
    const answer = await api.window.showWarningMessage(confirmation.text, { modal: true }, '仅保存到本机'); if (!answer) { confirmations.delete(confirmation); if (!d.attempted) { d.prepared = undefined; refresh(d); } return; }
    await session.save(confirmation); await api.window.showInformationMessage('已保存在本机，尚未写入项目；Review 未提交。');
  }
  function command(name: string, run: (...args: never[]) => unknown) { registrations.push(api.commands.registerCommand(name, async (...args: never[]) => { try { return await run(...args); } catch (e) { const message = e instanceof Error ? e.message : '本机操作失败。'; void api.window.showErrorMessage(message); return { ok: false, message }; } })); }
  command('icomment.associateLocalProject', associationCommand);
  command('icomment.captureLocalSelection', () => { const original = readEditorSelection(api, 'selection'); if (!original.ok) throw new Error(original.error.message); return captureCommand(original.value); });
  command('icomment.setCaptureBody', (reply: Vscode.CommentReply) => session.editBody(reply));
  command('icomment.composeCaptureBody', templateCommand);
  command('icomment.saveLocalCapture', saveCommand);
  command('icomment.showLocalCaptureQueue', () => session.showQueue());
  command('icomment.recoverLocalCaptureLock', async () => { writable(); if (await api.window.showWarningMessage('只回收已证明退出的本机进程锁；不删除任何计划。', { modal: true }, '检查并恢复锁')) { await ensureStorage(); await queue.recoverAbandonedWriter(); } });
  registrations.push(api.workspace.onDidCloseTextDocument(document => {
    const d = [...drafts.values()].find(d => d.uri.toString() === document.uri.toString());
    if (!d || d.saving) return;
    // A failed/uncertain publication must remain retryable in this session and retained on disk.
    if (d.prepared && !d.saved) return;
    d.formAbort?.abort(); d.thread.dispose(); drafts.delete(d.id); documents.delete(d.uri.toString());
    for (const [confirmation, owner] of confirmations) if (owner === d) confirmations.delete(confirmation);
  }));
  return session;
}

/** @aiPurpose Binds native project views to one admitted session generation. @aiUsage Views borrow the Client/actions and must close on invalidation or replacement; Product retains provider ownership. */
export type ProjectViewBinding = { readonly session: VscodeProjectSession; readonly actions: VscodeProjectActions; readonly connection: ConfirmedAssociation; readonly epoch: number };
/** @aiPurpose Exposes the actual association and capture-delivery workflow used by native commands. @aiUsage Prepare is read/local-only; execution always selects the original target and retains durable unknown intent. */
export type ProjectCaptureSession = {
  readonly current: ProjectViewBinding | undefined;
  select(target: VscodeProjectTarget, options?: CallOptions): Promise<VscodeProjectSession>;
  useAssociation(associationId: string): Promise<ProjectViewBinding>;
  prepareRegistration(associationId: string, target: VscodeProjectTarget, label: string): Promise<VscodeRegistrationIntent>;
  registration(associationId: string, mode: 'execute' | 'recover'): Promise<VscodeActionOutcome<'registerSource'>>;
  selectSource(associationId: string, target: VscodeProjectTarget, sourceId: string): Promise<ConfirmedAssociation>;
  prepareCapture(intentId: string): Promise<ReadyCapture>;
  saveCapture(ready: ReadyCapture): Promise<CaptureDeliveryReport>;
  recoverCapture(intentId: string, replay?: boolean): Promise<CaptureDeliveryReport>;
  close(): Promise<QueryResult<void>>;
};
const sameJson = (a: unknown, b: unknown) => canonicalJson(asJsonObject(JSON.parse(JSON.stringify(a)))) === canonicalJson(asJsonObject(JSON.parse(JSON.stringify(b))));
function queryValue<T>(result: QueryResult<T>): T { if (result.ok) return result.value; throw new Error(result.error.kind === 'domain' ? result.error.error.message : result.error.message); }

/** @aiPurpose Activates genuine explicit project association, acquisition and original capture recovery. @aiUsage Dependencies are the published Product injection; activation performs no acquisition or disk work. */
export function activateProjectCapture(api: typeof Vscode, local: LocalCaptureSession, dependencies: VscodeHostDependencies, views: { bind(binding: ProjectViewBinding): Promise<void>; close(): Promise<void> }): ProjectCaptureSession {
  let closed = false, epoch = 0, active: VscodeProjectSession | undefined, current: ProjectViewBinding | undefined;
  let selection: AbortController | undefined, closing: Promise<QueryResult<void>> | undefined, closeFailure: QueryResult<void> | undefined;
  const listeners = new Map<VscodeProjectSession, () => void>(), acquisitions = new Set<Promise<unknown>>(), operations = new Set<Promise<unknown>>();
  const knownConnections = new Map<string, ConfirmedAssociation>();
  const registrations: Vscode.Disposable[] = [];
  function writable() {
    if (closed) throw new Error('项目会话已关闭。');
    if (!api.workspace.isTrusted || api.env.uiKind !== api.UIKind.Desktop || api.env.remoteName || api.workspace.workspaceFolders?.some(f => f.uri.scheme !== 'file' || !!f.uri.authority)) throw new Error('项目保存需要受信任的本机桌面工作区。');
  }
  const track = <T>(operation: Promise<T>): Promise<T> => { operations.add(operation); void operation.finally(() => operations.delete(operation)).catch(() => undefined); return operation; };
  async function association(id: string) { writable(); await local.verifyStorage(); const a = (await local.queue.associations()).find(a => a.id === id); if (!a) throw new Error('本机关联不存在。'); return a; }
  async function actions(target: VscodeProjectTarget) { writable(); return queryValue(await dependencies.bindActions(checkedProjectTarget(target))); }
  async function release(session: VscodeProjectSession | undefined) {
    if (!session) return;
    const listener = listeners.get(session); if (listener) session.invalidated.removeEventListener('abort', listener); listeners.delete(session);
    const result = await session.close(); if (!result.ok) closeFailure ??= result;
  }
  async function closeView(session: VscodeProjectSession | undefined) { try { await views.close(); } finally { await release(session); } }
  const host: ProjectCaptureSession = {
    get current() { return current; },
    async select(input, options) {
      writable(); const target = checkedProjectTarget(input); options?.signal?.throwIfAborted();
      if (closeFailure && !closeFailure.ok) queryValue(closeFailure);
      if (active && !active.invalidated.aborted && sameJson(active.target, target)) return active;
      const generation = ++epoch, previous = active; active = undefined; current = undefined;
      selection?.abort(); const abort = new AbortController(); selection = abort;
      const onCancel = () => abort.abort(); options?.signal?.addEventListener('abort', onCancel, { once: true });
      const pending = (async () => {
        await closeView(previous);
        if (closeFailure && !closeFailure.ok) queryValue(closeFailure);
        if (closed || generation !== epoch || abort.signal.aborted) throw new Error('项目选择已取消或被替换。');
        const session = queryValue(await dependencies.acquire(target, { signal: abort.signal }));
        if (closed || generation !== epoch || abort.signal.aborted || session.invalidated.aborted || !sameJson(session.target, target) || session.client.projectId !== target.projectId || !sameJson(session.client.actor, target.actor)) {
          await release(session); throw new Error('项目获取返回已失效或不同身份；未接受该会话。');
        }
        active = session;
        const invalidated = () => { if (active === session) { ++epoch; current = undefined; active = undefined; void track(closeView(session)).catch(() => undefined); } };
        listeners.set(session, invalidated); session.invalidated.addEventListener('abort', invalidated, { once: true });
        if (session.invalidated.aborted) { invalidated(); await release(session); throw new Error('项目会话已失效。'); }
        return session;
      })();
      acquisitions.add(pending);
      try { return await pending; } finally { acquisitions.delete(pending); options?.signal?.removeEventListener('abort', onCancel); }
    },
    async useAssociation(id) {
      writable();
      let connection = knownConnections.get(id);
      if (!connection) { await association(id); connection = await local.queue.connection(id); }
      if (!connection) throw new Error('关联尚未核验。');
      const session = await host.select(connection.target), generation = epoch;
      const project = queryValue(await session.client.getProject()), source = queryValue(await session.client.getSource(connection.source.sourceId));
      if (project.projectId !== connection.target.projectId || !project.sourceIds.includes(connection.source.sourceId) || !sameJson(source, connection.source)) throw new Error('原来源已改变、离线或不可访问。');
      const bound = await actions(connection.target);
      if (closed || active !== session || generation !== epoch || session.invalidated.aborted) throw new Error('关联选择已被替换。');
      const binding = { session, actions: bound, connection, epoch: generation };
      await views.bind(binding);
      if (closed || active !== session || generation !== epoch || session.invalidated.aborted) throw new Error('关联视图已被替换。');
      knownConnections.set(id, connection); current = binding; return binding;
    },
    prepareRegistration(id, target, label) { return track((async () => {
      const a = await association(id);
      if (!api.workspace.workspaceFolders?.some(f => f.uri.toString() === a.folderUri)) throw new Error('原关联文件夹不在当前工作区。');
      return local.queue.prepareRegistration(id, checkedProjectTarget(target), label, (await actions(target)).registration);
    })()); },
    registration(id, mode) { return track((async () => {
      await association(id); const pending = await local.queue.registration(id); if (!pending?.reference) throw new Error('需要先准备并确认原登记。');
      const session = await host.select(pending.target), bound = await actions(pending.target);
      const outcome = queryValue(await bound.registration[mode](asClientMutationId(pending.reference), { signal: session.invalidated }));
      if (outcome.reference !== pending.reference) throw new Error('登记结果引用与原操作不一致。');
      if (outcome.result.status === 'committed') {
        try { await local.queue.confirmAssociation(id, pending.target, outcome.result.receipt.value, { kind: 'registered', reference: pending.reference }); }
        catch (e) { return { ...outcome, localRecord: 'failed', recordingError: `登记已提交；本机关联记录失败：${e instanceof Error ? e.message : String(e)}` }; }
      }
      return outcome;
    })()); },
    selectSource(id, target, sourceId) { return track((async () => {
      await association(id); const session = await host.select(target);
      const project = queryValue(await session.client.getProject()), source = queryValue(await session.client.getSource(asSourceId(sourceId)));
      if (project.projectId !== target.projectId || !project.sourceIds.includes(source.sourceId)) throw new Error('来源不属于所选已有项目。');
      return local.queue.confirmAssociation(id, target, source, { kind: 'selected' });
    })()); },
    prepareCapture(id) { return track((async () => {
      writable(); await local.verifyStorage(); const ready = await local.queue.prepareDelivery(id), session = await host.select(ready.connection.target);
      const preview = queryValue(await session.client.previewCapture(ready.request.graph));
      if (preview.gaps.some(g => !g.canContinue || g.severity === 'blocking' || !ready.request.acceptedGaps.some(a => sameJson(a, g)))) throw new Error('项目校验产生新的缺口；原计划保留，需要明确的新意图。');
      if (ready.request.reviewId) { const review = queryValue(await session.client.getReview(ready.request.reviewId)); if (review.projectId !== session.target.projectId || review.status !== 'draft') throw new Error('原 Review 不是此项目中的草稿。'); }
      return ready;
    })()); },
    saveCapture(ready) { return track((async () => {
      writable(); await local.verifyStorage(); await local.queue.approveDelivery(ready);
      const session = await host.select(ready.connection.target), report = await local.queue.deliver(ready.intentId, session, 'execute', { signal: session.invalidated }); local.reportDelivery(report); return report;
    })()); },
    recoverCapture(id, replay = false) { return track((async () => {
      writable(); await local.verifyStorage(); const delivery = await local.queue.delivery(id); if (!delivery) throw new Error('此意图尚未明确批准项目保存。');
      const session = await host.select(delivery.ready.connection.target), report = await local.queue.deliver(id, session, replay ? 'execute' : 'recover', { signal: session.invalidated }); local.reportDelivery(report); return report;
    })()); },
    close() {
      if (closing) return closing;
      closed = true; ++epoch; selection?.abort(); current = undefined; const previous = active; active = undefined;
      for (const registration of registrations) registration.dispose();
      closing = (async () => {
        const viewResult = await Promise.allSettled([closeView(previous)]);
        await Promise.allSettled([...acquisitions, ...operations]);
        const releaseResults = await Promise.allSettled([...listeners.keys()].map(release));
        const failure = [...viewResult, ...releaseResults].find(result => result.status === 'rejected');
        if (failure?.status === 'rejected') throw failure.reason;
        return closeFailure ?? { ok: true, value: undefined };
      })().catch(e => ({ ok: false, error: { kind: 'client', code: 'transport-unavailable', message: e instanceof Error ? e.message : String(e) } }));
      return closing;
    },
  };
  async function pickAssociation() {
    writable(); await local.verifyStorage();
    const rows = await local.queue.associations();
    return (await api.window.showQuickPick(rows.map(a => ({ label: a.projectId, description: `${a.backend} · ${a.folderUri}`, value: a })), { title: '选择原项目关联' }))?.value;
  }
  async function targetFor(a: LocalAssociation): Promise<VscodeProjectTarget | undefined> {
    const confirmed = await local.queue.connection(a.id); if (confirmed) return confirmed.target;
    const pending = await local.queue.registration(a.id); if (pending) return pending.target;
    const displayName = await api.window.showInputBox({ title: `用户 ${a.actorId} 的原始 displayName；未设置则留空` }); if (displayName === undefined) return;
    return checkedProjectTarget({ backend: a.backend, dataDir: a.dataDir, projectId: a.projectId, actor: { actorId: a.actorId, kind: 'user', ...(displayName ? { displayName } : {}) } });
  }
  async function connectCommand() {
    const a = await pickAssociation(); if (!a) return;
    const confirmed = await local.queue.connection(a.id); if (confirmed) { await host.useAssociation(a.id); return; }
    const target = await targetFor(a); if (!target) return;
    const pending = await local.queue.registration(a.id);
    const action = await api.window.showQuickPick(pending ? ['恢复原登记', '确认执行原登记'] : ['登记此 VSCode 来源', '明确选择已有来源'], { title: `${target.backend} · ${target.projectId}` }); if (!action) return;
    if (action === '明确选择已有来源') {
      const session = await host.select(target), project = queryValue(await session.client.getProject());
      const sources = await Promise.all(project.sourceIds.map(async id => queryValue(await session.client.getSource(id))));
      const source = await api.window.showQuickPick(sources.filter(s => s.sourceType === 'vscode').map(s => ({ label: s.label, description: `${s.sourceId} · ${s.status}`, source: s })), { title: '明确选择已有 VSCode SourceConnection' }); if (!source) return;
      await host.selectSource(a.id, target, source.source.sourceId); await host.useAssociation(a.id); return;
    }
    let reference = pending?.reference;
    if (!reference) {
      const label = pending?.label ?? await api.window.showInputBox({ title: '确认来源名称' }); if (!label) return;
      const intent = await host.prepareRegistration(a.id, target, label); reference = intent.reference;
      if (!await api.window.showWarningMessage(`${target.backend} · ${target.dataDir}\n项目 ${target.projectId}\n来源 ${intent.source.label} · ${intent.source.sourceId}\n原操作 ${reference}`, { modal: true }, '登记此来源')) return;
    } else if (action !== '恢复原登记' && !await api.window.showWarningMessage(`执行原登记 ${reference}\n${target.projectId} · ${target.dataDir}`, { modal: true }, '执行原登记')) return;
    const result = await host.registration(a.id, action === '恢复原登记' ? 'recover' : 'execute');
    if (closed || !active || !sameJson(active.target, target)) return;
    await api.window.showInformationMessage(`来源登记：${result.result.status}${result.localRecord === 'failed' ? '；本机记录失败，保留原引用' : ''}`);
    if (result.result.status === 'committed' && result.localRecord !== 'failed') await host.useAssociation(a.id);
  }
  async function deliveryCommand() {
    writable(); await local.verifyStorage(); const entries = await local.queue.list();
    const pick = await api.window.showQuickPick(entries.map(e => ({ label: e.status === 'local' ? e.value.intent.id : e.name, description: e.status === 'local' ? `${e.value.intent.association.projectId} · ${e.value.intent.body}` : e.reason, entry: e })), { title: '原捕获计划：项目保存与恢复' });
    if (!pick || pick.entry.status !== 'local') return;
    const id = pick.entry.value.intent.id, delivery = await local.queue.delivery(id);
    let report: CaptureDeliveryReport;
    if (delivery) {
      const action = await api.window.showQuickPick(['仅查询原回执', '明确重试原计划'], { title: `${delivery.ready.connection.target.projectId} · ${delivery.phase}` }); if (!action) return;
      if (action === '明确重试原计划' && !await api.window.showWarningMessage(`保持原操作 ${delivery.ready.request.clientMutationId}\n${delivery.ready.connection.target.dataDir}`, { modal: true }, '重试原计划')) return;
      report = await host.recoverCapture(id, action === '明确重试原计划');
    } else {
      const ready = await host.prepareCapture(id);
      if (!await api.window.showWarningMessage(`${ready.connection.target.backend} · ${ready.connection.target.dataDir}\n项目 ${ready.connection.target.projectId} · 来源 ${ready.connection.source.sourceId}\n操作 ${ready.request.clientMutationId}\nReview ${ready.request.reviewId ?? '无'}（不提交）\n正文：${ready.request.body.text}\n缺口：${ready.request.acceptedGaps.map(g => g.description).join('；') || '无'}\n原附件 ${pick.entry.value.intent.attachments.length}`, { modal: true }, '保存此原始捕获到项目')) return;
      report = await host.saveCapture(ready);
    }
    const result = report.delivery;
    if (closed || !active || !sameJson(active.target, result.ready.connection.target)) return;
    const status = result.phase === 'settled' ? result.result.status === 'committed' ? '已写入项目；Review 未提交' : `项目拒绝：${JSON.stringify(result.result.error)}` : '原操作仍待确认';
    await api.window.showInformationMessage(`${result.ready.connection.target.projectId} · ${status}${report.localRecord === 'failed' ? '；本机确认记录失败，保留原计划' : ''}`);
  }
  for (const [name, run] of [['icomment.connectProject', connectCommand], ['icomment.deliverCapture', deliveryCommand]] as const) registrations.push(api.commands.registerCommand(name, async () => { try { return await run(); } catch (e) { void api.window.showErrorMessage(e instanceof Error ? e.message : String(e)); return undefined; } }));
  registrations.push(api.workspace.onDidChangeWorkspaceFolders(() => { ++epoch; current = undefined; knownConnections.clear(); selection?.abort(); const previous = active; active = undefined; void track(closeView(previous)).catch(() => undefined); }));
  return host;
}
