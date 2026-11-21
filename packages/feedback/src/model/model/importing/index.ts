/** @aiPurpose Define finite external batch imports into ordinary Feedback records and bytes. */
import type {CurrentFailure, CurrentResult} from '../ports.js';

/** Explicit source scope; no Source registration or path-derived provider identity. */
export type CurrentImportSource = {provider: string; collection: string};
/** Original native text and upstream identities. A missing acquisition remains visible in preview. */
export type CurrentImportRecord = {
  externalRecordId: string;
  resource: {externalId: string; label: string};
  version: {externalId: string; capturedAt: string | null};
  text: {name: string; digest: string; byteLength: number};
  selection?: {start: number; end: number};
  body: string;
  material: {state: 'bytes'; bytes: Uint8Array} | {state: 'unavailable'; reason: string};
};
/** Reacquire the explicit external input before submit; services only consume these frozen values. */
export type CurrentImportBatch = {source: CurrentImportSource; records: readonly CurrentImportRecord[]};
/** Hard finite ceilings apply to the complete batch, including repeated source bytes. */
export const CURRENT_IMPORT_LIMITS = Object.freeze({records: 1000, metadataBytes: 1_048_576, attachmentBytes: 8_388_608, totalBytes: 67_108_864});
/** Current source recognition is not evidence that an earlier lost call succeeded. */
export type CurrentImportItem = {
  externalRecordId: string; resourceId: string; versionId: string;
  address: string; resource: string; file: string;
  state: 'new' | 'existing' | 'source_changed' | 'conflict' | 'missing';
  material: 'new' | 'existing' | 'unavailable';
  reason?: string;
};
/** Copy version into explicit confirmation; it binds original configuration, input and observed destination contents. */
export type CurrentImportPreview = {
  version: string; directory: string; source: CurrentImportSource;
  items: CurrentImportItem[]; canSubmit: boolean;
};
/** A skipped existing step has effect none; all unvisited steps remain not_attempted. */
export type CurrentImportStep = {kind: 'bytes' | 'resource' | 'feedback'; address: string;
  effect: 'none' | 'saved' | 'unknown' | 'not_attempted'; error?: CurrentFailure};
/** Preserve the original destinations even when a later step failed. No automatic retry or rollback. */
export type CurrentImportDeliveryItem = CurrentImportItem & {steps: CurrentImportStep[]};
export type CurrentImportDelivery = {
  ok: boolean; effect: 'none' | 'saved' | 'partial' | 'unknown'; version: string;
  items: CurrentImportDeliveryItem[]; error?: CurrentFailure;
};
/** Hosts own confirmation and external acquisition; close/rebind follow the selected storage owner. */
export interface CurrentImporting {
  preview(input: {directory: string; batch: CurrentImportBatch}): Promise<CurrentResult<CurrentImportPreview>>;
  submit(input: {directory: string; batch: CurrentImportBatch; expectedVersion: string}): Promise<CurrentImportDelivery>;
}
