/** Retain the original uploads and byte-free Feedback request, arming each effect before dispatch. */
import {pageFeedbackChanged} from './page-marker-events.js';
import type {FeedbackAttachmentUploadResult, FeedbackSubmitInput} from '@dancingai/api/feedback';
import {createFeedbackServiceAdapter, type FeedbackUpload} from '../feedback-ui/context-composer/service/index.js';
import {validatePromptContent, type CompositionSubmitResult, type PromptContent} from '../feedback-ui/context-composer/index.js';
import {sameJson} from '../feedback-ui/context-composer/model.js';
import type {CopyMaterial} from '../feedback-ui/context-composer/handoff.js';
import type {ReferenceImageDraft} from '@dancingai/inspection-contracts/protocol';
import {feedbackDraftKey, type FeedbackDraftScope} from '../context-workspace/persistence.js';
import {pageSessionId} from '../feedback-session/identity.js';
import type {PageServiceFeedbackOptions} from './contracts.js';
import {readFeedbackSourceBuild, readFeedbackSourceDestination} from './source-positions.js';
import {attachmentByteLength, decodeAttachmentBytes, matchesAttachmentDigest} from './attachment-bytes.js';
import {canUploadAttachment, matchesUpload, type UploadReceipt} from './upload.js';
import {createSubmissionJournal, type JournalEntry} from './journal.js';

type Upload = FeedbackUpload & ({state: 'waiting' | 'unknown'} | {state: 'saved'; attachment: UploadReceipt} | {state: 'not-found' | 'refused'});
export type ServiceAttempt = {
  original: FeedbackSubmitInput; content: PromptContent; contents: PromptContent[];
  /** While present, the original contains upload slots and HAS NOT been dispatched. */
  uploads?: Upload[]; hostMaterials?: CopyMaterial[]; result?: CompositionSubmitResult;
};
export type ServiceAttemptMemory = Map<string, JournalEntry<ServiceAttempt>>;
type Parked = {scope: FeedbackDraftScope; attempt: ServiceAttempt};
const parkedMemory = new WeakMap<ServiceAttemptMemory, Map<string, JournalEntry<Parked[]>>>();
const terminal = (result?: CompositionSubmitResult) => result?.state === 'saved' || result?.state === 'failed';
const failed = (message: string) => ({state: 'failed' as const, message});
const unknown = (message = '原提交结果待核对，不会重新发送。') => ({state: 'unknown' as const, message});
const uploadUnknown = () => unknown('附件上传结果待核对，反馈尚未发送。');
const materialsOf = (images: readonly ReferenceImageDraft[]) => images.map(image => ({name: image.name, mediaType: image.mediaType, bytesBase64: image.base64}));

