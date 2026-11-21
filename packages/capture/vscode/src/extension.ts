/** @aiPurpose Owns native temporary preview and trusted local intent UI while preserving restricted selected-only acquisition. */
import type * as Vscode from 'vscode';
import type { CaptureFacts, CapturePolicy, SourceResult } from '@icomment/sources';
import { checkOriginalSelection, createVscodeSource, readEditorSelection } from './index.js';
import type { VscodeSelection, VscodeSource } from './index.js';

import { activateLocalCapture, activateProjectCapture } from './project-session.js';
import type { LocalCaptureSession, ProjectCaptureSession } from './project-session.js';
import { createVscodeNavigation } from './navigation.js';
import type { VscodeNavigation, VscodeNavigationBinding } from './navigation.js';
import type { FrozenAnnotation, Target, Revision } from '@dancingai/feedback/history-model';
import type { QueryResult } from '@dancingai/feedback/clients';
import type { VscodeHostController, VscodeHostDependencies } from './host-contract.js';
import { createVscodeNativeReview } from './native-review.js';
import type { VscodeNativeReviewController } from './native-review.js';
import { activateGitCapture } from './git-capture.js';

const POLICY: CapturePolicy = { context: 'full', maxInlineBytes: 64 * 1024, maxCaptureBytes: 1024 * 1024 };
const PREVIEW_SCHEME = 'icomment-preview';

/** @aiPurpose Exposes the active preview adapter and local cleanup. @aiUsage Public adapter calls return temporary facts only; dispose unregisters the native commands/provider and cancels pending work. */
export type PreviewSession = { readonly source: VscodeSource; readonly local: LocalCaptureSession; bindNavigation(binding: VscodeNavigationBinding): Promise<VscodeNavigation>; closeNavigation(): Promise<void>; closeGit(): Promise<void>; dispose(): void };

function previewText(facts: CaptureFacts): string {
  const lines = [
    'iComment 临时预览 — 未执行文件保存或项目写入',
    '此预览仅存在于当前会话；重载或退出宿主后没有耐久恢复副本。',
    `资源提示：${facts.resourceHint.label}`, `捕获时间：${facts.capturedAt}`,
  ];
  for (const revision of facts.revisionFacts) lines.push(`历史表示：${revision.availability === 'available' ? '完整' : '部分 / 缺失完整版本'} (${revision.availability})`);
  for (const gap of facts.gaps) lines.push(`缺口：${gap.description}`);
  for (const evidence of facts.evidenceFacts) {
    lines.push('', `证据 ${evidence.evidenceKey} · ${evidence.role} · ${evidence.state === 'missing' ? 'missing' : evidence.completeness}`);
    if (evidence.state === 'missing') lines.push(`缺失：${evidence.gap.description}`);
    else if (evidence.state === 'inline') lines.push(evidence.content.kind === 'inline-text' ? evidence.content.text : JSON.stringify(evidence.content, null, 2));
    else {
      const attachment = facts.attachments.find(value => value.evidenceKey === evidence.evidenceKey);
      lines.push(attachment ? new TextDecoder('utf-8', { fatal: true }).decode(attachment.bytes) : '当前会话无法读取这份证据。');
    }
  }
  return lines.join('\n');
}

