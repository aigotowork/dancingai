/** @aiPurpose Acquire bounded native batches for current Feedback without historical Source/Project registration. */
import {dirname} from 'node:path';
import type {CurrentImportBatch, CurrentImportRecord} from '@dancingai/feedback/model/importing';
import {CURRENT_IMPORT_LIMITS} from '@dancingai/feedback/model/importing';
import {parseNativeManifest, readTextFile, verifyAttachment, INPUT_LIMITS, InputFailure} from '../native-input.js';

/** Read the explicitly selected manifest and every original attachment; call again before explicit submit.
 * Missing/changed attachments remain item gaps. Invalid manifests, duplicate keys or exceeded limits reject the batch.
 * Root and input are acquisition authority only; native provider/collection own source identity.
 */
export async function readCurrentNativeImport(input: {rootDirectory: string; input: string; signal?: AbortSignal}): Promise<CurrentImportBatch> {
  const manifestFile = await readTextFile(input.rootDirectory, input.input, CURRENT_IMPORT_LIMITS.metadataBytes, input.signal);
  const manifest = parseNativeManifest(manifestFile.text, {...INPUT_LIMITS, records: CURRENT_IMPORT_LIMITS.records});
  if (manifest.records.some(row => row.text.byteLength > CURRENT_IMPORT_LIMITS.attachmentBytes) ||
    manifest.records.reduce((sum, row) => sum + row.text.byteLength, 0) > CURRENT_IMPORT_LIMITS.totalBytes)
    throw new InputFailure('budget-exceeded', 'The complete current import exceeds its original-material limits.');
  const records: CurrentImportRecord[] = [];
  for (const row of manifest.records) {
    input.signal?.throwIfAborted();
    let material: CurrentImportRecord['material'];
    try {
      const acquired = await readTextFile(dirname(manifestFile.path!), row.text.path, CURRENT_IMPORT_LIMITS.attachmentBytes, input.signal);
      verifyAttachment(acquired, row.text);
      if (row.selection && row.selection.end > acquired.text.length) throw new InputFailure('invalid-selection', 'Selection exceeds the original UTF-16 text.');
      material = {state: 'bytes', bytes: acquired.bytes};
    } catch (error) {
      input.signal?.throwIfAborted();
      material = {state: 'unavailable', reason: error instanceof Error ? error.message : String(error)};
    }
    records.push({externalRecordId: row.externalRecordId, resource: row.resource, version: row.revision,
      text: {name: row.text.path.split('/').at(-1)!, digest: row.text.digest, byteLength: row.text.byteLength},
      ...(row.selection ? {selection: row.selection} : {}), body: row.body, material});
  }
  return {source: {provider: manifest.provider, collection: manifest.collection}, records};
}