export function createServiceSubmission(options: PageServiceFeedbackOptions, document: Document, spaceId: string, persistent: boolean, memory: ServiceAttemptMemory = new Map()) {
  const {client} = options, discovery = client.discovery;
  const scope: FeedbackDraftScope = {serverId: discovery.server.id, spaceId, actorId: discovery.actor.id, endpoint: discovery.endpoint};
  const profile = discovery.profile;
  const adapter = createFeedbackServiceAdapter({client, serverId: scope.serverId, spaceId});
  const journal = createSubmissionJournal<ServiceAttempt>(document, feedbackDraftKey(scope), persistent ? undefined : memory);
  const archiveMemory = parkedMemory.get(memory) ?? new Map<string, JournalEntry<Parked[]>>();
  parkedMemory.set(memory, archiveMemory);
  const archive = createSubmissionJournal<Parked[]>(document, feedbackDraftKey(scope) + ':parked', persistent ? undefined : archiveMemory);
  let entry: JournalEntry<ServiceAttempt> | undefined, blocked = false, loading = true, pending = false, disposed = false;
  const listeners = new Set<() => void>();
  let version = 0;
  const publish = () => {version++; listeners.forEach(listener => listener());};
  const current = () => !disposed && options.isCurrent() && client.discovery.endpoint === scope.endpoint &&
    client.discovery.profile === profile && client.discovery.server.id === scope.serverId && client.discovery.actor.id === scope.actorId &&
    client.discovery.spaces.some(space => space.id === spaceId);
  const unsubscribe = options.subscribe(publish);

  async function read() {
    const saved = await journal.read();
    if (!saved) return;
    validate(saved.value);
    return saved;
  }
  function validate(value: ServiceAttempt) {
    adapter.validateOriginal(value.original);
    if (!Array.isArray(value.contents) || value.contents.length !== value.original.conversations.length || !sameJson(value.contents[0], value.content)) throw new Error('原批次记录损坏。');
    value.contents.forEach(validatePromptContent);
    if (value.uploads) {
      const ids = value.original.conversations.flatMap(item => item.comments.flatMap(comment => (comment.attachmentRefs ?? []).map(ref => ref.resourceId)));
      if (!ids.length || ids.length !== value.uploads.length || new Set(ids).size !== ids.length ||
        value.uploads.some((item, index) => ids[index] !== item.requestId || !['waiting','unknown','not-found','refused','saved'].includes(item.state) ||
          attachmentByteLength(item.bytesBase64) !== item.byteLength || (item.state === 'saved' && !matchesUpload(
            {state: 'saved', serverId: scope.serverId, spaceId, requestId: item.requestId, attachment: item.attachment}, scope.serverId, {...item, spaceId})))) throw new Error('原上传记录损坏。');
      if (value.result && (value.result.state !== 'failed' && value.result.state !== 'unknown' || typeof value.result.message !== 'string' || value.result.receipt)) throw new Error('原上传阶段记录损坏。');
    } else if (value.result) adapter.validateResult(value.original, value.result);
  }
  const ready = read().then(value => {entry = value;}, () => {blocked = true;}).finally(() => {loading = false; publish();});
  async function save(value: ServiceAttempt | undefined) {
    entry = await journal.replace(entry, value);
    publish();
  }

  async function settle(original: FeedbackSubmitInput, result: CompositionSubmitResult): Promise<CompositionSubmitResult> {
    if (!current()) return unknown();
    try {
      entry = await read();
      if (!entry || entry.value.uploads || !sameJson(entry.value.original, original) || !current()) return unknown();
      result = adapter.reconcile(entry.value.result, result);
      await save({...entry.value, result});
      if (current() && (result.state === 'saved' || result.state === 'partial')) {
        const window = document.defaultView;
        if (window) window.dispatchEvent(new window.Event(pageFeedbackChanged));
      }
      return current() ? result : unknown();
    } catch {
      // Durability failed after dispatch. Preserve a visible partial receipt and
      // leave the committed original in place for a fresh reader.
      blocked = true;
      if (entry) entry = {...entry, value: {...entry.value, result: result.state === 'partial' ? result : unknown()}};
      publish();
      return result.state === 'partial' ? result : unknown();
    }
  }
  function uploadStatus(attempt: ServiceAttempt): CompositionSubmitResult {
    return attempt.result ?? (attempt.uploads ? uploadUnknown() : unknown());
  }
  function recordedUpload(item: Upload, result?: FeedbackAttachmentUploadResult): Upload {
    if (!result || !matchesUpload(result, scope.serverId, {...item, spaceId}) || result.state === 'unknown') return {...item, state: 'unknown'};
    return result.state === 'saved' ? {...item, state: 'saved', attachment: result.attachment} : {...item, state: 'refused'};
  }
  async function dispatch(attempt: ServiceAttempt): Promise<CompositionSubmitResult> {
    const {uploads, original, hostMaterials: _hostMaterials, result: _result, ...draft} = attempt;
    let final = original;
    if (uploads) {
      const items = [...uploads];
      for (const [index, item] of uploads.entries()) {
        if (item.state === 'saved') continue;
        if (item.state !== 'waiting' || !current() || !canUploadAttachment(client, spaceId)) return uploadUnknown();
        const bytes = decodeAttachmentBytes(item.bytesBase64);
        items[index] = {...item, state: 'unknown'};
        await save({...attempt, uploads: items, result: uploadUnknown()});
        if (!current() || !canUploadAttachment(client, spaceId)) return uploadUnknown();
        const reply = await client.uploadAttachment({spaceId, requestId: item.requestId, name: item.name, mediaType: item.mediaType, bytes}).catch(() => undefined);
        if (!current()) return uploadUnknown();
        items[index] = recordedUpload(item, reply);
        const state = items[index].state;
        if (state !== 'saved') {
          const failure = state === 'refused' && reply?.state === 'refused' ? failed(`附件 ${item.name} 未上传；反馈尚未发送。${reply.message}`) : uploadUnknown();
          await save({...attempt, uploads: items, result: failure});
          return failure;
        }
        await save({...attempt, uploads: items, result: uploadUnknown()});
      }
      const references = new Map(items.flatMap(item => item.state === 'saved' ? [[item.requestId, item.attachment.resourceId] as const] : []));
      final = {...original, conversations: original.conversations.map(conversation => ({...conversation, comments: conversation.comments.map(comment =>
        comment.attachmentRefs ? {...comment, attachmentRefs: comment.attachmentRefs.map(ref => ({resourceId: references.get(ref.resourceId)!}))} : comment)}))};
      adapter.validateOriginal(final);
    }
    if (!current() || !canUploadAttachment(client, spaceId)) return failed('反馈连接已变化，尚未发送。');
    // This commit is the only transition from upload recovery to feedback lookup.
    await save({...draft, original: final});
    if (!current() || !canUploadAttachment(client, spaceId)) return unknown();
    return settle(final, await adapter.submit(final));
  }

  async function submitMany(contents: readonly PromptContent[], images: readonly ReferenceImageDraft[] = []): Promise<CompositionSubmitResult> {
    const preparedContents = structuredClone([...contents]), hostMaterials = materialsOf(images);
    await ready;
    if (!current() || blocked || !canUploadAttachment(client, spaceId)) return failed('反馈服务未开放附件上传和提交，或原提交记录不可用。草稿保留。');
    if (pending) return entry ? uploadStatus(entry.value) : unknown();
    pending = true; publish();
    try {
      entry = await read();
      if (!current()) return failed('反馈连接已变化，尚未发送。');
      const retained = entry?.value;
      if (retained) {
        if (!terminal(retained.result)) return uploadStatus(retained);
        if (sameJson(retained.contents, preparedContents)) {
          if (retained.result?.state === 'saved') return retained.result;
          if (retained.uploads?.every(item => item.state === 'waiting' || item.state === 'saved') && sameJson(retained.hostMaterials ?? [], hostMaterials)) return await dispatch(retained);
        }
      }
      let next: ServiceAttempt;
      try {
        const plan = adapter.prepareMany({requestId: pageSessionId(document), sourceBuild: readFeedbackSourceBuild(document),
          sourceDestination: readFeedbackSourceDestination(document), contents: preparedContents,
          target: {kind: 'url', ref: document.URL}, attachments: hostMaterials});
        next = {original: plan.original, content: preparedContents[0]!, contents: preparedContents,
          ...(plan.uploads.length ? {uploads: plan.uploads.map(item => ({...item, state: 'waiting'})), hostMaterials} : {})};
      } catch (error) {return failed(error instanceof Error ? error.message : '原稿或附件不可提交。');}
      if (next.uploads) await save(next);
      return await dispatch(next);
    } catch {
      // A failed write cannot authorize the next effect; the previous committed record is retained.
      blocked = true; publish();
      return entry && !terminal(entry.value.result) ? uploadStatus(entry.value) : failed('无法保留新请求，草稿未清除；请重新打开核对。');
    } finally {pending = false; publish();}
  }

  async function recover(content?: PromptContent): Promise<CompositionSubmitResult> {
    await ready;
    if (!current() || blocked || pending) return unknown();
    pending = true; publish();
    try {
      entry = await read();
      const retained = entry?.value;
      if (!retained || !current()) return unknown();
      if (content && !sameJson(content, retained.content)) return terminal(retained.result) ? failed('上一条已确认；当前内容尚未发送。') : unknown();
      if (!retained.uploads) return settle(retained.original, await adapter.recover(retained.original));
      if (terminal(retained.result)) return uploadStatus(retained);
      const observed = await recoverUploads(retained);
      if (!current()) return uploadUnknown();
      await save(observed);
      return uploadStatus(observed);
    } catch {blocked = true; publish(); return unknown();}
    finally {pending = false; publish();}
  }
  async function recoverUploads(retained: ServiceAttempt, signal?: AbortSignal, parked = false): Promise<ServiceAttempt> {
    const uploads = [...retained.uploads!];
    for (const [index, item] of uploads.entries()) {
      if (item.state !== 'unknown') continue;
      const lookup = await client.lookupAttachmentUpload({spaceId, requestId: item.requestId}, ...(signal ? [{signal}] : [])).catch(() => undefined);
      if (!current() || signal?.aborted) return retained;
      if (lookup?.state === 'found') {
        const possible = recordedUpload(item, lookup.result);
        if (possible.state !== 'saved' || await matchesAttachmentDigest(decodeAttachmentBytes(item.bytesBase64), possible.attachment.sha256, document.defaultView!.crypto.subtle)) uploads[index] = possible;
      }
      if (lookup?.state === 'not-found') uploads[index] = {...item, state: 'not-found'};
    }
    const result = uploads.some(item => item.state === 'unknown') ? uploadUnknown()
      : parked ? failed('附件核对已结束；此反馈没有发送。')
      : uploads.some(item => item.state === 'refused' || item.state === 'not-found')
        ? failed('原附件未获保存确认，反馈尚未发送。再次点击提交将建立新请求；旧上传不会自动重发。')
        : failed('已核对原附件，反馈尚未发送。再次点击提交可继续。');
    return {...retained, uploads, result};
  }

  async function park(): Promise<boolean> {
    await ready;
    if (disposed || blocked || pending || !entry || terminal(entry.value.result)) return false;
    pending = true; publish();
    try {
      entry = await read();
      if (!entry || terminal(entry.value.result)) return false;
      const prior = await archive.read(), attempt = entry.value;
      const items = prior?.value ?? [];
      await archive.replace(prior, [...items.filter(item => item.attempt.original.requestId !== attempt.original.requestId), {scope, attempt}]);
      await save(undefined);
      return true;
    } catch {return false;}
    finally {pending = false; publish();}
  }
  const parked = {
    async list() {
      return (await archive.read())?.value.filter(item => sameJson(item.scope, scope)).map(({attempt}) => {
        validate(attempt);
        return {id: attempt.original.requestId, title: attempt.content.title || attempt.content.body.trim().slice(0, 80) || '附材料的反馈',
          content: structuredClone(attempt.contents), result: uploadStatus(attempt)};
      }) ?? [];
    },
    async lookup(id: string, signal: AbortSignal) {
      signal.throwIfAborted();
      if (!current()) throw Error('请连接原项目后核对。');
      const prior = await archive.read();
      const item = prior?.value.find(item => sameJson(item.scope, scope) && item.attempt.original.requestId === id);
      if (!prior || !item || !current()) throw Error('原请求不可用。');
      validate(item.attempt);
      const attempt = terminal(item.attempt.result) ? item.attempt : item.attempt.uploads ? await recoverUploads(item.attempt, signal, true)
        : {...item.attempt, result: adapter.reconcile(item.attempt.result, await adapter.recover(item.attempt.original, signal))};
      signal.throwIfAborted();
      if (!current()) throw Error('原项目连接已变化。');
      await archive.replace(prior, prior.value.map(row => row === item ? {...row, attempt} : row));
      return uploadStatus(attempt);
    },
  };
  return {
    scope, ready,
    subscribe(listener: () => void) {listeners.add(listener); return () => {listeners.delete(listener);};},
    getSnapshot: () => version,
    state: () => ({attempt: entry?.value, blocked, pending: loading || pending, current: current()}),
    submit: (content: PromptContent, images?: readonly ReferenceImageDraft[]) => submitMany([content], images),
    submitMany, recover, park, parked,
    dispose() {disposed = true; unsubscribe(); listeners.clear();},
  };
}
