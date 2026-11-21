/** Delivers one durable frozen capture; extracted from the existing Browser no-replay coordinator. */
import { canonicalJson, type JsonValue } from '@dancingai/feedback/history-model';
import type { AttachmentStageReceipt, CommandReceipt, CommandRequest } from '@dancingai/feedback/clients';
import type { CaptureIntentRecord, CaptureDeliveryStore, CaptureDeliverySession, CaptureDeliveryOutcome } from './contracts.js';
const equal = (left: unknown, right: unknown) => canonicalJson(left as JsonValue) === canonicalJson(right as JsonValue);
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
function assertSession(record: CaptureIntentRecord, session: CaptureDeliverySession): void {
  if (session.invalidated.aborted || !equal(record.intent.target, session.target) ||
    session.client.projectId !== record.intent.target.projectId || !equal(session.client.actor, record.intent.target.actor)) throw new Error('Original provider/project/full actor is not the active acquired session.');
}
function requestFor(record: CaptureIntentRecord): CommandRequest<'submitCapture'> {
  return structuredClone({ ...record.intent.request, stages: record.delivery.status === 'prepared' ? [] : record.delivery.stages });
}
async function recordCommit(store: CaptureDeliveryStore, record: CaptureIntentRecord, session: CaptureDeliverySession, receipt: CommandReceipt<'submitCapture'>): Promise<CaptureDeliveryOutcome> {
  const verified = session.verifyCaptureReceipt(requestFor(record), receipt);
  if (!verified.ok) return { status: 'unknown', reason: `Receipt did not verify against the original intent: ${verified.error.message}` };
  try {
    const saved = await store.compare(record.intent.id, record.revision, { status: 'committed', receipt, stages: requestFor(record).stages });
    if (!saved) {
      const latest = await store.get(record.intent.id);
      if (latest?.delivery.status === 'committed' && equal(latest.delivery.receipt, receipt)) return { status: 'committed', receipt, localRecord: 'saved' };
      throw new Error('Another view changed local receipt recording.');
    }
    return { status: 'committed', receipt, localRecord: 'saved' };
  } catch (error) { return { status: 'committed', receipt, localRecord: 'failed', recordingError: message(error) }; }
}
async function markUnknown(store: CaptureDeliveryStore, record: CaptureIntentRecord, reason: string): Promise<CaptureDeliveryOutcome> {
  try { await store.compare(record.intent.id, record.revision, { status: 'unknown', stages: requestFor(record).stages, reason }); } catch { /* Durable dispatching remains unknown after restart. */ }
  return { status: 'unknown', reason };
}

