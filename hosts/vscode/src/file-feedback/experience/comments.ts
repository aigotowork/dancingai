/** @aiPurpose Keeps current opinions and replies beside their actual source using native Comments and explicit long drafts. */
import {copyContexts, sourceContext, codeBlock, overlaps, type CopyContext} from './copy-context.js';
import type {InlineTextDocument} from '../inline/documents.js';
import {mergeResponses} from '../reading-presentation.js';
import type {DisplayRecord} from '../reading-presentation.js';
import {reviewEditorColumn} from './editor-column.js';
import type { ReviewApi, ReviewContext, ReviewSnapshot, ReviewUi } from './contracts.js';
import { ReviewSession, type ReviewDraft } from './review-session.js';
import { DraftEditor } from './draft-editor.js';
import { locateQuote, type QuoteLocation } from './quote-location.js';

type Controller = ReturnType<ReviewApi['comments']['createCommentController']>;
type Thread = ReturnType<Controller['createCommentThread']>;
type Comment = Thread['comments'][number];
type Reply = { thread: Thread; text: string };
type Entry = { thread: Thread; generation: number; draft?: ReviewDraft; address?: string; expanded?: boolean; snapshot?: ReviewSnapshot };

/** @aiPurpose Owns native discussion controls while borrowing the one ReviewSession. @aiUsage Unlocated quotes stay readable as file comments; views never guess ranges or open providers. */
export class ReviewComments implements ReviewUi {
  private readonly controller: Controller;
  private readonly long: DraftEditor;
  private readonly entries = new Map<Thread, Entry>();
  private readonly messages = new WeakMap<Comment, {address: string; entry: Entry}>();
  private readonly scopeTexts = new Map<string, string>();
  private readonly disposables: { dispose(): unknown }[] = [];
  private disposed = false;
  private readonly rendering = new Map<string, number>();
  constructor(private readonly api: ReviewApi, context: ReviewContext, private readonly session: ReviewSession) {
    this.controller = api.comments.createCommentController('icomment-current-review', 'iComment');
    this.controller.options = { prompt: '写下评论或回复', placeHolder: '说明需要改进的地方；长文可选择“展开编辑”' };
    this.long = new DraftEditor(api, context);
    this.disposables.push(api.workspace.registerTextDocumentContentProvider('icomment-review-scope', { provideTextDocumentContent: uri => this.scopeTexts.get(uri.toString()) ?? '' }));
    const register = (name: string, action: (value: Reply | Thread | undefined) => Promise<void>) => this.disposables.push(api.commands.registerCommand(`icomment.files.comment.${name}`, async value => {
      try { await action(value); } catch (error) { if (!this.disposed) void api.window.showErrorMessage(error instanceof Error ? error.message : String(error)); }
    }));
    this.disposables.push(api.commands.registerCommand('icomment.files.comment.copyContext', async (value?: Reply | Thread | Comment | {comment: Comment}) => {
      try {
        if (!value) return;
        const selected = this.messages.get('comment' in value ? value.comment : value as Comment);
        const entry = selected?.entry ?? this.entry(value as Reply | Thread);
        if (!entry?.snapshot || entry.generation !== session.snapshot().generation) throw new Error('请重新选择当前评论。');
        const snapshot = entry.snapshot;
        const document = entry.thread.uri.scheme === 'file' ? await api.workspace.openTextDocument(entry.thread.uri) : undefined;
        if (entry.generation !== session.snapshot().generation) throw new Error('评审范围已变化，请重新选择评论。');
        await copyContexts(api, [this.context(snapshot, document, selected?.address)]);
      } catch (error) {if (!this.disposed) void api.window.showErrorMessage(error instanceof Error ? error.message : String(error));}
    }));
    register('save', async value => { const entry = this.entry(value); if (entry?.draft) await this.save(entry, this.text(value, entry.draft.body)); });
    register('reply', async value => {
      const entry = this.entry(value); if (!entry?.address) return;
      const body = this.text(value, ''); entry.draft ??= await this.session.replyDraft(entry.address, body); await this.save(entry, body);
    });
    this.disposables.push(api.commands.registerCommand('icomment.files.comment.replyMessage', async (value: Comment | {comment: Comment}) => {
      const selected = this.messages.get('comment' in value ? value.comment : value);
      if (!selected || selected.entry.generation !== session.snapshot().generation) return;
      try {
        if (selected.entry.draft && selected.entry.draft.state !== 'saved') throw new Error('请先完成当前回复草稿。');
        selected.entry.draft = await session.replyDraft(selected.address);
        await this.expand(selected.entry.thread);
      } catch (error) {void api.window.showErrorMessage(error instanceof Error ? error.message : String(error));}
    }));
    this.disposables.push(api.commands.registerCommand('icomment.files.comment.openMessageRecord', async (value?: Comment | {comment: Comment}) => {
      if (!value) return;
      const selected = this.messages.get('comment' in value ? value.comment : value);
      if (!selected || selected.entry.generation !== session.snapshot().generation) return;
      try {await session.openRecord(selected.address);}
      catch (error) {void api.window.showErrorMessage(error instanceof Error ? error.message : String(error));}
    }));
    register('expand', value => this.expand(value));
    register('copyDraft', async value => {
      const draft = this.entry(value)?.draft; if (!draft) return;
      await api.env.clipboard.writeText(JSON.stringify({root: draft.root, directory: draft.directory, state: draft.state, body: draft.body,
        metadata: draft.metadata, materialResults: draft.materialResults, error: draft.error, instruction: '原效果需读取核对；此文本不授权重放。'}, null, 2));
    });
    register('status', async value => {
      const entry = this.entry(value); if (!entry?.address) return;
      const selected = await api.window.showQuickPick([{ label: '待处理', value: 'open' }, { label: '已处理', value: 'addressed' }, { label: '已确认', value: 'resolved' }], { title: '更新这条意见的状态' });
      if (selected && !this.disposed && entry.generation === this.session.snapshot().generation) await this.session.setStatus(entry.address, selected.value);
    });
    register('openRecord', async value => { const entry = this.entry(value); if (entry?.address) await this.session.openRecord(entry.address); });
    register('copyReadingRecipe', async value => {
      const entry = this.entry(value);
      if (entry?.address && entry.generation === this.session.snapshot().generation) await this.session.copyReadingRecipe(entry.address);
    });
    this.disposables.push(session.onDidChange(snapshot => {
      if (snapshot.readiness === 'closing' || snapshot.readiness === 'closed') { this.dispose(); return; }
      for (const entry of this.entries.values()) if (entry.generation !== snapshot.generation && !entry.draft) { entry.thread.dispose(); this.entries.delete(entry.thread); }
    }));
    session.attach({ draft: draft => this.draft(draft), discussion: (snapshot, focus) => this.discussion(snapshot, focus), changed: () => this.renderDraftStates() });
    context.subscriptions.push(...this.disposables);
  }
  async draft(draft: ReviewDraft): Promise<void> {
    if (this.disposed) return;
    const scope = draft.metadata.schema === 'feedback-annotation' && draft.metadata.target.kind === 'directory';
    const uri = !scope && draft.source ? draft.source.uri : this.scopeUri(draft.metadata.schema === 'feedback-annotation' ? draft.metadata.target.ref : draft.replyTo ?? '.', '整体意见');
    const range = !scope && draft.source && draft.start !== undefined && draft.end !== undefined ? new this.api.Range(draft.source.positionAt(draft.start), draft.source.positionAt(draft.end)) : undefined;
    const thread = this.controller.createCommentThread(uri, range ?? new this.api.Range(0, 0, 0, 0), []);
    thread.range = range; thread.label = '添加评论'; thread.contextValue = 'current-draft'; thread.collapsibleState = this.api.CommentThreadCollapsibleState.Expanded;
    this.entries.set(thread, { thread, draft, generation: draft.generation });
    const document = !scope && draft.source ? draft.source : await this.api.workspace.openTextDocument(uri);
    if (!this.disposed) await this.api.window.showTextDocument(document, { preview: false, viewColumn: reviewEditorColumn(this.api, document.uri, scope) });
  }
  async discussion(snapshot: ReviewSnapshot, focus: boolean): Promise<void> {
    if (this.disposed || !snapshot.discussion) return;
    const {address, record, embeddedResponses, responses: externalResponses} = snapshot.discussion;
    const responses = externalResponses && !('error' in externalResponses)
      ? {...externalResponses, items: mergeResponses(embeddedResponses, externalResponses)} : embeddedResponses;
    const rendering = (this.rendering.get(address) ?? 0) + 1; this.rendering.set(address, rendering);
    let existing = [...this.entries.values()].find(entry => entry.address === address && entry.generation === snapshot.generation);
    const read = 'error' in record ? undefined : record.items[0];
    if (read?.state !== 'valid') {
      if (existing) { existing.thread.comments = [this.comment('原意见当前不可读取；请刷新列表或打开原文件修复。', 'iComment')]; existing.thread.canReply = false; existing.thread.label = '原路径不可用'; }
      return;
    }
    const source = this.session.sourceFor(address) ?? (existing?.thread.uri.scheme === 'file' ? existing.thread.uri.fsPath : undefined);
    const isFile = read.record.metadata.schema === 'feedback-annotation' && read.record.metadata.target?.kind === 'file';
    const target = this.session.targetFor(address);
    const scopeTarget = read.record.metadata.schema === 'feedback-annotation' && read.record.metadata.target?.kind === 'directory'
      ? target?.resolution === 'resolved' && target.address ? target.address : `目录引用不可定位（原引用：${read.record.metadata.target.ref}）` : undefined;
    const body = read.record.body.text;
    let uri = source && isFile ? this.api.Uri.file(source) : this.scopeUri(scopeTarget ?? address, scopeTarget ? '整体意见' : body);
    let missingSource = false;
    const document = await Promise.resolve(this.api.workspace.openTextDocument(uri)).catch(async () => {
      missingSource = true; uri = this.scopeUri(address, body);
      return this.api.workspace.openTextDocument(uri);
    });
    if (this.disposed || rendering !== this.rendering.get(address) || snapshot.generation !== this.session.snapshot().generation) return;
    if (existing && existing.thread.uri.toString() !== uri.toString()) { existing.thread.dispose(); this.entries.delete(existing.thread); existing = undefined; }
    const metadata = read.record.metadata;
    const location = missingSource || read.record.omittedFields.includes('selectors') ? { kind: 'missing' as const } : source && metadata.schema === 'feedback-annotation' && metadata.target?.kind === 'file' ? locateQuote(document.getText(), metadata.target.selectors) : { kind: 'whole' as const };
    const range = location.kind === 'located' ? new this.api.Range(document.positionAt(location.start), document.positionAt(location.end)) : undefined;
    const thread = existing?.thread ?? this.controller.createCommentThread(uri, range ?? new this.api.Range(0, 0, 0, 0), []);
    const entry: Entry = existing ?? { thread, address, generation: snapshot.generation }; entry.address = address; entry.snapshot = snapshot;
    if (entry.draft?.state === 'saved') { entry.draft = undefined; entry.expanded = false; }
    this.entries.set(thread, entry);
    thread.range = range; thread.contextValue = 'current-discussion'; thread.canReply = !entry.expanded && (!entry.draft || entry.draft.state === 'editing');
    thread.label = metadata.schema === 'feedback-annotation' ? `${status(metadata.status ?? '状态见原文件')}${read.record.omittedFields.includes('selectors') ? ' · 引用过长，见原文件' : location.kind === 'missing' ? ' · 原引用在当前文字中未找到' : location.kind === 'ambiguous' ? ' · 原引用有多处匹配，未定位' : ''}` : '当前讨论';
    thread.state = metadata.schema === 'feedback-annotation' && metadata.status === 'resolved' ? this.api.CommentThreadState.Resolved : this.api.CommentThreadState.Unresolved;
    const comments = [this.fromRecord(read.record, entry)];
    if (!('error' in record) && (!record.coverage.complete || record.coverage.truncated)) comments.push(this.comment('这条意见的读取或关系检查未覆盖全部内容；原文件仍是当前记录。', 'iComment'));
    if ([record, responses].some(result => !('error' in result) && result.observations?.some(item => item.stale))) comments.push(this.comment('评论文件可能已变化；点击“刷新意见”核对当前文件。', 'iComment'));
    if (!('error' in record) && record.evidence.diagnostics.total) comments.push(this.comment(`${record.evidence.diagnostics.total} 项读取提示（显示 ${record.diagnostics.length} 项）：\n\n${record.diagnostics.map(item => item.message).join('\n\n')}`, 'iComment'));
    if (location.kind === 'missing' || location.kind === 'ambiguous') {
      const target = metadata.target;
      if (target && target.kind !== 'directory' && target.selectors?.length) comments.push(this.comment(`保留引用（不代表当前定位）：\n\n${target.selectors.map(value => value.exact).join('\n\n')}`, '引用上下文'));
    }
    if (!externalResponses) comments.push(this.comment('正在查询其他文件中的回复；已显示本文件内可读取的回复。', 'iComment'));
    else if ('error' in externalResponses) comments.push(this.comment(`外部回复读取失败：${externalResponses.error.message}；本文件内已读取的回复仍可查看。`, 'iComment'));
    if ('error' in responses) comments.push(this.comment(`回复读取失败：${responses.error.message}`, 'iComment'));
    else {
      const authors = new Map([[address, read.record.metadata.author ?? '未知作者']]);
      for (const item of responses.items) if (item.read.state === 'valid') authors.set(item.address, item.read.record.metadata.author ?? '未知作者');
      for (const item of responses.items) if (item.read.state === 'valid') {
        const target = item.replyTo;
        comments.push(this.fromRecord(item.read.record, entry, typeof target === 'string' ? authors.get(target) ?? '未知作者' : undefined));
      }
      if (!responses.coverage.complete || responses.coverage.truncated || responses.presentation.itemsOmitted) comments.push(this.comment(`当前回复只包含已读取和可显示的范围${responses.presentation.itemsOmitted ? `；另有 ${responses.presentation.itemsOmitted} 条未显示` : ''}。请打开原文件查看。`, 'iComment'));
      if (responses.evidence.diagnostics.total) comments.push(this.comment(`${responses.evidence.diagnostics.total} 项回复读取提示（显示 ${responses.diagnostics.length} 项）：\n\n${responses.diagnostics.map(item => item.message).join('\n\n')}`, 'iComment'));
      if (responses.evidence.diagnostics.omitted || responses.evidence.omissions.omitted || responses.evidence.sources.omitted) comments.push(this.comment('读取依据仅显示摘要；请在侧栏查看当前读取提示。', 'iComment'));
    }
    thread.comments = comments; thread.collapsibleState = this.api.CommentThreadCollapsibleState.Expanded;
    if (focus) await this.api.window.showTextDocument(document, { preview: false, viewColumn: reviewEditorColumn(this.api, document.uri, !source) });
  }
  selectionContexts(document: InlineTextDocument, range: InstanceType<ReviewApi['Range']>): CopyContext[] {
    return [...this.entries.values()].filter(entry => {
      if (!entry.snapshot?.discussion || entry.generation !== this.session.snapshot().generation || entry.thread.uri.toString() !== document.uri.toString()) return false;
      const result = entry.snapshot.discussion.record;
      const read = 'error' in result ? undefined : result.items[0];
      if (read?.state !== 'valid' || read.record.omittedFields.includes('selectors')) return false;
      const location = locateQuote(document.getText(), read.record.metadata.target?.selectors);
      return location.kind === 'located' && overlaps(range, new this.api.Range(document.positionAt(location.start), document.positionAt(location.end)));
    }).map(entry => this.context(entry.snapshot!, document));
  }
  private context(snapshot: ReviewSnapshot, document?: InlineTextDocument, selected?: string): CopyContext {
    const discussion = snapshot.discussion!;
    const read = 'error' in discussion.record ? undefined : discussion.record.items[0];
    if (read?.state !== 'valid') throw new Error('原评论当前不可读取，请刷新后重试。');
    const record = read.record, selectors = record.metadata.target?.selectors;
    const location: QuoteLocation = document && !record.omittedFields.includes('selectors') ? locateQuote(document.getText(), selectors) : {kind: 'missing'};
    const context = document && location.kind === 'located'
      ? sourceContext(document, new this.api.Range(document.positionAt(location.start), document.positionAt(location.end))) : {details: []} as CopyContext;
    context.details.push(`评论方式: 独立保存\n评审根目录: ${snapshot.root}\n讨论地址: ${discussion.address}${selected ? `\n选中消息: ${selected}` : ''}`);
    if (!context.source) context.details.push(`评论对象: ${document?.uri.fsPath ?? record.metadata.target?.ref ?? '见评论地址'}\n定位: ${location.kind === 'whole' ? '整个文件或目录' : '引用未能唯一定位'}`);
    if (selectors?.length && !context.source) context.details.push('保留引用:\n' + codeBlock(selectors.map(quote => quote.exact).join('\n\n')));
    const responses = discussion.responses && !('error' in discussion.responses) ? discussion.responses : discussion.embeddedResponses;
    const replies = mergeResponses(discussion.embeddedResponses, responses);
    const records = [{record, replyTo: undefined as string | undefined}, ...replies.flatMap(item => item.read.state === 'valid' ? [{record: item.read.record, replyTo: item.replyTo}] : [])];
    for (const {record: item, replyTo} of records) {
      const carrier = this.session.recordCarrier(item.address);
      if (carrier && (item.body.kind !== 'complete' || item.omittedFields.length)) {
        context.originalFiles = [...new Set([...(context.originalFiles ?? []), carrier.file])];
      }
      context.details.push(`${carrier ? `评论文件: ${carrier.file}\n记录 ID/字段路径: ${carrier.field.join('/') || '(整份文件)'}` : `远程项目: ${snapshot.provider?.projectId}\n服务: ${snapshot.provider?.endpoint}`}\n评论地址: ${item.address}\n作者: ${item.metadata.author ?? '未知'}${replyTo ? `\n回复: ${replyTo}` : ''}${item.metadata.status ? `\n状态: ${item.metadata.status}` : ''}${item.body.kind !== 'complete' ? '\n正文仅为当前已读取预览' : ''}\n\n${codeBlock(item.body.text, 'markdown')}`);
    }
    if (!discussion.responses || [discussion.record, discussion.embeddedResponses, discussion.responses].some(result => !result || 'error' in result || !result.coverage.complete || result.coverage.truncated || result.presentation.itemsOmitted)) context.details.push('讨论范围: 当前已读取的评论与回复；外部回复尚未完整读取。');
    return context;
  }
  dispose(): void {
    if (this.disposed) return; this.disposed = true;
    this.controller.dispose(); this.long.dispose(); for (const item of this.disposables.splice(0)) item.dispose(); this.entries.clear(); this.scopeTexts.clear();
  }
  private async save(entry: Entry, body: string): Promise<void> {
    const draft = entry.draft!;
    try {
      await this.session.saveDraft(draft, body);
      entry.address = draft.replyTo ? entry.address ?? draft.replyTo : draft.address; entry.thread.contextValue = 'current-discussion';
      if ([...this.entries.values()].some(other => other !== entry && other.address === entry.address)) { entry.thread.dispose(); this.entries.delete(entry.thread); }
    } finally { this.renderDraftStates(); }
  }
  private async expand(value: Reply | Thread | undefined): Promise<void> {
    const entry = this.entry(value); if (!entry) return;
    if (!entry.draft) { if (!entry.address) return; entry.draft = await this.session.replyDraft(entry.address, this.text(value, '')); }
    const draft = entry.draft;
    if (draft.state !== 'editing') throw new Error(draft.error ?? '这个草稿已保存或写入未确认。');
    draft.body = this.long.body(draft.key) ?? this.text(value, draft.body);
    entry.expanded = true; entry.thread.canReply = false;
    const target = draft.metadata.schema === 'feedback-annotation' ? draft.metadata.target.ref : draft.replyTo ?? '回复';
    await this.long.open(draft.key, target, draft.body, async body => {
      await this.save(entry, body);
      if (draft.source && !draft.source.isClosed) await this.api.window.showTextDocument(draft.source, { preview: false, viewColumn: reviewEditorColumn(this.api, draft.source.uri) });
    }, async () => {
      draft.body = this.long.body(draft.key) ?? draft.body;
      this.renderDraftStates();
      if (draft.source && !draft.source.isClosed) await this.api.window.showTextDocument(draft.source, { preview: false, viewColumn: reviewEditorColumn(this.api, draft.source.uri) });
    });
  }
  private renderDraftStates(): void {
    if (this.disposed) return;
    for (const entry of this.entries.values()) if (entry.draft) {
      const draft = entry.draft;
      const blocked = draft.state === 'unknown' || draft.state === 'partial';
      if (blocked) entry.thread.comments = [this.comment(draft.body, '保留的原草稿'), this.comment(draft.error ?? '原效果需要读取核对，不会重发。', '保存结果')];
      entry.thread.label = blocked ? `${draft.state === 'partial' ? '部分材料已保存' : '写入未确认'} · 正文已保留，不会重发` : draft.error ?? (draft.state === 'saving' ? '正在保存评论…' : draft.state === 'unknown' ? `写入未确认：${draft.address}` : draft.state === 'saved' ? '已保存' : entry.expanded ? '长文草稿保留 · 展开编辑继续或保存' : draft.replyTo ? '回复当前意见' : '添加评论');
      entry.thread.canReply = draft.state === 'editing' && !entry.expanded;
    }
    const snapshots = new Map<string, ReviewSnapshot>();
    for (const entry of this.entries.values()) if (entry.snapshot?.discussion && entry.generation === this.session.snapshot().generation) snapshots.set(entry.snapshot.discussion.address, entry.snapshot);
    const snapshot = this.session.snapshot();
    if (snapshot.discussion) snapshots.set(snapshot.discussion.address, snapshot);
    for (const value of snapshots.values()) void this.discussion(value, false).catch(() => undefined);
  }
  private entry(value: Reply | Thread | undefined): Entry | undefined { return value ? this.entries.get('thread' in value ? value.thread : value) : undefined; }
  private text(value: Reply | Thread | undefined, fallback: string): string { return value && 'text' in value ? value.text : fallback; }
  private comment(body: string, author: string): Comment { return { body: new this.api.MarkdownString(body), author: { name: author }, mode: this.api.CommentMode.Preview }; }
  private fromRecord(record: DisplayRecord, entry: Entry, replyAuthor?: string): Comment {
    const notice = record.body.kind === 'preview' ? '\n\n---\n正文较长，仅显示预览。使用这条消息的“打开消息原文件”查看当前完整内容。' : '';
    const comment = this.comment(record.body.text + notice + (record.omittedFields.length ? '\n\n部分字段过长，见原文件。' : ''), record.metadata.author ?? '未知作者');
    comment.contextValue = 'current-message';
    comment.label = [record.metadata.role, replyAuthor ? `回复 ${replyAuthor}` : undefined, record.metadata.sequence ? `#${record.metadata.sequence}` : undefined].filter(Boolean).join(' · ');
    if (record.metadata.created_at) comment.timestamp = new Date(record.metadata.created_at);
    this.messages.set(comment, {address: record.address, entry});
    return comment;
  }
  private scopeUri(address: string, content: string) {
    const uri = this.api.Uri.from({ scheme: 'icomment-review-scope', path: `/${encodeURIComponent(address)}.md` });
    this.scopeTexts.set(uri.toString(), `# 范围意见\n\n${address}\n\n${content}`); return uri;
  }
}
function status(value: string): string { return value === 'open' ? '待处理' : value === 'addressed' ? '已处理' : value === 'resolved' ? '已确认' : value; }
