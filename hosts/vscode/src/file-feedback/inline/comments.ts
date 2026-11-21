/** @aiPurpose Present compact in-file discussions through native Comments while borrowing the existing ReviewSession. */
import {bufferMaterial, type OriginalMaterial} from '../experience/original-materials.js';
import {randomBytes} from 'node:crypto';
import {reviewIdentity} from '../settings/identity.js';
import {inlineRoots, captureInline, createInline, replyInline, statusInline, locateInline} from '@dancingai/feedback/inline';
import type {InlinePlan, InlineRecord, InlineSelector} from '@dancingai/feedback/inline';
import type {CurrentTextQuote} from '@dancingai/feedback/model';
import type {ReviewApi, ReviewContext} from '../experience/contracts.js';
import {ReviewSession, type ReviewDraft} from '../experience/review-session.js';
import {reviewEditorColumn} from '../experience/editor-column.js';
import {DraftEditor} from '../experience/draft-editor.js';
import {copyContexts, inlineContexts} from '../experience/copy-context.js';
import {InlineAppliedError, type InlineTextDocument, type InlineSnapshot} from './documents.js';
type Controller = ReturnType<ReviewApi['comments']['createCommentController']>;
type Thread = ReturnType<Controller['createCommentThread']>;
type Comment = Thread['comments'][number];
type Argument = Thread | {thread: Thread; text: string} | undefined;
type Draft = {id: string; templateId: string; body: string; selector: InlineSelector; inlineError?: string; reply?: string; mode: 'inline' | 'separate'; quote?: CurrentTextQuote; range?: {start: number; end: number}; material?: OriginalMaterial; separate?: ReviewDraft; state: 'editing' | 'writing' | 'applied' | 'unknown'};
type Entry = {thread: Thread; document: InlineTextDocument; generation: number; id?: string; draft?: Draft; expanded?: boolean};
const identifier = (prefix: string) => `${prefix}-${randomBytes(4).toString('hex')}`;
const label = (status: string) => ({open: '待处理', addressed: '已处理', resolved: '已确认'}[status] ?? status);
/** @aiPurpose Own native controls only, not a competing data session. @aiUsage Explicit start admits one current document; document events rebuild from actual buffer. */
export class InlineComments {
  private readonly controller: Controller;
  private readonly drafts: DraftEditor;
  private readonly messages = new WeakMap<Comment, {id: string; entry: Entry}>();
  private readonly entries = new Map<Thread, Entry>();
  private readonly subscriptions: {dispose(): unknown}[] = [];
  private disposed = false;
  constructor(private readonly api: ReviewApi, context: ReviewContext, private readonly session: ReviewSession) {
    this.controller = api.comments.createCommentController('icomment-inline', 'iComment 文件内');
    this.controller.options = {prompt: '评论随原文一起保存', placeHolder: '写入原文后，使用普通文件保存'};
    this.drafts = new DraftEditor(api, context, 'icomment.inline', '写入原文');
    const register = (name: string, action: (...args: any[]) => Promise<unknown>) => this.subscriptions.push(api.commands.registerCommand(`icomment.inline.${name}`, async (...args) => {
      try { if (!this.disposed) return await action(...args); }
      catch (error) { if (!this.disposed) void api.window.showErrorMessage(error instanceof Error ? error.message : String(error)); }
    }));
    register('copyContext', async (value: Argument | Comment | {comment: Comment}) => {
      if (!value) return;
      const selected = this.messages.get('comment' in value ? value.comment : value as Comment);
      const entry = selected?.entry ?? this.entry(value as Argument);
      if (!entry?.id || entry.generation !== session.snapshot().generation) throw new Error('请重新选择当前评论。');
      await copyContexts(api, inlineContexts(api, entry.document, undefined, selected?.id ?? entry.id));
    });
    register('start', async (resource?: unknown) => { await session.beginInline(this.resource(resource)); await api.commands.executeCommand('icomment.review.focus'); });
    register('create', () => this.create(false));
    register('createWhole', () => this.create(true));
    session.attachFileComposer((document, range) => this.compose(document, range, api.workspace.getConfiguration('icomment', document.uri).get('defaultCommentMode') === 'inline' ? 'inline' : 'separate'));
    register('open', async (id: string) => { this.render(session.snapshot().inline, id); const entry = [...this.entries.values()].find(item => item.id === id); if (entry) await this.reveal(entry); });
    register('save', async (value: Argument) => { const entry = this.entry(value); if (entry) await this.save(entry, this.body(value, entry.draft?.body ?? '')); });
    register('saveSeparate', async (value: Argument) => { const entry = this.entry(value); if (entry) await this.save(entry, this.body(value, entry.draft?.body ?? '')); });
    for (const [command, mode] of [['useInline', 'inline'], ['useSeparate', 'separate']] as const) register(command, async (value: Argument) => {
      const entry = this.entry(value), draft = entry?.draft;
      if (!entry || !draft || draft.reply || draft.state !== 'editing' || draft.separate) return;
      if (entry.generation !== session.snapshot().generation) throw new Error('此草稿属于先前范围，正文仍保留。');
      if (mode === 'inline' && draft.inlineError) throw new Error(draft.inlineError);
      if (mode === 'separate' && !draft.material) draft.material = bufferMaterial(entry.document);
      draft.body = this.body(value, draft.body); draft.mode = mode; this.draftLabel(entry);
    });
    register('replyMessage', async (value: Comment | {comment: Comment}) => {
      const selected = this.messages.get('comment' in value ? value.comment : value);
      if (!selected || selected.entry.generation !== session.snapshot().generation) return;
      const entry = selected.entry;
      if (entry.draft) throw new Error('请先完成当前回复草稿。');
      entry.draft = this.draft({kind: 'file'}, selected.id);
      await api.commands.executeCommand('icomment.inline.expand', entry.thread);
    });
    register('reply', async (value: Argument) => {
      const entry = this.entry(value); if (!entry?.id) return;
      entry.draft ??= this.draft({kind: 'file'}, entry.id); await this.save(entry, this.body(value, entry.draft.body));
    });
    register('status', async (value: Argument) => {
      const entry = this.entry(value); if (!entry?.id) return;
      const choice = await api.window.showQuickPick([{label: '待处理', value: 'open'}, {label: '已处理', value: 'addressed'}, {label: '已确认', value: 'resolved'}], {title: '更新文件内意见的状态'});
      if (!choice || this.disposed) return;
      const snapshot = session.inlineDocuments.read(entry.document);
      await session.applyInline(entry.document, snapshot.version, statusInline(snapshot.parsed, entry.id, choice.value, identifier('r')), entry.generation);
    });
    register('source', async (value: Argument) => { const entry = this.entry(value); if (entry) await this.reveal(entry, true); });
    register('expand', async (value: Argument) => {
      const entry = this.entry(value); if (!entry) return;
      entry.draft ??= this.draft({kind: 'file'}, entry.id);
      const draft = entry.draft; if (draft.state !== 'editing') throw new Error('原写入已应用或未确认；请检查原文。');
      draft.body = this.drafts.body(draft.id) ?? this.body(value, draft.body); entry.expanded = true; entry.thread.canReply = false;
      await this.drafts.open(draft.id, entry.document.uri.fsPath, draft.body, body => this.save(entry, body), async () => { draft.body = this.drafts.body(draft.id) ?? draft.body; await this.reveal(entry); }, draft.mode === 'inline' ? '写入原文' : '保存评论');
    });
    this.subscriptions.push(session.onDidChange(snapshot => {
      if (snapshot.readiness === 'closing' || snapshot.readiness === 'closed') { this.dispose(); return; }
      this.render(snapshot.inline);
    }));
    context.subscriptions.push(...this.subscriptions);
  }
  private resource(value: unknown): string | undefined { return typeof value === 'string' ? value : value instanceof this.api.Uri ? value.toString() : undefined; }
  private draft(selector: InlineSelector, reply?: string): Draft { return {id: identifier(reply ? 'r' : 'c'), templateId: identifier('r'), body: '', selector, reply, mode: 'inline', state: 'editing'}; }
  private async create(whole: boolean): Promise<void> {
    const editor = this.api.window.activeTextEditor;
    if (!editor) throw new Error('请打开 Markdown 原文。');
    const document = editor.document, selection = editor.selection;
    return this.compose(document, whole ? undefined : {start: document.offsetAt(selection.start), end: document.offsetAt(selection.end)}, 'inline');
  }
  private async compose(document: InlineTextDocument, range: {start: number; end: number} | undefined, mode: Draft['mode']): Promise<void> {
    this.session.inlineDocuments.admit(document);
    const observed = this.session.inlineDocuments.read(document);
    let selector: InlineSelector = {kind: 'file'}, inlineError: string | undefined;
    try { if (range) selector = captureInline(observed.parsed, range); }
    catch (error) { if (mode === 'inline') throw error; inlineError = error instanceof Error ? error.message : String(error); }
    const text = document.getText();
    const quote: CurrentTextQuote | undefined = range ? {type: 'text-quote', exact: text.slice(range.start, range.end), prefix: text.slice(Math.max(0, range.start - 32), range.start), suffix: text.slice(range.end, range.end + 32)} : undefined;
    const material = mode === 'separate' ? bufferMaterial(document) : undefined;
    await this.session.beginInline(document.uri.toString());
    if (this.disposed) return;
    const draft = {...this.draft(selector), mode, quote, range, inlineError, material};
    const nativeRange = range ? new this.api.Range(document.positionAt(range.start), document.positionAt(range.end)) : undefined;
    const thread = this.controller.createCommentThread(document.uri, nativeRange ?? new this.api.Range(0, 0, 0, 0), []);
    thread.range = nativeRange; thread.collapsibleState = this.api.CommentThreadCollapsibleState.Expanded;
    const entry = {thread, document, draft, generation: this.session.snapshot().generation};
    this.entries.set(thread, entry); this.draftLabel(entry);
    await this.api.window.showTextDocument(document, {preview: false, viewColumn: reviewEditorColumn(this.api, document.uri)});
  }
  private draftLabel(entry: Entry): void {
    const draft = entry.draft!;
    entry.thread.contextValue = draft.mode === 'inline' ? 'inline-draft' : 'inline-draft-separate';
    entry.thread.label = draft.mode === 'inline' ? '文件内 · 随原文保存' : '独立保存 · 原文不变';
  }
  private async save(entry: Entry, body: string): Promise<void> {
    const draft = entry.draft; if (!draft) return;
    if (draft.state !== 'editing') throw new Error('原写入已应用或未确认；请先检查原文，不会重复创建。');
    draft.body = body; draft.state = 'writing'; entry.thread.canReply = false;
    try {
      if (draft.mode === 'separate') {
        if (entry.generation !== this.session.snapshot().generation) throw new Error('此草稿属于先前范围，正文仍保留。');
        draft.separate ??= await this.session.prepareFileDraft(entry.document, body, draft.quote, draft.range, draft.material);
        entry.generation = draft.separate.generation;
        await this.session.saveDraft(draft.separate, body);
        draft.state = 'applied'; entry.thread.dispose(); this.entries.delete(entry.thread); return;
      }
      const snapshot = this.session.inlineDocuments.read(entry.document);
      const {author, role} = reviewIdentity(this.api, entry.document.uri);
      const plan: InlinePlan = draft.reply ? replyInline(snapshot.parsed, {id: draft.id, reply: draft.reply, body, author, role}) : createInline(snapshot.parsed, {id: draft.id, templateId: draft.templateId, selector: draft.selector, body, author, role});
      entry.id = plan.root; // Reserve the native thread before document events observe the new record.
      await this.session.applyInline(entry.document, snapshot.version, plan, entry.generation);
      draft.state = 'applied'; entry.id = plan.root; entry.draft = undefined; entry.expanded = false;
      const duplicate = [...this.entries.values()].find(other => other !== entry && other.id === plan.root && other.document === entry.document);
      if (duplicate) { duplicate.thread.dispose(); this.entries.delete(duplicate.thread); }
      this.render(this.session.inlineDocuments.read(entry.document), plan.root);
    } catch (error) {
      draft.state = error instanceof InlineAppliedError || (draft.separate?.state === 'unknown' || draft.separate?.state === 'partial') ? 'unknown' : draft.separate?.state === 'saved' ? 'applied' : 'editing';
      entry.thread.label = error instanceof Error ? error.message : String(error); entry.thread.canReply = draft.state === 'editing'; throw error;
    }
  }
  private render(snapshot: InlineSnapshot | undefined, focus?: string): void {
    if (this.disposed) return;
    const generation = this.session.snapshot().generation;
    for (const entry of this.entries.values()) {
      if (entry.draft) { if (entry.generation !== generation) { entry.thread.label = '旧范围草稿保留 · 不能写入新范围'; entry.thread.canReply = false; } continue; }
      if (!snapshot || entry.document !== snapshot.document || entry.generation !== generation || !snapshot.parsed.records.some(record => record.id === entry.id && !record.reply)) { entry.thread.dispose(); this.entries.delete(entry.thread); }
    }
    if (!snapshot) return;
    const {parsed, document} = snapshot;
    let roots: Map<string, string>;
    try {roots = inlineRoots(parsed.records);} catch {roots = new Map(parsed.records.map(record => [record.id, record.reply ?? record.id]));}
    for (const record of parsed.records.filter(record => !record.reply)) {
      const duplicates = parsed.records.filter(item => item.id === record.id).length > 1;
      if (duplicates) continue;
      let entry = [...this.entries.values()].find(item => item.id === record.id && item.document === document && item.generation === generation);
      if (entry?.draft) continue;
      const location = locateInline(parsed, record.selector);
      const range = location.kind === 'located' ? new this.api.Range(document.positionAt(location.start), document.positionAt(location.end)) : undefined;
      if (!entry) {
        const thread = this.controller.createCommentThread(document.uri, range ?? new this.api.Range(0, 0, 0, 0), []);
        thread.collapsibleState = this.api.CommentThreadCollapsibleState.Collapsed;
        entry = {thread, id: record.id, document, generation}; this.entries.set(thread, entry);
      }
      const thread = entry.thread; thread.range = range; thread.contextValue = 'inline-discussion'; thread.canReply = !entry.expanded && parsed.complete && !parsed.diagnostics.length;
      thread.state = record.status === 'resolved' ? this.api.CommentThreadState.Resolved : this.api.CommentThreadState.Unresolved;
      const reference = record.selector.kind === 'edges' ? ' · 片段引用' : '';
      const unlocated = ['missing', 'ambiguous', 'limited'].includes(location.kind) ? ' · 引用未定位' : '';
      thread.label = `文件内 · ${label(record.status)} · ${document.isDirty ? '未保存' : '已保存'}${reference}${unlocated}`;
      const replies = parsed.records.filter(item => item.reply && roots.get(item.id) === record.id && !item.placeholder);
      thread.comments = [record, ...replies].map(item => {
        const parent = item.reply ? parsed.records.find(message => message.id === item.reply) : undefined;
        const comment: Comment = {body: new this.api.MarkdownString(item.body), author: {name: item.author ?? '未知作者'}, mode: this.api.CommentMode.Preview, contextValue: 'inline-message', label: [item.attributes.role, parent ? `回复 ${parent.author ?? '未知作者'}` : undefined].filter(Boolean).join(' · ')};
        this.messages.set(comment, {id: item.id, entry: entry!}); return comment;
      });
      if (unlocated) {
        const quote = record.selector.kind === 'exact' ? record.selector.exact : record.selector.kind === 'edges' ? `${record.selector.head}…${record.selector.tail}` : '';
        thread.comments = [...thread.comments, {body: new this.api.MarkdownString(`保留引用（未定位）：\n\n${quote}`), author: {name: '引用'}, mode: this.api.CommentMode.Preview}];
      }
      if (focus === record.id) thread.collapsibleState = this.api.CommentThreadCollapsibleState.Expanded;
    }
  }
  private async reveal(entry: Entry, source = false): Promise<void> {
    const original = this.api.window.visibleTextEditors.find(editor => editor.document === entry.document);
    const editor = await this.api.window.showTextDocument(entry.document, {preview: false, viewColumn: reviewEditorColumn(this.api, entry.document.uri) ?? original?.viewColumn});
    const record: InlineRecord | undefined = this.session.inlineDocuments.read(entry.document).parsed.records.find(record => record.id === entry.id);
    if (source && record) { editor.selection = new this.api.Selection(entry.document.positionAt(record.start), entry.document.positionAt(record.end)); editor.revealRange(editor.selection); }
    else { entry.thread.collapsibleState = this.api.CommentThreadCollapsibleState.Expanded; if (entry.thread.range) editor.revealRange(entry.thread.range); }
  }
  private entry(value: Argument): Entry | undefined { return value ? this.entries.get('thread' in value ? value.thread : value) : undefined; }
  private body(value: Argument, fallback: string): string { return value && 'text' in value ? value.text : fallback; }
  dispose(): void { if (this.disposed) return; this.disposed = true; this.controller.dispose(); this.drafts.dispose(); for (const subscription of this.subscriptions.splice(0)) subscription.dispose(); this.entries.clear(); }
}