/** @aiPurpose Runs the sole worker's explicit first dispatch after atomic retention. @aiUsage Compare-state admission prevents concurrent UIs from dispatching twice; restart uses recover instead. */
export async function dispatchCapture(store: CaptureDeliveryStore, session: CaptureDeliverySession, id: string, signal?: AbortSignal): Promise<CaptureDeliveryOutcome> {
  let record = await store.get(id);
  if (!record) return { status: 'not-dispatched', reason: 'Original durable intent is absent.' };
  if (record.delivery.status !== 'prepared') return recoverCapture(store, session, id, signal);
  try {
    assertSession(record, session);
    if (signal?.aborted) return { status: 'not-dispatched', reason: 'Cancelled before dispatch admission.' };
    const admitted = await store.compare(id, record.revision, { status: 'dispatching', stages: [] });
    if (!admitted) return { status: 'not-dispatched', reason: 'Another worker/view already admitted this intent; use recovery.' };
    record = admitted;
    for (const attachment of record.intent.attachments) {
      assertSession(record, session);
      const evidence = record.intent.request.graph.evidence.find(item => item.evidenceKey === attachment.evidenceKey);
      if (!evidence || evidence.state !== 'acquired') throw new Error('Original acquired evidence is missing.');
      const stageKey = { mutation: record.intent.key, captureId: record.intent.request.graph.captureId, evidenceKey: attachment.evidenceKey };
      const staged = await session.client.stageAttachment({ stageKey, mediaType: attachment.manifest.mediaType, representation: evidence.bytes, bytes: attachment.bytes.slice() }, { signal });
      if (!staged.ok) throw new Error(`Acquired evidence upload failed: ${JSON.stringify(staged.error)}`);
      if (staged.value.status !== 'staged' && staged.value.status !== 'bound') throw new Error(`Acquired evidence is ${staged.value.status}; no metadata commit attempted.`);
      const receipt: AttachmentStageReceipt = staged.value.receipt;
      if (!equal(receipt.stageKey, stageKey) || !equal(receipt.manifest, attachment.manifest) || receipt.projectId !== record.intent.target.projectId ||
        receipt.captureId !== record.intent.request.graph.captureId || receipt.evidenceKey !== attachment.evidenceKey) throw new Error('Stage receipt differs from original key or exact byte manifest.');
      const updated = await store.compare(id, record.revision, { status: 'dispatching', stages: [...requestFor(record).stages, receipt] });
      if (!updated) throw new Error('Stage retention lost compare-state ownership.');
      record = updated;
    }
    assertSession(record, session);
    if (signal?.aborted) throw new Error('Cancelled after dispatch admission; original intent retained.');
    const result = await session.client.submitCapture(requestFor(record), { signal });
    if (result.status === 'committed') return recordCommit(store, record, session, result.receipt);
    if (result.status === 'unknown') return markUnknown(store, record, `Original capture delivery is unknown: ${result.cause}`);
    const reason = JSON.stringify(result.error);
    await store.compare(id, record.revision, { status: 'rejected', stages: requestFor(record).stages, reason });
    return { status: 'rejected', reason };
  } catch (error) {
    return record.delivery.status === 'prepared' ? { status: 'not-dispatched', reason: message(error) } : markUnknown(store, record, message(error));
  }
}

/** @aiPurpose Reconciles only the original receipt and stage state after uncertain dispatch. @aiUsage Not-found, expired, unavailable and renewed stages never trigger replay or replace original bytes. */
export async function recoverCapture(store: CaptureDeliveryStore, session: CaptureDeliverySession, id: string, signal?: AbortSignal): Promise<CaptureDeliveryOutcome> {
  const record = await store.get(id);
  if (!record) return { status: 'unknown', reason: 'Original durable intent is absent; manual reconciliation is required.' };
  if (record.delivery.status === 'prepared') return { status: 'not-dispatched', reason: 'Original intent is retained and has not been dispatched.' };
  if (record.delivery.status === 'rejected') return { status: 'rejected', reason: record.delivery.reason };
  try {
    assertSession(record, session);
    if (record.delivery.status === 'committed') {
      const verified = session.verifyCaptureReceipt(requestFor(record), record.delivery.receipt);
      return verified.ok ? { status: 'committed', receipt: record.delivery.receipt, localRecord: 'saved' } : { status: 'unknown', reason: verified.error.message };
    }
    const found = await session.client.lookupReceipt(record.intent.key, { signal });
    if (!found.ok) return markUnknown(store, record, `Original receipt query failed: ${JSON.stringify(found.error)}`);
    if (found.value.status === 'found') return recordCommit(store, record, session, found.value.receipt);
    const states: string[] = [];
    for (const attachment of record.intent.attachments) {
      const stage = await session.client.getAttachmentStage({ mutation: record.intent.key, captureId: record.intent.request.graph.captureId, evidenceKey: attachment.evidenceKey }, { signal });
      states.push(`${attachment.evidenceKey}: ${stage.ok ? stage.value.status : 'query-failed'}`);
    }
    return markUnknown(store, record, `Original receipt is ${found.value.status}; no replay is performed. ${states.join('; ')}`);
  } catch (error) { return markUnknown(store, record, message(error)); }
}
