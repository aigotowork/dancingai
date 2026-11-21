/** @aiPurpose Adapt exact retained Packet values to the existing public read protocol without opening a legacy mutable provider. */
import * as C from '@dancingai/feedback/history-model';
import type {CallOptions, ClientError, PacketSlot, PacketPage, QueryResult} from '@dancingai/feedback/clients';
import type {PacketAgentClient} from '@dancingai/feedback/clients';
type PacketReadClient = Pick<PacketAgentClient, 'projectId' | 'readPacket' | 'readPacketItems' | 'readEvidence'>;
import {openFeedbackHistory} from '@dancingai/feedback/history-reading/node';
import type {FeedbackHistoryReader, HistoryFailure} from '@dancingai/feedback/history-reading';

const domain = (code: C.DomainErrorCode, message: string): {ok: false; error: ClientError} => ({ok: false, error: {kind: 'domain', error: {code, message, retryable: false}}});
const integrity = (message: string): {ok: false; error: ClientError} => ({ok: false, error: {kind: 'provider', code: 'integrity', message, retryable: false}});
function historyFailure(failure: HistoryFailure): {ok: false; error: ClientError} {
  if (failure.reason === 'missing') return domain('not-found', failure.description);
  if (failure.reason === 'invalid') return domain('validation', failure.description);
  if (failure.reason === 'integrity' || failure.reason === 'unsupported') return integrity(failure.description);
  return {ok: false, error: {kind: 'provider', code: 'unavailable', message: failure.description, retryable: false}};
}
/** @aiPurpose Open a bounded immutable historical source for original CLI readers. @aiUsage Host supplies the exact original project/full actor/root. SQLite must be closed/checkpointed; no repair, mutation, source collection or recovery runs. Close after draining calls. */
export async function openHistoryPacketClient(input: {backend: 'filesystem' | 'sqlite'; dataDirectory: string; projectId: C.ProjectId; actor: C.ActorRef; evidenceBytes?: number}): Promise<QueryResult<{client: PacketReadClient; close: () => Promise<C.ApplicationResult<void>>}>> {
  const actor = C.parseContract('actor', input.actor);
  if (!actor.ok) return domain('validation', actor.error.message);
  const opened = await openFeedbackHistory({sourceId: input.dataDirectory, backend: input.backend, dataDirectory: input.dataDirectory, projectId: input.projectId, limits: {evidenceBytes: input.evidenceBytes ?? 16 * 1024 * 1024}});
  if (opened.status !== 'available') return historyFailure(opened);
  const reader = opened.value;
  return {ok: true, value: {client: composeHistoryPacketClient(reader, actor.value), close: async () => {await reader.close(); return {ok: true, value: undefined};}}};
}
/** @aiPurpose Preserve original Packet item/basis/gap/cursor and evidence envelopes over a borrowed history reader. @aiUsage Actor selection remains host-owned; this adapter never reads current source content or executes retained receipts. */
export function composeHistoryPacketClient(reader: FeedbackHistoryReader, actor: C.ActorRef): PacketReadClient {
  const parsedActor = C.parseContract('actor', actor);
  if (!parsedActor.ok) throw new TypeError(parsedActor.error.message);
  actor = structuredClone(parsedActor.value);
  const projectId = reader.selection.project.projectId;
  const cancelled = (options?: CallOptions): {ok: false; error: ClientError} | undefined => options?.signal?.aborted ? {ok: false, error: {kind: 'client', code: 'cancelled', message: 'Historical read cancelled'}} : undefined;
  function bundle(packetId: C.PacketId, options?: CallOptions): QueryResult<C.PacketBundle> {
    const stopped = cancelled(options); if (stopped) return stopped;
    try {C.asPacketId(packetId);} catch {return domain('validation', 'Packet ID must be valid');}
    const result = reader.read({kind: 'packetBundle', id: packetId, version: 1});
    if (result.status !== 'available') return historyFailure(result);
    if (result.value.value.packet.projectId !== projectId) return domain('permission-denied', 'Packet is outside the selected project');
    if (result.value.value.packet.packetId !== packetId) return integrity('Historical source returned a different Packet');
    if (result.value.value.packet.expiresAt && Date.parse(result.value.value.packet.expiresAt) <= Date.now()) return domain('packet-expired', 'Packet has expired');
    return {ok: true, value: result.value.value};
  }
  const cursor = (packet: C.Packet, offset: number) => Buffer.from(JSON.stringify([1, projectId, actor.actorId, packet.packetId, packet.schemaVersion, offset])).toString('base64url');
  return {
    projectId,
    async readPacket(packetId, options) {const read = bundle(packetId, options); return read.ok ? {ok: true, value: read.value.packet} : read;},
    async readPacketItems(input, options): Promise<QueryResult<PacketPage>> {
      const read = bundle(input.packetId, options); if (!read.ok) return read;
      if (!Number.isSafeInteger(input.pageSize) || input.pageSize < 1) return domain('validation', 'pageSize must be a positive safe integer');
      const packet = read.value.packet;
      let start = 0;
      if (input.cursor !== undefined) {
        try {
          const value: unknown = JSON.parse(Buffer.from(input.cursor, 'base64url').toString());
          if (!Array.isArray(value) || value.length !== 6 || !Number.isSafeInteger(value[5]) || value[5] <= 0 || value[5] >= packet.itemIds.length || input.cursor !== cursor(packet, value[5])) throw new Error('foreign cursor');
          start = value[5];
        } catch {return {ok: false, error: {kind: 'application', code: 'query-cursor-invalid', message: 'Cursor does not match the Packet, schema, project or actor', retryable: false}};}
      }
      const slots: PacketSlot[] = [];
      for (const itemId of packet.itemIds.slice(start, start + input.pageSize)) {
        const item = C.readPacketItem(read.value, itemId, {allowed: true, itemAllowed: true, now: C.asIsoDateTime(new Date().toISOString())});
        if (!item.ok) return domain(item.error.code, item.error.message);
        if (item.value.item) slots.push({status: 'item', itemId, item: item.value.item, gaps: item.value.gaps});
        else if (item.value.gaps[0]) slots.push({status: 'gap', itemId, gaps: [item.value.gaps[0], ...item.value.gaps.slice(1)]});
        else return integrity('Stored Packet is missing an item without a recorded gap');
      }
      const end = start + slots.length;
      return {ok: true, value: {packetId: packet.packetId, snapshotId: packet.packetId, startIndex: start, slots, nextCursor: end < packet.itemIds.length ? cursor(packet, end) : null}};
    },
    async readEvidence(input, options) {
      const read = bundle(input.packetId, options); if (!read.ok) return read;
      const checked = C.parseContract('evidenceRef', input.ref); if (!checked.ok) return domain('validation', checked.error.message);
      const ref = checked.value;
      const item = C.readPacketItem(read.value, input.itemId, {allowed: true, itemAllowed: true, now: C.asIsoDateTime(new Date().toISOString())});
      if (!item.ok) return domain(item.error.code, item.error.message);
      const summary = item.value.item?.evidence.find(value => value.evidenceId === ref.evidenceId && value.revisionId === ref.revisionId);
      if (!summary) return domain('validation', 'Evidence reference does not belong to this fixed Packet item');
      const denied = item.value.gaps.find(gap => gap.code === 'permission-denied' && (!gap.evidenceIds?.length || gap.evidenceIds.includes(ref.evidenceId)));
      if (denied) return {ok: true, value: {status: 'forbidden', ref, description: denied.description}};
      if (summary.completeness === 'missing') return {ok: true, value: {status: 'unavailable', ref, description: summary.gap.description}};
      const evidence = await reader.evidence({owner: {kind: 'packetBundle', id: input.packetId, version: 1}, ref});
      const stopped = cancelled(options); if (stopped) return stopped;
      if (evidence.status !== 'available') return evidence.reason === 'missing' ? {ok: true, value: {status: 'unavailable', ref, description: evidence.description}} : historyFailure(evidence);
      const representation = evidence.value.representation;
      if (representation.kind === 'bytes') {
        return {ok: true, value: {status: 'bytes', ref, bytes: representation.bytes, manifest: representation.manifest}};
      }
      if (representation.content.kind === 'blob') return integrity('Historical reader returned an unresolved byte object');
      return {ok: true, value: {status: 'available', ref, content: representation.content}};
    },
  };
}
