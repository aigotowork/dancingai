/** @aiPurpose Original local queue values and validation; no queue owner, lock, writes or application runtime. */
import {createHash} from 'node:crypto';
import path from 'node:path';
import {asJsonObject, asIsoDateTime, asProjectId, asClientMutationId, canonicalJson, parseContract} from '@dancingai/feedback/history-model';
import type {ByteManifest, JsonObject, SourceConnection} from '@dancingai/feedback/history-model';
import {parseCaptureGraph, parseClientCommandRequest, parseClientCommandResult} from '@dancingai/feedback/clients';
import type {CommandKey, CommandRequest, CommandResult} from '@dancingai/feedback/clients';
import type {SourceDescriptor} from '@icomment/sources';
import {retainCaptureTemplate} from './capture-templates.js';
import type {CaptureTemplate} from './capture-templates.js';
import type {VscodeProjectTarget} from './host-contract.js';
/** @aiPurpose Bounds local storage independently of bridge policy. @aiUsage Limits fail visibly; no unresolved record is evicted. */
export const LOCAL_QUEUE_LIMITS = Object.freeze({ intents: 64, associations: 128, totalBytes: 128 * 1024 * 1024, metadataBytes: 4 * 1024 * 1024, attachmentBytes: 4 * 1024 * 1024, attachments: 16, bodyBytes: 64 * 1024 });
/** @aiPurpose Preserves exact requested values without confirming a canonical connection. @aiUsage IDs are user input; Product must validate them before domain work. */
export type RequestedAssociation = { readonly folderUri: string; readonly backend: 'sqlite' | 'filesystem'; readonly dataDir: string; readonly projectId: string; readonly actorId: string; readonly requestedSourceId: string | null };
/** @aiPurpose Keeps an opaque local workspace identity separate from canonical source identity. @aiUsage This is explicitly unconfirmed and cannot authorize dispatch. */
export type LocalAssociation = RequestedAssociation & { readonly schema: 1; readonly kind: 'local-association'; readonly id: string; readonly connection: 'unconfirmed'; readonly descriptor: JsonObject };
/** @aiPurpose Freezes one pending capture independent of evolving delivery facts. @aiUsage This envelope is not a CommandRequest; future binding uses public domain decoders. */
export type LocalIntent = {
  readonly schema: 1 | 2; readonly kind: 'pending-capture'; readonly id: string; readonly mutationIntentId: string;
  readonly state: 'needs-association'; readonly association: LocalAssociation; readonly descriptor: JsonObject;
  readonly facts: JsonObject; readonly body: string; readonly template?: CaptureTemplate;
  readonly resource: { readonly kind: 'create-new' } | { readonly kind: 'existing'; readonly resourceId: string };
  readonly reviewId: string | null; readonly acceptedGaps: readonly JsonObject[];
  readonly attachments: readonly { readonly evidenceKey: string; readonly manifest: ByteManifest }[];
};
/** @aiPurpose Carries private byte copies alongside immutable metadata. @aiUsage Reuse this same prepared ID/content after local failure. */
export type PreparedLocalIntent = { readonly intent: LocalIntent; readonly bytes: readonly Uint8Array[] };
/** @aiPurpose Surfaces incomplete or corrupt records without repairing them. @aiUsage Stopped entries remain on disk and block publication. */
export type LocalQueueEntry = { readonly status: 'local'; readonly value: PreparedLocalIntent; readonly delivery?: CaptureDelivery } | { readonly status: 'stopped'; readonly name: string; readonly reason: string };

