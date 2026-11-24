/** @aiPurpose Supply the complete Feedback workspace through native schemas and canonical domain objects in an isolated, resettable controlled host. */
import {feedbackServiceContract as contract, type FeedbackClient, type FeedbackRequestLookup, type FeedbackSubmitInput, type FeedbackReplyInput, type FeedbackStatusInput, type FeedbackHandlingInput, type FeedbackDecisionInput, type FeedbackHandlingResult, type FeedbackMutationResult, type FeedbackSubmissionResult, type FeedbackAttachmentUploadResult, type FeedbackAttachmentReference, type FeedbackAttachments} from '@dancingai/api/feedback';
import {FeedbackAnnotationState, FeedbackConversation, FeedbackSubmission, canonicalJson, checkCurrentRecord, type CurrentRecord, type CurrentDocumentReader} from '@dancingai/feedback/model';
import {annotationRecordSchema, currentRecordSchema, resourceRecordSchema, jsonSchema} from '@dancingai/feedback/contract/schemas';
import {composeCurrentFeedbackDecisions} from '@dancingai/feedback/decisions';
import {createFeedbackWriteLane, discussionRoot, nextReplyNumber, type CurrentFileResources} from '@dancingai/feedback/service';
import {createContextMock} from '../contexts/context-mock';
import {createFeedbackFixture, type FeedbackFixture} from './feedback-fixture';
import type {FeedbackSource} from './feedback-view.contract';

/** @aiPurpose Publish controlled host choices once. @aiUsage These are preview controls, not domain statuses or service procedures. */
export const FEEDBACK_MOCK_SCENARIOS = ['default', 'readonly', 'missing', 'unknown', 'partial', 'refused'] as const;
export type FeedbackMockScenario = typeof FEEDBACK_MOCK_SCENARIOS[number];
export type FeedbackMockCall = {method: keyof typeof contract | 'uploadAttachment' | 'lookupAttachmentUpload'; input: unknown; generation: number};
type Receipt = Extract<FeedbackRequestLookup, {state: 'found'}>['result'];
type Journal = {method: string; signature: string; result: Receipt};
export type FeedbackMock = FeedbackSource & {
  readonly admission: FeedbackSource; readonly fixture: FeedbackFixture; readonly calls: readonly FeedbackMockCall[];
  readonly scenario: FeedbackMockScenario; reset(scenario?: FeedbackMockScenario): void; dispose(): void;
};
const stamp = '2026-11-16T16:00:00.000Z';
const coverage = {selection: {include: ['**'], exclude: []}, complete: true, truncated: false, observation: 'database' as const, formats: ['database'], omissions: [], ignore: {policy: 'none' as const, sources: []}, freshness: 'database-read' as const, change_detection: 'database' as const};
const query = <T>(items: T[]) => ({items, coverage, diagnostics: [], relations: {validity: 'valid' as const}});
const relation = (from: string, to: string, kind: string) => ({from: {path: from}, relation: kind, to: {path: to}, resolution: 'resolved', evidence: {source: from, raw: to}, depth: 0});
const failure = (message: string, address?: string) => ({code: 'invalid_input' as const, message, ...(address ? {address} : {})});
const missing = (address: string) => ({code: 'not_found' as const, address, message: '原记录或字节未提供，未以其他材料替代。'});
const decode = (value: string) => Uint8Array.from(atob(value), character => character.charCodeAt(0));
const encode = (value: Uint8Array) => {let binary = ''; for (const byte of value) binary += String.fromCharCode(byte); return btoa(binary);};
const signature = (value: unknown) => canonicalJson(jsonSchema.parse(value));
let factoryId = 0;

