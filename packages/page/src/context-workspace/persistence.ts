/** Origin-local CAS storage; malformed data stays untouched. Subject previews never access storage. */
import {validatePromptDraft, validatePromptContent, type ContextComposerPersistence, type PromptDraft, type DraftRequest, type DraftReply} from '../feedback-ui/context-composer/local.js';
import {createIdeaStore, createMemoryIdeaStore, type IdeaPersistence} from '../feedback-ui/ideas/index.js';
import {createPageIdeaStorage} from './idea-storage.js';
export const CONTEXT_DRAFT_KEY = 'harness:inspection-page:context-draft:1';
/** A host may borrow a shared store; the default remains confined to this origin. */
export function createPageIdeaPersistence(document: Document, persistent = true, key = CONTEXT_DRAFT_KEY, adoptSingle = true): IdeaPersistence {
  if (!persistent) return createMemoryIdeaStore();
  const libraryKey = `${key}:ideas:1`, window = document.defaultView!;
  const store = createIdeaStore(createPageIdeaStorage(document, libraryKey, adoptSingle ? key : undefined));
  return {...store, onLegacyChange(listener) {
    const changed = (event: StorageEvent) => {
      try {
        if (event.storageArea === window.localStorage && (event.key === null || event.key === libraryKey || adoptSingle && event.key === key)) listener();
      } catch { /* A revoked Document cannot read its storage. */ }
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }};
}
export type FeedbackDraftScope = {serverId: string; spaceId: string; actorId: string; endpoint?: string | null};
/** Destination identity is separate from the legacy global draft and filesystem paths. */
export function feedbackDraftKey(scope: FeedbackDraftScope): string {
  if (![scope.serverId, scope.spaceId, scope.actorId].every(value => typeof value === 'string' && value.length > 0)) throw new TypeError('Feedback draft requires admitted server, space and actor');
  if (scope.endpoint != null && (typeof scope.endpoint !== 'string' || scope.endpoint.length === 0)) throw new TypeError('Feedback draft endpoint must be a non-empty string');
  const identity = [scope.serverId, scope.spaceId, scope.actorId];
  // Keep legacy/in-process storage readable. Endpoint-bound data never silently migrates that authority.
  return scope.endpoint == null ? `harness:inspection-page:feedback-draft:1:${JSON.stringify(identity)}`
    : `harness:inspection-page:feedback-draft:2:${JSON.stringify([scope.endpoint, ...identity])}`;
}
const empty = (): PromptDraft => ({revision: 0, body: '', references: [], nextId: 1});
export function createContextPersistence(document: Document, persistent = true, key = CONTEXT_DRAFT_KEY): ContextComposerPersistence {
  let memory = empty();
  function perform(message: DraftRequest): DraftReply {
    try {
      let draft = memory;
      if (persistent) {
        const raw = document.defaultView!.localStorage.getItem(key);
        if (raw !== null) {
          draft = JSON.parse(raw) as PromptDraft;
          validatePromptDraft(draft);
        } else draft = empty();
      }
      if (message.operation === 'read-draft') return {ok: true, draft: structuredClone(draft)};
      if (message.expectedRevision !== draft.revision) return {ok: false, conflict: true, error: '草稿已在其他页面修改，请加载核对。'};
      const content = message.operation === 'new-draft' ? empty() : message.content;
      validatePromptContent(content);
      const next: PromptDraft = {...(content.title?.trim() ? {title: content.title.trim()} : {}), body: content.body,
        ...(content.commentId ? {commentId: content.commentId} : {}), ...(content.comments ? {comments: structuredClone(content.comments)} : {}),
        references: structuredClone(content.references), ...(content.images?.length ? {images: structuredClone(content.images)} : {}),
        ...(content.resources?.length ? {resources: structuredClone(content.resources)} : {}), nextId: content.nextId, revision: draft.revision + 1};
      if (!Number.isSafeInteger(next.revision)) throw new Error('草稿修订号超出范围');
      if (persistent) document.defaultView!.localStorage.setItem(key, JSON.stringify(next));
      else memory = next;
      return {ok: true, draft: structuredClone(next)};
    } catch {
      return {ok: false, error: '本地草稿无法读取或保存；原存储未被清除，请先复制当前内容。'};
    }
  }
  let pending: Promise<unknown> = Promise.resolve();
  async function request(message: DraftRequest): Promise<DraftReply> {
    if (!persistent || message.operation === 'read-draft') return perform(message);
    const locks = document.defaultView?.navigator.locks;
    if (!locks) return {ok: false, error: '当前浏览器不支持安全的跨页草稿保存，请复制或导出。'};
    try {return await locks.request(key, () => perform(message));}
    catch {return {ok: false, error: '未能取得草稿保存锁，请复制或导出。'};}
  }
  return {request(message) {
    const next = pending.then(() => request(message));
    pending = next.catch(() => undefined);
    return next;
  }};
}
