import {Refusal, logicalKey, MAX_BYTES} from './http.mjs';

export {writes} from './validators.mjs';
export async function dispatchFeedback(feedback, call, admit) {
  const {operation, input} = call;
  if ('address' in input) logicalKey(input.address);
  if (operation === 'read') return feedback.records.read(input.address);
  if (operation === 'discussion') {
    if (input.limit !== undefined && (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 100)) throw new Refusal('invalid-limit');
    return feedback.service.queries.discussion(input.address, {limit: input.limit ?? 100});
  }
  if (operation === 'resources') return feedback.resources(input.address);
  if (operation === 'create') {
    const metadata = input.draft.metadata;
    // Hosted records never acquire physical source authority. Page/source locators are URI Resources.
    if (metadata.schema === 'feedback-annotation') {
      if (metadata.target.kind !== 'resource') throw new Refusal('resource-target-required');
      logicalKey(metadata.target.ref);
      for (const ref of [...(metadata.resources ?? []), ...(metadata.related ?? [])]) logicalKey(ref);
    } else if (metadata.schema === 'feedback-resource') {
      if (typeof metadata.location.uri !== 'string' || metadata.location.uri.length > 8192) throw new Refusal('uri-resource-required');
      try {new URL(metadata.location.uri);} catch {throw new Refusal('invalid-uri');}
    } else throw new Refusal('invalid-create-schema');
    return feedback.creationWithAdmission(admit).create(input.address, input.draft);
  }
  if (operation === 'reply') {
    const {address, to, content, ...metadata} = input;
    logicalKey(to); for (const ref of metadata.outputs ?? []) logicalKey(ref);
    return feedback.creationWithAdmission(admit).create(address, {content, metadata: {...metadata, schema: 'feedback-response', reply_to: to}});
  }
  if (operation === 'importResource') {
    if (input.base64.length > Math.ceil(MAX_BYTES / 3) * 4 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(input.base64)) throw new Refusal('invalid-base64');
    const value = Buffer.from(input.base64, 'base64');
    if (value.length > MAX_BYTES || value.toString('base64') !== input.base64) throw new Refusal('resource-limit');
    const {base64: _, ...properties} = input;
    await admit();
    return feedback.importResource({...properties, directory: '.', bytes: new Uint8Array(value), maxBytes: MAX_BYTES});
  }
  throw new Refusal('unknown-operation');
}
