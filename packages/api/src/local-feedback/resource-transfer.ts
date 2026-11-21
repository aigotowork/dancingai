/** @aiPurpose Encode bounded resource bytes and preserve a compact immutable upload intent without provider I/O. */
import {isJsonObject} from '@dancingai/feedback/history-model';
import type {JsonObject} from '@dancingai/feedback/model';
import type {z} from 'zod';
import type {importIntent, importInput} from './schema/values.js';
import {jsonObjectSchema} from '@dancingai/feedback/contract';
import {checkedWireValue} from './schema/wire.js';
/** @aiPurpose Bound one HTTP resource transfer independently of preview capability. @aiUsage Any valid media type may be stored; preview support is a separate UI decision. */
export const LOCAL_FEEDBACK_RESOURCE_LIMIT = 8 * 1024 * 1024;
/** @aiPurpose Identify one upload without retaining its large wire payload in UI recovery state. @aiUsage Preserve this value after unknown; it is not a receipt and does not authorize replay. */
export type LocalFeedbackImportIntent = z.output<typeof importIntent>;
/** @aiPurpose Carry a single acquired byte payload through JSON. @aiUsage Never put this base64 envelope in durable UI recovery storage; retain the compact intent instead. */
export type LocalFeedbackImportInput = z.output<typeof importInput>;
/** @aiPurpose Prepare exact bytes for one explicit import using Web Crypto. @aiUsage Call only for user-selected/captured bytes; this neither uploads, attaches nor reserves any path. */
export async function prepareLocalFeedbackResource(input: {name: string; mediaType: string; bytes: Uint8Array; requestId?: string; source?: JsonObject}): Promise<LocalFeedbackImportInput> {
  if (input.source !== undefined && !isJsonObject(input.source)) throw new TypeError('Resource source must be a descriptive JSON object');
  const source = input.source === undefined ? undefined : checkedWireValue(jsonObjectSchema, structuredClone(input.source));
  const bytes = Uint8Array.from(input.bytes);
  if (bytes.byteLength > LOCAL_FEEDBACK_RESOURCE_LIMIT) throw new TypeError('Resource exceeds 8 MiB');
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  let binary = ''; for (let offset = 0; offset < bytes.length; offset += 16384) binary += String.fromCharCode(...bytes.subarray(offset, offset + 16384));
  return {requestId: input.requestId ?? crypto.randomUUID(), name: input.name, mediaType: input.mediaType, byteLength: bytes.byteLength,
    digest: 'sha256:' + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join(''), base64: btoa(binary), ...(source === undefined ? {} : {source})};
}
/** @aiPurpose Strip only transport bytes while preserving the exact original request identity. @aiUsage Use before retaining a failed/unknown request in a client or server attempt cache. */
export function localFeedbackImportIntent(input: LocalFeedbackImportInput): LocalFeedbackImportIntent {
  return {requestId: input.requestId, name: input.name, mediaType: input.mediaType, byteLength: input.byteLength, digest: input.digest, ...(input.source === undefined ? {} : {source: structuredClone(input.source)})};
}
/** @aiPurpose Decode canonical bounded wire bytes without choosing storage. @aiUsage The server separately verifies declared length/digest and delegates all persistence to Feedback. */
export function decodeResourceTransfer(base64: string): Uint8Array {
  if (base64.length > 4 * Math.ceil(LOCAL_FEEDBACK_RESOURCE_LIMIT / 3)) throw new TypeError('Resource exceeds 8 MiB');
  const binary = atob(base64); if (binary.length > LOCAL_FEEDBACK_RESOURCE_LIMIT || btoa(binary) !== base64) throw new TypeError('Resource bytes must use canonical base64');
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

/** @aiPurpose Remove captured payloads from unknown page-save recovery state. @aiUsage Original observations and resource selections remain exact; malformed bytes keep only their submitted descriptor. */
export function localFeedbackSaveIntent(input: import('./contract.js').LocalFeedbackSaveInput): Promise<import('./contract.js').LocalFeedbackSaveIntent>;
export function localFeedbackSaveIntent(input: import('./contract.js').LocalFeedbackSubmitInput): Promise<import('./contract.js').LocalFeedbackSubmitIntent>;
export async function localFeedbackSaveIntent(input: import('./contract.js').LocalFeedbackSaveInput | import('./contract.js').LocalFeedbackSubmitInput): Promise<import('./contract.js').LocalFeedbackSaveIntent | import('./contract.js').LocalFeedbackSubmitIntent> {
  const {materials, ...intent} = input;
  if (!materials) return structuredClone(intent);
  return {...structuredClone(intent), materials: await Promise.all(materials.map(async item => {
    if (item.state === 'unavailable') return structuredClone(item);
    const {base64, ...descriptor} = item;
    try {const bytes = decodeResourceTransfer(base64); const prepared = await prepareLocalFeedbackResource({name: item.name, mediaType: item.mediaType, bytes, requestId: input.requestId}); return {...descriptor, byteLength: prepared.byteLength, digest: prepared.digest};}
    catch {return descriptor;}
  }))};
}
