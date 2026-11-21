/** @aiPurpose Bind Feedback business queries to the public database inventory and explicit record reads. */
import type {CurrentDocument, JsonObject} from '../../model/model/index.js';
import type {RelationItem} from '@icomment/xschema';
import type {AnnotationMatch, CurrentFeedbackQueries, CurrentQueryOptions, CurrentQueryResponse, CurrentRead, CurrentRecordSummary, CurrentSummarySelection, ResponseMatch, ReviewMember} from '../../services/contracts.js';
import type {CurrentDirectoryQuery, CurrentMaterials} from '../../services/creation-contracts.js';
import {directLinks} from '../../services/relations.js';
import {directRecordSummary} from '../../services/summary.js';
import {discussionRoot} from '../../services/discussion.js';
import {readDatabaseMaterials} from './materials.js';
import {DatabaseQueryRead, queryError, queryLimit, requireRecord, validAddress, type DatabaseFeedbackQueryInput} from './reading.js';

/** @aiPurpose Expose database query composition without acquiring connection ownership. @aiUsage Each method owns an independent finite read; listDirectory selects logical key namespaces, not physical directories. */
export interface DatabaseFeedbackQueries {
  queries: CurrentFeedbackQueries;
  listDirectory(input: CurrentDirectoryQuery): Promise<CurrentQueryResponse<CurrentRecordSummary>>;
  materials(address: string, options?: {limit?: number; maxChars?: number}): Promise<CurrentMaterials>;
}
/** @aiPurpose Declare the database query factory's borrowed inputs. @aiUsage Public factories supply the same references used by their Service. */
export type {DatabaseFeedbackQueryInput, DatabaseFeedbackTargets} from './reading.js';
const schemas = ['feedback-annotation', 'feedback-review', 'feedback-response', 'feedback-resource'];
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const documentOf = (read: CurrentRead): CurrentDocument | undefined => read.state === 'valid' ? read.record : read.state === 'invalid' ? read.document : undefined;

