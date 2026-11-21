/** @aiPurpose Own native source selection, read-only original documents and finite reader lifetimes. */
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {lstat} from 'node:fs/promises';
import type {ReviewApi, ReviewContext} from '../../file-feedback/experience/contracts.js';
import type {ProductPlanHistory} from '@dancingai/feedback/intent-history';
import {readProductActions, type ProductRecoveryEntry} from './product.js';
import {readQueue, queueText} from './queue.js';
import type {VscodeCaptureHistory, VscodeHistoryRecord} from '@icomment/sources/vscode/history-reading';
import {ReceiptSession} from './receipt-session.js';
import {detectReviewRuntimes, inspectReviewRuntime} from '../../file-feedback/settings/runtime.js';
import {legacyRecoveryCommands, recoveryHelp} from './destinations.js';

type Selection = {directory: string; entries: ProductRecoveryEntry[]};
const print = (value: unknown) => JSON.stringify(value, null, 2);

/** @aiPurpose Register quiet explicit recovery independently of the old desktop policy. @aiUsage No directory read on activation; close revokes admission, drains accepted reads and removes owned read-only tabs. */
export function activateEditorRecovery(api: ReviewApi, context: ReviewContext, options: {runtimeExecutable(): string | Promise<string>}) {
  let queue: VscodeCaptureHistory | undefined, selectedQueue: VscodeHistoryRecord | undefined;
  const receipts = new ReceiptSession();
  const scheme = `icomment-recovery-${randomUUID()}`, documents = new Map<string, string>(), active = new Set<Promise<unknown>>();
  let generation = 0, stopped = false, serial = 0, selection: Selection | undefined, selected: ProductPlanHistory | undefined;
  const disposables = [api.workspace.registerTextDocumentContentProvider(scheme, {provideTextDocumentContent: uri => documents.get(uri.toString()) ?? '原工作读取已关闭。'})];
  const register = (id: string, action: () => Promise<unknown>) => disposables.push(api.commands.registerCommand(id, () => {
    if (stopped) return;
    const work = action().catch(error => {if (!stopped) void api.window.showErrorMessage(`原工作读取未完成：${error instanceof Error ? error.message : String(error)}`);});
    return work;
  }));
  function reading<T>(work: Promise<T>): Promise<T> {
    active.add(work); void work.then(() => active.delete(work), () => active.delete(work)); return work;
  }
  async function show(name: string, text: string, expected = generation) {
    if (stopped || expected !== generation) return;
    // A session keeps a finite number of historical views; closing it revokes all of them.
    if (documents.size >= 64) throw new Error('已达到 64 份原文视图上限。请关闭原工作读取后重新选择。');
    const uri = api.Uri.from({scheme, path: `/${++serial}/${name}.txt`}); documents.set(uri.toString(), text);
    await api.window.showTextDocument(uri, {preview: false});
  }
  async function directory(title: string) {
    const value = await api.window.showOpenDialog({title, canSelectFiles: false, canSelectFolders: true, canSelectMany: false});
    if (stopped || !value?.[0] || value[0].scheme !== 'file') return;
    return value[0].fsPath;
  }
  async function open(): Promise<void> {
    const expected = ++generation; selected = undefined; selectedQueue = undefined; selection = undefined; await queue?.close(); queue = undefined;
    const own = join(context.globalStorageUri.fsPath, 'product-actions', 'v1'), ownQueue = join(context.globalStorageUri.fsPath, 'capture-queue', 'v1');
    const exists = await lstat(own).then(info => info.isDirectory() && !info.isSymbolicLink(), () => false);
    const queueExists = await lstat(ownQueue).then(info => info.isDirectory() && !info.isSymbolicLink(), () => false);
    const picked = await api.window.showQuickPick([
      ...(exists ? [{label: '读取本扩展原操作目录', path: own, sourceKind: 'product' as const}] : []),
      ...(queueExists ? [{label: '读取本扩展原捕获队列', path: ownQueue, sourceKind: 'queue' as const}] : []),
      {label: '选择原操作目录或关闭副本', path: '', sourceKind: 'product' as const},
      {label: '选择原捕获队列或关闭副本', path: '', sourceKind: 'queue' as const},
      {label: '新工作与历史去向', path: undefined, sourceKind: 'help' as const},
    ], {title: '原工作只读恢复 · 不重试、不改写'});
    if (!picked || stopped || expected !== generation) return;
    if (picked.path === undefined) return show('新工作与历史去向', recoveryHelp, expected);
    const root = picked.path || await directory(picked.sourceKind === 'queue' ? '选择原 capture-queue/v1（完整根目录）' : '选择原 product-actions/v1（完整根目录）');
    if (!root || stopped || expected !== generation) return;
    if (picked.sourceKind === 'queue') {
      const result = await reading(readQueue(root));
      if (result.status !== 'available') return show('原队列不可读', `来源：${root}\n\n${result.reason}：${result.message}\n原资料保持不变。`, expected);
      if (stopped || expected !== generation) {await result.value.close(); return;}
      queue = result.value; return listQueue();
    }
    const result = await reading(readProductActions(root));
    if (stopped || expected !== generation) return;
    selection = result; return list();
  }
  async function list(): Promise<void> {
    if (queue) return listQueue();
    if (!selection) return open();
    const expected = generation, value = selection;
    if (!value.entries.length) return show('原操作目录', `来源：${value.directory}\n\n没有发现原操作；这不证明没有执行。`, expected);
    const picked = await api.window.showQuickPick(value.entries.map(entry => ({label: entry.label,
      description: entry.problem ?? (entry.record?.inspection.outcome?.status ?? (entry.record?.inspection.dispatch === 'dispatched' ? '已派发 · 结果未知' : '已准备 · 未确认执行')),
      detail: entry.id, entry})), {title: `原操作 · ${value.directory}`, matchOnDescription: true, matchOnDetail: true});
    if (!picked || stopped || expected !== generation) return;
    selected = picked.entry.record;
    return show('原操作', picked.entry.problem ? `来源：${value.directory}\n条目：${picked.entry.id}\n\n不可读：${picked.entry.problem}\n\n原执行结果仍未知。` : productText(selected!), expected);
  }
  async function listQueue(): Promise<void> {
    const reader = queue, expected = generation;
    if (!reader) return;
    const result = reader.list(); if (result.status !== 'available') throw new Error(result.message);
    if (!result.value.length) return show('原捕获队列', `没有保留的捕获意图；不代表没有执行。\n\n原关联与登记：\n${print(reader.associations())}`, expected);
    const records = result.value.map(ref => reader.inspect(ref));
    const chosen = await api.window.showQuickPick(records.map(item => item.status === 'available' ? {label: item.value.value.intent.body || item.value.reference, description: item.value.delivery?.phase ?? '本机草稿 · 未核验关联', detail: item.value.reference, item} : {label: item.message, item}), {title: '原捕获队列 · 只读原文与材料'});
    if (!chosen || stopped || expected !== generation) return;
    if (chosen.item.status !== 'available') throw new Error(chosen.item.message);
    selectedQueue = chosen.item.value; selected = undefined;
    return show('原捕获', queueText(selectedQueue, reader.source), expected);
  }
  register('icomment.recovery.associations', async () => {
    if (!queue) throw new Error('请先选择原捕获队列。');
    const result = queue.associations();
    if (result.status !== 'available') throw new Error(result.message);
    return show('原关联与登记', `来源：${queue.source.directory}\n\n原关联、连接与未决登记（不授予当前权限）\n${print(result.value)}`);
  });
  register('icomment.recovery.material', async () => {
    const record = selectedQueue, expected = generation;
    if (!record) throw new Error('请先从原捕获队列选择一条原意图。');
    if (!record.value.intent.attachments.length) return show('原材料', '此原意图没有独立附件；inline-text/structured 原材料见“原捕获”内的完整 facts。', expected);
    const item = await api.window.showQuickPick(record.value.intent.attachments.map((attachment,index) => ({label: attachment.evidenceKey, description: `${attachment.manifest.mediaType} · ${attachment.manifest.byteLength} bytes`, index})), {title: '读取已校验原 bytes'});
    if (!item || stopped || expected !== generation) return;
    const bytes = record.value.bytes[item.index]!, attachment = record.value.intent.attachments[item.index]!;
    let text: string;
    try {text = new TextDecoder('utf-8',{fatal:true}).decode(bytes);} catch {text = `非 UTF-8 原 bytes（base64）：\n${Buffer.from(bytes).toString('base64')}`;}
    return show('原材料', `${JSON.stringify(attachment,null,2)}\n\n原 bytes：\n${text}`, expected);
  });
  register('icomment.recovery.receipt', async () => {
    const original = selected, capture = selectedQueue, captureSource = queue?.source, expected = generation;
    const target = original?.target ?? capture?.delivery?.ready.connection.target;
    if (!target) throw new Error('请先从原操作列表打开一项完整计划。');
    const copy = await directory('选择该原 provider 的关闭、checkpointed 完整副本');
    if (!copy || stopped || expected !== generation) return;
    const confirm = await api.window.showWarningMessage(`确认所选副本来自以下原目标？\n${print(target)}\n\n读取副本：${copy}\n只核对原回执，不写入或重试。`, {modal: true}, '核对原回执');
    if (confirm !== '核对原回执' || stopped || expected !== generation) return;
    const roots = (api.workspace.workspaceFolders ?? []).filter(f => f.uri.scheme === 'file').map(f => f.uri.fsPath);
    const configured = await options.runtimeExecutable();
    const runtime = configured ? await inspectReviewRuntime(configured, roots) : (await detectReviewRuntimes(roots))[0];
    if (!runtime) throw new Error('请在 User 设置选择独立 Node ≥24.21.0 <25。');
    if (stopped || expected !== generation) return;
    const result = await receipts.read(runtime.path, original ? {plan: original.source.path, digest: original.source.digest, copy} : {queue: captureSource!.directory, reference: capture!.reference, digest: capture!.digest, copy});
    if (stopped || expected !== generation) return;
    return show('原回执观察', `原回执观察 · 只读\n\n所选 provider 副本：${copy}\n${print(result)}\n\n—— 原本地记录（provider观察见上方）——\n\n` + (original ? productText(original, true) : queueText(capture!, captureSource!)), expected);
  });
  register('icomment.recovery.open', open);
  register('icomment.recovery.list', list);
  register('icomment.recovery.help', () => show('新工作与历史去向', recoveryHelp));
  for (const id of legacyRecoveryCommands) register(id, () => show('旧入口与原工作', recoveryHelp));
  let closing: Promise<void> | undefined;
  const close = () => closing ??= (async () => {
    stopped = true; ++generation; selection = undefined; selected = undefined;
    for (const item of disposables) item.dispose();
    // Native pickers are not owned work to drain; pending callbacks are fenced by stopped/generation.
    const tabs = api.window.tabGroups.all.flatMap(group => group.tabs).filter(tab => tab.input instanceof api.TabInputText && tab.input.uri.scheme === scheme);
    if (tabs.length) await api.window.tabGroups.close(tabs, true);
    await receipts.close();
    await queue?.close(); queue = undefined; selectedQueue = undefined;
    await Promise.allSettled([...active]);
    documents.clear();
  })();
  context.subscriptions.push({dispose: () => {void close();}});
  return {close};
}

function productText(record: ProductPlanHistory, observed = false): string {
  return `原操作 · 只读\n\n来源：${record.source.path}\n摘要：${record.source.digest}\n\n本地派发：${record.inspection.dispatch}\n本地结果：${record.inspection.outcome?.status ?? '未确认'}\n原 provider：${observed ? '所选关闭副本的独立观察见上方。' : '尚未选择关闭副本；执行结果未知。'}\n\n完整原目标\n${print(record.target)}\n\n原 key\n${print(record.key)}\n\n原请求（含正文、版本与原固定依据）\n${print(record.inspection.plan.request)}\n\n原 requestSignature\n${record.inspection.plan.requestSignature}\n\n原本地结果\n${print(record.inspection.outcome ?? null)}\n\n原材料与 Review/Packet 引用是历史身份；本视图不会把它们改投当前文件。\n使用“核对原回执”显式选择原 provider 的关闭副本。没有回执不表示没有执行。`;
}
