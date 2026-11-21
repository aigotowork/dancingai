/** @aiPurpose Coordinates one selected Review scope, current reads and ordinary writes shared by every native view. */
import {bufferMaterial, type OriginalMaterial} from './original-materials.js';
import type {CurrentResourceImportResult} from '@dancingai/feedback/node';
import {currentRecordLocation} from '@dancingai/feedback/model';
import {reviewIdentity} from '../settings/identity.js';
import {reviewEditorColumn} from './editor-column.js';
import { dirname, isAbsolute, join, posix, relative, resolve } from 'node:path';
import {stat} from 'node:fs/promises';
import { readEditorSelection, readEditorTextQuote } from '@icomment/sources/vscode/current';
import type { CurrentDraft, CurrentTextQuote, FeedbackStatus } from '@dancingai/feedback/model';
import type {DisplayQuery, DisplayTarget} from '../reading-presentation.js';
import type { FileFeedbackConfigurationChange, FileFeedbackAddressInput } from '@dancingai/feedback/storage/files';
import { InlineDocuments, type InlineTextDocument } from '../inline/documents.js';
import type { InlinePlan } from '@dancingai/feedback/inline';
import type {EvidenceReference} from '@dancingai/feedback/service';
import {LocalReviewProvider} from '../local-provider.js';
import {HttpReviewProvider} from '../http-provider.js';
import type {ReviewProvider} from '../review-provider.js';
import {reviewProviderSettings, reviewCredentialKey} from '../settings/provider.js';
import type { FileFeedbackHostOptions } from '../activation.js';
import {detectReviewRuntimes} from '../settings/runtime.js';
import {reviewPreferences} from '../settings/preferences.js';
import type { ReviewApi, ReviewContext, ReviewCommentKind, ReviewReadState, ReviewSessionAccess, ReviewSnapshot, ReviewSource } from './contracts.js';

type Document = NonNullable<ReviewApi['window']['activeTextEditor']>['document'];
/** @aiPurpose Retains one original intent and editable body independently of its native input. @aiUsage Local keys are UI identities; the provider allocates the saved address during one create, and unknown outcomes never authorize replay. */
export type ReviewDraft = { key: string; generation: number; root?: string; metadata: CurrentDraft['metadata']; source?: Document; start?: number; end?: number; directory: string; replyTo?: string; body: string; state: 'editing' | 'saving' | 'saved' | 'unknown' | 'partial'; materials?: OriginalMaterial[]; materialResults?: CurrentResourceImportResult[]; resourceTarget?: boolean; address?: string; error?: string };
/** @aiPurpose Supplies native rendering effects while the ReviewSession keeps authoritative data. @aiUsage Renderers never open a provider or decide the current root. */
export type ReviewDiscussionUi = { draft(value: ReviewDraft): Promise<void>; discussion(snapshot: ReviewSnapshot, focus: boolean): Promise<void>; changed(): void };

