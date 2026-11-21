import {digest, copy, canonical, stop, text, id, code, descriptor, associationDescriptor, requested, association, intentFrom, envelope, unwrap, checkedBytes, checkedProjectTarget, checkedConnection, readyCapture, deliveryFrom, captureKey, LOCAL_QUEUE_LIMITS, registrationFrom} from './delivery-codec.js';
import type {RequestedAssociation, LocalAssociation, LocalIntent, PreparedLocalIntent, LocalQueueEntry, ConfirmedAssociation, PendingAssociation, ReadyCapture, CaptureDelivery, CaptureDeliveryReport} from './delivery-codec.js';
export {LOCAL_QUEUE_LIMITS, associationDescriptor, checkedProjectTarget} from './delivery-codec.js';
export type {RequestedAssociation, LocalAssociation, LocalIntent, PreparedLocalIntent, LocalQueueEntry, ConfirmedAssociation, PendingAssociation, ReadyCapture, CaptureDelivery, CaptureDeliveryReport} from './delivery-codec.js';
/** @aiPurpose Owns immutable capture bytes, confirmed associations and original-key delivery under an exclusive local writer. */
import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import * as fs from 'node:fs/promises';
import { hostname } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { asJsonObject } from '@dancingai/feedback/history-model';
import type { SourceConnection } from '@dancingai/feedback/history-model';
import { parseClientCommandRequest, parseClientCommandResult, parseClientReceiptLookup } from '@dancingai/feedback/clients';
import type { AttachmentStageReceipt, CallOptions, CommandRequest, CommandResult } from '@dancingai/feedback/clients';
import type { CaptureFacts, SourceDescriptor } from '@icomment/sources';
import type { CaptureTemplate } from './capture-templates.js';
import type { VscodeProjectSession, VscodeProjectTarget, VscodeRegistrationActions, VscodeRegistrationIntent } from './host-contract.js';