/** @aiPurpose Compose the existing Feedback query semantics over injected database records. @aiUsage Filtering precedes result limits; maxRecords bounds work with explicit partial coverage, and physical targets remain unscanned without a supplied source observer. */
export function createDatabaseFeedbackQueries(input: DatabaseFeedbackQueryInput): DatabaseFeedbackQueries {
  const maximum = input.maxRecords ?? 10000;
  if (!Number.isSafeInteger(maximum) || maximum < 1) throw new Error('maxRecords must be a positive safe integer.');
  const context = <T>(scope: string) => new DatabaseQueryRead<T>(input, maximum, scope);
  const scope = (operation: string, selection: unknown) => `feedback:${operation}:${JSON.stringify(selection)}`;
  const request = (address: string, options?: CurrentQueryOptions) => !validAddress(address) ? queryError('Expected a bounded canonical Feedback address.')
    : typeof queryLimit(options) !== 'number' ? queryError('limit must be a positive safe integer.') : undefined;
  function summary(document: CurrentDocument, read: CurrentRead): CurrentRecordSummary | undefined {
    const value = directRecordSummary(document, read.state === 'unavailable' ? '' : read.fingerprint ?? '', read.state === 'valid' ? 'supported' : 'invalid');
    if (value && !value.fingerprint) delete value.fingerprint;
    return value;
  }
  async function root<T>(op: DatabaseQueryRead<T>, address: string): Promise<string | undefined> {
    const result = await discussionRoot(op.reader, address, input.references);
    if (result.ok) return result.value;
    if (['io_error', 'out_of_scope'].includes(result.error.code) || result.error.message.includes('exceeds 500')) {
      op.issue('incomplete_reply_chain', result.error.message, address); op.omitted('incomplete_reply_chain', address);
    } else op.issue('invalid_reply_chain', result.error.message, address);
    return undefined;
  }
  async function read(address: string, options?: CurrentQueryOptions): Promise<CurrentQueryResponse<CurrentRead>> {
    const error = request(address, options); if (error) return error;
    const op = context<CurrentRead>(scope('record', address)), value = await op.load(address);
    op.answer.items.push(value);
    const document = documentOf(value), relations = document ? await op.outgoing(document, options?.limit ?? maximum) : [];
    if (document?.metadata.schema === 'feedback-response') await root(op, address);
    const answer = op.complete(relations);
    if (value.state === 'invalid' || answer.diagnostics.some(value => value.code === 'invalid_reply_chain')) answer.relations.validity = 'invalid';
    return answer;
  }
  function target(document: CurrentDocument): {kind?: string; address?: string} {
    const value = document.metadata.target;
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const declaration = value as JsonObject;
    const kind = typeof declaration.kind === 'string' ? declaration.kind : undefined;
    try {return {kind, ...(typeof declaration.ref === 'string' ? {address: input.references.reference(document.address, declaration.ref, kind === 'directory')} : {})};}
    catch {return {kind};}
  }
  function selected(document: CurrentDocument, selection: Extract<CurrentSummarySelection, {kind: 'annotations'}>): boolean {
    if (selection.match === 'all') return true;
    const declared = target(document); if (declared.address === undefined) return false;
    if (selection.match === 'file') return declared.kind === 'file' && declared.address === selection.file;
    if (selection.match === 'project') return declared.kind === 'directory' && declared.address === '.';
    if (selection.match === 'directory') return declared.kind === 'directory' && declared.address === selection.directory;
    if (selection.match === 'subtree') return declared.kind === 'directory' && (selection.directory === '.' || declared.address === selection.directory || declared.address.startsWith(`${selection.directory}/`));
    if (selection.match !== 'context') return false;
    return declared.kind === 'file' && declared.address === selection.file
      || declared.kind === 'directory' && (declared.address === '.' || selection.file.startsWith(`${declared.address}/`));
  }
  function validSelection(selection: CurrentSummarySelection): boolean {
    if (!selection || typeof selection !== 'object') return false;
    if (selection.kind === 'records') return selection.schema === undefined || schemas.includes(selection.schema);
    if (selection.kind !== 'annotations') return false;
    if (selection.match === 'file' || selection.match === 'context') return validAddress(selection.file) && !selection.file.includes('#');
    if (selection.match === 'directory' || selection.match === 'subtree') return validAddress(selection.directory, true) && !selection.directory.includes('#');
    return selection.match === 'all' || selection.match === 'project';
  }
  async function annotationRelation<T>(op: DatabaseQueryRead<T>, document: CurrentDocument): Promise<RelationItem> {
    const link = directLinks(document).next().value;
    if (link?.relation === 'feedback-annotation.target') return (await op.relation(document.address, link)).relation;
    op.issue('invalid_annotation_target', 'Annotation has no usable target declaration.', document.address);
    return {from: {path: document.address}, relation: 'feedback-annotation.target', to: {unresolved: ''}, resolution: 'invalid', depth: 1,
      evidence: {source: document.address, raw: '', field: ['target']}};
  }
  async function summaries(selection: CurrentSummarySelection, options?: CurrentQueryOptions): Promise<CurrentQueryResponse<CurrentRecordSummary>> {
    const limit = queryLimit(options); if (typeof limit !== 'number') return limit;
    if (!validSelection(selection)) return queryError('Expected a valid Feedback summary selection.');
    const op = context<CurrentRecordSummary>(scope('summaries', selection));
    const records = await op.inventory({schema: selection.kind === 'records' ? selection.schema : 'feedback-annotation'});
    const matches = records.filter(document => schemas.includes(String(document.metadata.schema)) && (selection.kind === 'records' || selected(document, selection)));
    if (selection.kind === 'annotations' && selection.match !== 'all') matches.sort((a, b) => Number(target(a).kind === 'directory') - Number(target(b).kind === 'directory') || compare(a.address, b.address));
    const relations: RelationItem[] = [];
    if (matches.length > limit) op.omitted('result_limit', undefined, true);
    for (const document of matches.slice(0, limit)) {
      const value = summary(document, await op.load(document.address)); if (!value) continue;
      if (selection.kind === 'annotations') {
        const relation = await annotationRelation(op, document); relations.push(relation);
        if (value.target) {
          value.target.resolution = relation.resolution;
          if (relation.resolution === 'resolved' && 'path' in relation.to) value.target.address = relation.to.path;
        }
        if (selection.match !== 'all') value.applicability = target(document).kind === 'directory' ? 'scope' : 'direct';
      }
      op.answer.items.push(value);
    }
    return op.complete(selection.kind === 'annotations' ? relations : undefined);
  }
  async function annotations(selection: Extract<CurrentSummarySelection, {kind: 'annotations'}>, options?: CurrentQueryOptions): Promise<CurrentQueryResponse<AnnotationMatch>> {
    const limit = queryLimit(options); if (typeof limit !== 'number') return limit;
    if (!validSelection(selection)) return queryError('Expected a normalized file or directory target.');
    const op = context<AnnotationMatch>(scope('annotations', selection));
    const records = (await op.inventory({schema: 'feedback-annotation'})).filter(document => selected(document, selection));
    records.sort((a, b) => Number(target(a).kind === 'directory') - Number(target(b).kind === 'directory') || compare(a.address, b.address));
    if (records.length > limit) op.omitted('result_limit', undefined, true);
    for (const document of records.slice(0, limit)) op.answer.items.push({address: document.address, read: await op.load(document.address),
      applicability: target(document).kind === 'directory' ? 'scope' : 'direct', target: await annotationRelation(op, document)});
    return op.complete(op.answer.items.map(value => value.target));
  }
  async function reviewMembers(address: string, options?: CurrentQueryOptions): Promise<CurrentQueryResponse<ReviewMember>> {
    const error = request(address, options); if (error) return error;
    const op = context<ReviewMember>(scope('members', address)), owner = await op.load(address), document = documentOf(owner);
    if (!document) return op.complete([]);
    if (document.metadata.schema !== 'feedback-review' || !Array.isArray(document.metadata.members)) {
      op.issue('invalid_review', 'Expected a Review with an authored members array.', address); op.answer.relations.validity = 'invalid'; return op.complete();
    }
    const seen = new Set<string>(), limit = Math.min(options?.limit ?? maximum, maximum);
    for (const link of directLinks(document)) {
      if (link.field[0] !== 'members') continue;
      if (op.answer.items.length >= limit) {op.omitted('member_limit', address, true); break;}
      const checked = await op.relation(address, link);
      if (checked.address && seen.has(checked.address)) {
        checked.relation.resolution = 'invalid'; op.issue('duplicate_reference', 'Multiple member slots reference the same address.', address);
      }
      if (checked.address) seen.add(checked.address);
      op.answer.items.push({position: Number(link.field[1]), ref: link.ref, relation: checked.relation,
        read: checked.read ?? {state: 'unavailable', address: checked.address ?? link.ref, reason: checked.relation.resolution}});
    }
    return op.complete(op.answer.items.map(value => value.relation));
  }
  async function responses(address: string, options?: CurrentQueryOptions & {includeMembers?: boolean}): Promise<CurrentQueryResponse<ResponseMatch>> {
    const error = request(address, options); if (error) return error;
    const op = context<ResponseMatch>(scope('responses', {address, includeMembers: options?.includeMembers ?? false}));
    const owner = requireRecord(await op.load(address), options?.includeMembers ? ['feedback-review'] : ['feedback-annotation', 'feedback-review', 'feedback-response']);
    if (!owner.ok) return {error: {code: owner.error.code, message: owner.error.message, subject: {path: address}}};
    if (!await root(op, address)) {
      op.answer.relations.validity = op.answer.diagnostics.some(value => value.code === 'invalid_reply_chain') ? 'invalid' : 'incomplete';
      return op.complete();
    }
    const seeds = new Set([address]), membership: RelationItem[] = [];
    if (options?.includeMembers) for (const link of directLinks(owner.value)) {
      if (link.field[0] !== 'members') continue;
      if (seeds.size >= maximum) {op.omitted('member_limit', address, true); break;}
      const member = await op.relation(address, link);
      membership.push(member.relation);
      if (member.relation.resolution === 'resolved' && member.address) seeds.add(member.address);
    }
    const documents = await op.inventory({schema: 'feedback-response'}), children = new Map<string, CurrentDocument[]>();
    for (const document of documents) {
      if (typeof document.metadata.reply_to !== 'string') continue;
      try {
        const parent = input.references.reference(document.address, document.metadata.reply_to);
        const entries = children.get(parent) ?? []; entries.push(document); children.set(parent, entries);
      } catch { /* Unrelated invalid references cannot establish descendancy. */ }
    }
    const pending = [...seeds], visited = new Set(seeds), included: {document: CurrentDocument; item: ResponseMatch; root: string}[] = [];
    for (let index = 0; index < pending.length; index++) for (const document of children.get(pending[index]!) ?? []) {
      if (visited.has(document.address)) continue;
      visited.add(document.address);
      const read = await op.load(document.address);
      if (read.state !== 'valid') {op.issue('invalid_reply_chain', 'A descendant response is invalid; it and its descendants are excluded.', document.address); continue;}
      const discussion = await root(op, document.address); if (!discussion) continue;
      const link = directLinks(document).next().value; if (!link) continue;
      const reply = await op.relation(document.address, link); if (reply.relation.resolution !== 'resolved') continue;
      included.push({document, root: discussion, item: {address: document.address, read, replyTo: reply.relation}});
      pending.push(document.address);
    }
    included.sort((a, b) => Number(a.document.metadata.sequence ?? 0) - Number(b.document.metadata.sequence ?? 0)
      || compare(String(a.document.metadata.created_at ?? ''), String(b.document.metadata.created_at ?? '')) || compare(a.document.address, b.document.address));
    const sequences = new Set<string>();
    for (const value of included) {
      if (typeof value.document.metadata.sequence === 'number') {
        const key = JSON.stringify([value.root, value.document.metadata.sequence]);
        if (sequences.has(key)) op.issue('duplicate_sequence', 'Replies share a sequence; repair the original records.', value.document.address);
        sequences.add(key);
      }
      op.answer.items.push(value.item);
    }
    const answer = op.complete([...membership, ...op.answer.items.map(value => value.replyTo)], options?.limit ?? 50);
    if (answer.diagnostics.some(value => value.code === 'invalid_reply_chain')) answer.relations.validity = 'invalid';
    return answer;
  }
  async function listDirectory(selection: CurrentDirectoryQuery): Promise<CurrentQueryResponse<CurrentRecordSummary>> {
    const limit = queryLimit(selection); if (typeof limit !== 'number') return limit;
    if (!selection || !validAddress(selection.directory, true) || selection.directory.includes('#') || selection.schema !== undefined && !schemas.includes(selection.schema)) return queryError('Expected a canonical logical directory and current schema.');
    const prefix = selection.directory === '.' ? '' : selection.directory;
    const op = context<CurrentRecordSummary>(scope('namespace', {directory: selection.directory, recursive: selection.recursive ?? false, schema: selection.schema}));
    const found = selection.pageAnchor || selection.sourceBuild
      ? await input.documents.list({prefix, schema: selection.schema, pageAnchor: selection.pageAnchor, sourceBuild: selection.sourceBuild, direct: !selection.recursive, limit: Math.min(maximum, limit, 1000)})
      : undefined;
    if (found && !found.ok) {op.issue(found.error.code, found.error.message); op.omitted(found.error.code); return op.complete();}
    if (found && !found.value.complete) op.omitted('result_limit', undefined, true);
    const documents = (found ? found.value.documents : await op.inventory({prefix, schema: selection.schema})).filter(document => {
      if (!schemas.includes(String(document.metadata.schema))) return false;
      const relative = prefix ? document.address.slice(prefix.length + 1) : document.address;
      return document.address !== prefix && (selection.recursive || !relative.includes('/'));
    });
    if (documents.length > limit) op.omitted('result_limit', undefined, true);
    for (const document of documents.slice(0, limit)) {
      if (selection.admit && !await selection.admit(document)) continue;
      const value = summary(document, found ? op.checked(document) : await op.load(document.address)); if (value) op.answer.items.push(value);
    }
    return op.complete();
  }
  const queries: CurrentFeedbackQueries = {read, summaries, reviewMembers, responses,
    forFile: (file, options) => annotations({kind: 'annotations', match: 'file', file}, options),
    forProject: options => annotations({kind: 'annotations', match: 'project'}, options),
    fileContext: (file, options) => annotations({kind: 'annotations', match: 'context', file}, options),
    discussion: async (address, options) => {const [record, replies] = await Promise.all([read(address, options), responses(address, options)]); return {record, responses: replies};},
  };
  return {queries, listDirectory, materials: (address, options) => readDatabaseMaterials(input, maximum, address, options)};
}