/** @aiPurpose Retains a verified connection separately from immutable unconfirmed local intent. @aiUsage Registered proof retains only Product's opaque reference; selected proof is explicitly a current read. */
export type ConfirmedAssociation = { readonly schema: 1; readonly associationId: string; readonly associationDigest: string; readonly target: VscodeProjectTarget; readonly source: SourceConnection; readonly proof: { readonly kind: 'registered'; readonly reference: string } | { readonly kind: 'selected' } };
/** @aiPurpose Retains only the original registration target and opaque Product recovery reference. @aiUsage Product alone stores the business request; bounded discovery resolves a prepare-before-reference crash. */
export type PendingAssociation = { readonly schema: 1; readonly associationId: string; readonly target: VscodeProjectTarget; readonly label: string; readonly reference: string | null };
/** @aiPurpose Freezes the ready command against its original local intent and confirmed association. @aiUsage Stage leases can change; graph, target, body, choices and mutation identity cannot. */
export type ReadyCapture = { readonly schema: 1; readonly intentId: string; readonly intentDigest: string; readonly connection: ConfirmedAssociation; readonly request: CommandRequest<'submitCapture'> };
/** @aiPurpose Keeps possibly-dispatched state distinct from authority and local recording. @aiUsage An unknown outcome retains the exact request and key, including after cancellation or restart. */
export type CaptureDelivery = { readonly schema: 1; readonly ready: ReadyCapture } & (
  | { readonly phase: 'ready' }
  | { readonly phase: 'dispatching' | 'unknown'; readonly request: CommandRequest<'submitCapture'>; readonly reason?: string }
  | { readonly phase: 'settled'; readonly request: CommandRequest<'submitCapture'>; readonly result: Exclude<CommandResult<'submitCapture'>, { readonly status: 'unknown' }> }
);
/** @aiPurpose Reports commitment independently from writing its local confirmation. @aiUsage A failed local record leaves the original dispatch marker available for receipt recovery. */
export type CaptureDeliveryReport = { readonly delivery: CaptureDelivery; readonly localRecord: 'saved' | 'failed'; readonly recordingError?: string };