/** @aiPurpose Owns the single stateful review application object for a window. @aiUsage Construct without effects, attach native views, and start only on explicit user action; close drains actual child work. */
export class ReviewSession implements ReviewSessionAccess {
  readonly inlineDocuments: InlineDocuments;
  private inlineActive = false;
  private inlineTimer: ReturnType<typeof setTimeout> | undefined;
  private state: ReviewSnapshot = { generation: 0, readiness: 'idle', current: empty(), all: empty() };
  private readonly changed;
  private readonly disposables: { dispose(): unknown }[] = [];
  private readonly cancelled;
  private child: ReviewProvider | undefined;
  private opening: Promise<ReviewProvider> | undefined;
  private retiring: Promise<void> = Promise.resolve();
  private selectedScope: string | undefined;
  private readonly runtimeAbort = new AbortController();
  private closing: Promise<void> | undefined;
  private lane: Promise<unknown> = Promise.resolve();
  private active = false;
  private stopped = false;
  private ui: ReviewDiscussionUi | undefined;
  private fileComposer: ((document: Document, range?: {start: number; end: number}) => Promise<void>) | undefined;
  private readonly drafts = new Map<string, ReviewDraft>();
  private serial = 0;
  private discussionRevision = 0;
  private refreshTimer: ReturnType<typeof setTimeout> | undefined;
  private automaticRefresh: Promise<void> | undefined;
  private refreshAgain = false;
  private dataRevision = 0;
  private reconcileNearby = false;
  private readonly reads = new Map<string, Promise<unknown>>();
  private sourceFocused = true;
  private readonly nonSourcePaths = new Set<string>();
  constructor(private readonly api: ReviewApi, private readonly context: ReviewContext, private readonly options: FileFeedbackHostOptions) {
    this.inlineDocuments = new InlineDocuments(api);
    this.changed = new api.EventEmitter<ReviewSnapshot>(); this.cancelled = new api.CancellationTokenSource();
    this.captureSource();
    this.disposables.push(api.window.onDidChangeActiveTextEditor(editor => {
      if (!editor || editor.document.uri.scheme !== 'file' || this.isRecordPath(editor.document.uri.fsPath)) { this.sourceFocused = false; return; }
      const returned = !this.sourceFocused; this.sourceFocused = true;
      const changed = this.captureSource(editor.document);
      if (this.active && (changed || returned)) this.scheduleRefresh();
      if (this.inlineActive) this.scheduleInline();
    }), api.window.onDidChangeWindowState(window => { if (window.focused && this.active) {this.invalidateReads({}); this.scheduleRefresh();} if (window.focused && this.inlineActive) this.scheduleInline(); }), api.workspace.onDidSaveTextDocument(document => {
      if (this.inlineActive) this.scheduleInline();
      if (this.active && document.uri.scheme === 'file' && this.state.root && this.inScope(document.uri.fsPath)) {this.invalidateReads({paths: [document.uri.fsPath]}); this.scheduleRefresh();}
    }), api.workspace.onDidChangeTextDocument(event => {
      if (event.document.uri.toString() === this.state.source?.uri) { this.ui?.changed(); if (this.inlineActive) this.scheduleInline(); }
    }), api.workspace.onDidChangeConfiguration(event => {
      const scopeChanged = event.affectsConfiguration('icomment.files.reviewRoot') || event.affectsConfiguration('icomment.feedback');
      if (!scopeChanged && !event.affectsConfiguration('icomment.files.runtimeExecutable')) {
        if (event.affectsConfiguration('icomment.files')) {this.invalidateReads({policyChanged: true}); if (this.active) this.scheduleRefresh();}
        return;
      }
      if (scopeChanged) this.selectedScope = undefined;
      this.invalidateScope(this.selectedScope ?? this.defaultScope());
    }));
    if (context.secrets?.onDidChange) this.disposables.push(context.secrets.onDidChange(event => {
      if (event.key.startsWith('icomment.feedback.http:')) void this.invalidateScope(this.selectedScope ?? this.defaultScope());
    }));
    context.subscriptions.push(...this.disposables);
  }
  snapshot(): ReviewSnapshot { return this.state; }
  onDidChange(listener: (snapshot: ReviewSnapshot) => unknown): { dispose(): unknown } { return this.changed.event(listener); }
  attach(ui: ReviewDiscussionUi): void { this.ui = ui; }
  attachFileComposer(compose: NonNullable<ReviewSession['fileComposer']>): void { this.fileComposer = compose; }
  async beginInline(resource?: string): Promise<InlineTextDocument> {
    if (this.stopped) throw new Error('评审会话已关闭。');
    const path = resource ? this.path(resource) : this.state.source?.absolutePath;
    const document = path ? await this.api.workspace.openTextDocument(this.api.Uri.file(path)) : this.document();
    if (!document) throw new Error('请先打开一个 Markdown 文件。');
    this.inlineDocuments.admit(document); this.inlineActive = true; this.captureSource(document);
    this.update({inline: this.inlineDocuments.read(document)}); return document;
  }
  refreshInline(): void {
    const document = this.document();
    if (!this.inlineActive || this.stopped) return;
    if (!document || document.isClosed || !this.inlineDocuments.supported(document) || !this.api.workspace.isTrusted) { this.update({inline: undefined}); return; }
    this.update({inline: this.inlineDocuments.read(document)});
  }
  async applyInline(document: InlineTextDocument, version: number, plan: InlinePlan, generation: number): Promise<void> {
    await this.inlineDocuments.apply(document, version, plan, () => this.current(generation));
    if (this.current(generation)) { this.captureSource(document); this.refreshInline(); }
  }
  private scheduleInline(): void {
    if (this.inlineTimer) clearTimeout(this.inlineTimer);
    this.inlineTimer = setTimeout(() => { this.inlineTimer = undefined; if (!this.stopped) this.refreshInline(); }, 120);
  }
  async begin(resource?: string): Promise<void> {
    if (resource) this.setSourcePath(resource);
    await this.ensureReady(resource);
    await this.refresh(false);
  }
  async selectScope(resource?: string): Promise<void> {
    let selected = resource && this.path(resource);
    if (!selected) {
      const automatic = this.defaultScope();
      const choices = (this.api.workspace.workspaceFolders ?? []).filter(folder => folder.uri.scheme === 'file').map(folder => ({ label: folder.name, description: folder.uri.fsPath, path: folder.uri.fsPath }));
      if (automatic) choices.unshift({label: '当前路径（默认）', description: automatic, path: automatic});
      choices.push({ label: '选择本地目录…', description: '', path: '' });
      const choice = await this.api.window.showQuickPick(choices, { title: '评审范围' }, this.cancelled.token);
      if (!choice || this.stopped) return;
      selected = choice.path;
      if (!selected) {
        const chosen = await this.api.window.showOpenDialog({ canSelectFiles: true, canSelectFolders: true, canSelectMany: false, title: '选择评审目录或单个文件' });
        if (!chosen?.[0] || this.stopped) return;
        selected = chosen[0].fsPath;
      }
    }
    const path = (await stat(selected)).isDirectory() ? selected : dirname(selected);
    if (this.stopped) return;
    this.selectedScope = path;
    await this.invalidateScope(path);
  }
  async refresh(includeAll = true, recover = true): Promise<void> {
    if (this.inlineActive) this.refreshInline();
    if (!this.active || this.stopped) return;
    await this.ensureReady(this.state.source?.absolutePath, recover);
    const source = this.state.source, generation = this.state.generation;
    await this.shareRead(['refresh', source?.uri, this.state.selectedAddress, includeAll], async () => {
      if (!this.current(generation) || this.state.source?.uri !== source?.uri) return;
      if (!source || !this.inScope(source.absolutePath)) {this.update({current: empty(), message: '打开范围内的文件读取附近评论；“查看全部意见”按需读取整个范围。'}); return;}
      const revision = this.dataRevision;
      if (this.state.selectedAddress) void this.readDiscussion(this.state.selectedAddress, false, includeAll).catch(error => {
        if (this.current(generation)) this.options.log?.('read.discussionFailed', {error: message(error)});
      });
      this.update({ current: { ...this.state.current, state: 'loading', message: undefined } });
      try {
        const value = await this.run(() => this.requireChild().call('context', { file: source.absolutePath, refresh: includeAll,
          ...(!includeAll && this.reconcileNearby ? {changes: 'known' as const} : {}) }));
        if (!this.current(generation) || this.state.source?.uri !== source.uri) return;
        if (revision === this.dataRevision) this.reconcileNearby = false;
        this.update({ current: {...readState(value.result, this.state.current.limit), stale: revision !== this.dataRevision || queryStale(value.result)} });
      } catch (error) { if (this.current(generation) && this.state.source?.uri === source.uri) this.update({ current: { ...this.state.current, state: 'error', message: message(error) } }); }
    });
    if (this.current(generation) && includeAll && this.state.all.state !== 'idle') await this.loadAll(false, true);
  }
  async loadAll(more = false, refresh = false): Promise<void> {
    await this.ensureReady();
    if (!more && !refresh && ['available', 'partial'].includes(this.state.all.state)) return;
    // A double click while loading shares this page instead of increasing its limit twice.
    const generation = this.state.generation, revision = this.dataRevision;
    const limit = more && this.state.all.state !== 'loading' ? this.state.all.limit + 50 : this.state.all.limit;
    await this.shareRead(['all', limit, refresh], async () => {
      if (!this.current(generation)) return;
      this.update({ all: { ...this.state.all, state: 'loading', limit, message: undefined } });
      try {
        const result = await this.run(() => this.requireChild().call('all', { limit, refresh }));
        if (!this.current(generation)) return;
        const projected = 'error' in result ? result : { ...result, items: result.items.map(item => ({ ...item, targetLabel: item.target.label, ...(item.target.resolution === 'resolved' && item.target.kind === 'file' && item.target.address ? { sourcePath: this.sourcePath(item.target.address) } : {}) })) };
        this.update({ all: {...readState(projected, limit), stale: revision !== this.dataRevision || queryStale(result)} });
      } catch (error) { if (this.current(generation)) this.update({ all: { ...this.state.all, state: 'error', message: message(error) } }); }
    });
  }
  async showSources(references: readonly EvidenceReference[]): Promise<void> {
    const generation = this.state.generation, child = this.child;
    if (!this.current(generation) || !child?.available || this.state.readiness !== 'ready') throw new Error('原读取会话已结束，来源详情已不可用。请显式刷新意见后查看新结果。');
    const original = structuredClone(references);
    const selected = original.length === 1 ? original[0] : (await this.api.window.showQuickPick(original.map((reference, index) => ({
      label: `查询 ${index + 1} 的来源`, description: `观察代 ${JSON.stringify(reference.publication)}`, detail: '独立查询的输入来源，不表示逐条意见的对应关系', reference,
    })), {title: '选择原读取的查询依据'}, this.cancelled.token))?.reference;
    if (!selected) return;
    let cursor: string | undefined, shown = 0;
    while (this.current(generation) && this.child === child) {
      const page = await this.run(() => this.requireFiles().call('sourceInputs', {reference: selected, cursor}));
      if (!this.current(generation) || this.child !== child) return;
      if ('error' in page) {
        await this.api.window.showInformationMessage(`原读取的来源详情不可用（${page.error.code}）：${page.error.message}。请显式刷新意见后查看新结果。`);
        return;
      }
      const start = shown + 1; shown += page.inputs.length;
      const choices = page.inputs.map(input => ({label: input.resource.path, description: input.version.kind === 'content' ? input.version.source.fingerprint : '无完整文件指纹', detail: JSON.stringify({resource: input.resource, role: input.role, version: input.version, facts: input.facts}), next: false}));
      if (!page.done && page.next) choices.push({label: '下一页来源', description: `已显示 ${shown} / ${page.total}`, detail: '只读取同一观察的下一页；不刷新文件', next: true});
      if (!choices.length) choices.push({label: '此查询没有来源条目', description: '', detail: '空来源目录不表示空查询结果', next: false});
      const choice = await this.api.window.showQuickPick(choices, {title: `读取来源 · ${page.inputs.length ? `${start}–${shown}` : '0'} / ${page.total}`,
        placeHolder: `观察代 ${JSON.stringify(selected.publication)} 的查询输入；不代表文件当前状态`}, this.cancelled.token);
      if (!choice?.next) return;
      cursor = page.next;
    }
  }
  async addComment(kind: ReviewCommentKind, resource?: string): Promise<void> {
    // Retain actual selected buffer before any setup, scope selection or process acquisition.
    const editor = this.api.window.activeTextEditor;
    if (this.fileComposer && (kind === 'selection' || kind === 'file')) {
      const document = resource ? await this.api.workspace.openTextDocument(this.api.Uri.file(this.path(resource))) : editor?.document;
      if (document && this.inlineDocuments.supported(document)) {
        const selection = kind === 'selection' && editor?.document === document ? editor.selection : undefined;
        if (kind === 'selection' && (!selection || selection.isEmpty)) throw new Error('请先选择要评论的文字。');
        return this.fileComposer(document, selection ? {start: document.offsetAt(selection.start), end: document.offsetAt(selection.end)} : undefined);
      }
    }
    let quote: ReturnType<typeof readEditorTextQuote> | undefined, start: number | undefined, end: number | undefined;
    if (kind === 'selection') {
      const selection = readEditorSelection(this.api, 'selection', editor);
      if (!selection.ok) throw new Error(selection.error.message);
      quote = readEditorTextQuote(this.api, selection.value); if (!quote.ok) throw new Error(quote.error.message);
      [start, end] = [selection.value.document.offsetAt(selection.value.anchor), selection.value.document.offsetAt(selection.value.active)].sort((a, b) => a - b);
    }
    const original = resource && (kind === 'selection' || kind === 'file') && editor?.document.uri.fsPath !== this.path(resource) ? await this.api.workspace.openTextDocument(this.api.Uri.file(this.path(resource))) : editor?.document;
    const untitled = !!original?.isUntitled && (kind === 'selection' || kind === 'file');
    const material = original && (kind === 'selection' || kind === 'file') ? bufferMaterial(original) : undefined;
    const path = resource ? this.path(resource) : (kind === 'selection' || kind === 'file') ? original?.uri.scheme === 'file' ? original.uri.fsPath : untitled ? undefined : this.state.source?.absolutePath : undefined;
    if ((kind === 'selection' || kind === 'file') && !path && !untitled) throw new Error('先打开本机文件或未保存文档。');
    if (path && (kind === 'selection' || kind === 'file')) this.setSourcePath(path);
    await this.ensureReady(path);
    const generation = this.state.generation;
    let target = '.', directory = '.';
    if (path) { target = await this.run(() => this.requireChild().call('relative', { path })); directory = kind === 'directory' ? target : posix.dirname(target); }
    else if (kind === 'directory') {
      const picked = await this.api.window.showOpenDialog({ canSelectFiles: false, canSelectFolders: true, canSelectMany: false, defaultUri: this.api.Uri.file(this.state.root!), title: '评论适用目录' });
      if (!picked?.[0] || this.stopped) return;
      target = await this.run(() => this.requireChild().call('relative', { path: picked[0]!.fsPath })); directory = target;
    }
    if (!this.current(generation)) return;
    const metadata: CurrentDraft['metadata'] = { schema: 'feedback-annotation', status: 'open', target: kind === 'directory' || kind === 'project' ? { kind: 'directory', ref: target } : { kind: untitled ? 'resource' : 'file', ref: target, ...(quote?.ok ? { selectors: [quote.value.quote] } : {}) } };
    const source = path && (kind === 'selection' || kind === 'file')
      ? original?.uri.scheme === 'file' && original.uri.fsPath === path ? original : await this.api.workspace.openTextDocument(this.api.Uri.file(path))
      : untitled ? original : this.document();
    if (!this.current(generation)) return;
    const draft = this.makeDraft({ metadata, source, start, end, directory, materials: material ? [material] : undefined, resourceTarget: untitled });
    await this.ui?.draft(draft);
  }
  async prepareFileDraft(source: Document, body: string, quote?: CurrentTextQuote, range?: {start: number; end: number}, material = bufferMaterial(source)): Promise<ReviewDraft> {
    await this.ensureReady(source.uri.fsPath);
    const generation = this.state.generation;
    const target = await this.run(() => this.requireChild().call('relative', {path: source.uri.fsPath}));
    if (!this.current(generation)) throw new Error('评审范围已变化，正文仍保留。');
    return this.makeDraft({source, body, materials: [material], directory: posix.dirname(target), ...range,
      metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'file', ref: target, ...(quote ? {selectors: [quote]} : {})}}});
  }
  async prepareGitDraft(input: {path: string; source: Document; materials: OriginalMaterial[]; quote: CurrentTextQuote; start: number; end: number}): Promise<ReviewDraft> {
    this.setSourcePath(input.path);
    await this.ensureReady(input.path);
    const generation = this.state.generation;
    const target = await this.run(() => this.requireChild().call('relative', {path: input.path}));
    if (!this.current(generation)) throw new Error('原评审范围已变化。');
    const draft = this.makeDraft({...input, directory: posix.dirname(target), metadata: {schema: 'feedback-annotation', status: 'open',
      target: {kind: 'file', ref: target, selectors: [input.quote]}}});
    await this.ui?.draft(draft); return draft;
  }
  async originalResources(address = this.state.selectedAddress) {
    if (!address) throw new Error('请先打开一条已保存意见。');
    const generation = this.state.generation;
    const result = await this.run(() => this.requireChild().call('resources', {owner: address}));
    if (!this.current(generation)) throw new Error('原评审范围已变化。');
    if (!result.ok) throw new Error(result.error.message);
    return result.value;
  }
  async readOriginal(owner: string, address: string) {
    const generation = this.state.generation;
    const result = await this.run(() => this.requireChild().call('readMaterial', {owner, address}));
    if (!this.current(generation)) throw new Error('原评审范围已变化。');
    return result;
  }
  async openDiscussion(address: string): Promise<void> {
    await this.ensureReady();
    const all = this.state.all.result;
    const item = all && !('error' in all) ? all.items.find(item => item.address === address) : undefined;
    if (item?.sourcePath) this.setSourcePath(item.sourcePath);
    await this.readDiscussion(address, true);
  }
  async openRecord(address = this.state.selectedAddress): Promise<void> {
    if (!address) return;
    await this.ensureReady();
    if (!this.child?.files) {
      const read = await this.run(() => this.requireChild().call('read', {address}));
      if ('error' in read.record) throw new Error(read.record.error.message);
      const item = read.record.items[0];
      if (item?.state !== 'valid') throw new Error('原远程记录当前不可读取。');
      const document = await this.api.workspace.openTextDocument({language: 'markdown', content: `远程记录：${item.record.address}\n正文：${item.record.body.kind}\n\n${item.record.body.text}`});
      await this.api.window.showTextDocument(document, {preview: false}); return;
    }
    const document = await this.api.workspace.openTextDocument(this.api.Uri.file(this.recordCarrier(address)!.file));
    this.nonSourcePaths.add(document.uri.fsPath);
    await this.api.window.showTextDocument(document, { preview: false, viewColumn: reviewEditorColumn(this.api, document.uri) });
  }
  recordCarrier(address: string): {file: string; field: string[]} | undefined {
    if (this.state.provider?.kind === 'http' || !this.state.root) return undefined;
    const location = currentRecordLocation(address);
    return {file: join(this.state.root, location.file), field: location.field};
  }
  async copyReadingRecipe(address = this.state.selectedAddress): Promise<void> {
    if (!address) throw new Error('请先选择一条已保存的意见。');
    const generation = this.state.generation;
    await this.ensureReady();
    if (!this.current(generation)) throw new Error('评审范围已变化，请重新选择原意见。');
    const recipe = await this.run(() => this.requireChild().readingRecipe(address));
    if (!this.current(generation)) throw new Error('评审范围已变化，请重新选择原意见。');
    await this.api.env.clipboard.writeText(recipe);
  }
  async setStatus(address: string, status: FeedbackStatus): Promise<void> {
    await this.ensureReady();
    const generation = this.state.generation;
    const result = await this.run(async () => {
      try {return await this.requireChild().call('status', { address, status });}
      finally {if (this.current(generation)) this.invalidateReads();}
    }, true);
    if (!this.current(generation)) return;
    if (!result.ok) throw new Error(`${result.error.message}${result.effect === 'unknown' ? ' 状态写入未确认，请刷新原记录，不要重复提交。' : ''}`);
    await this.refresh(false);
  }
  async readConfiguration() {
    await this.ensureReady();
    const value = await this.run(() => this.requireFiles().call('configurationRead', undefined));
    this.nonSourcePaths.add(value.configFile); return value;
  }
  async previewConfiguration(change: FileFeedbackConfigurationChange, sample: FileFeedbackAddressInput) {
    const generation = this.state.generation;
    await this.ensureReady();
    if (!this.current(generation)) throw new Error('评审范围已变化，请重新预览配置。');
    return this.run(() => this.requireFiles().call('configurationPreview', { change, sample }));
  }
  async updateConfiguration(change: FileFeedbackConfigurationChange) {
    const generation = this.state.generation;
    await this.ensureReady();
    if (!this.current(generation)) throw new Error('评审范围已变化，请重新确认配置。');
    const value = await this.run(async () => {
      try {return await this.requireFiles().call('configurationUpdate', { change });}
      finally {if (this.current(generation)) this.invalidateReads();}
    }, true);
    if (!this.current(generation)) return value;
    if (value.state === 'valid') this.update({ workspace: value.workspace, message: undefined });
    else this.update({ message: value.diagnostic });
    return value;
  }
  async replyDraft(address: string, body = ''): Promise<ReviewDraft> {
    await this.ensureReady();
    return this.makeDraft({ metadata: { schema: 'feedback-response', reply_to: address }, directory: '.', replyTo: address, body, source: this.document() });
  }
  async saveDraft(draft: ReviewDraft, body: string): Promise<void> {
    if (draft.state !== 'editing') throw new Error(`此评论已保存或写入未确认；请读取 ${draft.address ?? '原文件'}，不会再次写入。`);
    draft.body = body;
    if (!this.current(draft.generation)) throw new Error('此草稿属于先前评审范围，正文仍保留；不能写入新范围。');
    if (!body.trim()) throw new Error('请输入评论正文。');
    Object.assign(draft.metadata, reviewIdentity(this.api, draft.source?.uri));
    draft.error = undefined;
    draft.state = 'saving'; this.ui?.changed();
    const originalRoot = this.state.root!;
    let dispatched = false;
    try {
      draft.address = undefined;
      const result = await this.run(async () => {
        if (!this.current(draft.generation)) throw new Error('评审范围已变化，正文仍保留。');
        const originalChild = this.requireChild();
        draft.materialResults ??= [];
        for (const material of draft.materials?.slice(draft.materialResults.length) ?? []) {
          if (!this.current(draft.generation) || this.child !== originalChild) throw new Error('原材料所属范围已变化，停止后续写入。');
          dispatched = true;
          const imported = await originalChild.call('importMaterial', {directory: draft.directory, material});
          draft.materialResults.push(imported);
          if (!imported.ok) {
            draft.state = imported.effect === 'none' ? 'editing' : imported.effect;
            if (imported.effect === 'none') draft.materialResults.pop();
            throw new Error(`原材料保存未完整完成（${imported.effect}）：${imported.error.message}。保留步骤：${JSON.stringify(draft.materialResults.map(value => value.steps))}；停止后续保存，不自动重放。`);
          }
        }
        if (draft.metadata.schema === 'feedback-annotation' && draft.materialResults.length) {
          const addresses = draft.materialResults.flatMap(result => result.ok ? [result.value.address] : []);
          draft.metadata.resources = addresses;
          if (draft.resourceTarget) draft.metadata.target = {...draft.metadata.target, kind: 'resource', ref: addresses[0]!};
        }
        if (draft.metadata.schema === 'feedback-response' && draft.materialResults.length) {
          draft.metadata.outputs = draft.materialResults.flatMap(result => result.ok ? [result.value.address] : []);
        }
        if (!this.current(draft.generation) || this.child !== originalChild) throw new Error('原材料所属范围已变化，停止正文写入。');
        dispatched = true;
        try {return await originalChild.call('create', { directory: draft.directory, draft: { metadata: draft.metadata, content: body } });}
        finally {if (this.current(draft.generation)) this.invalidateReads();}
      }, true);
      if (!result.ok) { draft.address = result.error.address; draft.state = result.effect === 'unknown' ? 'unknown' : 'editing'; throw new Error(result.error.message); }
      draft.address = result.value.address;
      draft.state = 'saved';
      if (!this.current(draft.generation)) return;
      this.update({ selectedAddress: draft.replyTo ?? result.value.address });
      await this.refresh(false);
      if (this.current(draft.generation)) await this.readDiscussion(draft.replyTo ?? result.value.address, false);
    } catch (error) {
      if (draft.state === 'saving') draft.state = dispatched ? 'unknown' : 'editing';
      draft.error = `${message(error)}${draft.state === 'unknown' ? ` 写入结果未确认，原范围：${originalRoot}；${draft.address ? `目标：${draft.address}` : draft.replyTo ? `原讨论：${draft.replyTo}，新回复地址未收到` : `放置目录：${draft.directory}，分配地址未收到`}。请读取后判断；不会重发。` : draft.state === 'saved' ? ' 评论已保存，读取尚未完成。' : ''}`;
      throw new Error(draft.error);
    } finally { this.ui?.changed(); }
  }
  getDraft(key: string): ReviewDraft | undefined { return this.drafts.get(key); }
  allDrafts(): readonly ReviewDraft[] { return [...this.drafts.values()]; }
  document(): Document | undefined { return this.api.workspace.textDocuments.find(document => document.uri.toString() === this.state.source?.uri); }
  targetFor(address: string): DisplayTarget | undefined {
    const current = this.state.current.result;
    const match = current && !('error' in current) ? current.items.find(item => item.address === address) : undefined;
    if (match) return match.target;
    const all = this.state.all.result;
    return all && !('error' in all) ? all.items.find(item => item.address === address)?.target : undefined;
  }
  sourceFor(address: string): string | undefined {
    const current = this.state.current.result;
    const match = current && !('error' in current) ? current.items.find(item => item.address === address) : undefined;
    if (match && match.target.kind === 'file' && match.target.resolution === 'resolved' && match.target.address) return this.sourcePath(match.target.address);
    const all = this.state.all.result;
    return all && !('error' in all) ? all.items.find(item => item.address === address)?.sourcePath : undefined;
  }
  close(): Promise<void> {
    if (this.closing) return this.closing;
    this.stopped = true; this.active = false; this.runtimeAbort.abort();
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    this.refreshAgain = false;
    if (this.inlineTimer) clearTimeout(this.inlineTimer); this.cancelled.cancel(); this.cancelled.dispose();
    this.update({ readiness: 'closing', generation: this.state.generation + 1 });
    for (const item of this.disposables.splice(0)) item.dispose();
    this.closing = (async () => {
      const results = await Promise.allSettled([this.inlineDocuments.close(), this.retiring, this.child?.close(), this.opening?.then(child => child.close(), () => undefined)]);
      this.child = undefined; this.update({ readiness: 'closed' }); this.changed.dispose();
      for (const result of results) if (result.status === 'rejected') throw result.reason;
    })();
    return this.closing;
  }
  private makeDraft(input: Pick<ReviewDraft, 'metadata' | 'source' | 'directory'> & Partial<Pick<ReviewDraft, 'start' | 'end' | 'replyTo' | 'body' | 'materials' | 'resourceTarget'>>): ReviewDraft {
    const draft: ReviewDraft = { ...input, body: input.body ?? '', key: `draft-${++this.serial}`, root: this.state.root, generation: this.state.generation, state: 'editing' };
    this.drafts.set(draft.key, draft); return draft;
  }
  private async readDiscussion(address: string, focus: boolean, explicitRefresh = false): Promise<void> {
    const generation = this.state.generation, source = this.state.source?.uri, revision = ++this.discussionRevision;
    this.update({selectedAddress: address, ...(this.state.discussion?.address !== address ? {discussion: undefined} : {})});
    const selected = (): boolean => this.current(generation) && this.state.source?.uri === source && this.discussionRevision === revision;
    // An explicit refresh must not reuse a background read dispatched before an external edit.
    const discussion = await this.shareRead(['discussion', address, explicitRefresh], () => this.run(() => this.requireChild().call('read', {address})));
    if (!selected()) return;
    const root = discussion.address ?? address;
    this.update({selectedAddress: root, discussion: {...discussion, address: root}});
    await this.ui?.discussion(this.state, focus);
    if (!selected()) return;
    // The body and embedded replies are already visible; reverse discovery owns its own wait and failure.
    void this.shareRead(['responses', root, explicitRefresh], () => this.run(() => this.requireChild().call('responses', {address: root})))
      .catch(error => ({error: {code: 'responses_unavailable', message: message(error)}}))
      .then(async responses => {
        if (!selected() || this.state.discussion?.address !== root) return;
        this.update({discussion: {...this.state.discussion, responses}});
        await this.ui?.discussion(this.state, false);
      }).catch(error => this.options.log?.('read.responsesFailed', {error: message(error)}));
  }
  private async ensureReady(resource?: string, recover = true): Promise<void> {
    if (this.stopped) throw new Error('评审会话已关闭。');
    if (this.child?.available && this.state.readiness === 'ready' && (!resource || this.inScope(this.path(resource)))) return;
    if (this.child && !this.child.available && !recover) throw new Error('上次读取进程已停止，请点击“刷新意见”重新读取。详情见“输出 → iComment”。');
    if (this.opening) { await this.opening; return; }
    if (this.api.env.remoteName || this.api.env.uiKind !== this.api.UIKind.Desktop || !this.api.workspace.isTrusted) throw new Error('文件评审需要受信任的本地桌面窗口。');
    const selected = this.selectedScope ?? this.defaultScope(resource);
    if (selected) await this.openScope(selected);
    else {await this.selectScope(); if (this.selectedScope) await this.openScope(this.selectedScope);}
    if (!this.child) throw new Error('请选择要评审的本地范围。');
  }
  private async openScope(path: string): Promise<void> {
    this.active = true;
    this.update({ readiness: 'opening', generation: this.state.generation + 1, current: empty(), all: empty(), discussion: undefined, selectedAddress: undefined, message: undefined });
    const generation = this.state.generation, previous = this.child, priorOpening = this.opening;
    this.child = undefined;
    const opening = (async () => {
      await this.retiring;
      await this.release(previous);
      if (priorOpening) await priorOpening.then(child => child.close(), () => undefined);
      if (!this.current(generation)) throw new Error('评审范围已变化。');
      const settings = reviewProviderSettings(this.api, path);
      let child: ReviewProvider;
      if (settings.kind === 'http') {
        const token = await this.context.secrets?.get(reviewCredentialKey(settings.endpoint, settings.projectId));
        if (!this.current(generation)) throw new Error('评审范围已变化。');
        child = await HttpReviewProvider.open({...settings, root: path, ...(token ? {token} : {})});
      } else {
        const configured = await this.options.runtimeExecutable();
        const roots = [path, ...(this.api.workspace.workspaceFolders ?? []).map(folder => folder.uri.fsPath)];
        const runtime = configured || (await detectReviewRuntimes(roots, this.runtimeAbort.signal))[0]?.path;
        if (!runtime) throw new Error('未找到可用的独立 Node ≥24.21.0 <25。请安装后重试，或在 Settings 中指定 Node 路径。文件内评论无需 Node。');
        if (!this.current(generation)) throw new Error('评审范围已变化。');
        child = await LocalReviewProvider.open(runtime, path, () => reviewPreferences(this.api, path), this.options.log);
      }
      if (!this.current(generation)) { await child.close(); throw new Error('评审范围已变化。'); }
      this.child = child;
      const connection = await child.connection;
      if (child.files) this.nonSourcePaths.add((await child.files.connection).configuration.configFile);
      this.update({readiness: 'ready', root: connection.root, workspace: connection.workspace, provider: connection, message: connection.message});
      return child;
    })();
    this.opening = opening;
    try { await opening; }
    catch (error) { if (this.current(generation)) this.update({ readiness: 'needsSetup', message: message(error) }); throw error; }
    finally { if (this.opening === opening) this.opening = undefined; }
  }

  private defaultScope(resource?: string): string | undefined {
    const path = resource ? this.path(resource) : this.state.source?.absolutePath;
    const folder = path ? this.api.workspace.getWorkspaceFolder(this.api.Uri.file(path)) : undefined;
    const folders = (this.api.workspace.workspaceFolders ?? []).filter(folder => folder.uri.scheme === 'file');
    const root = folder?.uri.fsPath ?? (path ? dirname(path) : folders.length === 1 ? folders[0]!.uri.fsPath : undefined);
    const configured = this.api.workspace.getConfiguration('icomment.files', path ? this.api.Uri.file(path) : undefined).get<string>('reviewRoot')?.trim();
    return configured ? isAbsolute(configured) ? configured : root ? resolve(root, configured) : undefined : root;
  }

  private invalidateScope(root?: string): Promise<void> {
    this.active = false;
    this.reconcileNearby = false;
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    this.refreshTimer = undefined; this.refreshAgain = false;
    const previous = this.child, opening = this.opening;
    this.child = undefined; this.opening = undefined;
    this.update({root, workspace: undefined, provider: undefined, readiness: 'idle', generation: this.state.generation + 1, current: empty(), all: empty(), discussion: undefined, selectedAddress: undefined, message: undefined});
    this.retiring = Promise.all([this.retiring, this.release(previous), opening?.then(child => this.release(child), () => undefined)]).then(() => undefined);
    void this.retiring.catch(error => { if (!this.stopped) this.update({message: message(error)}); });
    return this.retiring;
  }

  private async release(child: ReviewProvider | undefined): Promise<void> {
    try {await child?.close();}
    catch (error) {
      this.options.log?.('scope.previousExit', {error: message(error), exited: child?.hasExited});
      if (!child?.hasExited) throw error;
    }
  }

  private update(patch: Partial<ReviewSnapshot>): void { this.state = { ...this.state, ...patch }; this.changed.fire(this.state); }
  private captureSource(document = this.api.window.activeTextEditor?.document): boolean {
    if (!document || document.uri.scheme !== 'file') return false;
    return this.setSourcePath(document.uri.fsPath);
  }
  private setSourcePath(value: string): boolean {
    const path = this.path(value), uri = this.api.Uri.file(path);
    if (this.state.source?.uri === uri.toString()) return false;
    const source: ReviewSource = { uri: uri.toString(), absolutePath: path, label: posix.basename(path) };
    this.update({ source, selectedAddress: undefined, discussion: undefined }); return true;
  }
  private path(value: string): string {
    if (isAbsolute(value)) return value;
    const uri = this.api.Uri.parse(value); if (uri.scheme !== 'file') throw new Error('请选择本地文件或目录。'); return uri.fsPath;
  }
  private isRecordPath(path: string): boolean {
    if (this.nonSourcePaths.has(path)) return true;
    if (this.state.provider?.kind === 'http') return false;
    const root = this.state.root; if (!root) return false;
    if (this.state.selectedAddress && join(root, this.state.selectedAddress) === path) return true;
    for (const result of [this.state.current.result, this.state.all.result]) if (result && !('error' in result) && result.items.some(item => join(root, item.address) === path)) return true;
    return false;
  }
  private sourcePath(address: string): string | undefined {
    if (isAbsolute(address) || address.includes('\\')) return undefined;
    const path = resolve(this.sourceRoot(), address);
    return inside(this.sourceRoot(), path) ? path : undefined;
  }
  private sourceRoot(): string { return this.state.workspace?.rootAlias ?? this.state.root!; }
  private inScope(path: string): boolean { return !!this.state.root && (inside(this.state.root, path) || inside(this.sourceRoot(), path)); }
  private current(generation: number): boolean { return !this.stopped && generation === this.state.generation; }
  private requireFiles() {
    const files = this.requireChild().files;
    if (!files) throw new Error('此操作属于本地文件 provider；HTTP 连接通过原生 Settings 配置。');
    return files;
  }
  private requireChild(): ReviewProvider { if (!this.child || this.stopped) throw new Error('当前评审范围尚未准备好。'); return this.child; }
  private run<T>(action: () => Promise<T>, mutation = false): Promise<T> {
    const generation = this.state.generation, child = this.child;
    const result = (mutation ? this.lane : Promise.resolve()).then(() => {
      if (!this.current(generation) || this.child !== child) throw new Error('原评审范围已变化；尚未派发的操作已取消。');
      return action();
    });
    if (mutation) this.lane = result.catch(() => undefined);
    return result;
  }
  private invalidateReads(hint?: {paths?: string[]; policyChanged?: boolean}): void {
    this.dataRevision++;
    if (!this.stopped && this.state.all.state !== 'idle') this.update({all: {...this.state.all, stale: true}});
    if (hint && this.child?.files?.available && !this.stopped) {
      if (!hint.paths) this.reconcileNearby = true;
      void this.run(() => this.requireFiles().call('invalidate', hint)).catch(error => this.options.log?.('read.invalidateFailed', {error: message(error)}));
    }
  }
  private shareRead<T>(key: unknown[], read: () => Promise<T>): Promise<T> {
    const generation = this.state.generation, identity = JSON.stringify([generation, this.dataRevision, ...key]);
    const pending = this.reads.get(identity);
    if (pending) {this.options.log?.('read.shared', {operation: key[0], generation}); return pending as Promise<T>;}
    const value = Promise.resolve().then(() => {
      if (!this.current(generation)) throw new Error('原评审范围已变化；尚未派发的读取已取消。');
      return read();
    });
    this.reads.set(identity, value);
    const clear = () => {if (this.reads.get(identity) === value) this.reads.delete(identity);};
    void value.then(clear, clear);
    return value;
  }
  private scheduleRefresh(): void {
    if (this.stopped || !this.active) return;
    if (this.automaticRefresh) {this.refreshAgain = true; return;}
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = undefined;
      const generation = this.state.generation;
      const work = (async () => {
        try {await this.refresh(false, false);}
        catch (error) {if (this.current(generation)) this.update({message: message(error)});}
      })();
      this.automaticRefresh = work;
      void work.finally(() => {
        if (this.automaticRefresh === work) this.automaticRefresh = undefined;
        if (this.refreshAgain) {this.refreshAgain = false; this.scheduleRefresh();}
      });
    }, 120);
  }
}
function empty<T>(): ReviewReadState<T> { return { state: 'idle', limit: 50 }; }
function queryStale(result: DisplayQuery<unknown>): boolean {return !('error' in result) && !!result.observations?.some(item => item.stale);}
function readState<T>(result: DisplayQuery<T>, limit: number): ReviewReadState<T> { return { state: 'error' in result ? 'error' : result.coverage.complete && !result.coverage.truncated && !result.presentation.itemsOmitted ? 'available' : 'partial', result, limit, ...('error' in result ? { message: result.error.message } : {}) }; }
function message(error: unknown): string { return error instanceof Error ? error.message : String(error); }
function inside(root: string, path: string): boolean { const value = relative(root, path); return value !== '..' && !value.startsWith('../') && !isAbsolute(value); }