/** @aiPurpose Freezes exact scope, facts, body and private byte copies synchronously. @aiUsage Retry the same returned ID/content; it remains unconfirmed and cannot dispatch. */
export function prepareLocalIntent(input: { association: LocalAssociation; descriptor: SourceDescriptor; facts: CaptureFacts; body: string; template?: CaptureTemplate; resource: LocalIntent['resource']; reviewId: string | null }): PreparedLocalIntent {
  const { attachments, ...facts } = input.facts;
  const intent = intentFrom(copy({ schema: input.template ? 2 : 1, ...(input.template ? { template: input.template } : {}), kind: 'pending-capture', id: randomUUID(), mutationIntentId: randomUUID(), state: 'needs-association', association: input.association, descriptor: input.descriptor, facts, body: input.body, resource: input.resource, reviewId: input.reviewId, acceptedGaps: input.facts.gaps, attachments: attachments.map(a => ({ evidenceKey: a.evidenceKey, manifest: a.manifest })) }));
  return { intent, bytes: attachments.map(a => Uint8Array.from(a.bytes)) };
}
async function directory(p: string) { const s = await fs.lstat(p); if (!s.isDirectory() || s.isSymbolicLink()) stop('本机队列目录类型异常。'); }
async function exists(p: string): Promise<boolean> { try { await fs.lstat(p); return true; } catch (e) { if (code(e, 'ENOENT')) return false; throw e; } }
async function readBytes(p: string, limit: number): Promise<Buffer> {
  const f = await fs.open(p, constants.O_RDONLY | constants.O_NOFOLLOW);
  try { const s = await f.stat(); if (!s.isFile() || s.size > limit) stop('本机文件类型或大小超出预算。'); return await f.readFile(); } finally { await f.close(); }
}
async function syncDirectory(p: string) { const f = await fs.open(p, 'r'); try { await f.sync(); } finally { await f.close(); } }
function assertSession(session: VscodeProjectSession, target: VscodeProjectTarget) {
  if (canonical(session.target) !== canonical(target) || session.client.projectId !== target.projectId || canonical(session.client.actor) !== canonical(target.actor) || session.invalidated.aborted) stop('Original project session is invalid or changed.');
}
/** @aiPurpose Serializes durable local disk operations and original capture delivery across windows. @aiUsage Supply a verified extension-owned root; delivery borrows a real complete Client and holds ownership through its final record. */
export class LocalCaptureQueue {
  constructor(readonly root: string, private readonly assertWritable: () => void) { if (!path.isAbsolute(root)) stop('队列目录必须为绝对路径。'); }
  private async writeFile(p: string, data: string | Uint8Array) {
    this.assertWritable(); const f = await fs.open(p, 'wx', 0o600);
    try { this.assertWritable(); await f.writeFile(data); await f.sync(); } finally { await f.close(); }
  }
  private async init() {
    this.assertWritable(); const created = await fs.mkdir(this.root, { recursive: true, mode: 0o700 }); await directory(this.root);
    if (created) { const parent = path.dirname(created); let current = this.root; while (true) { await syncDirectory(current); if (current === parent) break; current = path.dirname(current); } }
    for (const name of ['associations', 'intents', 'connections', 'deliveries', 'registrations']) { this.assertWritable(); const p = path.join(this.root, name); await fs.mkdir(p, { recursive: true, mode: 0o700 }); await directory(p); }
  }
  private async owner(lock: string) { await directory(lock); return asJsonObject(JSON.parse((await readBytes(path.join(lock, 'owner.json'), 4096)).toString('utf8'))); }
  private async exclusive<T>(fn: () => Promise<T>): Promise<T> {
    await this.init(); const lock = path.join(this.root, '.writer'), recovery = path.join(this.root, '.recovery');
    if (await exists(recovery)) stop('队列锁恢复尚未完成，需要检查。'); this.assertWritable();
    try { await fs.mkdir(lock, { mode: 0o700 }); } catch (e) { if (code(e, 'EEXIST')) stop('队列由另一窗口持有或异常退出留下锁，请明确恢复锁。'); throw e; }
    const token = randomUUID();
    try {
      await this.writeFile(path.join(lock, 'owner.json'), JSON.stringify({ pid: process.pid, host: hostname(), token })); await syncDirectory(lock); await syncDirectory(this.root);
      if (await exists(recovery)) stop('另一窗口正在恢复锁。'); await this.checkSidecars(); return await fn();
    } finally {
      const current = await this.owner(lock).catch(() => undefined);
      if (current?.token === token) { await fs.unlink(path.join(lock, 'owner.json')); await fs.rmdir(lock); }
    }
  }
  /** @aiPurpose Reclaims only a proven-dead same-host writer under an exclusive recovery guard. @aiUsage Live/PID-reused/unknown owners and orphaned guards stop for operator inspection. */
  async recoverAbandonedWriter(): Promise<void> {
    await this.init(); const recovery = path.join(this.root, '.recovery'), lock = path.join(this.root, '.writer');
    this.assertWritable(); await fs.mkdir(recovery, { mode: 0o700 });
    try {
      if (!await exists(lock)) return;
      const owner = await this.owner(lock);
      if (owner.host !== hostname() || typeof owner.pid !== 'number' || !Number.isSafeInteger(owner.pid) || owner.pid < 1) stop('无法证明原锁拥有者已退出。'); id(owner.token);
      try { process.kill(owner.pid, 0); stop('原锁进程仍存在；不会抢占。'); } catch (e) { if (!code(e, 'ESRCH')) throw e; }
      this.assertWritable(); await fs.unlink(path.join(lock, 'owner.json')); await fs.rmdir(lock); await syncDirectory(this.root);
    } finally { await fs.rmdir(recovery); }
  }
  private async readAssociations(): Promise<LocalAssociation[]> {
    const dir = path.join(this.root, 'associations'), entries = await fs.readdir(dir);
    if (entries.length > LOCAL_QUEUE_LIMITS.associations) stop('本机关联超过预算。');
    return Promise.all(entries.map(async name => { const a = association(unwrap(await readBytes(path.join(dir, name), LOCAL_QUEUE_LIMITS.metadataBytes))); if (name !== `${a.id}.json`) stop('关联文件名不一致。'); return a; }));
  }
  /** @aiPurpose Lists stored mappings without promoting their connection state. @aiUsage Corrupt associations fail discovery rather than becoming empty. */
  async associations(): Promise<LocalAssociation[]> { return this.exclusive(() => this.readAssociations()); }
  private async readConnection(a: LocalAssociation): Promise<ConfirmedAssociation | undefined> {
    const filename = path.join(this.root, 'connections', `${a.id}.json`);
    return await exists(filename) ? checkedConnection(unwrap(await readBytes(filename, LOCAL_QUEUE_LIMITS.metadataBytes)), a) : undefined;
  }
  private async checkSidecars(): Promise<void> {
    for (const name of ['connections', 'registrations', 'deliveries']) {
      const dir = path.join(this.root, name), entries = await fs.readdir(dir);
      if (entries.length > (name === 'deliveries' ? LOCAL_QUEUE_LIMITS.intents : LOCAL_QUEUE_LIMITS.associations)) stop('本机侧存记录超过预算；保留原记录。');
      for (const entry of entries) {
        if (!entry.endsWith('.json') || entry.startsWith('.')) stop('本机侧存记录未完成；请检查原记录，禁止覆盖。');
        const key = id(entry.slice(0, -5));
        const original = name === 'deliveries' ? path.join(this.root, 'intents', key) : path.join(this.root, 'associations', `${key}.json`);
        if (!await exists(original)) stop('本机侧存记录缺少原始意图或关联；保留原记录。');
        unwrap(await readBytes(path.join(dir, entry), LOCAL_QUEUE_LIMITS.metadataBytes));
      }
    }
  }
  private async storageBytes(): Promise<number> {
    let total = 0;
    for (const name of ['associations', 'intents', 'connections', 'deliveries', 'registrations']) {
      const dir = path.join(this.root, name), entries = await fs.readdir(dir);
      if (entries.length > (name === 'intents' || name === 'deliveries' ? LOCAL_QUEUE_LIMITS.intents : LOCAL_QUEUE_LIMITS.associations)) stop('本机队列数量超过预算。');
      for (const entry of entries) {
        const filename = path.join(dir, entry);
        const files = name === 'intents' ? (await directory(filename), await fs.readdir(filename)) : [entry];
        if (files.length > LOCAL_QUEUE_LIMITS.attachments + 1) stop('本机意图文件数量超过预算。');
        for (const file of files) {
          const stat = await fs.lstat(name === 'intents' ? path.join(filename, file) : filename);
          if (!stat.isFile() || stat.isSymbolicLink()) stop('本机队列文件类型异常。');
          total += stat.size;
        }
      }
    }
    return total;
  }
  private async record(directoryName: 'connections' | 'deliveries' | 'registrations', name: string, value: unknown): Promise<void> {
    const data = envelope(value); if (Buffer.byteLength(data) > LOCAL_QUEUE_LIMITS.metadataBytes) stop('Delivery record exceeds the local metadata budget.');
    const dir = path.join(this.root, directoryName), temporary = path.join(dir, `.pending-${id(name)}-${randomUUID()}`);
    if (await this.storageBytes() + Buffer.byteLength(data) > LOCAL_QUEUE_LIMITS.totalBytes) stop('本机队列累计字节达到 128 MiB；保留原记录。');
    try { await this.writeFile(temporary, data); this.assertWritable(); await fs.rename(temporary, path.join(dir, `${name}.json`)); await syncDirectory(dir); }
    finally { await fs.unlink(temporary).catch(e => { if (!code(e, 'ENOENT')) throw e; }); }
  }
  /** @aiPurpose Reads a confirmed mapping without changing original association records. @aiUsage Missing is unconfirmed; corrupt or changed scope is an explicit stop. */
  async connection(associationId: string): Promise<ConfirmedAssociation | undefined> {
    return this.exclusive(async () => { const a = (await this.readAssociations()).find(a => a.id === id(associationId)); if (!a) stop('Association is missing.'); return this.readConnection(a); });
  }
  private async readRegistration(a: LocalAssociation): Promise<PendingAssociation | undefined> {
    const filename = path.join(this.root, 'registrations', `${a.id}.json`); if (!await exists(filename)) return undefined;
    return registrationFrom(unwrap(await readBytes(filename, LOCAL_QUEUE_LIMITS.metadataBytes)), a);
  }
  /** @aiPurpose Discovers the original target/reference without reading Product's journal. @aiUsage A null reference needs bounded Product pending discovery before another prepare. */
  async registration(associationId: string): Promise<PendingAssociation | undefined> {
    return this.exclusive(async () => { const a = (await this.readAssociations()).find(a => a.id === id(associationId)); if (!a) stop('Association is missing.'); return this.readRegistration(a); });
  }
  /** @aiPurpose Holds cross-window ownership through Product preparation and saving its opaque reference. @aiUsage Recover prepare-before-reference crashes with bounded discovery; only Product persists the business action. */
  async prepareRegistration(associationId: string, target: VscodeProjectTarget, label: string, actions: VscodeRegistrationActions): Promise<VscodeRegistrationIntent> {
    return this.exclusive(async () => {
      const a = (await this.readAssociations()).find(a => a.id === id(associationId)); if (!a) stop('Association is missing.');
      const value: PendingAssociation = { schema: 1, associationId: a.id, target: checkedProjectTarget(target), label: text(label), reference: null };
      if (target.backend !== a.backend || target.dataDir !== a.dataDir || target.projectId !== a.projectId || target.actor.actorId !== a.actorId) stop('Registration target differs from the original association.');
      const existing = await this.readRegistration(a);
      if (existing && canonical({ ...existing, reference: null }) !== canonical(value)) stop('Original registration cannot be replaced.');
      const pending = existing ?? value; await this.record('registrations', a.id, pending);
      const listed = await actions.listPending(); if (!listed.ok) stop('Product registration discovery failed; original intent retained.');
      const matches = listed.value.filter(i => i.source.externalIdentity === a.id);
      if (matches.length > 1) stop('Multiple original registration intents require explicit reconciliation.');
      let intent = matches[0];
      if (pending.reference && !intent) stop('Original registration has a reference; recover it instead of preparing a replacement.');
      if (!intent) {
        const result = await actions.prepare({ externalIdentity: a.id, requestedSourceId: a.requestedSourceId, label: pending.label, sourceRootDirectory: fileURLToPath(a.folderUri), descriptor: associationDescriptor(a) });
        if (!result.ok) stop('Product registration preparation failed; original mapping retained.'); intent = result.value;
      }
      if (canonical(intent.target) !== canonical(pending.target) || intent.source.label !== pending.label || intent.sourceRootDirectory !== fileURLToPath(a.folderUri) || (pending.reference !== null && intent.reference !== pending.reference)) stop('Product registration intent differs from the original association.');
      checkedConnection({ schema: 1, associationId: a.id, associationDigest: digest(canonical(a)), target: pending.target, source: intent.source, proof: { kind: 'registered', reference: intent.reference } }, a);
      await this.record('registrations', a.id, { ...pending, reference: intent.reference }); return intent;
    });
  }
  /** @aiPurpose Publishes one explicitly verified source mapping. @aiUsage The caller supplies an actual registration result or independently selected getSource result, never inferred membership. */
  async confirmAssociation(associationId: string, target: VscodeProjectTarget, source: SourceConnection, proof: ConfirmedAssociation['proof']): Promise<ConfirmedAssociation> {
    return this.exclusive(async () => {
      const a = (await this.readAssociations()).find(a => a.id === id(associationId)); if (!a) stop('Association is missing.');
      const confirmed = checkedConnection({ schema: 1, associationId: a.id, associationDigest: digest(canonical(a)), target, source, proof }, a);
      const previous = await this.readConnection(a);
      if (previous && canonical(previous) !== canonical(confirmed)) stop('Confirmed mapping cannot be rebound; explicitly create a separate association.');
      await this.record('connections', a.id, confirmed); return confirmed;
    });
  }
  /** @aiPurpose Builds a validated ready command from original stored facts only. @aiUsage Show its exact request and scope before approving; this method performs no stage or submit. */
  async prepareDelivery(intentId: string): Promise<ReadyCapture> {
    return this.exclusive(async () => {
      const prepared = await this.readIntentDirectory(intentId), connection = await this.readConnection(prepared.intent.association);
      if (!connection) stop('This original association has not been verified.');
      return readyCapture(prepared, connection);
    });
  }
  private async readDelivery(prepared: PreparedLocalIntent): Promise<CaptureDelivery | undefined> {
    const filename = path.join(this.root, 'deliveries', `${prepared.intent.id}.json`);
    return await exists(filename) ? deliveryFrom(unwrap(await readBytes(filename, LOCAL_QUEUE_LIMITS.metadataBytes)), prepared) : undefined;
  }
  /** @aiPurpose Exposes original delivery state for explicit queue recovery. @aiUsage Authority for stored committed receipts is reverified in deliver before reporting project success. */
  async delivery(intentId: string): Promise<CaptureDelivery | undefined> { return this.exclusive(async () => this.readDelivery(await this.readIntentDirectory(intentId))); }
  /** @aiPurpose Durably approves an unchanged displayed command before any stage. @aiUsage Re-observe the original bytes and mapping under ownership; same-plan retries do not overwrite delivery progress. */
  async approveDelivery(expected: ReadyCapture): Promise<CaptureDelivery> {
    return this.exclusive(async () => {
      const prepared = await this.readIntentDirectory(expected.intentId), connection = await this.readConnection(prepared.intent.association);
      if (!connection) stop('Confirmed association is missing.');
      const ready = readyCapture(prepared, connection);
      if (canonical(ready) !== canonical(expected)) stop('Capture confirmation has changed.');
      const existing = await this.readDelivery(prepared);
      if (existing) { if (canonical(existing.ready) !== canonical(ready)) stop('Original ready capture differs.'); return existing; }
      const delivery: CaptureDelivery = { schema: 1, ready, phase: 'ready' };
      await this.record('deliveries', ready.intentId, delivery); return delivery;
    });
  }
  /** @aiPurpose Delivers or recovers one approved original capture with exclusive cross-window ownership. @aiUsage Query-only mode never stages or submits; replay requires explicit caller intent and an unexpired authoritative guarantee. */
  async deliver(intentId: string, session: VscodeProjectSession, mode: 'execute' | 'recover', options?: CallOptions): Promise<CaptureDeliveryReport> {
    return this.exclusive(async () => {
      const prepared = await this.readIntentDirectory(intentId);
      let delivery = await this.readDelivery(prepared); if (!delivery) stop('Explicit project-save confirmation is required.');
      const ready = delivery.ready, key = captureKey(ready), client = session.client;
      assertSession(session, ready.connection.target);
      const admission = () => { this.assertWritable(); options?.signal?.throwIfAborted(); assertSession(session, ready.connection.target); };
      const checkedCommit = (request: CommandRequest<'submitCapture'>, result: CommandResult<'submitCapture'>) => result.status !== 'committed' || session.verifyCaptureReceipt(structuredClone(request), structuredClone(result.receipt)).ok;
      const recordResult = async (value: CaptureDelivery): Promise<CaptureDeliveryReport> => {
        try { await this.record('deliveries', intentId, value); return { delivery: value, localRecord: 'saved' }; }
        catch (e) { return { delivery: value, localRecord: 'failed', recordingError: e instanceof Error ? e.message : String(e) }; }
      };
      if (delivery.phase === 'settled') {
        if (!checkedCommit(delivery.request, delivery.result)) stop('Stored receipt failed original-scope verification.');
        return { delivery, localRecord: 'saved' };
      }
      const wasUnknown = delivery.phase !== 'ready';
      let replaySafeUntil: string | undefined;
      if (delivery.phase !== 'ready') {
        let lookup;
        try { const response = await client.lookupReceipt(key, options); if (response.ok) { const checked = parseClientReceiptLookup(key, response.value); if (checked.ok) lookup = checked.value; } } catch { /* A lost query cannot prove noncommit. */ }
        if (lookup?.status === 'found' && session.verifyCaptureReceipt(structuredClone(delivery.request), structuredClone(lookup.receipt)).ok) return recordResult({ schema: 1, ready, phase: 'settled', request: delivery.request, result: { status: 'committed', receipt: lookup.receipt } });
        if (lookup?.status === 'not-found' && lookup.replaySafeUntil && Date.parse(lookup.replaySafeUntil) > Date.now()) replaySafeUntil = lookup.replaySafeUntil;
        if (mode === 'recover' || !replaySafeUntil) return recordResult({ schema: 1, ready, phase: 'unknown', request: delivery.request, reason: 'No verified receipt. Original intent retained; replay requires an explicit unexpired guarantee.' });
      } else if (mode === 'recover') return { delivery, localRecord: 'saved' };
      admission();
      const source = await client.getSource(ready.connection.source.sourceId, options);
      if (!source.ok || canonical(source.value) !== canonical(ready.connection.source)) stop('Original source changed or is unavailable.');
      const preview = await client.previewCapture(structuredClone(ready.request.graph), options);
      if (!preview.ok || preview.value.gaps.some(g => !g.canContinue || g.severity === 'blocking' || !ready.request.acceptedGaps.some(a => canonical(a) === canonical(g)))) stop('Capture validation failed or requires additional gap confirmation.');
      if (preview.value.resource.status === 'matched' && ready.request.resourceChoice.kind === 'existing' && preview.value.resource.resource.resourceId !== ready.request.resourceChoice.resourceId) stop('Resource match conflicts with the original explicit choice.');
      const stages: AttachmentStageReceipt[] = [];
      for (const [index, attachment] of prepared.intent.attachments.entries()) {
        admission();
        const stageKey = { mutation: key, captureId: ready.request.graph.captureId, evidenceKey: attachment.evidenceKey };
        const fact = ready.request.graph.evidence.find(e => e.evidenceKey === attachment.evidenceKey);
        if (!fact || fact.state !== 'acquired') stop('Original acquired evidence is missing.');
        const read = await client.getAttachmentStage(stageKey, options);
        if (!read.ok) stop('Stage lookup failed; the original stage is retained.');
        let state = read.value;
        if (state.status === 'uploading') stop('Original attachment is still uploading.');
        if (state.status === 'expired' || state.status === 'unavailable' || (state.status === 'staged' && Date.parse(state.receipt.expiresAt) <= Date.now())) {
          admission();
          const result = await client.stageAttachment({ stageKey, mediaType: fact.mediaType, representation: fact.bytes, bytes: Uint8Array.from(prepared.bytes[index]!) }, options);
          if (!result.ok) stop('Attachment stage response unavailable; recover the original stage key.');
          state = result.value;
        }
        if (state.status !== 'staged' && state.status !== 'bound') stop('Attachment is not ready.');
        if (!state.receipt.stageId || !Number.isFinite(Date.parse(state.receipt.expiresAt)) || (state.status === 'staged' && Date.parse(state.receipt.expiresAt) <= Date.now())) stop('Attachment stage has expired or has invalid retention.');
        if (canonical(state.receipt.stageKey) !== canonical(stageKey) || canonical(state.receipt.manifest) !== canonical(attachment.manifest) || state.receipt.projectId !== key.projectId || state.receipt.captureId !== stageKey.captureId || state.receipt.evidenceKey !== attachment.evidenceKey) stop('Stage receipt does not match original scope or bytes.');
        stages.push(state.receipt);
      }
      const parsed = parseClientCommandRequest('submitCapture', { ...ready.request, stages }); if (!parsed.ok) stop(parsed.error.message);
      const request = parsed.value;
      const replayAllowed = () => { if (wasUnknown && (!replaySafeUntil || Date.parse(replaySafeUntil) <= Date.now())) stop('Replay window expired; original outcome remains unknown.'); };
      admission(); replayAllowed();
      delivery = { schema: 1, ready, phase: 'dispatching', request };
      await this.record('deliveries', intentId, delivery);
      admission(); replayAllowed();
      let result: CommandResult<'submitCapture'>;
      try { const parsed = parseClientCommandResult(key, await client.submitCapture(structuredClone(request), options)); result = parsed.ok ? parsed.value : { status: 'unknown', key, cause: 'invalid-response' }; }
      catch { result = { status: 'unknown', key, cause: options?.signal?.aborted ? 'cancelled' : 'transport' }; }
      if (result.status === 'committed' && checkedCommit(request, result)) return recordResult({ schema: 1, ready, phase: 'settled', request, result });
      if (result.status === 'rejected' && !wasUnknown) return recordResult({ schema: 1, ready, phase: 'settled', request, result });
      return recordResult({ schema: 1, ready, phase: 'unknown', request, reason: 'No verified commit; retain the original command for receipt recovery.' });
    });
  }
  /** @aiPurpose Persists explicit local association intent with stable opaque identity. @aiUsage Exact repeats reuse identity; changed folders/targets create separate mappings. */
  async associate(input: RequestedAssociation, source: SourceDescriptor): Promise<LocalAssociation> {
    const request = requested(copy(input)), d = descriptor(copy(source));
    return this.exclusive(async () => {
      const all = await this.readAssociations(), candidate = { ...request, descriptor: d };
      const same = all.find(a => canonical({ ...requested(copy(a)), descriptor: a.descriptor }) === canonical(candidate)); if (same) return same;
      if (all.length >= LOCAL_QUEUE_LIMITS.associations) stop('本机关联达到 128 条上限；未删除任何关联。');
      const a = association(copy({ ...candidate, id: randomUUID(), schema: 1, kind: 'local-association', connection: 'unconfirmed' }));
      if (await this.storageBytes() + Buffer.byteLength(envelope(a)) > LOCAL_QUEUE_LIMITS.totalBytes) stop('本机队列累计字节达到 128 MiB。');
      const dir = path.join(this.root, 'associations'), temp = path.join(dir, `.pending-${a.id}`);
      await this.writeFile(temp, envelope(a)); this.assertWritable(); await fs.rename(temp, path.join(dir, `${a.id}.json`)); await syncDirectory(dir); return a;
    });
  }
  private async readIntentDirectory(name: string): Promise<PreparedLocalIntent> {
    id(name); const dir = path.join(this.root, 'intents', name); await directory(dir);
    const intent = intentFrom(unwrap(await readBytes(path.join(dir, 'intent.json'), LOCAL_QUEUE_LIMITS.metadataBytes))); if (intent.id !== name) stop('意图目录与内容标识不一致。');
    const names = await fs.readdir(dir);
    if (names.length !== intent.attachments.length + 1 || names.some(n => n !== 'intent.json' && !intent.attachments.some((_, i) => n === `${i}.bin`))) stop('意图存在未知或缺失文件。');
    const bytes = await Promise.all(intent.attachments.map((a, i) => readBytes(path.join(dir, `${i}.bin`), a.manifest.byteLength)));
    return { intent, bytes: checkedBytes({ intent, bytes }) };
  }
  private async entries(): Promise<LocalQueueEntry[]> {
    const names = await fs.readdir(path.join(this.root, 'intents')); if (names.length > LOCAL_QUEUE_LIMITS.intents) stop('本机队列超过 64 条上限。');
    const entries: LocalQueueEntry[] = []; let total = 0;
    for (const name of names) {
      try {
        const value = await this.readIntentDirectory(name);
        const delivery = await this.readDelivery(value);
        total += Buffer.byteLength(envelope(value.intent)) + value.bytes.reduce((n, b) => n + b.byteLength, 0);
        if (total > LOCAL_QUEUE_LIMITS.totalBytes) stop('本机队列累计字节超过 128 MiB。');
        entries.push({ status: 'local', value, ...(delivery ? { delivery } : {}) });
      } catch (e) { entries.push({ status: 'stopped', name, reason: e instanceof Error ? e.message : '本机意图不可读。' }); }
    }
    return entries;
  }
  /** @aiPurpose Verifies original metadata and bytes during discovery. @aiUsage Stopped entries remain visible and are never automatically repaired. */
  async list(): Promise<LocalQueueEntry[]> { return this.exclusive(() => this.entries()); }
  /** @aiPurpose Deletes only an explicitly acknowledged, unchanged local-unbound intent. @aiUsage This schema has never dispatched; future unknown/ready schemas are rejected and retained. */
  async discard(confirmed: LocalIntent): Promise<void> {
    const expected = intentFrom(copy(confirmed));
    await this.exclusive(async () => {
      const current = await this.readIntentDirectory(expected.id);
      if (canonical(current.intent) !== canonical(expected)) stop('本机意图已改变，不能按旧确认删除。');
      if (await exists(path.join(this.root, 'deliveries', `${expected.id}.json`))) stop('This intent has project delivery state and cannot be discarded as an unbound local capture.');
      const dir = path.join(this.root, 'intents'), removed = path.join(dir, `.discarded-${expected.id}`);
      this.assertWritable(); await fs.rename(path.join(dir, expected.id), removed); await syncDirectory(dir);
      this.assertWritable(); await fs.rm(removed, { recursive: true }); await syncDirectory(dir);
    });
  }
  /** @aiPurpose Durably publishes complete intent/bytes without any delivery effects. @aiUsage Same-ID retries check exact content; post-rename sync failure remains uncertain. */
  async publish(prepared: PreparedLocalIntent): Promise<LocalIntent> {
    const intent = intentFrom(copy(prepared.intent)), bytes = checkedBytes({ intent, bytes: prepared.bytes }), metadata = envelope(intent);
    if (Buffer.byteLength(metadata) > LOCAL_QUEUE_LIMITS.metadataBytes) stop('本机意图元数据超过 4 MiB。');
    return this.exclusive(async () => {
      const entries = await this.entries(); if (entries.some(e => e.status === 'stopped')) stop('队列含损坏或未完成记录；原意图保留，请先检查。');
      const same = entries.find(e => e.status === 'local' && e.value.intent.id === intent.id), dir = path.join(this.root, 'intents');
      if (same?.status === 'local') { if (canonical(same.value.intent) !== canonical(intent)) stop('同一本机标识内容不同，禁止覆盖。'); await syncDirectory(path.join(dir, intent.id)); await syncDirectory(dir); return same.value.intent; }
      const total = await this.storageBytes();
      if (entries.length >= LOCAL_QUEUE_LIMITS.intents || total + Buffer.byteLength(metadata) + bytes.reduce((n, b) => n + b.byteLength, 0) > LOCAL_QUEUE_LIMITS.totalBytes) stop('本机队列数量或字节达到上限；未删除未确认意图。');
      const temp = path.join(dir, `.pending-${intent.id}`), final = path.join(dir, intent.id); this.assertWritable(); await fs.mkdir(temp, { mode: 0o700 }); let renamed = false;
      try {
        for (const [i, b] of bytes.entries()) await this.writeFile(path.join(temp, `${i}.bin`), b);
        await this.writeFile(path.join(temp, 'intent.json'), metadata); await syncDirectory(temp); this.assertWritable(); await fs.rename(temp, final); renamed = true; await syncDirectory(dir); return intent;
      } catch (e) { if (!renamed) await fs.rm(temp, { recursive: true, force: true }).catch(() => undefined); throw e; }
    });
  }
}