export const digest = (bytes: string | Uint8Array) => createHash('sha256').update(bytes).digest('hex');
export const copy = (v: unknown) => asJsonObject(JSON.parse(JSON.stringify(v)));
export const canonical = (v: unknown) => canonicalJson(copy(v));
export function stop(message: string): never { throw new Error(message); }
export function fields(v: JsonObject, keys: readonly string[]) { if (Object.keys(v).some(k => !keys.includes(k)) || keys.some(k => !(k in v))) stop('本机记录字段不完整或版本不兼容。'); }
export function text(v: unknown): string { if (typeof v !== 'string' || !v.trim() || v.length > 8192 || /[\u0000-\u001f]/.test(v)) stop('本机标识必须为非空且无控制字符的文本。'); return v; }
export function id(v: unknown): string { const s = text(v); if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s)) stop('本机标识无效。'); return s; }
export function array(v: unknown): unknown[] { if (!Array.isArray(v)) stop('本机记录需要数组。'); return v; }
export function code(e: unknown, c: string): boolean { return e instanceof Error && 'code' in e && e.code === c; }
export function freezeJson(v: JsonObject): JsonObject {
  function freeze(value: unknown): void {
    if (value === null || typeof value !== 'object') return;
    Object.freeze(value); for (const child of Object.values(value)) freeze(child);
  }
  freeze(v); return v;
}
export function descriptor(value: unknown): JsonObject {
  const v = asJsonObject(value); fields(v, ['profile', 'sourceVersion', 'sdkContractVersion', 'operations']);
  const p = parseContract('sourceProfile', v.profile);
  if (!p.ok || p.value.sourceType !== 'vscode') stop('来源 profile 无效。');
  text(v.sourceVersion); text(v.sdkContractVersion);
  const ops = asJsonObject(v.operations); fields(ops, ['capture', 'resolve', 'open']);
  for (const op of Object.values(ops)) {
    const o = asJsonObject(op); fields(o, ['status', 'description']);
    if (!['available', 'conditional', 'unsupported'].includes(text(o.status))) stop('来源能力无效。'); text(o.description);
  }
  return freezeJson(copy(v));
}
/** @aiPurpose Recovers the validated actual adapter declaration from local metadata. @aiUsage This is a descriptor, never a fabricated Client or canonical connection. */
export function associationDescriptor(a: LocalAssociation): SourceDescriptor {
  const d = descriptor(a.descriptor), profile = parseContract('sourceProfile', d.profile);
  if (!profile.ok) stop('Invalid stored source profile.');
  const operations = asJsonObject(d.operations);
  const operation = (name: 'capture' | 'resolve' | 'open'): SourceDescriptor['operations']['capture'] => {
    const value = asJsonObject(operations[name]), status = value.status;
    if (status !== 'available' && status !== 'conditional' && status !== 'unsupported') stop('Invalid stored source capability.');
    return { status, description: text(value.description) };
  };
  return { profile: profile.value, sourceVersion: text(d.sourceVersion), sdkContractVersion: text(d.sdkContractVersion), operations: { capture: operation('capture'), resolve: operation('resolve'), open: operation('open') } };
}
export function requested(value: unknown): RequestedAssociation {
  const v = asJsonObject(value);
  if (v.backend !== 'sqlite' && v.backend !== 'filesystem') stop('请明确选择后端。');
  const dataDir = text(v.dataDir); if (!path.isAbsolute(dataDir)) stop('数据目录必须是明确的绝对路径。');
  const folderUri = text(v.folderUri); const uri = new URL(folderUri);
  if (uri.protocol !== 'file:' || uri.host) stop('关联仅支持本机 file 工作区。');
  return { folderUri, backend: v.backend, dataDir, projectId: text(v.projectId), actorId: text(v.actorId), requestedSourceId: v.requestedSourceId === null ? null : text(v.requestedSourceId) };
}
export function association(value: unknown): LocalAssociation {
  const v = asJsonObject(value); fields(v, ['schema', 'kind', 'id', 'connection', 'descriptor', 'folderUri', 'backend', 'dataDir', 'projectId', 'actorId', 'requestedSourceId']);
  if (v.schema !== 1 || v.kind !== 'local-association' || v.connection !== 'unconfirmed') stop('不支持的本机关联格式。');
  return Object.freeze({ ...requested(v), schema: 1, kind: 'local-association', id: id(v.id), connection: 'unconfirmed', descriptor: descriptor(v.descriptor) });
}
export function factsMetadata(value: unknown): JsonObject {
  const v = asJsonObject(value);
  fields(v, ['captureId', 'capturedAt', 'source', 'resourceHint', 'revisionFacts', 'targetFact', 'evidenceFacts', 'gaps', ...(v.textRepresentation === undefined ? [] : ['textRepresentation'])]);
  text(v.captureId); asIsoDateTime(v.capturedAt);
  const source = asJsonObject(v.source); fields(source, ['sourceType', 'sourceVersion', 'capabilities']);
  if (source.sourceType !== 'vscode') stop('本机捕获来源无效。'); text(source.sourceVersion); array(source.capabilities).forEach(text);
  const hint = asJsonObject(v.resourceHint); if ('sourceId' in hint || 'knownResourceId' in hint) stop('本机捕获不得伪造规范绑定。');
  text(hint.kind); text(hint.label); array(hint.addresses);
  const revisions = array(v.revisionFacts).map(asJsonObject), evidence = array(v.evidenceFacts).map(asJsonObject);
  if (!revisions.length || !evidence.length || revisions.length > 16 || evidence.length > 32) stop('捕获图大小无效。');
  const revisionKeys = new Set(revisions.map(r => text(r.revisionKey))), evidenceKeys = new Set(evidence.map(e => text(e.evidenceKey)));
  if (revisionKeys.size !== revisions.length || evidenceKeys.size !== evidence.length) stop('捕获局部键重复。');
  if (!revisionKeys.has(text(asJsonObject(v.targetFact).revisionKey))) stop('目标 revision 缺失。');
  for (const e of evidence) {
    if (!revisionKeys.has(text(e.revisionKey)) || !['inline', 'acquired', 'missing'].includes(text(e.state))) stop('证据引用或状态无效。');
    if (e.state === 'inline') asJsonObject(e.content);
    if (e.state === 'acquired') asJsonObject(e.bytes);
    if (e.state === 'missing' && !parseContract('contextGap', e.gap).ok) stop('缺失证据无效。');
  }
  for (const g of array(v.gaps)) if (!parseContract('contextGap', g).ok) stop('捕获缺口无效。');
  return freezeJson(copy(v));
}
export function intentFrom(value: unknown): LocalIntent {
  const v = asJsonObject(value); fields(v, ['schema', 'kind', 'id', 'mutationIntentId', 'state', 'association', 'descriptor', 'facts', 'body', 'resource', 'reviewId', 'acceptedGaps', 'attachments', ...(v.schema === 2 ? ['template'] : [])]);
  if ((v.schema !== 1 && v.schema !== 2) || v.kind !== 'pending-capture' || v.state !== 'needs-association') stop('不支持的本机意图版本或状态。');
  if (typeof v.body !== 'string' || !v.body.trim() || Buffer.byteLength(v.body) > LOCAL_QUEUE_LIMITS.bodyBytes) stop('正文为空或超过 64 KiB。');
  const resource = asJsonObject(v.resource); let choice: LocalIntent['resource'];
  if (resource.kind === 'create-new') { fields(resource, ['kind']); choice = { kind: 'create-new' }; }
  else if (resource.kind === 'existing') { fields(resource, ['kind', 'resourceId']); choice = { kind: 'existing', resourceId: text(resource.resourceId) }; }
  else stop('需要明确资源意图。');
  const attachments = array(v.attachments).map(item => {
    const a = asJsonObject(item); fields(a, ['evidenceKey', 'manifest']); const m = parseContract('byteManifest', a.manifest);
    if (!m.ok) stop('附件 manifest 无效。'); Object.freeze(m.value.representation); Object.freeze(m.value); return Object.freeze({ evidenceKey: text(a.evidenceKey), manifest: m.value });
  });
  if (attachments.length > LOCAL_QUEUE_LIMITS.attachments || new Set(attachments.map(a => a.evidenceKey)).size !== attachments.length || attachments.reduce((n, a) => n + a.manifest.byteLength, 0) > LOCAL_QUEUE_LIMITS.attachmentBytes) stop('附件超过本机预算。');
  const facts = factsMetadata(v.facts); const acquired = array(facts.evidenceFacts).map(asJsonObject).filter(e => e.state === 'acquired');
  if (acquired.length !== attachments.length) stop('附件与 acquired 证据不一致。');
  for (const a of attachments) {
    const e = acquired.find(e => e.evidenceKey === a.evidenceKey); if (!e) stop('附件缺少对应证据。');
    const b = asJsonObject(e.bytes), d = asJsonObject(b.digest);
    if (d.algorithm !== 'sha256' || `sha256:${d.value}` !== a.manifest.digest || b.byteLength !== a.manifest.byteLength || e.mediaType !== a.manifest.mediaType || canonical(b.representation) !== canonical(a.manifest.representation)) stop('原始证据 manifest 不一致。');
  }
  const gaps = array(v.acceptedGaps).map(g => { if (!parseContract('contextGap', g).ok) stop('接受缺口无效。'); return freezeJson(asJsonObject(g)); });
  if (canonical({ gaps }) !== canonical({ gaps: facts.gaps })) stop('确认必须保留原始缺口。');
  const a = association(v.association), d = descriptor(v.descriptor);
  if (canonical(a.descriptor) !== canonical(d)) stop('来源描述已改变，需要明确重新关联。');
  return Object.freeze({ schema: v.schema, ...(v.schema === 2 ? { template: retainCaptureTemplate(v.template) } : {}), kind: 'pending-capture', id: id(v.id), mutationIntentId: id(v.mutationIntentId), state: 'needs-association', association: a, descriptor: d, facts, body: v.body, resource: Object.freeze(choice), reviewId: v.reviewId === null ? null : text(v.reviewId), acceptedGaps: Object.freeze(gaps), attachments: Object.freeze(attachments) });
}
export function envelope(v: unknown): string { const payload = canonical(v); return JSON.stringify({ sha256: digest(payload), payload }); }
export function unwrap(data: Buffer): JsonObject {
  const v = asJsonObject(JSON.parse(data.toString('utf8'))); fields(v, ['sha256', 'payload']);
  if (typeof v.payload !== 'string' || v.sha256 !== digest(v.payload)) stop('本机记录校验失败；保留原文件。'); return asJsonObject(JSON.parse(v.payload));
}
export function checkedBytes(p: PreparedLocalIntent): Uint8Array[] {
  if (p.bytes.length !== p.intent.attachments.length) stop('原始附件缺失。');
  return p.intent.attachments.map((a, i) => { const b = p.bytes[i]; if (!b || b.byteLength !== a.manifest.byteLength || `sha256:${digest(b)}` !== a.manifest.digest) stop('原始附件长度或摘要不一致。'); return Uint8Array.from(b); });
}
/** @aiPurpose Validates the complete non-secret target without changing its actor identity. @aiUsage Use before binding actions or acquiring a session, including original-target recovery. */
export function checkedProjectTarget(value: unknown): VscodeProjectTarget {
  const v = copy(value); fields(v, ['backend', 'dataDir', 'projectId', 'actor']);
  if (v.backend !== 'sqlite' && v.backend !== 'filesystem') stop('Unsupported project backend.');
  const dataDir = text(v.dataDir); if (!path.isAbsolute(dataDir)) stop('Project data directory must be absolute.');
  const actor = parseContract('actor', v.actor); if (!actor.ok || actor.value.kind !== 'user') stop('A complete explicit user actor is required.');
  return { backend: v.backend, dataDir, projectId: asProjectId(v.projectId), actor: actor.value };
}
export function checkedConnection(value: unknown, a: LocalAssociation): ConfirmedAssociation {
  const v = copy(value); fields(v, ['schema', 'associationId', 'associationDigest', 'target', 'source', 'proof']);
  if (v.schema !== 1 || v.associationId !== a.id || v.associationDigest !== digest(canonical(a))) stop('Original association does not match its confirmed connection.');
  const target = checkedProjectTarget(v.target), source = parseContract('sourceConnection', v.source), proof = asJsonObject(v.proof);
  if (target.backend !== a.backend || target.dataDir !== a.dataDir || target.projectId !== a.projectId || target.actor.actorId !== a.actorId) stop('Original association target changed.');
  if (!source.ok) stop('Invalid confirmed source.');
  const s = source.value;
  if (s.projectId !== target.projectId || s.status !== 'active' || s.sourceType !== 'vscode' || s.sourceVersion !== a.descriptor.sourceVersion || canonical(s.profile) !== canonical(a.descriptor.profile) || (a.requestedSourceId !== null && s.sourceId !== a.requestedSourceId)) stop('Source status, identity or descriptor is incompatible with this association.');
  let verified: ConfirmedAssociation['proof'];
  if (proof.kind === 'registered') { fields(proof, ['kind', 'reference']); if (s.externalIdentity !== a.id) stop('Registration belongs to another local source identity.'); verified = { kind: 'registered', reference: text(proof.reference) }; }
  else if (proof.kind === 'selected') { fields(proof, ['kind']); verified = { kind: 'selected' }; }
  else stop('Missing association confirmation.');
  return { schema: 1, associationId: a.id, associationDigest: v.associationDigest, target, source: s, proof: verified };
}
export function readyCapture(prepared: PreparedLocalIntent, connection: ConfirmedAssociation): ReadyCapture {
  const i = prepared.intent, f = i.facts;
  const graph = parseCaptureGraph({ captureId: f.captureId, source: { ...asJsonObject(f.source), sourceId: connection.source.sourceId }, resourceHint: { ...asJsonObject(f.resourceHint), sourceId: connection.source.sourceId, ...(i.resource.kind === 'existing' ? { knownResourceId: i.resource.resourceId } : {}) }, revisions: f.revisionFacts, target: f.targetFact, evidence: f.evidenceFacts, gaps: f.gaps, ...(f.textRepresentation === undefined ? {} : { textRepresentation: f.textRepresentation }) });
  if (!graph.ok) stop(graph.error.message);
  const gaps = [...new Map([...graph.value.gaps, ...graph.value.evidence.flatMap(e => e.state === 'missing' ? [e.gap] : [])].map(g => [canonical(g), g])).values()];
  if (gaps.some(g => !g.canContinue || g.severity === 'blocking')) stop('Capture has blocking gaps.');
  const parsed = parseClientCommandRequest('submitCapture', { graph: graph.value, resourceChoice: i.resource, body: { text: i.body, ...(i.template ? { template: i.template } : {}) }, ...(i.reviewId === null ? {} : { reviewId: i.reviewId }), stages: [], acceptedMissingEvidenceKeys: graph.value.evidence.filter(e => e.state === 'missing').map(e => e.evidenceKey), acceptedGaps: gaps, clientMutationId: asClientMutationId(i.mutationIntentId) });
  if (!parsed.ok) stop(parsed.error.message);
  return { schema: 1, intentId: i.id, intentDigest: digest(canonical(i)), connection, request: parsed.value };
}
export function deliveryFrom(value: unknown, prepared: PreparedLocalIntent): CaptureDelivery {
  const v = copy(value), r = asJsonObject(v.ready);
  fields(r, ['schema', 'intentId', 'intentDigest', 'connection', 'request']);
  const connection = checkedConnection(r.connection, prepared.intent.association), ready = readyCapture(prepared, connection);
  if (v.schema !== 1 || canonical(r) !== canonical(ready)) stop('Ready capture changed from its original bytes, target or intent.');
  if (v.phase === 'ready') { fields(v, ['schema', 'ready', 'phase']); return { schema: 1, ready, phase: 'ready' }; }
  const parsed = parseClientCommandRequest('submitCapture', v.request);
  if (!parsed.ok || canonical({ ...parsed.value, stages: [] }) !== canonical(ready.request)) stop('Dispatched request changed original semantics.');
  if (v.phase === 'settled') {
    fields(v, ['schema', 'ready', 'phase', 'request', 'result']);
    const result = parseClientCommandResult(captureKey(ready), v.result);
    if (!result.ok || result.value.status === 'unknown') stop('Invalid settled result.');
    return { schema: 1, ready, phase: 'settled', request: parsed.value, result: result.value };
  }
  if (v.phase !== 'dispatching' && v.phase !== 'unknown') stop('Unsupported delivery state.');
  fields(v, ['schema', 'ready', 'phase', 'request', ...(v.reason === undefined ? [] : ['reason'])]);
  return { schema: 1, ready, phase: v.phase, request: parsed.value, ...(v.reason === undefined ? {} : { reason: text(v.reason) }) };
}
export function captureKey(ready: ReadyCapture): CommandKey<'submitCapture'> {
  return { operation: 'submitCapture', projectId: ready.connection.target.projectId, actorId: ready.connection.target.actor.actorId, clientMutationId: ready.request.clientMutationId };
}

export function registrationFrom(value: unknown, a: LocalAssociation): PendingAssociation {
    const v = copy(value); fields(v, ['schema', 'associationId', 'target', 'label', 'reference']);
    const target = checkedProjectTarget(v.target);
    if (v.schema !== 1 || v.associationId !== a.id || target.backend !== a.backend || target.dataDir !== a.dataDir || target.projectId !== a.projectId || target.actor.actorId !== a.actorId) stop('Original registration mapping changed.');
    return { schema: 1, associationId: a.id, target, label: text(v.label), reference: v.reference === null ? null : text(v.reference) };
}