/** @aiPurpose Construct one browser-safe native Feedback source with its original Context resources. @aiUsage Pass mock.admission to the existing provider, create once, rerender after reset and dispose on owned-host teardown. Fixture is the immutable seed; client reads observe current memory. Native decision services and Submission/Conversation/Annotation models own domain guards. No real authentication, durable journal, HTTP or production atomicity is claimed. */
export function createFeedbackMock(options: {scenario?: FeedbackMockScenario} = {}): FeedbackMock {
  const identity = ++factoryId, lane = createFeedbackWriteLane();
  let fixture = createFeedbackFixture(), generation = 0, sequence = 0, scenario = options.scenario ?? 'default';
  let controller = new AbortController(), current = true, disposed = false;
  const context = createContextMock(), records = new Map<string, CurrentRecord>(), bytes = new Map<string, Uint8Array>(), journal = new Map<string, Journal>(), calls: FeedbackMockCall[] = [];
  const uploads = new Map<string, {signature: string; purpose: string; result: Extract<FeedbackAttachmentUploadResult, {state: 'saved'}>}>();
  function seed() {
    records.clear(); bytes.clear(); journal.clear(); uploads.clear(); calls.length = 0; sequence = 0;
    fixture = createFeedbackFixture();
    if (scenario === 'readonly') fixture.discovery.spaces[0].capabilities = {create: false, reply: false, setStatus: false, handling: false, observeCurrent: false, attachmentUpload: false};
    fixture.discovery = contract.discover['~orpc'].outputSchema!.parse(fixture.discovery);
    fixture.records.forEach(record => {const native = currentRecordSchema.parse(record), checked = checkCurrentRecord(native); if (!checked.valid) throw new Error(JSON.stringify(checked.diagnostics)); records.set(record.address, native);});
    fixture.attachments.forEach(item => bytes.set(`bytes/${item.resourceId}`, decode(item.bytesBase64)));
    if (scenario === 'missing') {records.delete('comments/FB-0247.yaml'); bytes.clear();}
    context.reset();
  }
  function lifetime(signal?: AbortSignal) {
    const admittedGeneration = generation, admittedSignal = controller.signal;
    return () => {signal?.throwIfAborted(); admittedSignal.throwIfAborted(); if (!current || admittedGeneration !== generation) throw new Error('Controlled Feedback source was withdrawn');};
  }
  function guard(method: FeedbackMockCall['method'], input: unknown, signal?: AbortSignal) {
    lifetime(signal)();
    calls.push({method, input: structuredClone(input), generation});
    if (input && typeof input === 'object' && 'spaceId' in input && input.spaceId !== undefined && input.spaceId !== fixture.spaceId) throw new Error('Original space is not admitted');
  }
  function write<T>(signal: AbortSignal | undefined, action: (check: () => void) => Promise<T> | T): Promise<T> {
    const check = lifetime(signal);
    return lane.write(async () => {check(); const result = await action(check); check(); return result;});
  }
  function summary(record: CurrentRecord) {
    return {kind: 'summary', address: record.address, schema: record.metadata.schema, model: 'supported', omittedFields: [], preview: {text: record.content, truncated: false},
      ...Object.fromEntries(['title', 'status', 'author', 'created_at'].flatMap(key => typeof record.metadata[key] === 'string' ? [[key, record.metadata[key]]] : []))};
  }
  function recordRead(address: string) {
    const found = records.get(address);
    return found ? {state: 'valid' as const, record: structuredClone(found)} : {state: 'unavailable' as const, address, reason: '原记录未提供，未以其他意见替代。'};
  }
  function resourceRefs(owner: string): string[] {
    const record = records.get(owner);
    const refs = record?.metadata.schema === 'feedback-annotation' ? record.metadata.resources : record?.metadata.schema === 'feedback-response' ? record.metadata.outputs : [];
    return Array.isArray(refs) ? refs.filter((ref): ref is string => typeof ref === 'string') : [];
  }
  function attachments(owner: string): FeedbackAttachments {
    const items = resourceRefs(owner).map(ref => {
      const descriptor = resourceRecordSchema.safeParse(records.get(ref));
      if (!descriptor.success) return {ref, error: '原Resource描述不可读取。'};
      const metadata = descriptor.data.metadata;
      return {ref, resourceId: ref, ...(metadata.name ? {name: metadata.name} : {}), ...(metadata.mediaType ? {mediaType: metadata.mediaType} : {}),
        ...(!bytes.has(`bytes/${ref}`) ? {error: '原材料字节未提供。'} : {})};
    });
    const complete = items.every(item => !item.error);
    return {items, complete, ...(!complete ? {message: '此受控场景保留未读取材料缺口。'} : {})};
  }
  function discussion(address: string) {
    const owner = records.get(address), responses = [...records.values()].filter(record => record.metadata.schema === 'feedback-response' && (record.metadata.reply_to === address || record.metadata.thread === address));
    return {record: query(owner ? [recordRead(address)] : []), responses: query(responses.map(record => ({address: record.address, read: recordRead(record.address), replyTo: relation(record.address, address, 'reply_to')})))};
  }
  function existing(method: string, input: {requestId: string}) {
    const prior = journal.get(input.requestId);
    return prior ? prior.method === method && prior.signature === signature(input) ? {kind: 'same' as const, result: prior.result} : {kind: 'conflict' as const} : undefined;
  }
  function retain(method: string, input: {requestId: string}, result: Receipt) {journal.set(input.requestId, {method, signature: signature(input), result: structuredClone(result)});}
  function refusal(input: FeedbackReplyInput | FeedbackStatusInput) {return {state: 'refused' as const, effect: 'none' as const, originalRequest: input, message: '当前能力/原请求身份不允许此写入。'};}
  function newRecordAddress(kind: string) {return `${kind}/mock-${++sequence}.yaml`;}
  function uploaded(resourceId: string) {
    return Array.from(uploads.values()).find(upload => upload.result.attachment.resourceId === resourceId);
  }
  function admittedAttachments(refs: readonly FeedbackAttachmentReference[] = []) {
    return refs.every(({resourceId}) => uploaded(resourceId)?.purpose === 'attachment');
  }
  function admittedContexts(links: NonNullable<FeedbackReplyInput['contextRefs']>) {
    return links.every(link => fixture.contexts.catalogue.items.some(reference => reference.resourceAddress === link.reference.resourceAddress && signature(reference.summary) === signature(link.reference.summary)));
  }
  async function writeReply(input: FeedbackReplyInput, check: () => void): Promise<FeedbackMutationResult> {
    const prior = existing('reply', input);
    if (prior?.kind === 'same') return contract.reply['~orpc'].outputSchema!.parse(prior.result);
    if (prior || !fixture.discovery.spaces[0].capabilities.reply || scenario === 'refused' || !records.has(input.feedbackId) || !admittedContexts(input.contextRefs ?? []) || !admittedAttachments(input.attachmentRefs)) return refusal(input);
    const address = newRecordAddress('responses');
    const root = await discussionRoot({async read(owner) {check(); const record = records.get(owner); return record ? {ok: true, value: structuredClone(record)} : {ok: false, error: missing(owner)};}}, input.feedbackId, {reference: (_owner, ref) => ref}, address);
    check(); if (!root.ok) return refusal(input);
    const original = records.get(root.value); if (!original) return refusal(input);
    const sequence = nextReplyNumber(original.metadata);
    const document = currentRecordSchema.parse({address, content: input.body, metadata: {schema: 'feedback-response', reply_to: input.feedbackId, thread: root.value, sequence, author: fixture.discovery.actor.displayName, created_at: stamp, outputs: (input.attachmentRefs ?? []).map(item => item.resourceId), feedbackService: {contextRefs: input.contextRefs ?? []}}});
    if (!checkCurrentRecord(document).valid) return refusal(input);
    records.set(root.value, currentRecordSchema.parse({...original, metadata: {...original.metadata, next_reply: sequence + 1}}));
    records.set(address, document);
    const saved: FeedbackMutationResult = {state: 'saved', serverId: fixture.serverId, spaceId: fixture.spaceId, feedbackId: input.feedbackId, responseId: address, originalRequest: input};
    retain('reply', input, saved);
    return scenario === 'unknown' ? {state: 'unknown', originalRequest: input} : saved;
  }
  function changeStatus(address: string, status: string) {
    const record = records.get(address);
    if (record?.metadata.schema !== 'feedback-annotation') return {ok: false as const, effect: 'none' as const, error: missing(address)};
    const state = new FeedbackAnnotationState(annotationRecordSchema.parse(record)), result = state.setStatus({status, expectedRevision: state.revision});
    if (!result.ok) return {...result, effect: 'none' as const};
    records.set(address, result.value.snapshot()); return {ok: true as const, value: {address}};
  }
  function writeStatus(input: FeedbackStatusInput): FeedbackMutationResult {
    const prior = existing('setStatus', input);
    if (prior?.kind === 'same') return contract.setStatus['~orpc'].outputSchema!.parse(prior.result);
    if (prior || !fixture.discovery.spaces[0].capabilities.setStatus || scenario === 'refused' || !changeStatus(input.feedbackId, input.status).ok) return refusal(input);
    const saved: FeedbackMutationResult = {state: 'saved', serverId: fixture.serverId, spaceId: fixture.spaceId, feedbackId: input.feedbackId, originalRequest: input};
    retain('setStatus', input, saved);
    return scenario === 'unknown' ? {state: 'unknown', originalRequest: input} : saved;
  }
  function decisions(check: () => void) {
    const reader: CurrentDocumentReader = {async read(address) {check(); const record = records.get(address); return record ? {ok: true, value: structuredClone(record)} : {ok: false, error: missing(address)};}};
    const readResource: CurrentFileResources['readResource'] = async (address, options) => {
      check(); const descriptor = resourceRecordSchema.safeParse(records.get(address)), content = bytes.get(`bytes/${address}`);
      if (!descriptor.success || !content) return {ok: false, error: missing(address)};
      if (options?.maxBytes !== undefined && content.byteLength > options.maxBytes) return {ok: false, error: failure('原材料超出读取上限。', address)};
      const digest = 'sha256:' + Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(content))), byte => byte.toString(16).padStart(2, '0')).join('');
      check(); const key = `bytes/${address}`;
      return {ok: true, value: {state: 'bytes', resource: {address, record: descriptor.data, location: {kind: 'blob', key}}, bytes: new Uint8Array(content), key, digest, byteLength: content.byteLength, verification: {byteLength: true, digest: false}}};
    };
    return composeCurrentFeedbackDecisions({reader, readResource, reference: (_owner, ref) => ref, now: () => stamp,
      writer: {async create(document) {check(); if (records.has(document.address)) return {ok: false, effect: 'none', error: {code: 'already_exists', address: document.address, message: '原目标已存在。'}}; records.set(document.address, currentRecordSchema.parse(document)); return {ok: true, value: {address: document.address}};}},
      async setStatus(address, status) {check(); return scenario === 'partial' ? {ok: false, effect: 'none', error: failure('受控状态写入失败；说明记录已保存。', address)} : changeStatus(address, status);},
    });
  }
  async function handling(method: 'reportHandling' | 'decideHandling', input: FeedbackHandlingInput | FeedbackDecisionInput, check: () => void): Promise<FeedbackHandlingResult> {
    const envelope = {serverId: fixture.serverId, spaceId: fixture.spaceId, originalRequest: input}, prior = existing(method, input);
    if (prior?.kind === 'same') return contract.reportHandling['~orpc'].outputSchema!.parse(prior.result);
    if (prior || !fixture.discovery.spaces[0].capabilities.handling || scenario === 'refused') return {...envelope, state: 'refused', effect: 'none', message: '原范围/请求/处理能力不允许此操作。'};
    const service = decisions(check), command = {address: newRecordAddress('responses'), basis: input.basis, author: input.author, explanation: input.explanation};
    const native = 'choice' in input ? await service.decide({...command, choice: input.choice}) : await service.report(command);
    check();
    const result = contract.reportHandling['~orpc'].outputSchema!.parse({...envelope, state: 'returned', result: native});
    retain(method, input, result);
    return scenario === 'unknown' ? {...envelope, state: 'unknown'} : result;
  }
  function submit(input: FeedbackSubmitInput): FeedbackSubmissionResult {
    const envelope = {serverId: fixture.serverId, spaceId: fixture.spaceId, originalRequest: input}, prior = existing('submitFeedback', input);
    if (prior?.kind === 'same') return contract.submitFeedback['~orpc'].outputSchema!.parse(prior.result);
    const refused = (message: string): FeedbackSubmissionResult => ({...envelope, state: 'refused', effect: 'none', message});
    if (prior || !fixture.discovery.spaces[0].capabilities.create || scenario === 'refused') return refused('原请求或创建权限不允许提交。');
    const destinations = new Set<string>();
    for (const entry of input.conversations) if (entry.conversationId) {
      if (records.get(entry.conversationId)?.metadata.schema !== 'feedback-review') return refused('明确追加的原会话不存在。');
      if (destinations.has(entry.conversationId)) return refused('同一批次不得重复使用会话目标，与原生服务一致。');
      destinations.add(entry.conversationId);
    }
    if (input.conversations.some(entry => entry.comments.some(comment => !admittedContexts(comment.contextRefs) || !admittedAttachments(comment.attachmentRefs)))) return refused('原材料引用不可用。');
    type Effect = {kind: 'annotation' | 'conversation'; id: string; address: string; effect: 'none'; document: CurrentRecord};
    const effects: Effect[] = [];
    for (const [groupIndex, entry] of input.conversations.entries()) {
      const groupKey = entry.clientId ?? String(groupIndex), members: string[] = [];
      for (const [position, comment] of entry.comments.entries()) {
        const address = newRecordAddress('comments'), id = `${groupKey}/${comment.clientId ?? position}`; members.push(address);
        const resources = (comment.attachmentRefs ?? []).map(item => item.resourceId);
        const target = comment.target ?? entry.target;
        const document = currentRecordSchema.parse({address, content: comment.body, metadata: {schema: 'feedback-annotation', status: 'open', author: fixture.discovery.actor.displayName, created_at: stamp,
          ...(comment.title ? {title: comment.title} : {}), target: {kind: 'directory', ref: '.'}, resources,
          feedbackService: {contextRefs: comment.contextRefs, ...(target ? {target} : {})}}});
        const checked = checkCurrentRecord(document);
        if (!checked.valid) return {...envelope, state: 'returned', result: {ok: false, error: {...failure('原生Annotation无效。', address), diagnostics: checked.diagnostics}}};
        effects.push({kind: 'annotation', id, address, effect: 'none', document});
      }
      const address = entry.conversationId ?? newRecordAddress('reviews'), before = records.get(address);
      let document: CurrentRecord;
      if (before) {const appended = new FeedbackConversation(before).append(members); if (!appended.ok) return refused(appended.error.message); document = appended.value.snapshot();}
      else document = currentRecordSchema.parse({address, content: '', metadata: {schema: 'feedback-review', members, ...(entry.title ? {title: entry.title} : {}), created_at: stamp}});
      effects.push({kind: 'conversation', id: groupKey, address, effect: 'none', document});
    }
    const execution = FeedbackSubmission.claim({requestId: input.requestId, address: `receipts/${input.requestId}`, signature: signature(input), steps: effects.map(({document: _document, ...step}) => step)});
    for (const [index, effect] of effects.entries()) {
      execution.arm(index);
      if (scenario === 'partial' && index > 0) {execution.record(index, {effect: 'none', error: failure('受控批次在已保存步骤之后停止。', effect.address)}); break;}
      if (effect.document) records.set(effect.address, effect.document);
      execution.record(index, {effect: 'saved'});
    }
    if (execution.snapshot().state === 'pending') execution.complete();
    const result: FeedbackSubmissionResult = {...envelope, state: 'returned', result: {ok: true, value: execution.observation()}};
    retain('submitFeedback', input, result);
    return scenario === 'unknown' ? {...envelope, state: 'unknown'} : result;
  }
  const client: FeedbackClient = {
    get discovery() {return structuredClone(fixture.discovery);},
    async discover(input = {}, options) {const value = contract.discover['~orpc'].inputSchema!.parse(input); guard('discover', value, options?.signal); return contract.discover['~orpc'].outputSchema!.parse(fixture.discovery);},
    async listFeedback(input, options) {const value = contract.listFeedback['~orpc'].inputSchema!.parse(input); guard('listFeedback', value, options?.signal); const all = [...records.values()].filter(record => record.metadata.schema === 'feedback-annotation' && (!value.filter?.status || record.metadata.status === value.filter.status)), limited = all.slice(0, value.filter?.limit ?? 500); return contract.listFeedback['~orpc'].outputSchema!.parse({items: limited.map(summary), complete: limited.length === all.length});},
    async readFeedback(input, options) {const value = contract.readFeedback['~orpc'].inputSchema!.parse(input); guard('readFeedback', value, options?.signal); return contract.readFeedback['~orpc'].outputSchema!.parse({serverId: fixture.serverId, spaceId: fixture.spaceId, feedbackId: value.feedbackId, record: recordRead(value.feedbackId), discussion: discussion(value.feedbackId), attachments: attachments(value.feedbackId)});},
    async readFeedbackSubject(input, options) {const value = contract.readFeedbackSubject['~orpc'].inputSchema!.parse(input); guard('readFeedbackSubject', value, options?.signal); return contract.readFeedbackSubject['~orpc'].outputSchema!.parse({serverId: fixture.serverId, spaceId: fixture.spaceId, feedbackId: value.feedbackId, record: recordRead(value.feedbackId), attachments: attachments(value.feedbackId)});},
    async readFeedbackDiscussion(input, options) {const value = contract.readFeedbackDiscussion['~orpc'].inputSchema!.parse(input); guard('readFeedbackDiscussion', value, options?.signal); return contract.readFeedbackDiscussion['~orpc'].outputSchema!.parse({serverId: fixture.serverId, spaceId: fixture.spaceId, feedbackId: value.feedbackId, responses: discussion(value.feedbackId).responses});},
    async readFeedbackSourcePositions(input, options) {const value = contract.readFeedbackSourcePositions['~orpc'].inputSchema!.parse(input); guard('readFeedbackSourcePositions', value, options?.signal); return {...value, serverId: fixture.serverId, positions: []};},
    async readSourceBuilds(input, options) {const value = contract.readSourceBuilds['~orpc'].inputSchema!.parse(input); guard('readSourceBuilds', value, options?.signal); return {spaceId: value.spaceId, serverId: fixture.serverId, state: 'unconfigured'};},
    async readSourceBuildFeedbackProgress(input, options) {const value = contract.readSourceBuildFeedbackProgress['~orpc'].inputSchema!.parse(input); guard('readSourceBuildFeedbackProgress', value, options?.signal); throw Error('Controlled fixture has no Source Build registry.');},
    async closeSourceBuildFeedback(input, options) {const value = contract.closeSourceBuildFeedback['~orpc'].inputSchema!.parse(input); guard('closeSourceBuildFeedback', value, options?.signal); return {spaceId: value.spaceId, serverId: fixture.serverId, originalRequest: value, state: 'refused', reason: 'operation-denied'};},
    async listPageFeedback(input, options) {const value = contract.listPageFeedback['~orpc'].inputSchema!.parse(input); guard('listPageFeedback', value, options?.signal); throw Error('Controlled fixture does not supply page anchor queries.');},
    async listConversations(input, options) {const value = contract.listConversations['~orpc'].inputSchema!.parse(input); guard('listConversations', value, options?.signal); const all = [...records.values()].filter(record => record.metadata.schema === 'feedback-review'), items = all.slice(0, value.limit ?? 500).map(summary); return contract.listConversations['~orpc'].outputSchema!.parse({...query(items), coverage: {...coverage, complete: items.length === all.length, truncated: items.length < all.length}});},
    async readConversation(input, options) {const value = contract.readConversation['~orpc'].inputSchema!.parse(input); guard('readConversation', value, options?.signal); const review = records.get(value.conversationId); if (review?.metadata.schema !== 'feedback-review') return contract.readConversation['~orpc'].outputSchema!.parse({ok: false, error: missing(value.conversationId)}); const conversation = new FeedbackConversation(review), members = review.metadata.members.map((ref, position) => ({position, ref, relation: relation(review.address, ref, 'member'), read: recordRead(ref)})); return contract.readConversation['~orpc'].outputSchema!.parse({ok: true, value: {review, members: query(members), discussion: discussion(review.address), progress: conversation.progress(review.metadata.members.map(ref => records.get(ref)))}});},
    async readConversationMembers(input, options) {const value = contract.readConversationMembers['~orpc'].inputSchema!.parse(input); guard('readConversationMembers', value, options?.signal); const review = records.get(value.conversationId); if (review?.metadata.schema !== 'feedback-review') return {ok: false, error: missing(value.conversationId)}; const members = review.metadata.members.map((ref, position) => ({position, ref, relation: relation(review.address, ref, 'member'), read: recordRead(ref)})); return contract.readConversationMembers['~orpc'].outputSchema!.parse({ok: true, value: {review, members: query(members), progress: new FeedbackConversation(review).progress(review.metadata.members.map(ref => records.get(ref)))}});},
    async listContexts(input, options) {const value = contract.listContexts['~orpc'].inputSchema!.parse(input); guard('listContexts', value, options?.signal); return context.client.listContexts(value, options);},
    async readContext(input, options) {const value = contract.readContext['~orpc'].inputSchema!.parse(input); guard('readContext', value, options?.signal); return context.client.readContext(value, options);},
    async readResources(input, options) {const value = contract.readResources['~orpc'].inputSchema!.parse(input); guard('readResources', value, options?.signal); return contract.readResources['~orpc'].outputSchema!.parse(attachments(value.feedbackId));},
    async uploadAttachment({bytes: input, purpose = 'attachment', ...value}, options) {
      guard('uploadAttachment', {...value, purpose}, options?.signal);
      return write(options?.signal, async check => {
        const identity = {serverId: fixture.serverId, spaceId: value.spaceId, requestId: value.requestId};
        const refuse = (message: string) => ({...identity, state: 'refused' as const, message});
        if (!fixture.discovery.spaces[0].capabilities.attachmentUpload || scenario === 'refused') return refuse('原范围不允许上传。');
        const content = input instanceof Uint8Array ? new Uint8Array(input) : new Uint8Array(await input.arrayBuffer());
        if (content.length > 8 * 1024 * 1024) return refuse('附件超出大小上限。');
        const sha256 = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', content)), byte => byte.toString(16).padStart(2, '0')).join('');
        check();
        const intent = signature({...value, purpose, sha256, byteLength: content.length});
        const prior = uploads.get(value.requestId);
        if (prior) return prior.signature === intent ? structuredClone(prior.result) : refuse('原上传标识已绑定其他文件。');
        const resourceId = newRecordAddress('resources'), key = `bytes/${resourceId}`;
        const document = currentRecordSchema.parse({address: resourceId, content: '', metadata: {schema: 'feedback-resource', name: value.name,
          mediaType: value.mediaType, byteLength: content.length, location: {blob: key}, created_at: stamp}});
        const result = {...identity, state: 'saved' as const, attachment: {resourceId, name: value.name, mediaType: value.mediaType,
          byteLength: content.length, sha256, readUrl: 'https://feedback-mock.invalid/api/v1/feedback-service/material?resourceId=' + encodeURIComponent(resourceId)}};
        records.set(resourceId, document); bytes.set(key, content); uploads.set(value.requestId, {signature: intent, purpose, result});
        return scenario === 'unknown' ? {...identity, state: 'unknown' as const} : structuredClone(result);
      });
    },
    async lookupAttachmentUpload(input, options) {
      guard('lookupAttachmentUpload', input, options?.signal);
      const found = uploads.get(input.requestId);
      return found ? {state: 'found', result: structuredClone(found.result)} : {state: 'not-found'};
    },
    async readMaterial(input, options) {
      const value = contract.readMaterial['~orpc'].inputSchema!.parse(input); guard('readMaterial', value, options?.signal);
      const saved = uploaded(value.resourceId)?.result.attachment, content = bytes.get(`bytes/${value.resourceId}`);
      if (!saved || !content) throw Error('原附件未提供。');
      return {serverId: fixture.serverId, spaceId: fixture.spaceId, resourceId: value.resourceId, name: saved.name, mediaType: saved.mediaType, bytesBase64: encode(content)};
    },
    async readAttachment(input, options) {const value = contract.readAttachment['~orpc'].inputSchema!.parse(input); guard('readAttachment', value, options?.signal); const resource = resourceRecordSchema.safeParse(records.get(value.resourceId)), content = bytes.get(`bytes/${value.resourceId}`); if (!resourceRefs(value.feedbackId).includes(value.resourceId) || !resource.success || !content) throw new Error('Original owner/resource relationship or bytes are unavailable'); return contract.readAttachment['~orpc'].outputSchema!.parse({serverId: fixture.serverId, spaceId: fixture.spaceId, feedbackId: value.feedbackId, resourceId: value.resourceId, name: resource.data.metadata.name ?? value.resourceId, mediaType: resource.data.metadata.mediaType ?? 'application/octet-stream', bytesBase64: encode(content)});},
    async reply(input, options) {const value = contract.reply['~orpc'].inputSchema!.parse(input); guard('reply', value, options?.signal); return write(options?.signal, async check => contract.reply['~orpc'].outputSchema!.parse(await writeReply(value, check)));},
    async setStatus(input, options) {const value = contract.setStatus['~orpc'].inputSchema!.parse(input); guard('setStatus', value, options?.signal); return write(options?.signal, () => contract.setStatus['~orpc'].outputSchema!.parse(writeStatus(value)));},
    async submitFeedback(input, options) {const value = contract.submitFeedback['~orpc'].inputSchema!.parse(input); guard('submitFeedback', value, options?.signal); return write(options?.signal, () => contract.submitFeedback['~orpc'].outputSchema!.parse(submit(value)));},
    async createFeedback(input, options) {const value = contract.createFeedback['~orpc'].inputSchema!.parse(input); guard('createFeedback', value, options?.signal); throw new Error('Controlled full-flow Mock uses native submitFeedback; legacy createFeedback is not supplied.');},
    async observeCurrent(input, options) {const value = contract.observeCurrent['~orpc'].inputSchema!.parse(input); guard('observeCurrent', value, options?.signal); throw new Error('Controlled Mock has no population observation grant.');},
    async lookupRequest(input, options) {const value = contract.lookupRequest['~orpc'].inputSchema!.parse(input); guard('lookupRequest', value, options?.signal); const found = journal.get(value.requestId); return contract.lookupRequest['~orpc'].outputSchema!.parse(found ? {state: 'found', result: found.result} : {state: 'not-found'});},
    async readHandling(input, options) {const value = contract.readHandling['~orpc'].inputSchema!.parse(input); guard('readHandling', value, options?.signal); return contract.readHandling['~orpc'].outputSchema!.parse(await decisions(lifetime(options?.signal)).read(value.address));},
    async observeDecision(input, options) {const value = contract.observeDecision['~orpc'].inputSchema!.parse(input); guard('observeDecision', value, options?.signal); return contract.observeDecision['~orpc'].outputSchema!.parse(await decisions(lifetime(options?.signal)).observe(value));},
    async compareDecision(input, options) {const value = contract.compareDecision['~orpc'].inputSchema!.parse(input); guard('compareDecision', value, options?.signal); return contract.compareDecision['~orpc'].outputSchema!.parse(await decisions(lifetime(options?.signal)).compare(value.basis));},
    async reportHandling(input, options) {const value = contract.reportHandling['~orpc'].inputSchema!.parse(input); guard('reportHandling', value, options?.signal); return write(options?.signal, async check => contract.reportHandling['~orpc'].outputSchema!.parse(await handling('reportHandling', value, check)));},
    async decideHandling(input, options) {const value = contract.decideHandling['~orpc'].inputSchema!.parse(input); guard('decideHandling', value, options?.signal); return write(options?.signal, async check => contract.decideHandling['~orpc'].outputSchema!.parse(await handling('decideHandling', value, check)));},
  };
  seed();
  const mock: FeedbackMock = {
    client, endpoint: 'https://feedback-mock.invalid/',
    get admission() {return mock;}, get generation() {return generation;}, get namespace() {return `feedback-controlled:${identity}:${generation}`;},
    get signal() {return controller.signal;}, get scenario() {return scenario;}, get fixture() {return structuredClone(fixture);}, get calls() {return structuredClone(calls);},
    isCurrent: () => current && !controller.signal.aborted,
    withdraw(message) {current = false; controller.abort(new Error(message));},
    reset(next = 'default') {if (disposed) throw new Error('Disposed Feedback Mock cannot reset'); controller.abort(new Error('Controlled host reset')); generation++; scenario = next; controller = new AbortController(); current = true; seed();},
    dispose() {disposed = true; current = false; controller.abort(new Error('Controlled host disposed')); void lane.close();},
  };
  return mock;
}
