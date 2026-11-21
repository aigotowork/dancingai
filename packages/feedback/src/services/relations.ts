/** @aiPurpose Enumerate authored Feedback relations independently of storage and reference-resolution policies. */
import type {CurrentDocument, JsonObject} from '../model/model/index.js';

/** @aiPurpose Preserve an authored relation occurrence including an invalid slot. @aiUsage Field includes original array position; invalid values are diagnostic spelling, never admitted paths. */
export type DirectLink = {field: (string | number)[]; ref: string; relation: string; kind?: string; schemas?: readonly string[]; external?: boolean; invalid?: boolean};
const object = (value: unknown): JsonObject | undefined => value && typeof value === 'object' && !Array.isArray(value) ? value as JsonObject : undefined;
const spelling = (value: unknown) => typeof value === 'string' ? value : JSON.stringify(value) ?? '';

/** @aiPurpose Enumerate declared links lazily before applying work limits. @aiUsage Does not inspect files or collect a large intermediate array; malformed array slots remain in original order. */
export function* directLinks(document: CurrentDocument): Generator<DirectLink> {
  const m = document.metadata;
  const link = (field: (string | number)[], value: unknown, relation: string, extra: Partial<DirectLink> = {}): DirectLink =>
    ({field, ref: spelling(value), invalid: typeof value !== 'string', relation, ...extra});
  if (m.schema === 'feedback-annotation') {
    const target = object(m.target);
    if (target) yield link(['target', 'ref'], target.ref, 'feedback-annotation.target', {kind: typeof target.kind === 'string' ? target.kind : 'invalid',
      ...(target.kind === 'resource' ? {schemas: ['feedback-resource']} : {})});
  }
  if (m.schema === 'feedback-response') {
    yield link(['reply_to'], m.reply_to, 'feedback-response.reply-to', {schemas: ['feedback-annotation', 'feedback-review', 'feedback-response']});
    if (m.thread !== undefined) yield link(['thread'], m.thread, 'feedback-response.thread', {schemas: ['feedback-annotation', 'feedback-review']});
  }
  const arrays = m.schema === 'feedback-review' ? ['members'] : m.schema === 'feedback-annotation' ? ['resources', 'related'] : m.schema === 'feedback-response' ? ['outputs'] : [];
  for (const field of arrays) {
    const values = m[field]; if (!Array.isArray(values)) continue;
    for (let position = 0; position < values.length; position++) {
      const relation = field === 'members' ? 'feedback-review.member' : field === 'resources' ? 'feedback-annotation.resource'
        : field === 'related' ? 'feedback-annotation.related' : 'feedback-response.output';
      yield link([field, position], values[position], relation, field === 'outputs' ? {kind: 'file'}
        : {schemas: [field === 'resources' ? 'feedback-resource' : 'feedback-annotation']});
    }
  }
  if (m.schema === 'feedback-resource') {
    const location = object(m.location);
    if (location?.file !== undefined) yield link(['location', 'file'], location.file, 'feedback-resource.file', {kind: 'file'});
    if (location?.blob !== undefined) yield link(['location', 'blob'], location.blob, 'feedback-resource.blob', {kind: 'blob'});
    if (location?.uri !== undefined) yield link(['location', 'uri'], location.uri, 'feedback-resource.uri', {external: true});
  }
}

