/** @aiPurpose Composes the current Review list, exact opinion history, current Thread and explicit Product-owned actions in native VSCode UI. */
import { randomUUID } from 'node:crypto';
import type * as Vscode from 'vscode';
import { asReviewId } from '@dancingai/feedback/history-model';
import type { Annotation, FrozenAnnotation, Project, Review, ReviewId, SourceConnection, Thread } from '@dancingai/feedback/history-model';
import type { AnnotationPage, CallOptions, ClientError, CommandResult, ProjectClient, QueryResult } from '@dancingai/feedback/clients';
import { readAnnotationHistory } from '@icomment/sources/vscode';
import { createVscodeWorkflowReview } from './workflow-review.js';
import type {
  VscodeActionOutcome,
  VscodeNativeAction,
  VscodeNativeActionInput,
  VscodeNativeActionIntent,
  VscodeNativeActionOperation,
  VscodeProjectActions,
  VscodeProjectSession,
  VscodeProjectTarget,
  VscodeReviewIntent,
} from './host-contract.js';

const PAGE_SIZE = 25;
const MAX_REVIEW_MEMBERS = 500;

export const VSCODE_NATIVE_REVIEW_COMMANDS = {
  open: 'icomment.nativeReview.open',
  refresh: 'icomment.nativeReview.refresh',
  showHistory: 'icomment.nativeReview.showHistory',
  editBody: 'icomment.nativeReview.editBody',
  reply: 'icomment.nativeReview.reply',
  chooseMembers: 'icomment.nativeReview.chooseMembers',
  submit: 'icomment.nativeReview.submit',
  startNextRound: 'icomment.nativeReview.startNextRound',
  recover: 'icomment.nativeReview.recoverPending',
} as const;

/** @aiPurpose Supplies one target-bound borrowed session and Product action bundle to the native interaction. @aiUsage Recreate and close the view when the host increments viewEpoch; this factory never closes the borrowed session. */
export type VscodeNativeReviewBinding = {
  readonly session: VscodeProjectSession;
  readonly actions: VscodeProjectActions;
  readonly epoch: number;
};

/** @aiPurpose Gives the assembly owner an awaitable native-review cleanup handle. @aiUsage Dispose before changing the associated project/session; Product acquisition remains owned by the host. */
export type VscodeNativeReviewController = Vscode.Disposable & {
  openReview(reviewId?: ReviewId): Promise<void>;
  refresh(): Promise<void>;
  close(): Promise<void>;
};

type AnnotationFilter = Parameters<ProjectClient['listAnnotations']>[0]['filter'];
type PageState = {
  readonly filter: AnnotationFilter;
  readonly snapshotId: string;
  readonly expiresAt: string;
  readonly cursor: string | null;
  readonly items: ReadonlyArray<Annotation>;
  readonly page: number;
};
type ReviewPageState = PageState & { readonly kind: 'review' };
type CandidatePageState = PageState & { readonly kind: 'candidates' };
type AnnotationChoice = Vscode.QuickPickItem & {
  readonly itemKind: 'annotation';
  readonly annotation: Annotation;
};
type MoreChoice = Vscode.QuickPickItem & { readonly itemKind: 'more' };
type SeparatorChoice = Vscode.QuickPickItem & { readonly itemKind: 'separator' };
type ListChoice = AnnotationChoice | MoreChoice | SeparatorChoice;
type MemberOption = {
  readonly annotation: Annotation;
  readonly basis: FrozenAnnotation;
  readonly source: SourceConnection;
  readonly existing: boolean;
};
type SelectedDetail = {
  readonly token: number;
  readonly basis: FrozenAnnotation;
  annotation: Annotation;
  thread: Thread;
  comments?: Vscode.CommentThread;
  readonly documentUri: Vscode.Uri;
  historyUri?: Vscode.Uri;
};
type PendingNative = {
  [K in VscodeNativeActionOperation]: {
    readonly kind: 'native';
    readonly operation: K;
    readonly intent: VscodeNativeActionIntent<K>;
  }
}[VscodeNativeActionOperation];
type PendingReview = { readonly kind: 'review'; readonly intent: VscodeReviewIntent };
type PendingItem = PendingNative | PendingReview;
type ConfirmedMembers = {
  readonly reviewId: ReviewId;
  readonly reviewVersion: number;
  readonly observedMembers: ReadonlyArray<FrozenAnnotation>;
};

type NativeReviewClient = Pick<ProjectClient,
  'projectId' | 'actor' | 'getProject' | 'getSource' | 'getReview' | 'getResource' |
  'getAnnotation' | 'readAnnotationContext' | 'readAnnotationEvidence' | 'getThread' | 'listAnnotations'>;

function sameTarget(left: VscodeProjectTarget, right: VscodeProjectTarget): boolean {
  return left.projectId === right.projectId && left.actor.actorId === right.actor.actorId &&
    left.actor.kind === right.actor.kind && left.backend === right.backend && left.dataDir === right.dataDir;
}

function clientError(error: ClientError): string {
  if ('kind' in error && error.kind === 'domain') return error.error.message;
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') return error.message;
  return '本机项目查询失败。';
}

function sourceError(error: unknown): string {
  return error instanceof Error ? error.message : '本机审阅操作失败。';
}

function frozenBasis(annotation: Annotation): FrozenAnnotation {
  return Object.freeze({
    annotationId: annotation.annotationId,
    version: annotation.version,
    targetRevisionId: annotation.target.revisionId,
  });
}

function snapshotMembers(values: ReadonlyArray<FrozenAnnotation>): ReadonlyArray<FrozenAnnotation> {
  return Object.freeze(values.map(value => Object.freeze({
    annotationId: value.annotationId,
    version: value.version,
    targetRevisionId: value.targetRevisionId,
  })));
}

function reviewFailure(review: Review, target: VscodeProjectTarget): string | undefined {
  if (review.projectId !== target.projectId) return 'Review 不属于当前显式项目。';
  if (review.status === 'archived' || review.status === 'closed') return `此 Review 已${review.status === 'archived' ? '归档' : '关闭'}，只能读取。`;
  return undefined;
}

function pageExpired(error: ClientError): boolean {
  const message = clientError(error).toLowerCase();
  return /snapshot.*expired|expired.*snapshot|cursor.*expired|page.*expired/.test(message);
}

function actorName(message: Thread['messages'][number]): string {
  return message.author.displayName ?? message.author.actorId;
}

function reviewCaption(review: Review): string {
  return `Review ${review.reviewId} · ${review.title} · ${review.status} · v${review.version}`;
}

function cloneReview(review: Review): Review {
  return Object.freeze({ ...review, annotationIds: Object.freeze([...review.annotationIds]) });
}

