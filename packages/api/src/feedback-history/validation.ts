/** @aiPurpose Validate canonical history payloads and exact response identity before browser presentation. */
import {isJsonObject, parseContract} from '@dancingai/feedback/history-model';
import type {HistoryAddress} from '@dancingai/feedback/history-reading';
function refused(): never {throw new Error('Historical response is invalid or belongs to another original record.');}
export function validateHistoryRecord(input: unknown, expected?: HistoryAddress) {
  if (!isJsonObject(input) || !isJsonObject(input.address) || !isJsonObject(input.value)) refused();
  const {address, value} = input;
  if (typeof address.kind !== 'string' || typeof address.id !== 'string' || !Number.isSafeInteger(address.version) || Number(address.version) < 1 || expected && (address.kind !== expected.kind || address.id !== expected.id || address.version !== expected.version)) refused();
  if (address.kind === 'packetBundle') {
    if (!isJsonObject(value.packet) || value.packet.packetId !== address.id || !parseContract('packet', value.packet).ok || !Array.isArray(value.items) || value.items.some(item => !parseContract('packetItem', item).ok)) refused();
  } else {
    const supported = ['sourceConnection', 'resource', 'revision', 'evidence', 'annotation', 'thread', 'review', 'resolutionRecord', 'resolution'];
    if (!supported.includes(address.kind)) refused();
    const parsed = parseContract(address.kind as 'annotation', value);
    if (!parsed.ok || value[address.kind === 'sourceConnection' ? 'sourceId' : `${address.kind}Id`] !== address.id || value.version !== undefined && value.version !== address.version) refused();
  }
}
export function validateHistoryResult(input: unknown, action: string, expected: Record<string, string | number | undefined>): void {
  if (!isJsonObject(input)) refused();
  if (input.status === 'unavailable') {if (!['missing', 'integrity', 'unsupported', 'limit', 'closed', 'invalid', 'io'].includes(String(input.reason)) || typeof input.description !== 'string') refused(); return;}
  if (input.status !== 'available' || !isJsonObject(input.value)) refused();
  const value = input.value;
  if (action === 'read') {validateHistoryRecord(value, expected as HistoryAddress); return;}
  if (action === 'list') {
    if (!Array.isArray(value.records) || value.records.length > Number(expected.limit ?? 100) || !Number.isSafeInteger(value.total) || Number(value.total) < value.records.length || value.nextOffset !== null && (!Number.isSafeInteger(value.nextOffset) || Number(value.nextOffset) < 0)) refused();
    for (const record of value.records) {validateHistoryRecord(record); if (!isJsonObject(record) || !isJsonObject(record.address) || expected.kind && record.address.kind !== expected.kind || expected.id && record.address.id !== expected.id) refused();}
    return;
  }
  if (action === 'review') {
    if (!parseContract('review', value.review).ok || !isJsonObject(value.review) || value.review.reviewId !== expected.id || value.review.version !== expected.version || !Array.isArray(value.slots)) refused();
    for (const slot of value.slots) {
      if (!isJsonObject(slot) || !isJsonObject(slot.basis) || !isJsonObject(slot.result)) refused();
      const result = slot.result;
      if (result.status === 'available') {if (!parseContract('annotation', result.value).ok || !isJsonObject(result.value) || result.value.annotationId !== slot.basis.annotationId || result.value.version !== slot.basis.version || !isJsonObject(result.value.target) || result.value.target.revisionId !== slot.basis.targetRevisionId) refused();}
      else validateHistoryResult(result, 'read', {});
    }
    return;
  }
  if (action === 'evidence') {
    if (!parseContract('evidenceRef', value.ref).ok || !isJsonObject(value.ref) || value.ref.evidenceId !== expected.evidence || value.ref.revisionId !== expected.revision || !parseContract('evidence', value.evidence).ok || !isJsonObject(value.evidence) || value.evidence.evidenceId !== expected.evidence || value.evidence.revisionId !== expected.revision || !isJsonObject(value.representation)) refused();
    const representation = value.representation;
    if (representation.kind === 'bytes') {if (typeof representation.base64 !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u.test(representation.base64) || !parseContract('byteManifest', representation.manifest).ok) refused();}
    else if (representation.kind !== 'content' || !isJsonObject(representation.content)) refused();
  }
}
