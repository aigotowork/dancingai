/** @aiPurpose Presents explicit native human workflow controls over the optional Product-owned original-intent port. */
import { randomUUID } from 'node:crypto';
import type * as Vscode from 'vscode';
import { canonicalJson } from '@dancingai/feedback/history-model';
import type { Annotation, ClientMutationId, FrozenAnnotation, JsonValue } from '@dancingai/feedback/history-model';
import type { ClientError, CommandKey, Commands, QueryResult } from '@dancingai/feedback/clients';
import { readAnnotationHistory } from './navigation.js';
import type { VscodeActionOutcome, VscodeProjectActions, VscodeProjectSession } from './host-contract.js';
import type { VscodeWorkflowDecisionInput, VscodeWorkflowDecisionPreview, VscodeWorkflowIntent, VscodeWorkflowOperation, VscodeWorkflowProcessingInput, VscodeWorkflowResponseSelection } from './workflow-contract.js';

/** @aiPurpose Names the separate trusted workflow controls. @aiUsage These commands never enlarge the four existing native actions. */
export const VSCODE_WORKFLOW_COMMANDS = {
  selectResponse: 'icomment.workflow.selectResponse', process: 'icomment.workflow.process',
  verify: 'icomment.workflow.verify', reopen: 'icomment.workflow.reopen', recover: 'icomment.workflow.recover',
} as const;

/** @aiPurpose Owns only workflow UI resources and outstanding borrowed calls. @aiUsage Clear on annotation selection changes and await close before releasing the Product session. */
export type VscodeWorkflowReviewController = { clearSelection(): Promise<void>; close(): Promise<void> };

type Binding = { readonly session: VscodeProjectSession; readonly actions: VscodeProjectActions; readonly epoch: number };
type Intent = { [K in VscodeWorkflowOperation]: VscodeWorkflowIntent<K> }[VscodeWorkflowOperation];
type Selection = { readonly generation: number; readonly annotationId: Annotation['annotationId']; readonly epoch: number };
const json = (value: unknown) => canonicalJson(value as JsonValue);
const same = (left: unknown, right: unknown) => json(left) === json(right);
const message = (error: ClientError) => error.kind === 'domain' ? error.error.message : error.message;