function validateInitialBinding(binding: VscodeNativeReviewBinding): NativeReviewClient {
  if (!Number.isSafeInteger(binding.epoch) || binding.epoch < 0) throw new TypeError('Native Review needs the host view epoch.');
  const client = binding.session.client;
  if (client.projectId !== binding.session.target.projectId || client.actor.actorId !== binding.session.target.actor.actorId || client.actor.kind !== binding.session.target.actor.kind) {
    throw new TypeError('The borrowed Client does not match the explicit target scope.');
  }
  if (binding.session.invalidated.aborted) throw new TypeError('The borrowed project session is already invalidated.');
  return client;
}

/** @aiPurpose Registers the bounded current-Review list, exact history/current-Thread detail and Product action controls. @aiUsage Pass the currently bound session/target/actions; close this view on scope or epoch change and release only resources created here. */
export function createVscodeNativeReview(api: typeof Vscode, binding: VscodeNativeReviewBinding): VscodeNativeReviewController {
  const client = validateInitialBinding(binding);
  const target = binding.session.target;
  const lifetime = new AbortController();
  const scheme = `icomment-review-${randomUUID()}`;
  const providerEvents = new api.EventEmitter<Vscode.Uri>();
  const documents = new Map<string, string>();
  const registrations: Vscode.Disposable[] = [];
  const details = new WeakMap<Vscode.CommentThread, SelectedDetail>();
  const pending = new Map<string, PendingItem>();
  const busy = new Set<string>();
  const bodyDrafts = new Map<string, string>();
  const replyDrafts = new Map<string, string>();
  let commentController: Vscode.CommentController | undefined;
  let currentReview: Review | undefined;
  let reviewPage: ReviewPageState | undefined;
  let candidatePage: CandidatePageState | undefined;
  let candidateChoices = new Map<string, MemberOption>();
  let selectedDetail: SelectedDetail | undefined;
  let confirmedMembers: ConfirmedMembers | undefined;
  let selectionToken = 0;
  let closed = false;
  let closePromise: Promise<void> | undefined;
  const ownedTabs = new Set<string>();
  const workflow = createVscodeWorkflowReview(api, binding, () => selectedDetail?.basis);

  const active = () => !closed && !lifetime.signal.aborted && !binding.session.invalidated.aborted;
  const options: CallOptions = { signal: lifetime.signal };
  const notifyError = async (message: string) => { if (active()) await api.window.showErrorMessage(message); };
  const notifyInfo = async (message: string) => { if (active()) await api.window.showInformationMessage(message); };
  const canUseNativeHost = () => api.env.uiKind === api.UIKind.Desktop && !api.env.remoteName && api.workspace.isTrusted;

  function failIfInactive(): boolean {
    if (active()) return false;
    if (!closed) void api.window.showWarningMessage('当前 Review 项目会话已关闭或切换。');
    return true;
  }

  function ownUri(kind: 'detail' | 'history'): Vscode.Uri {
    const uri = api.Uri.from({ scheme, path: `/${kind}-${randomUUID()}.txt` });
    ownedTabs.add(uri.toString());
    return uri;
  }

  function updateDocument(uri: Vscode.Uri, text: string): void {
    documents.set(uri.toString(), text);
    providerEvents.fire(uri);
  }

  function registerCommand(command: string, run: (...args: unknown[]) => unknown): void {
    registrations.push(api.commands.registerCommand(command, async (...args: unknown[]) => {
      if (failIfInactive()) return { ok: false, error: 'session-closed' };
      try { return await run(...args); }
      catch (error) {
        const message = sourceError(error);
        await notifyError(message);
        return { ok: false, error: message };
      }
    }));
  }

  function labelResource(annotation: Annotation): string {
    return annotation.target.capturedLabel ?? `资源 ${annotation.target.resourceId}`;
  }

  function annotationListChoices(annotations: ReadonlyArray<Annotation>, next: boolean): ReadonlyArray<ListChoice> {
    const groups = new Map<string, Annotation[]>();
    for (const annotation of annotations) {
      const key = annotation.target.resourceId;
      const group = groups.get(key) ?? [];
      group.push(annotation);
      groups.set(key, group);
    }
    const choices: ListChoice[] = [];
    for (const [resourceId, values] of [...groups].sort(([left], [right]) => left.localeCompare(right))) {
      const resource = values[0];
      if (!resource) continue;
      choices.push({
        label: `${labelResource(resource)} · ${resourceId}`,
        kind: api.QuickPickItemKind.Separator,
        itemKind: 'separator',
      });
      for (const annotation of values.sort((a, b) => a.annotationId.localeCompare(b.annotationId))) {
        choices.push({
          label: annotation.body.text.split('\n', 1)[0] || '(空正文)',
          description: `${annotation.annotationId} · v${annotation.version} · ${annotation.workflow}`,
          detail: `targetRevision ${annotation.target.revisionId} · 本页仅含已保存的项目意见`,
          itemKind: 'annotation',
          annotation,
        });
      }
    }
    if (next) choices.push({
      label: '继续下一页（保持相同查询快照）',
      description: '当前页结束后明确继续；快照过期时不会自动重启。',
      itemKind: 'more',
    });
    return choices;
  }

  async function queryAnnotations(filter: AnnotationFilter, state?: PageState): Promise<QueryResult<AnnotationPage>> {
    return client.listAnnotations({
      filter,
      pageSize: PAGE_SIZE,
      ...(state?.snapshotId && state.cursor ? { page: { snapshotId: state.snapshotId, cursor: state.cursor } } : {}),
    }, options);
  }

  function isReviewMember(annotation: Annotation, review: Review): boolean {
    return annotation.projectId === target.projectId &&
      review.annotationIds.includes(annotation.annotationId) &&
      (annotation.reviewId === review.reviewId || review.status === 'draft' && !annotation.reviewId);
  }

  async function loadReviewPage(review: Review, prior?: ReviewPageState): Promise<boolean> {
    // Draft membership is stored on Review; annotation.reviewId is assigned at submit.
    const filter: AnnotationFilter = prior?.filter ?? Object.freeze(review.status === 'draft' ? {} : { reviewId: review.reviewId });
    const result = await queryAnnotations(filter, prior);
    if (!active()) return false;
    if (!result.ok) {
      const expired = prior ? pageExpired(result.error) : false;
      const action = expired ? await api.window.showWarningMessage(
        `Review 意见列表快照已过期：${clientError(result.error)}。不会用新快照替代本页。`,
        '明确重新读取此 Review',
      ) : undefined;
      if (action === '明确重新读取此 Review') await openReview(review.reviewId);
      else if (!expired) await notifyError(`无法读取 Review 意见：${clientError(result.error)}`);
      return false;
    }
    const page = result.value;
    const items = page.items.filter(annotation => isReviewMember(annotation, review));
    reviewPage = {
      kind: 'review', filter, snapshotId: page.snapshotId, expiresAt: page.expiresAt,
      cursor: page.nextCursor, items, page: prior ? prior.page + 1 : 1,
    };
    return true;
  }

  async function openReview(reviewId?: ReviewId): Promise<void> {
    if (failIfInactive()) return;
    if (!canUseNativeHost()) { await notifyError('原生 Review 仅支持本机、受信任的桌面工作区。'); return; }
    let requested = reviewId;
    if (!requested) {
      const value = await api.window.showInputBox({
        title: '输入已知 Review ID',
        prompt: `项目 ${target.projectId}；不会创建或枚举 Review。`,
        ignoreFocusOut: true,
      });
      if (value === undefined || !value.trim()) return;
      try { requested = asReviewId(value.trim()); }
      catch { await notifyError('Review ID 格式无效。'); return; }
    }
    const [reviewResult, projectResult] = await Promise.all([
      client.getReview(requested, options),
      client.getProject(options),
    ]);
    if (!active()) return;
    if (!reviewResult.ok) { await notifyError(`无法读取所选 Review：${clientError(reviewResult.error)}`); return; }
    if (!projectResult.ok) { await notifyError(`无法读取当前项目：${clientError(projectResult.error)}`); return; }
    if (projectResult.value.projectId !== target.projectId || reviewResult.value.projectId !== target.projectId) {
      await notifyError('项目或 Review scope 与当前绑定不符。');
      return;
    }
    const unavailable = reviewFailure(reviewResult.value, target);
    if (unavailable) { await notifyError(unavailable); return; }
    const previousId = currentReview?.reviewId;
    currentReview = cloneReview(reviewResult.value);
    if (previousId !== currentReview.reviewId) {
      confirmedMembers = undefined;
      await clearDetail();
    } else if (confirmedMembers && (confirmedMembers.reviewId !== currentReview.reviewId || confirmedMembers.reviewVersion !== currentReview.version)) {
      confirmedMembers = undefined;
    }
    reviewPage = undefined;
    if (!await loadReviewPage(currentReview)) return;
    await showReviewPage();
  }

  async function showReviewPage(): Promise<void> {
    const review = currentReview;
    const page = reviewPage;
    if (!active() || !review || !page) return;
    if (page.items.length === 0 && page.page === 1 && review.annotationIds.length === 0) {
      await api.window.showInformationMessage(`${reviewCaption(review)}：当前没有已保存意见。本机待确认捕获不属于 Review 成员。`);
      return;
    }
    if (page.items.length === 0 && page.cursor === null && page.page === 1) {
      await notifyError('Review 声明的成员未出现在相同查询快照中；不会隐藏或替换缺失成员。请明确重新读取。');
      return;
    }
    const choices = annotationListChoices(page.items, page.cursor !== null);
    if (!choices.length) { await notifyInfo(`${reviewCaption(review)}：此页没有可显示的已保存意见。`); return; }
    const selection = await api.window.showQuickPick(choices, {
      title: `${target.projectId} / ${reviewCaption(review)} / 意见第 ${page.page} 页`,
      placeHolder: '按资源身份分组；本机待确认捕获单列且不会进入 Review。',
      matchOnDescription: true,
      matchOnDetail: true,
      ignoreFocusOut: true,
    });
    if (!selection || !active()) return;
    if (selection.itemKind === 'more') {
      await loadReviewPage(review, page);
      if (active()) await showReviewPage();
      return;
    }
    if (selection.itemKind === 'annotation') await openOpinion(selection.annotation);
  }

  async function refresh(): Promise<void> {
    if (!currentReview) { await openReview(); return; }
    await openReview(currentReview.reviewId);
  }

  async function showHistory(detail = selectedDetail): Promise<void> {
    if (failIfInactive() || !detail) return;
    const read = await readAnnotationHistory(client, detail.basis, options);
    if (!active() || selectedDetail !== detail) return;
    if (!read.ok) {
      await notifyError(`精确历史读取失败；没有替换为当前内容：${clientError(read.error)}`);
      return;
    }
    const uri = detail.historyUri ?? ownUri('history');
    detail.historyUri = uri;
    updateDocument(uri, read.value.text);
    try {
      const document = await api.workspace.openTextDocument(uri);
      if (!active() || selectedDetail !== detail) return;
      await api.window.showTextDocument(document, { preview: false, preserveFocus: true, viewColumn: api.ViewColumn.Beside });
    } catch (error) { await notifyError(`无法显示已读取的精确历史：${sourceError(error)}`); }
  }

  function renderCurrentThread(detail: SelectedDetail): string {
    const annotation = detail.annotation;
    return [
      'iComment 原生 Review 意见详情',
      `项目：${target.projectId}`,
      `Review：${currentReview?.reviewId ?? '未选择'} · ${currentReview?.title ?? ''}`,
      `资源身份：${annotation.target.resourceId} · ${labelResource(annotation)}`,
      `意见：${detail.basis.annotationId} · 固定版本 v${detail.basis.version} · targetRevision ${detail.basis.targetRevisionId}`,
      `当前讨论：thread ${detail.thread.threadId} · current version v${detail.thread.version}`,
      '下方 Comments 展示独立读取的当前 Thread。精确历史使用“打开精确历史”命令，不从当前文件或 Thread 补齐。',
      '此虚拟文档不会写入工作区文件。',
    ].join('\n');
  }

  function refreshCommentThread(detail: SelectedDetail): void {
    const thread = detail.comments;
    if (!thread) return;
    thread.comments = detail.thread.messages.map(message => ({
      author: { name: actorName(message) },
      body: message.text,
      mode: api.CommentMode.Preview,
      contextValue: 'icomment-native-review-message',
      label: `当前讨论 · v${detail.thread.version}`,
      timestamp: new Date(message.createdAt),
    }));
    thread.label = `当前讨论 · ${detail.thread.threadId} · v${detail.thread.version}`;
    thread.canReply = false;
  }

  async function openOpinion(annotation: Annotation): Promise<void> {
    const review = currentReview;
    if (!active() || !review) return;
    if (!isReviewMember(annotation, review)) {
      await notifyError('所选意见不是当前已保存 Review 的成员。');
      return;
    }
    const token = ++selectionToken;
    await clearDetail();
    const basis = frozenBasis(annotation);
    const [threadResult, historyResult] = await Promise.all([
      client.getThread(annotation.threadId, options),
      readAnnotationHistory(client, basis, options),
    ]);
    if (!active() || token !== selectionToken || currentReview?.reviewId !== review.reviewId) return;
    if (!threadResult.ok) { await notifyError(`无法读取当前 Thread：${clientError(threadResult.error)}`); return; }
    const thread = threadResult.value;
    if (thread.projectId !== target.projectId || thread.annotationId !== annotation.annotationId || thread.threadId !== annotation.threadId) {
      await notifyError('当前 Thread 与所选意见的 scope/identity 不符。');
      return;
    }
    const uri = ownUri('detail');
    const detail: SelectedDetail = { token, basis, annotation, thread, documentUri: uri };
    selectedDetail = detail;
    updateDocument(uri, renderCurrentThread(detail));
    try {
      const document = await api.workspace.openTextDocument(uri);
      if (!active() || token !== selectionToken) return;
      const comments = commentController?.createCommentThread(uri, new api.Range(0, 0, 0, 0), []);
      if (comments) {
        comments.contextValue = 'icomment-native-review-thread';
        comments.label = `当前讨论 · ${thread.threadId} · v${thread.version}`;
        comments.canReply = false;
        detail.comments = comments;
        details.set(comments, detail);
        refreshCommentThread(detail);
      }
      await api.window.showTextDocument(document, { preview: false, viewColumn: api.ViewColumn.One });
      if (!active() || token !== selectionToken) return;
    } catch (error) { await notifyError(`无法打开原生 Review 详情：${sourceError(error)}`); return; }
    if (historyResult.ok) {
      const historyUri = ownUri('history');
      detail.historyUri = historyUri;
      updateDocument(historyUri, historyResult.value.text);
      try {
        const historyDocument = await api.workspace.openTextDocument(historyUri);
        if (active() && token === selectionToken) await api.window.showTextDocument(historyDocument, { preview: false, preserveFocus: true, viewColumn: api.ViewColumn.Beside });
      } catch (error) { await notifyError(`无法显示精确历史：${sourceError(error)}`); }
    } else {
      await notifyError(`精确历史读取失败；当前 Thread 仍单独标为 current，未使用当前内容回填：${clientError(historyResult.error)}`);
    }
    await notifyInfo(`已打开 ${annotation.annotationId} v${basis.version} 的当前讨论 v${thread.version}。历史正文与证据是另一只读视图。`);
  }

  async function clearDetail(): Promise<void> {
    await workflow.clearSelection();
    const detail = selectedDetail;
    selectedDetail = undefined;
    if (detail?.comments) detail.comments.dispose();
    if (detail) {
      const keys = [detail.documentUri.toString(), detail.historyUri?.toString()].filter((value): value is string => !!value);
      for (const key of keys) {
        documents.delete(key);
        ownedTabs.delete(key);
        const tabs = api.window.tabGroups.all.flatMap(group => group.tabs).filter(tab => tab.input instanceof api.TabInputText && tab.input.uri.toString() === key);
        if (tabs.length) await api.window.tabGroups.close(tabs, true);
      }
    }
  }

  function pendingResultText<K extends VscodeNativeActionOperation>(operation: K, outcome: VscodeActionOutcome<K>): { readonly message: string; readonly needsRecovery: boolean } {
    const result = outcome.result;
    let message: string;
    let needsRecovery = outcome.localRecord !== 'saved';
    if (result.status === 'committed') {
      message = `${operation} 已由项目确认提交。`;
      if (outcome.localRecord !== 'saved') message += ' 本机结果记录尚未确认；请查询恢复原引用。';
    } else if (result.status === 'rejected') {
      message = `${operation} 被项目拒绝：${clientError(result.error)}。`;
    } else if (result.status === 'unknown') {
      needsRecovery = true;
      message = `${operation} 的提交结果未知；必须恢复原引用 ${result.key.clientMutationId}，不可创建替代 action。`;
    } else {
      needsRecovery = true;
      message = `${operation} 的原 action 尚未得到权威结果；保留原引用并进行 query-only recovery。`;
    }
    if (outcome.recordingError) message += ` 本机记录说明：${outcome.recordingError}`;
    return { message, needsRecovery };
  }

  async function showCommandOutcome<K extends VscodeNativeActionOperation>(operation: K, outcome: VscodeActionOutcome<K>, item: PendingItem): Promise<void> {
    const text = pendingResultText(operation, outcome);
    if (text.needsRecovery) pending.set(itemReference(item), item);
    else pending.delete(itemReference(item));
    if (outcome.result.status === 'committed') await applyCommitted(item, outcome.result.receipt.value);
    if (active()) await api.window.showInformationMessage(text.message);
  }

  function itemReference(item: PendingItem): string {
    return item.kind === 'review' ? item.intent.reference : item.intent.reference;
  }

  function validateIntentTarget(item: PendingItem): boolean {
    const target = item.kind === 'review' ? item.intent.target : item.intent.target;
    return sameTarget(target, binding.session.target);
  }

  async function applyCommitted(item: PendingItem, value: unknown): Promise<void> {
    if (item.kind === 'review') {
      const review = value as Review;
      if (review.projectId !== target.projectId || review.status !== 'draft' || review.version !== 1 || review.annotationIds.length !== 0 || review.reviewId !== item.intent.review.reviewId) {
        await notifyError('Product 报告 createReview 已提交，但返回值不符合新的空 draft/v1；当前视图不会切换。');
        return;
      }
      if (currentReview?.status === 'submitted') {
        const previous = currentReview;
        currentReview = cloneReview(review);
        reviewPage = undefined;
        confirmedMembers = undefined;
        await clearDetail();
        if (active()) await api.window.showInformationMessage(`新空 Review ${review.reviewId} 已确认；已提交旧轮 ${previous.reviewId} 保持不变。`);
        if (active()) await loadReviewPage(review);
        if (active()) await showReviewPage();
      }
      return;
    }
    switch (item.operation) {
      case 'editBody': {
        const annotation = value as Annotation;
        if (annotation.projectId !== target.projectId || annotation.annotationId !== item.intent.input.annotationId || annotation.body.text !== item.intent.input.body.text) {
          await notifyError('Product 报告正文已提交，但回执与原意见/文字不匹配；不会改写当前视图。');
          return;
        }
        bodyDrafts.delete(annotation.annotationId);
        if (selectedDetail?.basis.annotationId === annotation.annotationId) {
          await notifyInfo(`正文已提交为 v${annotation.version}。当前详情仍固定在已观察版本 v${item.intent.input.expectedVersion}；请显式刷新后再看新版本。`);
        }
        break;
      }
      case 'appendMessage': {
        const thread = value as Thread;
        if (thread.projectId !== target.projectId || thread.threadId !== item.intent.input.threadId || thread.version <= item.intent.input.expectedVersion) {
          await notifyError('Product 报告回复已提交，但返回 Thread 与原 current Thread 不匹配。');
          return;
        }
        replyDrafts.delete(thread.threadId);
        if (selectedDetail?.thread.threadId === thread.threadId) {
          selectedDetail.thread = thread;
          refreshCommentThread(selectedDetail);
          updateDocument(selectedDetail.documentUri, renderCurrentThread(selectedDetail));
        }
        break;
      }
      case 'setReviewMembers': {
        const review = value as Review;
        const expected = item.intent.input.observedMembers;
        if (review.projectId !== target.projectId || review.reviewId !== item.intent.input.reviewId || review.status !== 'draft' || review.version <= item.intent.input.expectedVersion || review.annotationIds.length !== expected.length || review.annotationIds.some((id, index) => id !== expected[index]?.annotationId)) {
          confirmedMembers = undefined;
          await notifyError('Product 报告成员已提交，但回执与冻结成员集合不匹配；提交保持禁用。请读取并重新确认。');
          return;
        }
        if (currentReview?.reviewId === review.reviewId) currentReview = cloneReview(review);
        confirmedMembers = { reviewId: review.reviewId, reviewVersion: review.version, observedMembers: snapshotMembers(expected) };
        break;
      }
      case 'submitReview': {
        const submitted = value as Extract<CommandResult<'submitReview'>, { status: 'committed' }>['receipt']['value'];
        const review = submitted.review;
        if (review.projectId !== target.projectId || review.reviewId !== item.intent.input.reviewId || review.status !== 'submitted') {
          await notifyError('Product 报告 Review 已提交，但回执不匹配；旧轮仍以项目查询结果为准。');
          return;
        }
        if (currentReview?.reviewId === review.reviewId) currentReview = cloneReview(review);
        confirmedMembers = undefined;
        break;
      }
    }
  }

  async function executeNative<K extends VscodeNativeActionOperation>(
    operation: K,
    action: VscodeNativeAction<K>,
    input: VscodeNativeActionInput<K>,
    summary: string,
  ): Promise<void> {
    const gate = `prepare:${operation}`;
    if (!active() || busy.has(gate)) return;
    const confirmation = await api.window.showWarningMessage(summary, { modal: true }, `确认 ${operation}`);
    if (confirmation !== `确认 ${operation}` || !active()) return;
    busy.add(gate);
    try {
      const prepared = await action.prepare(input, options);
      if (!prepared.ok) { await notifyError(`无法固定 ${operation} action：${clientError(prepared.error)}`); return; }
      const item = { kind: 'native', operation, intent: prepared.value } as PendingItem;
      if (!validateIntentTarget(item)) { pending.set(itemReference(item), item); await notifyError('Product 准备的 action 绑定到其他原始项目；不会执行。请先选择该 action 的原项目。'); return; }
      pending.set(itemReference(item), item);
      const result = await action.execute(prepared.value.reference, options);
      if (!active()) return;
      if (!result.ok) {
        await notifyError(`${operation} 执行结果不可确认：${clientError(result.error)}。保留原引用供 query-only recovery。`);
        return;
      }
      await showCommandOutcome(operation, result.value, item);
    } finally { busy.delete(gate); }
  }

  async function editBody(threadArg?: unknown): Promise<void> {
    const detail = threadArg && typeof threadArg === 'object' ? details.get(threadArg as Vscode.CommentThread) : selectedDetail;
    if (failIfInactive() || !detail || currentReview?.status !== 'draft') return;
    const annotation = detail.annotation;
    const text = await api.window.showInputBox({
      title: `编辑意见正文 · ${annotation.annotationId} · 已观察 v${annotation.version}`,
      prompt: '自由文本；保存仅替换当前草稿正文，历史版本保持可读。',
      value: bodyDrafts.get(annotation.annotationId) ?? annotation.body.text,
      ignoreFocusOut: true,
    });
    if (text === undefined || !active() || selectedDetail !== detail) return;
    bodyDrafts.set(annotation.annotationId, text);
    await executeNative('editBody', binding.actions.native.editBody, {
      annotationId: annotation.annotationId,
      expectedVersion: annotation.version,
      body: { text },
    }, `项目 ${target.projectId}\n意见 ${annotation.annotationId}\n预期版本 v${annotation.version}\n新正文：\n${text}`);
  }

  async function reply(threadArg?: unknown): Promise<void> {
    const detail = threadArg && typeof threadArg === 'object' ? details.get(threadArg as Vscode.CommentThread) : selectedDetail;
    if (failIfInactive() || !detail || currentReview?.status !== 'draft') return;
    const thread = detail.thread;
    const text = await api.window.showInputBox({
      title: `回复当前讨论 · ${thread.threadId} · 已观察 v${thread.version}`,
      prompt: '自由文本手动评论；Thread 版本独立于历史意见版本。',
      value: replyDrafts.get(thread.threadId) ?? '',
      ignoreFocusOut: true,
    });
    if (text === undefined || !active() || selectedDetail !== detail) return;
    replyDrafts.set(thread.threadId, text);
    await executeNative('appendMessage', binding.actions.native.appendMessage, {
      threadId: thread.threadId,
      expectedVersion: thread.version,
      kind: 'comment',
      text,
    }, `项目 ${target.projectId}\n当前 Thread ${thread.threadId} · expectedVersion ${thread.version}\n手动评论：\n${text}`);
  }

  async function sourceFor(annotation: Annotation, project: Project, existing: boolean): Promise<MemberOption | undefined> {
    const basis = frozenBasis(annotation);
    const context = await client.readAnnotationContext(basis, options);
    if (!active() || !context.ok) return undefined;
    const value = context.value;
    if (value.annotation.projectId !== target.projectId || value.annotation.annotationId !== basis.annotationId || value.annotation.version !== basis.version || value.annotation.target.revisionId !== basis.targetRevisionId || value.target.revision.revisionId !== basis.targetRevisionId) return undefined;
    const sourceId = value.target.revision.sourceId;
    if (!project.sourceIds.includes(sourceId)) return undefined;
    const source = await client.getSource(sourceId, options);
    if (!active() || !source.ok || source.value.projectId !== target.projectId || source.value.sourceId !== sourceId) return undefined;
    if (!existing && (source.value.status !== 'active' || annotation.reviewId && annotation.reviewId !== currentReview?.reviewId)) return undefined;
    return { annotation, basis, source: source.value, existing };
  }

  async function currentMembers(review: Review, project: Project): Promise<ReadonlyArray<MemberOption> | undefined> {
    if (review.annotationIds.length > MAX_REVIEW_MEMBERS) {
      await notifyError(`此 Review 有 ${review.annotationIds.length} 个成员，超过本机一次明确确认上限 ${MAX_REVIEW_MEMBERS}；不会截断成员集合。`);
      return undefined;
    }
    const values = await Promise.all(review.annotationIds.map(async annotationId => {
      const result = await client.getAnnotation({ annotationId }, options);
      if (!result.ok) return { error: result.error } as const;
      const annotation = result.value;
      if (!isReviewMember(annotation, review) || annotation.annotationId !== annotationId) return { error: undefined } as const;
      const member = await sourceFor(annotation, project, true);
      return member ? { member } as const : { error: undefined } as const;
    }));
    if (!active()) return undefined;
    const invalid = values.find(value => !('member' in value));
    if (invalid) {
      const message = '当前 Review 有无法按原成员 ID/版本/来源核验的意见；成员操作被禁用，不能用最新列表悄悄替换。';
      await notifyError('error' in invalid && invalid.error ? `${message} ${clientError(invalid.error)}` : message);
      return undefined;
    }
    return values.map(value => (value as { member: MemberOption }).member);
  }

  function memberChoice(option: MemberOption, picked: boolean): AnnotationChoice {
    const annotation = option.annotation;
    return {
      label: annotation.body.text.split('\n', 1)[0] || '(空正文)',
      description: `${option.source.label} · ${option.source.sourceId} · ${annotation.annotationId} · v${option.basis.version}`,
      detail: `${annotation.target.resourceId} · targetRevision ${option.basis.targetRevisionId}${option.existing ? ' · 当前成员' : ' · 候选'}`,
      itemKind: 'annotation',
      annotation,
      picked,
    };
  }

  async function loadCandidatePage(prior?: CandidatePageState): Promise<CandidatePageState | undefined> {
    const filter: AnnotationFilter = Object.freeze({});
    const result = await queryAnnotations(filter, prior);
    if (!active()) return undefined;
    if (!result.ok) {
      const expired = !!prior && pageExpired(result.error);
      if (expired) {
        const choice = await api.window.showWarningMessage(`成员候选快照已过期：${clientError(result.error)}。不会自动替换。`, '明确重启候选读取');
        if (choice === '明确重启候选读取') await chooseMembers();
      } else await notifyError(`无法读取已保存成员候选：${clientError(result.error)}`);
      return undefined;
    }
    const page: CandidatePageState = {
      kind: 'candidates', filter, snapshotId: result.value.snapshotId, expiresAt: result.value.expiresAt,
      cursor: result.value.nextCursor, items: result.value.items, page: prior ? prior.page + 1 : 1,
    };
    return page;
  }

  async function chooseMembers(): Promise<void> {
    const review = currentReview;
    if (failIfInactive() || !review || review.status !== 'draft') return;
    const projectResult = await client.getProject(options);
    if (!projectResult.ok || projectResult.value.projectId !== target.projectId) {
      await notifyError(projectResult.ok ? '当前项目 scope 不匹配。' : `无法验证当前项目来源：${clientError(projectResult.error)}`);
      return;
    }
    const existing = await currentMembers(review, projectResult.value);
    if (!existing || !active()) return;
    const memberById = new Map(existing.map(value => [value.annotation.annotationId, value]));
    const selectedIds = new Set(existing.map(value => value.annotation.annotationId));
    candidateChoices = new Map<string, MemberOption>();
    candidatePage = undefined;
    let page = await loadCandidatePage();
    if (!page) return;
    candidatePage = page;
    let done = false;
    while (active() && !done) {
      const candidateValues = page.items.filter(annotation =>
        annotation.projectId === target.projectId &&
        (!annotation.reviewId || annotation.reviewId === review.reviewId) &&
        !memberById.has(annotation.annotationId),
      );
      const verified = await Promise.all(candidateValues.map(annotation => sourceFor(annotation, projectResult.value, false)));
      if (!active() || candidatePage !== page) return;
      for (const option of verified) if (option) candidateChoices.set(option.annotation.annotationId, option);
      const optionsById = new Map([...memberById, ...candidateChoices]);
      const choices: ListChoice[] = [];
      const groupIds = new Map<string, MemberOption[]>();
      for (const option of optionsById.values()) {
        const id = option.annotation.target.resourceId;
        const group = groupIds.get(id) ?? [];
        group.push(option);
        groupIds.set(id, group);
      }
      for (const [resourceId, values] of [...groupIds].sort(([left], [right]) => left.localeCompare(right))) {
        const first = values[0];
        if (!first) continue;
        choices.push({ label: `${labelResource(first.annotation)} · ${resourceId}`, kind: api.QuickPickItemKind.Separator, itemKind: 'separator' });
        for (const option of values) choices.push(memberChoice(option, selectedIds.has(option.annotation.annotationId)));
      }
      if (page.cursor) choices.push({ label: '加载下一页候选', description: '保持当前候选 snapshot/filter/cursor。', itemKind: 'more' });
      if (!choices.length) { await notifyInfo('此页没有已注册来源的可确认候选；本机待确认捕获不在项目查询中。'); return; }
      const selection = await api.window.showQuickPick(choices, {
        title: `明确选择 Review 成员 · ${review.reviewId} v${review.version} · 候选第 ${page.page} 页`,
        placeHolder: '勾选将保留的完整成员；来源必须已登记到当前项目。',
        canPickMany: true,
        matchOnDescription: true,
        matchOnDetail: true,
        ignoreFocusOut: true,
      });
      if (!selection || !active()) return;
      const picked = Array.isArray(selection) ? selection : [selection];
      const next = picked.some(value => value.itemKind === 'more');
      selectedIds.clear();
      for (const value of picked) if (value.itemKind === 'annotation') selectedIds.add(value.annotation.annotationId);
      if (next && page.cursor) {
        const nextPage = await loadCandidatePage(page);
        if (!nextPage) return;
        page = nextPage;
        candidatePage = page;
        continue;
      }
      done = true;
    }
    if (!active()) return;
    const order = [
      ...review.annotationIds.filter(id => selectedIds.has(id)),
      ...[...selectedIds].filter(id => !review.annotationIds.includes(id)),
    ];
    const observedOptions = order.map(id => memberById.get(id) ?? candidateChoices.get(id)).filter((value): value is MemberOption => !!value);
    if (observedOptions.length !== selectedIds.size) { await notifyError('有成员在确认前失去精确来源/版本信息；请重新读取并确认。'); return; }
    const observedMembers = snapshotMembers(observedOptions.map(value => value.basis));
    const expectedVersion = review.version;
    const summary = [
      `项目 ${target.projectId} · Review ${review.reviewId} · expectedVersion ${expectedVersion}`,
      `将保存 ${observedMembers.length} 个明确成员：`,
      ...observedOptions.map(value => `- ${value.source.label} (${value.source.sourceId}) · ${value.basis.annotationId} v${value.basis.version} · targetRevision ${value.basis.targetRevisionId}`),
      '这组 annotationId/version/targetRevisionId 将冻结并提交；并发变化要求重新读取确认。',
    ].join('\n');
    await executeNative('setReviewMembers', binding.actions.native.setReviewMembers, {
      reviewId: review.reviewId,
      expectedVersion,
      observedMembers,
    }, summary);
  }

  async function submit(): Promise<void> {
    const review = currentReview;
    const confirmed = confirmedMembers;
    if (failIfInactive() || !review || review.status !== 'draft') return;
    if (!confirmed || confirmed.reviewId !== review.reviewId || confirmed.reviewVersion !== review.version) {
      await notifyError('请先明确保存并确认完整成员集合；提交不会自动采用更新后的 Review.version 或成员。');
      return;
    }
    const observedMembers = snapshotMembers(confirmed.observedMembers);
    const input = { reviewId: review.reviewId, expectedVersion: confirmed.reviewVersion, observedMembers };
    const summary = [
      `提交 Review ${review.reviewId} · expectedVersion ${input.expectedVersion}`,
      '以下成员值与刚确认的成员保存完全一致：',
      ...observedMembers.map(value => `- ${value.annotationId} v${value.version} · targetRevision ${value.targetRevisionId}`),
      '提交与下一轮创建是两个独立 action。并发 Review/Annotation 变化不会自动替换这些值。',
    ].join('\n');
    await executeNative('submitReview', binding.actions.native.submitReview, input, summary);
  }

  async function startNextRound(): Promise<void> {
    const oldReview = currentReview;
    if (failIfInactive() || !oldReview || oldReview.status !== 'submitted') {
      if (active()) await notifyError('只有已确认提交的 Review 才能开始下一轮。');
      return;
    }
    const title = await api.window.showInputBox({ title: '新一轮 Review 标题', prompt: '自由文本；将创建一个新的空 draft/v1，不复制旧成员。', ignoreFocusOut: true });
    if (title === undefined || !title.trim() || !active() || currentReview?.reviewId !== oldReview.reviewId) return;
    const answer = await api.window.showWarningMessage(
      `已提交旧轮 ${oldReview.reviewId} 保持不变。创建新的空 Review？\n标题：${title.trim()}`,
      { modal: true }, '准备新空 Review',
    );
    if (answer !== '准备新空 Review' || !active()) return;
    const prepared = await binding.actions.review.prepare({ title: title.trim() }, options);
    if (!prepared.ok) { await notifyError(`无法固定新 Review action：${clientError(prepared.error)}`); return; }
    const item: PendingReview = { kind: 'review', intent: prepared.value };
    if (!validateIntentTarget(item)) { pending.set(itemReference(item), item); await notifyError('新 Review intent 绑定到其他原始项目；不会执行。'); return; }
    const review = prepared.value.review;
    if (review.projectId !== target.projectId || review.title !== title.trim() || review.status !== 'draft' || review.version !== 1 || review.annotationIds.length !== 0 || review.submittedSnapshot || review.submittedAt || review.submittedBy) {
      pending.set(itemReference(item), item);
      await notifyError('Product 准备的新 Review 不符合本项目空 draft/v1；不会执行。');
      return;
    }
    const confirm = await api.window.showWarningMessage(
      `Product 已固定新空 Review：${review.reviewId}\n标题：${review.title}\n创建时间：${review.createdAt}\nactor：${review.createdBy.actorId}\n旧轮 ${oldReview.reviewId} 仍为已提交。`,
      { modal: true }, '确认创建新一轮',
    );
    if (confirm !== '确认创建新一轮' || !active() || currentReview?.reviewId !== oldReview.reviewId) {
      pending.set(itemReference(item), item);
      await notifyInfo(`新 Review ${review.reviewId} 保持 prepared；未提交创建 action。可从原引用恢复/继续。`);
      return;
    }
    pending.set(itemReference(item), item);
    const result = await binding.actions.review.execute(item.intent.reference, options);
    if (!active()) return;
    if (!result.ok) { await notifyError(`新 Review 创建结果不可确认：${clientError(result.error)}；保留原引用。`); return; }
    const visible = result.value.result;
    if (visible.status === 'committed') {
      const created = visible.receipt.value;
      if (created.projectId !== target.projectId || created.reviewId !== review.reviewId || created.status !== 'draft' || created.version !== 1 || created.annotationIds.length !== 0) {
        await notifyError('Product 报告新 Review 已提交，但返回值不符合空 draft/v1；不会切换当前视图。');
        return;
      }
      pending.delete(itemReference(item));
      await applyCommitted(item, created);
    } else {
      pending.set(itemReference(item), item);
      const message = visible.status === 'rejected'
        ? `新一轮被明确拒绝：${clientError(visible.error)}。旧轮保持已提交。`
        : `新一轮创建结果未知；旧轮 ${oldReview.reviewId} 仍已提交。只可恢复原引用 ${item.intent.reference}。`;
      await api.window.showInformationMessage(message);
    }
  }

  async function editWithModalThread(thread?: Vscode.CommentThread): Promise<void> { await editBody(thread); }
  async function replyWithModalThread(thread?: Vscode.CommentThread): Promise<void> { await reply(thread); }

  async function discoverPending(): Promise<ReadonlyArray<PendingItem>> {
    const results = await Promise.all([
      binding.actions.review.listPending(options),
      binding.actions.native.editBody.listPending(options),
      binding.actions.native.appendMessage.listPending(options),
      binding.actions.native.setReviewMembers.listPending(options),
      binding.actions.native.submitReview.listPending(options),
    ]);
    if (!active()) return [];
    const values: PendingItem[] = [];
    const [reviewResult, editResult, replyResult, membersResult, submitResult] = results;
    if (reviewResult.ok) values.push(...reviewResult.value.map(intent => ({ kind: 'review', intent } as const)));
    else await notifyError(`无法发现 createReview 待恢复项：${clientError(reviewResult.error)}`);
    const nativeResults = [
      ['editBody', editResult], ['appendMessage', replyResult], ['setReviewMembers', membersResult], ['submitReview', submitResult],
    ] as const;
    for (const [operation, result] of nativeResults) {
      if (!result.ok) { await notifyError(`无法发现 ${operation} 待恢复项：${clientError(result.error)}`); continue; }
      for (const intent of result.value) values.push({ kind: 'native', operation, intent } as PendingItem);
    }
    // A saved Product outcome may leave listPending before its carrier response
    // reaches this view. Keep that original reference available for query-only recovery.
    const merged = new Map([...pending].filter(([, item]) => validateIntentTarget(item)));
    for (const item of values) {
      const reference = itemReference(item);
      if (!merged.has(reference)) merged.set(reference, item);
      if (!pending.has(reference)) pending.set(reference, item);
    }
    return [...merged.values()];
  }

  function pendingLabel(item: PendingItem): string {
    if (item.kind === 'review') return `createReview · ${item.intent.review.reviewId} · ${item.intent.dispatch}`;
    return `${item.operation} · ${item.intent.operation} · ${item.intent.dispatch}`;
  }

  async function recoverItem(item: PendingItem): Promise<void> {
    if (!active()) return;
    if (!validateIntentTarget(item)) {
      await notifyError(`原 action 属于项目 ${item.intent.target.projectId}。请先通过主机选择该原始目标；当前项目不会代为恢复。`);
      return;
    }
    const reference = itemReference(item);
    const confirm = await api.window.showWarningMessage(
      `只查询原 action receipt，不会重新派发，也不会生成新 mutation。\n${pendingLabel(item)}\n原引用：${reference}`,
      { modal: true }, '只查询原结果',
    );
    if (confirm !== '只查询原结果' || !active() || busy.has(`recover:${reference}`)) return;
    busy.add(`recover:${reference}`);
    try {
      if (item.kind === 'review') {
        const result = await binding.actions.review.recover(reference as VscodeReviewIntent['reference'], options);
        if (!active()) return;
        if (!result.ok) { await notifyError(`原 createReview 结果仍不可查询：${clientError(result.error)}；保留原引用。`); return; }
        if (result.value.result.status === 'committed') {
          const created = result.value.result.receipt.value;
          await applyCommitted(item, created);
          if (created.status === 'draft' && created.version === 1 && created.annotationIds.length === 0) pending.delete(reference);
        } else {
          const status = result.value.result.status;
          await api.window.showInformationMessage(status === 'rejected' ? `原 createReview 已明确拒绝；旧 Review 不变。` : `原 createReview 仍未确认；保留同一引用。`);
          if (status === 'rejected') pending.delete(reference);
        }
        return;
      }
      await recoverNative(item);
    } finally { busy.delete(`recover:${reference}`); }
  }

  async function recoverNative(item: PendingNative): Promise<void> {
    const reference = item.intent.reference;
    let result: QueryResult<VscodeActionOutcome<VscodeNativeActionOperation>>;
    switch (item.operation) {
      case 'editBody': result = await binding.actions.native.editBody.recover(reference, options); break;
      case 'appendMessage': result = await binding.actions.native.appendMessage.recover(reference, options); break;
      case 'setReviewMembers': result = await binding.actions.native.setReviewMembers.recover(reference, options); break;
      case 'submitReview': result = await binding.actions.native.submitReview.recover(reference, options); break;
    }
    if (!active()) return;
    if (!result.ok) { await notifyError(`${item.operation} 的原 action 仍不可查询：${clientError(result.error)}；同一引用保留。`); return; }
    const outcome = result.value as VscodeActionOutcome<typeof item.operation>;
    await showCommandOutcome(item.operation, outcome, item);
  }

  async function recoverPending(): Promise<void> {
    if (failIfInactive()) return;
    const values = await discoverPending();
    if (!active()) return;
    const current = values.filter(validateIntentTarget);
    const foreign = values.length - current.length;
    if (!current.length) {
      await notifyInfo(foreign ? `${foreign} 个待恢复 action 属于其他原始目标；请由主机先选择对应项目。当前本机待确认捕获队列是另一种状态。` : '当前 Product Review action 队列没有待恢复项；本机待确认捕获队列单独显示。');
      return;
    }
    const choices = current.map(item => ({ label: pendingLabel(item), description: item.intent.target.projectId, detail: itemReference(item), item }));
    const chosen = await api.window.showQuickPick(choices, { title: `${target.projectId} · Product action 恢复`, placeHolder: '选择原引用；此路径仅查询，不重发 action。', ignoreFocusOut: true });
    if (chosen) await recoverItem(chosen.item);
  }

  function registerAll(): void {
    commentController = api.comments.createCommentController('icomment-native-review', 'iComment 原生 Review');
    commentController.options = { prompt: '这是单独读取的当前 Thread；请用“回复当前讨论”执行版本确认。', placeHolder: '自由文本手动评论' };
    registrations.push(api.workspace.registerTextDocumentContentProvider(scheme, {
      onDidChange: providerEvents.event,
      provideTextDocumentContent(uri) { return documents.get(uri.toString()) ?? '此 iComment Review 视图已释放。'; },
    }));
    registrations.push(api.workspace.onDidCloseTextDocument(document => {
      const key = document.uri.toString();
      if (!ownedTabs.has(key)) return;
      ownedTabs.delete(key);
      documents.delete(key);
      if (selectedDetail?.documentUri.toString() === key || selectedDetail?.historyUri?.toString() === key) {
        if (selectedDetail.comments) selectedDetail.comments.dispose();
        selectedDetail = undefined;
        ++selectionToken;
        void workflow.clearSelection();
      }
    }));
    registrations.push(api.workspace.onDidChangeWorkspaceFolders(() => { void close(); }));
    binding.session.invalidated.addEventListener('abort', invalidate, { once: true });
    registerCommand(VSCODE_NATIVE_REVIEW_COMMANDS.open, async (reviewId?: unknown) => {
      await openReview(typeof reviewId === 'string' ? asReviewId(reviewId) : undefined);
    });
    registerCommand(VSCODE_NATIVE_REVIEW_COMMANDS.refresh, () => refresh());
    registerCommand(VSCODE_NATIVE_REVIEW_COMMANDS.showHistory, (thread?: unknown) => showHistory(thread && typeof thread === 'object' ? details.get(thread as Vscode.CommentThread) : selectedDetail));
    registerCommand(VSCODE_NATIVE_REVIEW_COMMANDS.editBody, (thread?: unknown) => editWithModalThread(thread as Vscode.CommentThread | undefined));
    registerCommand(VSCODE_NATIVE_REVIEW_COMMANDS.reply, (thread?: unknown) => replyWithModalThread(thread as Vscode.CommentThread | undefined));
    registerCommand(VSCODE_NATIVE_REVIEW_COMMANDS.chooseMembers, () => chooseMembers());
    registerCommand(VSCODE_NATIVE_REVIEW_COMMANDS.submit, () => submit());
    registerCommand(VSCODE_NATIVE_REVIEW_COMMANDS.startNextRound, () => startNextRound());
    registerCommand(VSCODE_NATIVE_REVIEW_COMMANDS.recover, () => recoverPending());
  }

  registerAll();

  async function close(): Promise<void> {
    if (closePromise) return closePromise;
    closed = true;
    lifetime.abort();
    ++selectionToken;
    const detail = selectedDetail;
    selectedDetail = undefined;
    detail?.comments?.dispose();
    commentController?.dispose();
    for (const registration of registrations) registration.dispose();
    providerEvents.dispose();
    const keys = [...ownedTabs];
    ownedTabs.clear();
    documents.clear();
    pending.clear();
    bodyDrafts.clear();
    replyDrafts.clear();
    const owned = new Set(keys);
    const tabs = api.window.tabGroups.all.flatMap(group => group.tabs).filter(tab => tab.input instanceof api.TabInputText && owned.has(tab.input.uri.toString()));
    binding.session.invalidated.removeEventListener('abort', invalidate);
    closePromise = Promise.all([workflow.close(), tabs.length ? api.window.tabGroups.close(tabs, true) : Promise.resolve()]).then(() => undefined);
    return closePromise;
  }

  function invalidate(): void { void close(); }

  const controller: VscodeNativeReviewController = {
    openReview,
    refresh,
    close,
    dispose() { void close(); },
  };
  return controller;
}
