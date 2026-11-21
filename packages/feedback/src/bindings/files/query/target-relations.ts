/** @aiPurpose Project file and keyed-record relationships through xschema's scoped relation boundary. */
import {currentEmbeddedMetadata, currentRecordLocation} from '../../../model/model/index.js';
import type {Definitions, RelationProvider, Json} from '@icomment/xschema';
const object = (value: unknown): Record<string, Json> | undefined => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, Json> : undefined;
const types = ['feedback-annotation', 'feedback-response', 'feedback-review', 'feedback-resource', 'feedback-collection'];
const names = ['feedback-annotation.target', 'feedback-annotation.related', 'feedback-annotation.resource', 'feedback-response.reply-to', 'feedback-response.output', 'feedback-review.member', 'feedback-resource.file'];
/** @aiPurpose Version persisted facts produced by the trusted Feedback callbacks.
 * @aiUsage Increment when these callbacks or their imported Core address/metadata semantics change; declarative definitions are hashed independently by xschema. */
export const currentRelationRevision = 'feedback-current-relations/1';
const provider: RelationProvider = {
  name: 'feedback-current-relations', revision: currentRelationRevision,
  input: 'metadata',
  names, sourceTypes: Object.fromEntries(names.map(name => [name, types])), projectDependencies: 'source',
  surfaceSemantics: {projection: 'source-owned', check: {reads: ['feedback-response.reply-to'], writes: ['feedback-response.reply-to']}},
  project(resource, _names, context) {
    const metadata = resource.metadata;
    if (!metadata || !types.includes(String(metadata.schema))) return;
    const records: {address: string; field: string[]; metadata: Record<string, Json>}[] = [];
    if (metadata.schema !== 'feedback-collection') records.push({address: context.owner, field: [], metadata});
    else for (const [key, raw] of Object.entries(object(metadata.comments) ?? {})) {
      const value = object(raw); if (!value) continue;
      records.push({address: `${context.owner}#comments/${key}`, field: ['comments', key], metadata: {...value, schema: 'feedback-annotation'}});
    }
    for (const owner of [...records]) for (const [key, raw] of Object.entries(object(owner.metadata.replies) ?? {})) {
      const value = object(raw); if (!value) continue;
      const field = [...owner.field, 'replies', key];
      records.push({address: `${context.owner}#${field.join('/')}`, field, metadata: currentEmbeddedMetadata(context.owner, field, {...value, ...(value.thread === undefined && owner.metadata.thread !== undefined ? {thread: owner.metadata.thread} : {})}) as Record<string, Json>});
    }
    for (const record of records) {
      const from = {path: context.owner, ...(record.field.length ? {part: {field: record.field}} : {})};
      const reference = (relation: string, field: (string | number)[], raw: unknown) => {
        if (typeof raw !== 'string') {context.bad(relation, [...record.field, ...field], 'Expected a reference.'); return;}
        try {
          const location = currentRecordLocation(raw), path = raw === '.' ? '.' : context.targetPath(location.file);
          if (!path) {context.bad(relation, [...record.field, ...field], 'Invalid reference.'); return;}
          const target = {path, ...(location.field.length ? {part: {field: location.field}} : {})};
          context.add(relation, from, target, context.evidence([...record.field, ...field], raw), undefined,
            {record_address: record.address, target_address: path + (location.field.length ? '#' + location.field.join('/') : '')});
        } catch {context.bad(relation, [...record.field, ...field], 'Invalid record fragment.');}
      };
      const list = (relation: string, name: string) => {
        const values = record.metadata[name];
        if (Array.isArray(values)) values.forEach((raw, index) => reference(relation, [name, index], raw));
      };
      const tag = record.metadata.schema;
      if (tag === 'feedback-annotation') {reference('feedback-annotation.target', ['target', 'ref'], object(record.metadata.target)?.ref); list('feedback-annotation.related', 'related'); list('feedback-annotation.resource', 'resources');}
      if (tag === 'feedback-response') {reference('feedback-response.reply-to', ['reply_to'], record.metadata.reply_to); list('feedback-response.output', 'outputs');}
      if (tag === 'feedback-review') list('feedback-review.member', 'members');
      if (tag === 'feedback-resource' && object(record.metadata.location)?.file !== undefined) reference('feedback-resource.file', ['location', 'file'], object(record.metadata.location)?.file);
    }
  },
  check(edges) {
    const replies = new Map(edges.filter(edge => edge.item.relation === 'feedback-response.reply-to').map(edge => [String(edge.item.attributes?.record_address), edge]));
    for (const [address, original] of replies) {
      const seen = new Set<string>([address]);
      let edge = original;
      for (let depth = 0; depth < 500; depth++) {
        const parent = edge.item.attributes?.target_address;
        if (typeof parent !== 'string') break;
        if (seen.has(parent)) {
          original.item.resolution = 'invalid';
          original.diagnostics.push({code: 'reply_cycle', message: 'Reply ancestry contains a cycle.', subject: original.item.from, evidence: original.item.evidence});
          break;
        }
        seen.add(parent);
        const next = replies.get(parent); if (!next) break;
        edge = next;
      }
    }
  },
};
/** @aiPurpose Register current Feedback semantics over generic file/field addresses. @aiUsage Only the explicitly selected maintained definitions declare the exact Feedback surface; ordinary queries keep generic relations. */
export function currentTargetDefinitions(definitions: Definitions, selected = false): Definitions {
  return {...definitions, profiles: definitions.profiles.filter(profile => !types.includes(profile.type)), relationProviders: [...definitions.relationProviders, provider],
    ...(selected ? {relationSurfaces: [...definitions.relationSurfaces ?? [], {name: 'feedback-relations', relations: [...names], endpoints: 'feedback-endpoints'}]} : {})};
}
