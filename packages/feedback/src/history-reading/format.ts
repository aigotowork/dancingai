/** @aiPurpose Validate original persisted values and finite reader limits without legacy provider imports. */
import {isJsonObject, isJsonValue, parseContract} from '../model/index.js';
import type {DomainContracts, JsonValue} from '../model/index.js';
import type {HistoryAddress, HistoryFailure, HistoryKind, HistoryRecord, OpenFeedbackHistory} from './contracts.js';
export const kinds: readonly HistoryKind[] = ['sourceConnection', 'resource', 'revision', 'evidence', 'annotation', 'thread', 'review', 'packetBundle', 'resolutionRecord', 'resolution'];
export type Fact = {key: string; value: JsonValue};
export type Snapshot = {snapshotId: string; project: JsonValue; records: HistoryRecord[]; heads: HistoryAddress[]; manifests: Fact[]; bindings: Fact[]; stages: Fact[]; receipts: Fact[]};
export type Limits = {metadataBytes: number; records: number; commits: number; evidenceBytes: number};
export class HistoryError extends Error {
  constructor(readonly reason: HistoryFailure['reason'], message: string) { super(message); }
}
export function fail(reason: HistoryFailure['reason'], description: string): never { throw new HistoryError(reason, description); }
export function failure(error: unknown): HistoryFailure {
  const code = error instanceof Error && 'code' in error ? error.code : undefined;
  return {status: 'unavailable', reason: error instanceof HistoryError ? error.reason : ['ELOOP', 'ENOTDIR', 'EISDIR'].includes(String(code)) ? 'integrity' : 'io', description: error instanceof HistoryError ? error.message : 'The selected historical source could not be read.'};
}
export function object(value: unknown): Record<string, JsonValue> { if (!isJsonObject(value)) fail('integrity', 'Expected a historical JSON object.'); return value; }
export function json(text: string): JsonValue { try { const value: unknown = JSON.parse(text); if (isJsonValue(value)) return value; } catch {} return fail('integrity', 'Invalid historical JSON.'); }
export function checked<K extends keyof DomainContracts>(kind: K, value: unknown): DomainContracts[K] { const parsed = parseContract(kind, value); if (!parsed.ok) fail('integrity', `Invalid historical ${kind}.`); return parsed.value; }
export function limits(input: OpenFeedbackHistory['limits']): Limits {
  const value = {metadataBytes: 64 * 1024 * 1024, records: 20_000, commits: 10_000, evidenceBytes: 16 * 1024 * 1024, ...input};
  for (const number of Object.values(value)) if (!Number.isSafeInteger(number) || number < 1) fail('invalid', 'History limits must be positive safe integers.');
  return value;
}
export function record(input: unknown, projectId: string): HistoryRecord {
  const row = object(input);
  if (row.projectId !== projectId || !kinds.includes(row.kind as HistoryKind) || typeof row.id !== 'string' || !row.id || !Number.isSafeInteger(row.version) || Number(row.version) < 1) fail('integrity', 'Historical record scope or address is invalid.');
  const kind = row.kind as HistoryKind, value = object(row.value);
  if (kind === 'packetBundle') {
    const packet = checked('packet', value.packet);
    if (packet.packetId !== row.id || packet.projectId !== projectId || !Array.isArray(value.items)) fail('integrity', 'Packet identity is inconsistent.');
    const ids = new Set<string>();
    for (const item of value.items) { const parsed = checked('packetItem', item); const basis = packet.sourceSnapshot[packet.itemIds.indexOf(parsed.itemId)]; if (!basis || basis.annotationId !== parsed.annotation.annotationId || basis.version !== parsed.annotation.version || basis.targetRevisionId !== parsed.annotation.target.revisionId) fail('integrity', 'Packet item differs from the fixed source snapshot.'); if (ids.has(parsed.itemId) || !packet.itemIds.includes(parsed.itemId) || parsed.annotation.projectId !== projectId) fail('integrity', 'Packet item identity is inconsistent.'); ids.add(parsed.itemId); }
  } else {
    checked(kind, value);
    if (value[kind === 'sourceConnection' ? 'sourceId' : `${kind}Id`] !== row.id || value.projectId !== undefined && value.projectId !== projectId || value.version !== undefined && value.version !== row.version) fail('integrity', 'Historical identity differs from its stored address.');
  }
  return {address: {kind, id: row.id, version: Number(row.version)}, value} as unknown as HistoryRecord;
}
export function facts(value: unknown): Fact[] {
  if (!Array.isArray(value)) fail('integrity', 'Invalid historical fact bucket.');
  const seen = new Set<string>();
  return value.map(input => { const row = object(input); if (typeof row.key !== 'string' || seen.has(row.key) || !isJsonValue(row.value)) fail('integrity', 'Duplicate or invalid historical fact.'); seen.add(row.key); return {key: row.key, value: row.value}; });
}