/** @aiPurpose Adds trusted native preview, separate confirmations and query-only original-key recovery. @aiUsage Borrow the active native Review selection/session; unavailable injection causes no dispatch and stale/closed selections cannot accept late results. */
export function createVscodeWorkflowReview(api: typeof Vscode, binding: Binding, selected: () => FrozenAnnotation | undefined): VscodeWorkflowReviewController {
  const { session, actions } = binding;
  const target = structuredClone(session.target);
  const port = actions.workflow;
  const scheme = `icomment-workflow-${randomUUID()}`;
  const changed = new api.EventEmitter<Vscode.Uri>();
  const documents = new Map<string, string>();
  const registrations: Vscode.Disposable[] = [];
  const calls = new Set<Promise<unknown>>();
  const pending = new Map<string, Intent>();
  let response: VscodeWorkflowResponseSelection | undefined;
  let generation = 0, closed = false, busy = false;
  let abort = new AbortController();
  let closePromise: Promise<void> | undefined;

  const active = () => !closed && !session.invalidated.aborted && same(target, session.target) &&
    target.projectId === session.client.projectId && same(target.actor, session.client.actor);
  const valid = (selection: Selection) => active() && generation === selection.generation && binding.epoch === selection.epoch && selected()?.annotationId === selection.annotationId;
  const keyMatches = (key: CommandKey<VscodeWorkflowOperation | 'appendMessage'>, operation: string, reference: ClientMutationId) =>
    key.projectId === target.projectId && key.actorId === target.actor.actorId && key.operation === operation && key.clientMutationId === reference;

  async function call<T>(promise: Promise<T>): Promise<T> {
    calls.add(promise);
    try { return await promise; } finally { calls.delete(promise); }
  }
  function value<T>(result: QueryResult<T>): T { if (!result.ok) throw new Error(message(result.error)); return result.value; }
  async function explain(text: string): Promise<void> { if (active()) await api.window.showInformationMessage(text); }
  function capture(): Selection {
    if (!active()) throw new Error('原工作流项目会话已关闭或切换。');
    if (!port) throw new Error('此项目未提供人工工作流能力；当前不可用，没有派发任何动作。');
    if (api.env.uiKind !== api.UIKind.Desktop || api.env.remoteName || !api.workspace.isTrusted) throw new Error('人工工作流仅支持受信任的本机桌面工作区。');
    if (target.actor.kind !== 'user') throw new Error('当前 actor 不是 user；人工工作流不可用。');
    const basis = selected();
    if (!basis) throw new Error('请先在原生 Review 中选择一条已保存批注。');
    return { generation, annotationId: basis.annotationId, epoch: binding.epoch };
  }
  async function current(selection: Selection): Promise<Annotation> {
    const annotation = value(await call(session.client.getAnnotation({ annotationId: selection.annotationId }, { signal: abort.signal })));
    if (!valid(selection)) throw new Error('批注选择或项目会话已改变；原动作没有继续。');
    if (annotation.projectId !== target.projectId || annotation.annotationId !== selection.annotationId) throw new Error('当前批注不属于原目标。');
    return annotation;
  }
  function basis(annotation: Annotation): FrozenAnnotation { return { annotationId: annotation.annotationId, version: annotation.version, targetRevisionId: annotation.target.revisionId }; }
  async function history(selection: Selection, frozen: FrozenAnnotation): Promise<string> {
    const result = await call(readAnnotationHistory(session.client, frozen, { signal: abort.signal }));
    if (!valid(selection)) return '';
    return result.ok ? result.value.text : `正文/证据读取缺口：${message(result.error)}（未以当前内容回填）`;
  }
  function originalText(original: VscodeWorkflowResponseSelection): string {
    return [
      `固定 Packet ${original.response.packetId} / item ${original.response.itemId}`,
      `FrozenAnnotation ${json(original.response.basis)}`,
      `选定不可变回复 ${original.message.messageId} · author ${json(original.message.author)}`,
      original.message.text,
      `原 append receipt key ${json(original.responseReceipt.key)}`,
      `原 request signature ${original.responseReceipt.requestSignature}`,
      `原 receipt 保留到 ${original.responseReceipt.expiresAt}`,
      `原回复引用 ${original.reference}`,
      `Packet gaps ${json(original.gaps)}`,
      '只审阅此选定回复；后续并发消息不在本次确认内。',
    ].join('\n');
  }
  async function show(selection: Selection, text: string): Promise<void> {
    if (!valid(selection)) return;
    const uri = api.Uri.from({ scheme, path: `/selection-${selection.generation}.txt` });
    documents.set(uri.toString(), [`iComment 人工工作流 · ${target.projectId}`, `原目标 ${json(target)} · epoch ${selection.epoch}`, text].join('\n\n'));
    changed.fire(uri);
    try {
      const document = await call(Promise.resolve(api.workspace.openTextDocument(uri)));
      if (valid(selection)) await call(Promise.resolve(api.window.showTextDocument(document, { preview: false, preserveFocus: true, viewColumn: api.ViewColumn.Beside })));
    } finally {
      if (!valid(selection)) {
        documents.delete(uri.toString());
        await closeTabs(new Set([uri.toString()]));
      }
    }
  }
  function validateResponse(original: VscodeWorkflowResponseSelection, selection: Selection): void {
    const receipt = original.responseReceipt, facts = original.response;
    if (!same(original.target, target) || !keyMatches(receipt.key, 'appendMessage', original.reference) || !same(receipt.key, facts.receiptKey) ||
      facts.basis.annotationId !== selection.annotationId || original.item.annotation.annotationId !== selection.annotationId ||
      original.item.annotation.projectId !== target.projectId || original.item.itemId !== facts.itemId ||
      original.item.annotation.version !== facts.basis.version || original.item.annotation.target.revisionId !== facts.basis.targetRevisionId ||
      original.message.messageId !== facts.messageId || !original.message.basedOn?.some(entry => entry.packetId === facts.packetId && entry.annotationVersion === facts.basis.version) || receipt.value.projectId !== target.projectId ||
      receipt.value.annotationId !== selection.annotationId || !receipt.value.messages.some(candidate => same(candidate, original.message))) {
      throw new Error('原回复、固定 basis 或 append receipt 与选定完整目标不符；验收不可用。');
    }
  }
  async function selectResponse(): Promise<void> {
    const selection = capture();
    const picked = await api.window.showOpenDialog({ title: '明确选择原始回复计划（只由 Product 校验）', canSelectMany: false, canSelectFolders: false, filters: { JSON: ['json'] } });
    if (!picked?.length || !valid(selection)) return;
    const uri = picked[0];
    if (!uri || uri.scheme !== 'file') throw new Error('请选择本机原始回复计划；Sources 不会读取该文件。');
    response = undefined;
    await show(selection, '正在校验原回复计划、完整 user/target 与原 append receipt…');
    if (!valid(selection)) return;
    const original = value(await call(port!.selectResponse({ originalPlanPath: uri.fsPath }, { signal: abort.signal })));
    if (!valid(selection)) return;
    validateResponse(original, selection);
    response = structuredClone(original);
    const annotation = await current(selection);
    const [fixed, live] = await Promise.all([history(selection, original.response.basis), history(selection, basis(annotation))]);
    await show(selection, `${originalText(original)}\n\n固定正文与证据\n${fixed}\n\n当前批注 v${annotation.version} · ${annotation.workflow}\n${live}`);
  }
  async function pendingForSelection(selection: Selection): Promise<boolean> {
    const results = await Promise.all([call(port!.transitionAnnotation.listPending({ signal: abort.signal })), call(port!.recordResolution.listPending({ signal: abort.signal }))]);
    if (!valid(selection)) return true;
    for (const result of results) for (const intent of value<ReadonlyArray<Intent>>(result)) {
      if (!same(intent.target, target)) throw new Error('待恢复工作流的原 target/actor 不符。');
      pending.set(intent.reference, intent);
    }
    const unknown = [...pending.values()].find(intent => intent.input.annotationId === selection.annotationId && intent.dispatch === 'dispatched');
    if (!unknown) return false;
    await explain(`原动作 ${unknown.reference} 尚需查询恢复；不会用新 key 替代。请运行“查询原工作流结果”。`);
    return true;
  }
  async function confirm(selection: Selection, annotation: Annotation, text: string, label: string): Promise<boolean> {
    if (!valid(selection)) return false;
    const answer = await api.window.showWarningMessage(`${text}\n\n原项目 ${target.projectId} · user ${target.actor.actorId}\n批注 ${annotation.annotationId} · expectedVersion ${annotation.version}`, { modal: true }, label);
    return answer === label && valid(selection);
  }
  function validIntent(intent: Intent, operation: VscodeWorkflowOperation, expected: Commands[VscodeWorkflowOperation]['input']): boolean {
    return intent.operation === operation && intent.dispatch === 'prepared' && same(intent.target, target) && same(intent.input, expected);
  }
  async function dispatch(selection: Selection, intent: Intent): Promise<void> {
    pending.set(intent.reference, intent);
    if (!valid(selection)) return;
    const annotation = await current(selection);
    if (annotation.version !== intent.input.expectedVersion) throw new Error('批注版本已改变；原计划未派发。请刷新并为新意图重新确认。');
    if (!valid(selection)) return;
    await show(selection, `正在执行原 ${intent.operation} · 引用 ${intent.reference}\n${json(intent.input)}`);
    if (!valid(selection)) return;
    pending.set(intent.reference, { ...intent, dispatch: 'dispatched' });
    const result = await call<QueryResult<VscodeActionOutcome<VscodeWorkflowOperation>>>(intent.operation === 'transitionAnnotation'
      ? port!.transitionAnnotation.execute(intent.reference, { signal: abort.signal })
      : port!.recordResolution.execute(intent.reference, { signal: abort.signal }));
    if (!valid(selection)) return;
    if (!result.ok) throw new Error(`${message(result.error)}；结果未确认，保留原引用 ${intent.reference}，仅查询恢复。`);
    await outcome(selection, intent, result.value);
  }
  async function outcome(selection: Selection, intent: Intent, result: VscodeActionOutcome<VscodeWorkflowOperation>): Promise<void> {
    if (!valid(selection)) return;
    if (result.reference !== intent.reference) throw new Error('返回引用不是原工作流引用；结果保持未确认。');
    const actual = result.result;
    let text: string;
    if (actual.status === 'committed') {
      if (!keyMatches(actual.receipt.key, intent.operation, intent.reference)) throw new Error('返回 receipt key 不匹配；不能显示已确认。');
      const value = actual.receipt.value;
      const annotation = 'annotation' in value ? value.annotation : value;
      if (annotation.projectId !== target.projectId || annotation.annotationId !== intent.input.annotationId || annotation.version !== intent.input.expectedVersion + 1) throw new Error('已提交回执不匹配原批注/版本；保留原引用。');
      if (intent.operation === 'recordResolution') {
        if (!('record' in value) || !same(value.record.actor, target.actor) || value.record.outcome !== intent.input.outcome ||
          value.record.summary !== intent.input.summary || !same(value.record.evidenceIds, intent.input.evidenceIds) ||
          annotation.workflow !== (intent.input.outcome === 'verified' ? 'resolved' : 'reopened')) throw new Error('人工决定回执不匹配原 user/决定；不能显示已验收。');
        text = value.record.outcome === 'verified' ? '人类验收已由原 receipt 确认（verified）。' : '人类重新打开已由原 receipt 确认（reopened）。';
      } else {
        const expected = intent.input.action === 'start-processing' ? 'in-progress' : intent.input.action === 'processing-succeeded' ? 'awaiting-verification' : 'submitted';
        if (annotation.workflow !== expected) throw new Error('处理回执的状态不匹配原 action；保留原引用。');
        text = expected === 'awaiting-verification' ? '处理成功，等待独立人类验收；尚未 verified。' : `处理动作已提交：${annotation.workflow}。`;
      }
      if (result.localRecord === 'saved') pending.delete(intent.reference);
      text += `\n权威 receipt ${json(actual.receipt.key)}\nlocalRecord ${result.localRecord}`;
      if (result.localRecord !== 'saved') text += '\n已提交事实保留；本机记录/关闭失败请查询原引用，不重发。';
    } else if (actual.status === 'rejected') {
      pending.delete(intent.reference);
      text = `原动作明确拒绝：${message(actual.error)}。刷新后新意图必须重新确认。`;
    } else {
      if (!keyMatches(actual.key, intent.operation, intent.reference)) throw new Error('未确认结果的原 key 不匹配。');
      text = `结果${actual.status === 'unknown' ? '未知' : '仍未解决'}；保留原 target/key，只查询恢复，不重发或换 key。`;
    }
    if (result.recordingError) text += `\n本机记录/关闭说明：${result.recordingError}`;
    await show(selection, `${text}\n原引用 ${intent.reference}\n原输入 ${json(intent.input)}`);
    if (valid(selection)) await explain(text);
  }
  async function processAnnotation(): Promise<void> {
    const selection = capture();
    if (await pendingForSelection(selection)) return;
    const annotation = await current(selection);
    const picked = await api.window.showQuickPick([
      { label: '开始处理', action: 'start-processing' as const },
      { label: '处理成功（等待人类验收）', action: 'processing-succeeded' as const },
      { label: '处理失败', action: 'processing-failed' as const },
    ], { title: '选择独立处理动作', ignoreFocusOut: true });
    if (!picked || !valid(selection)) return;
    const input: VscodeWorkflowProcessingInput = { annotationId: annotation.annotationId, expectedVersion: annotation.version, action: picked.action };
    const preview = value(await call(port!.transitionAnnotation.preview(input, { signal: abort.signal })));
    if (!valid(selection)) return;
    if (!same(preview.input, input) || !same(preview.context.annotation, annotation)) throw new Error('处理预览与观察版本不符。');
    const text = `${picked.label}\n当前版本 v${annotation.version} → ${preview.nextWorkflow}\n${response ? originalText(response) : '尚未选择原回复；处理动作不代表回复已接受。'}\n\n${await history(selection, basis(annotation))}`;
    await show(selection, text);
    if (!await confirm(selection, annotation, text, '确认此处理动作')) return;
    const intent = value(await call(port!.transitionAnnotation.prepare(input, { signal: abort.signal })));
    if (!validIntent(intent, 'transitionAnnotation', input)) throw new Error('准备的原请求不匹配确认；未派发。');
    await dispatch(selection, intent);
  }
  async function decide(resolution: 'verified' | 'reopened'): Promise<void> {
    const selection = capture();
    const original = response;
    if (!original) throw new Error('缺少已校验的原回复/append receipt；请明确选择原回复计划，验收当前不可用。');
    validateResponse(original, selection);
    if (await pendingForSelection(selection)) return;
    const annotation = await current(selection);
    const context = value(await call(session.client.readAnnotationContext(basis(annotation), { signal: abort.signal })));
    if (!valid(selection)) return;
    const summary = await api.window.showInputBox({ title: resolution === 'verified' ? '人工验收说明' : '人工重开说明', prompt: '说明将与原回复可读引用一起固定到原请求。', ignoreFocusOut: true });
    if (summary === undefined || !valid(selection)) return;
    const choices = context.evidenceSlots.flatMap(slot => slot.status === 'available' ? [{ label: slot.summary.evidenceId, description: `当前 v${annotation.version} 的证据`, id: slot.summary.evidenceId }] : []);
    const picked = choices.length ? await api.window.showQuickPick(choices, { title: '明确选择此人工决定引用的当前证据（可为空）', canPickMany: true, ignoreFocusOut: true }) : [];
    if (!picked || !valid(selection)) return;
    const input: VscodeWorkflowDecisionInput = { annotationId: annotation.annotationId, expectedVersion: annotation.version, outcome: resolution, summary, evidenceIds: picked.map(choice => choice.id), responseReference: original.reference };
    const preview = value(await call(port!.recordResolution.preview(input, { signal: abort.signal })));
    if (!valid(selection) || response !== original) return;
    validateDecision(preview, input, original, annotation);
    const text = `${originalText(original)}\n\n人工决定 ${resolution}\n确认说明 ${preview.summary}\n固定/当前比较 ${json(preview.comparison)}\n当前选择证据 ${json(preview.evidence.map(({ ref, status }) => ({ ref, status })))}\n\n${await history(selection, basis(annotation))}`;
    await show(selection, text);
    if (!await confirm(selection, annotation, text, resolution === 'verified' ? '确认人类验收' : '确认人类重开')) return;
    if (response !== original) return;
    const intent = value(await call(port!.recordResolution.prepare(input, { signal: abort.signal })));
    const expected = { annotationId: input.annotationId, expectedVersion: input.expectedVersion, outcome: input.outcome, summary: preview.summary, evidenceIds: input.evidenceIds };
    if (!validIntent(intent, 'recordResolution', expected)) throw new Error('准备的人工决定不匹配刚确认的说明/证据/版本；未派发。');
    await dispatch(selection, intent);
  }
  function validateDecision(preview: VscodeWorkflowDecisionPreview, input: VscodeWorkflowDecisionInput, original: VscodeWorkflowResponseSelection, annotation: Annotation): void {
    if (!same(preview.context.annotation, annotation) || !same(preview.input.response, original.response) || !same(preview.message, original.message) ||
      !same(preview.responseReceipt, original.responseReceipt) || preview.input.annotationId !== input.annotationId ||
      preview.input.expectedVersion !== input.expectedVersion || preview.input.outcome !== input.outcome || preview.input.summary !== input.summary ||
      !same(preview.input.evidenceIds, input.evidenceIds)) throw new Error('人工决定预览的原回复/版本/输入不符；未准备或派发。');
  }
  async function recover(): Promise<void> {
    const selection = capture();
    await pendingForSelection(selection);
    if (!valid(selection)) return;
    const candidates = [...pending.values()].filter(intent => same(intent.target, target) && intent.input.annotationId === selection.annotationId);
    if (!candidates.length) { await explain('此原目标/批注没有待查询工作流。原回复选择不是全局验收历史。'); return; }
    const picked = await api.window.showQuickPick(candidates.map(intent => ({ label: `${intent.operation} · ${intent.dispatch}`, description: intent.reference, detail: json(intent.input), intent })), { title: '只查询原工作流引用，不重发', ignoreFocusOut: true });
    if (!picked || !valid(selection)) return;
    const intent = picked.intent;
    const answer = await api.window.showWarningMessage(`原目标 ${json(intent.target)}\n原引用 ${intent.reference}\n${json(intent.input)}\n仅查询原 key/signature；缺 receipt 不证明未提交。`, { modal: true }, '只查询原结果');
    if (answer !== '只查询原结果' || !valid(selection)) return;
    const result = value(await call<QueryResult<VscodeActionOutcome<VscodeWorkflowOperation>>>(intent.operation === 'transitionAnnotation'
      ? port!.transitionAnnotation.recover(intent.reference, { signal: abort.signal })
      : port!.recordResolution.recover(intent.reference, { signal: abort.signal })));
    await outcome(selection, intent, result);
  }
  async function closeDocuments(): Promise<void> {
    const keys = new Set(documents.keys()); documents.clear();
    await closeTabs(keys);
  }
  async function closeTabs(keys: ReadonlySet<string>): Promise<void> {
    const tabs = api.window.tabGroups.all.flatMap(group => group.tabs).filter(tab => tab.input instanceof api.TabInputText && keys.has(tab.input.uri.toString()));
    if (tabs.length) await api.window.tabGroups.close(tabs, true);
  }
  async function clearSelection(): Promise<void> { ++generation; abort.abort(); abort = new AbortController(); response = undefined; await closeDocuments(); }
  async function close(): Promise<void> {
    if (closePromise) return closePromise;
    closed = true; ++generation; abort.abort(); response = undefined;
    registrations.forEach(registration => registration.dispose()); changed.dispose();
    session.invalidated.removeEventListener('abort', invalidate);
    closePromise = Promise.allSettled([...calls]).then(closeDocuments);
    return closePromise;
  }
  function invalidate(): void { void close(); }
  function command(name: string, run: () => Promise<void>): void {
    registrations.push(api.commands.registerCommand(name, async () => {
      if (busy || !active()) return;
      busy = true; const originalGeneration = generation;
      try { await run(); }
      catch (error) {
        if (active() && generation === originalGeneration) {
          const text = `人工工作流不可用：${error instanceof Error ? error.message : String(error)}`;
          const basis = selected();
          if (basis) await show({ generation, annotationId: basis.annotationId, epoch: binding.epoch }, `${text}\n${response ? originalText(response) : '没有可用于新决定的已校验原回复。'}\n待查询原引用 ${[...pending.keys()].join(', ') || '无'}`);
          if (active() && generation === originalGeneration) await api.window.showErrorMessage(text);
        }
      }
      finally { busy = false; }
    }));
  }
  registrations.push(api.workspace.registerTextDocumentContentProvider(scheme, { onDidChange: changed.event, provideTextDocumentContent: uri => documents.get(uri.toString()) ?? '此原工作流视图已释放。' }));
  registrations.push(api.window.tabGroups.onDidChangeTabs(event => { if (event.closed.some(tab => tab.input instanceof api.TabInputText && documents.has(tab.input.uri.toString()))) void clearSelection(); }));
  session.invalidated.addEventListener('abort', invalidate, { once: true });
  command(VSCODE_WORKFLOW_COMMANDS.selectResponse, selectResponse);
  command(VSCODE_WORKFLOW_COMMANDS.process, processAnnotation);
  command(VSCODE_WORKFLOW_COMMANDS.verify, () => decide('verified'));
  command(VSCODE_WORKFLOW_COMMANDS.reopen, () => decide('reopened'));
  command(VSCODE_WORKFLOW_COMMANDS.recover, recover);
  return { clearSelection, close };
}
