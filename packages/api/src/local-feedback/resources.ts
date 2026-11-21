/** @aiPurpose Adapt finite JSON payloads to public Feedback resource operations; all file effects belong to Feedback. */
import {createHash} from 'node:crypto';
import type {FileFeedback, CurrentResourceImportResult} from '@dancingai/feedback/node';
import type {LocalFeedbackMaterial, LocalFeedbackMaterialInput, LocalFeedbackResourceContent} from './contract.js';
import {decodeResourceTransfer, type LocalFeedbackImportInput} from './resource-transfer.js';
import type {CurrentResult} from '@dancingai/feedback/model';
import {resourceImportResultSchema} from '@dancingai/feedback/contract';
import {resourceContent} from './schema/values.js';
import {checkedWireValue} from './schema/wire.js';

/** @aiPurpose Verify transport integrity before admitting an independent public import. @aiUsage No paths are accepted from the payload and this function writes nothing. */
export function importBytes(input: LocalFeedbackImportInput): Uint8Array {
  const bytes = decodeResourceTransfer(input.base64);
  if (!Number.isSafeInteger(input.byteLength) || bytes.byteLength !== input.byteLength || input.digest !== 'sha256:' + createHash('sha256').update(bytes).digest('hex')) throw new TypeError('Submitted Resource length or digest differs from its bytes');
  return bytes;
}

/** @aiPurpose Import one acquired page material through the same public resource capability as ordinary attachments. @aiUsage The result keeps known byte/descriptor effects; no message is implicitly linked. */
export async function importPageMaterial(files: FileFeedback, directory: string, input: LocalFeedbackMaterialInput, kind: 'page-material' | 'feedback-material' = 'page-material'): Promise<LocalFeedbackMaterial> {
  if (input.state === 'unavailable') return {name: input.name, state: 'unavailable', reason: input.reason};
  let bytes: Uint8Array;
  try {bytes = decodeResourceTransfer(input.base64);} catch (error) {return {name: input.name, state: 'unavailable', reason: error instanceof Error ? error.message : 'Material input is invalid'};}
  let result: CurrentResourceImportResult;
  try {result = await files.importResource({directory, name: input.name, mediaType: input.mediaType, bytes, source: {kind, purpose: input.purpose ?? 'evidence'}});}
  catch {return {name: input.name, state: 'unknown', reason: 'Original material import result is unavailable'};}
  if (!result.ok) {
    const path = result.steps.find(step => step.kind === 'bytes' && (step.effect === 'saved' || step.effect === 'unknown'))?.address;
    return {name: input.name, state: result.effect === 'unknown' ? 'unknown' : 'unavailable', reason: result.error.message, ...(path ? {path} : {}), importResult: result};
  }
  const resource = result.value, metadata = resource.record.metadata;
  if (resource.location.kind !== 'file' || metadata.digest === undefined || metadata.byteLength === undefined || metadata.mediaType === undefined) throw new Error('Public import returned an invalid file description');
  return {name: input.name, state: 'saved', resource: resource.address, path: resource.location.file, mediaType: metadata.mediaType, digest: metadata.digest, byteLength: metadata.byteLength, importResult: checkedWireValue(resourceImportResultSchema, result)};
}

/** @aiPurpose Encode a canonical owner-authorized resource result without fetching external URIs. */
export async function readResourceWire(files: FileFeedback, owner: string, resource: string): Promise<CurrentResult<LocalFeedbackResourceContent>> {
  const result = await files.readResource(resource, {owner});
  if (!result.ok) return result;
  if (result.value.state === 'external') return {ok: true, value: checkedWireValue(resourceContent, result.value)};
  const {bytes, ...value} = result.value;
  return {ok: true, value: checkedWireValue(resourceContent, {...value, base64: Buffer.from(bytes).toString('base64')})};
}