/** @aiPurpose Registers the native temporary-preview flow with the real VSCode host. @aiUsage Called by the CJS extension loader; source document/range/version are captured before the progress UI awaits. */
export function activatePreview(api: typeof Vscode, context: Vscode.ExtensionContext): PreviewSession {
  const version: unknown = context.extension.packageJSON.version;
  if (typeof version !== 'string') throw new Error('The extension manifest must provide its runtime version.');
  let navigation: VscodeNavigation | undefined;
  let navigationEpoch = 0;
  const source = createVscodeSource(api, { sourceVersion: version, navigation: {
    get available() { return navigation?.available ?? false; },
    resolve: request => navigation ? navigation.resolve(request) : Promise.resolve({ ok: false, error: { code: 'unavailable', message: '尚未绑定导航。' } }),
    open: request => navigation ? navigation.open(request) : Promise.resolve({ ok: true, value: { status: 'unavailable', description: '尚未绑定导航。' } }),
  } });
  const local = activateLocalCapture(api, source, context);
  const updates = new api.EventEmitter<Vscode.Uri>();
  const previewUri = api.Uri.from({ scheme: PREVIEW_SCHEME, path: '/temporary-capture.txt' });
  const pending = new Set<AbortController>();
  let content = '尚无临时捕获。';
  let disposed = false;
  const git = activateGitCapture(api, version, local);
  const registrations: Vscode.Disposable[] = [git];

  function failed(result: SourceResult<unknown>) {
    if (!result.ok) void api.window.showWarningMessage(result.error.message);
    return result;
  }

  async function preview(original: VscodeSelection): Promise<SourceResult<CaptureFacts>> {
    for (const previous of pending) previous.abort();
    const abort = new AbortController();
    pending.add(abort);
    try {
      return await api.window.withProgress({ location: api.ProgressLocation.Notification, title: 'iComment：正在生成临时预览', cancellable: true }, async (_progress, token) => {
        const cancellation = token.onCancellationRequested(() => abort.abort());
        if (token.isCancellationRequested) abort.abort();
        try {
          const captured = await source.capture({ selection: original, policy: POLICY, signal: abort.signal });
          if (!captured.ok) { failed(captured); return captured; }
          if (disposed || abort.signal.aborted) return { ok: false, error: { code: 'cancelled', message: '临时预览已取消。' } };
          const validity = checkOriginalSelection(original);
          if (!validity.ok) { failed(validity); return validity; }
          content = previewText(captured.value);
          updates.fire(previewUri);
          const document = await api.workspace.openTextDocument(previewUri);
          if (!disposed && !abort.signal.aborted) await api.window.showTextDocument(document, { preview: true, preserveFocus: true, viewColumn: api.ViewColumn.Beside });
          return captured;
        } finally {
          cancellation.dispose();
        }
      });
    } finally {
      pending.delete(abort);
    }
  }

  registrations.push(api.workspace.registerTextDocumentContentProvider(PREVIEW_SCHEME, {
    onDidChange: updates.event,
    provideTextDocumentContent: () => content,
  }));
  for (const [command, mode] of [['icomment.previewSelection', 'selection'], ['icomment.previewWholeDocument', 'whole']] as const) {
    registrations.push(api.commands.registerCommand(command, () => {
      const original = readEditorSelection(api, mode);
      return original.ok ? preview(original.value) : failed(original);
    }));
  }
  async function navigationCommand(run: (value: VscodeNavigation) => Promise<SourceResult<unknown> | QueryResult<unknown>>) {
    if (!navigation?.available) return failed({ ok: false, error: { code: 'unavailable', message: '需要 Product/C04 明确绑定已有项目的历史读取；本机待确认意图不是已保存历史。' } });
    const result = await run(navigation);
    if (!result.ok) {
      const error = result.error;
      void api.window.showWarningMessage('kind' in error && error.kind === 'domain' ? error.error.message : error.message);
    }
    return result;
  }
  registrations.push(
    api.commands.registerCommand('icomment.associateCurrentAnnotationResource', (basis?: FrozenAnnotation) => navigationCommand(value => value.associateCurrentResource(basis))),
    api.commands.registerCommand('icomment.openAnnotationHistory', (basis: FrozenAnnotation) => navigationCommand(value => value.openHistory(basis))),
    api.commands.registerCommand('icomment.openCurrentAnnotationResource', (input: { target: Target; revision: Revision }) => navigationCommand(value => value.open({ ...input, intent: 'current-resource' }))),
    api.commands.registerCommand('icomment.chooseCurrentAnnotationCandidate', (basis: FrozenAnnotation) => navigationCommand(value => value.chooseCandidate(basis))),
  );
  const session: PreviewSession = {
    source, local, closeGit: () => git.close(),
    async bindNavigation(binding) {
      const epoch = ++navigationEpoch;
      const previous = navigation;
      navigation = undefined;
      await previous?.close();
      if (disposed || epoch !== navigationEpoch) throw new Error('Navigation binding was superseded or disposed.');
      navigation = createVscodeNavigation(api, binding);
      return navigation;
    },
    async closeNavigation() {
      ++navigationEpoch;
      const previous = navigation;
      navigation = undefined;
      await previous?.close();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      void session.closeNavigation();
      for (const abort of pending) abort.abort();
      pending.clear();
      local.dispose();
      source.dispose();
      for (const registration of registrations) registration.dispose();
      updates.dispose();
      content = '';
      const ownedTabs = api.window.tabGroups.all.flatMap(group => group.tabs).filter(tab => tab.input instanceof api.TabInputText && tab.input.uri.toString() === previewUri.toString());
      if (ownedTabs.length) void api.window.tabGroups.close(ownedTabs, true);
    },
  };
  context.subscriptions.push(session);
  return session;
}

/** @aiPurpose Activates the real native capture/association/delivery host with Product-injected capabilities. @aiUsage Product owns construction and packaging; activation registers UI only, and close preserves durable intent while awaiting original session cleanup. */
export function activateVscodeHost(api: typeof Vscode, context: Vscode.ExtensionContext, dependencies: VscodeHostDependencies): VscodeHostController & { readonly preview: PreviewSession; readonly project: ProjectCaptureSession } {
  const preview = activatePreview(api, context);
  let review: VscodeNativeReviewController | undefined, viewEpoch = 0;
  async function closeViews(): Promise<number> {
    const generation = ++viewEpoch, previous = review; review = undefined;
    const results = await Promise.allSettled([previous?.close(), preview.closeNavigation(), api.commands.executeCommand('setContext', 'icomment.projectBound', false)]);
    const failure = results.find(result => result.status === 'rejected');
    if (failure?.status === 'rejected') throw failure.reason;
    return generation;
  }
  const project = activateProjectCapture(api, preview.local, dependencies, {
    async bind(binding) {
      const generation = await closeViews();
      if (generation !== viewEpoch || binding.session.invalidated.aborted) throw new Error('Project view binding was superseded.');
      await preview.bindNavigation({ history: binding.session.client, annotations: binding.session.client, sourceId: binding.connection.source.sourceId, invalidated: binding.session.invalidated });
      if (generation !== viewEpoch || binding.session.invalidated.aborted) throw new Error('Project view binding was superseded.');
      review = createVscodeNativeReview(api, binding);
      await api.commands.executeCommand('setContext', 'icomment.projectBound', true);
    },
    async close() { await closeViews(); },
  });
  let closing: Promise<QueryResult<void>> | undefined;
  const host = { preview, project, close() { if (!closing) { const pending = project.close(); preview.dispose(); closing = Promise.all([pending, preview.closeGit()]).then(([result]) => result); } return closing; } };
  context.subscriptions.push({ dispose: () => { void host.close(); } });
  return host;
}
