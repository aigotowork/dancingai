/** @aiPurpose Validate complete finite batches and derive stable current destinations and descriptive source facts. */
import {checkCurrentRecord} from '../../model/model/index.js';
import type {CurrentDocument, JsonObject} from '../../model/model/index.js';
import {CURRENT_IMPORT_LIMITS} from '../../model/model/importing/index.js';
import type {CurrentImportBatch, CurrentImportItem} from '../../model/model/importing/index.js';
import type {ImportPlacement} from './placement.js';

import {hashBytes} from '../../model/model/hash.js';
export {hashBytes};
const canonical = (value: unknown): string => JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
export const fingerprint = (value: unknown) => hashBytes(canonical(value));
export const equal = (left: unknown, right: unknown) => canonical(left) === canonical(right);
const nonblank = (value: unknown) => typeof value === 'string' && !!value.trim();
const fail = (message: string): never => {throw new Error(message);};

export type ImportPlanItem = {item: CurrentImportItem; feedback: CurrentDocument; resource: CurrentDocument; bytes?: Uint8Array};
export type ImportPlan = {items: ImportPlanItem[]; inputVersion: string};

/** Pure finite preparation; no filesystem discovery, identity registry or reservations. */
export async function planImport(placement: ImportPlacement, directory: string, batch: CurrentImportBatch): Promise<ImportPlan> {
  if (!batch || !nonblank(batch.source?.provider) || !nonblank(batch.source?.collection) || !Array.isArray(batch.records) ||
    !batch.records.length || batch.records.length > CURRENT_IMPORT_LIMITS.records) fail('Expected an explicit source and a finite nonempty batch.');
  const ids = new Set<string>(), resources = new Map<string, string>();
  let total = 0, metadataBytes = 0;
  const source = {provider: batch.source.provider, collection: batch.source.collection};
  const items: ImportPlanItem[] = [];
  for (const row of batch.records) {
    if (!nonblank(row.externalRecordId) || !nonblank(row.resource?.externalId) || !nonblank(row.resource?.label) ||
      !nonblank(row.version?.externalId) || !nonblank(row.body) || !nonblank(row.text?.name) || /[/\\\0]/.test(row.text.name) ||
      !/^sha256:[0-9a-f]{64}$/.test(row.text.digest) || !Number.isSafeInteger(row.text.byteLength) || row.text.byteLength < 0 ||
      row.text.byteLength > CURRENT_IMPORT_LIMITS.attachmentBytes) fail('Invalid source record, material declaration or attachment limit.');
    if (row.version.capturedAt !== null && (typeof row.version.capturedAt !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(row.version.capturedAt) || !Number.isFinite(Date.parse(row.version.capturedAt)))) fail('Upstream time must be explicit UTC or null.');
    if (ids.has(row.externalRecordId)) fail('Duplicate externalRecordId in this source batch.');
    ids.add(row.externalRecordId);
    total += row.text.byteLength;
    if (total > CURRENT_IMPORT_LIMITS.totalBytes) fail('Complete batch material budget exceeded.');
    if (row.selection && (!Number.isSafeInteger(row.selection.start) || !Number.isSafeInteger(row.selection.end) || row.selection.start < 0 || row.selection.end <= row.selection.start)) fail('Expected a forward UTF-16 selection.');
    let bytes: Uint8Array | undefined, text: string | undefined;
    if (row.material?.state === 'bytes') {
      if (!(row.material.bytes instanceof Uint8Array) || row.material.bytes.byteLength !== row.text.byteLength || (await hashBytes(row.material.bytes)) !== row.text.digest) fail('Original material differs from its declared digest/length.');
      bytes = row.material.bytes;
      text = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(bytes);
      if (row.selection && row.selection.end > text.length) fail('Selection exceeds original UTF-16 text.');
      const splitsPair = (offset: number) => offset > 0 && offset < text!.length &&
        /[\uD800-\uDBFF]/.test(text![offset - 1]!) && /[\uDC00-\uDFFF]/.test(text![offset]!);
      if (row.selection && (splitsPair(row.selection.start) || splitsPair(row.selection.end))) fail('Selection splits an original UTF-16 surrogate pair.');
    } else if (row.material?.state !== 'unavailable' || !nonblank(row.material.reason)) fail('Expected acquired bytes or an explicit material gap.');
    const origin = {format: 'current-external-import/1', ...source, externalRecordId: row.externalRecordId,
      resourceId: row.resource.externalId, versionId: row.version.externalId, capturedAt: row.version.capturedAt,
      digest: row.text.digest, byteLength: row.text.byteLength,
      signature: await fingerprint({resource: row.resource, version: row.version, text: row.text, selection: row.selection ?? null, body: row.body})};
    const stem = async (value: unknown) => (await fingerprint(value)).slice(7);
    const {address, resource, bytes: file} = placement.place({directory, recordKey: await stem([source, row.externalRecordId]),
      resourceKey: await stem([source, row.resource.externalId, row.version.externalId])});
    // Resource identity excludes record key, body and selection: multiple observations may reference one exact source version.
    const resourceSource: JsonObject = {format: 'current-external-material/1', ...source, resourceId: row.resource.externalId,
      versionId: row.version.externalId, capturedAt: row.version.capturedAt, label: row.resource.label};
    const descriptor: CurrentDocument = {address: resource, content: '', metadata: {schema: 'feedback-resource',
      name: row.text.name, mediaType: 'text/plain', digest: row.text.digest, byteLength: row.text.byteLength,
      source: resourceSource, location: placement.resourceLocation(resource, file)}};
    const resourceSignature = await fingerprint(descriptor);
    const previous = resources.get(resource);
    if (previous && previous !== resourceSignature) fail('One source resource/version declares conflicting material facts within this batch.');
    resources.set(resource, resourceSignature);
    const target: JsonObject = {kind: 'resource', ref: placement.reference(address, resource),
      ...(row.selection && text !== undefined ? {selectors: [{type: 'text-quote', exact: text.slice(row.selection.start, row.selection.end),
        prefix: text.slice(Math.max(0, row.selection.start - 80), row.selection.start), suffix: text.slice(row.selection.end, row.selection.end + 80)}]} : {})};
    const feedback: CurrentDocument = {address, content: row.body, metadata: {schema: 'feedback-annotation', target,
      status: 'open', resources: [placement.reference(address, resource)], imported: origin}};
    if (!checkCurrentRecord(descriptor).valid || !checkCurrentRecord(feedback).valid) fail('Imported source cannot form valid current records.');
    metadataBytes += new TextEncoder().encode(canonical({origin, descriptor, feedback, material: row.material.state === 'unavailable' ? row.material : 'bytes'})).byteLength;
    if (metadataBytes > CURRENT_IMPORT_LIMITS.metadataBytes) fail('Complete batch metadata budget exceeded.');
    const item: CurrentImportItem = {externalRecordId: row.externalRecordId, resourceId: row.resource.externalId,
      versionId: row.version.externalId, address, resource, file, state: bytes ? 'new' : 'missing', material: bytes ? 'new' : 'unavailable',
      ...(!bytes ? {reason: row.material.state === 'unavailable' ? row.material.reason : 'Original material unavailable.'} : {})};
    items.push({item, feedback, resource: descriptor, ...(bytes ? {bytes} : {})});
  }
  return {items, inputVersion: await fingerprint({workspace: placement.identity, directory, items: items.map(({item, feedback, resource}) => ({item, feedback, resource}))})};
}
