/** @aiPurpose Observe bounded database records and explicit relations without manufacturing file evidence. */
import {checkCurrentRecord, currentRecordLocation, isFeedbackAddress} from '../../model/model/index.js';
import type {CurrentBytesStore, CurrentDocument, CurrentDocumentReader, CurrentResult} from '../../model/model/index.js';
import type {DatabaseFeedbackDocuments, DatabaseFeedbackListInput} from '../../storage/database.js';
import type {QueryError, RelationItem} from '@icomment/xschema';
import type {CurrentQueryOptions, CurrentQueryResult, CurrentRead} from '../../services/contracts.js';
import {directLinks, type DirectLink} from '../../services/relations.js';
import {finish, relationValidity} from '../../services/query-diagnostics.js';
import type {FeedbackReferences} from '../../services/ports.js';

/** @aiPurpose Borrow explicitly admitted physical target observations. @aiUsage The host owns workspace authority, symlink/ignore policy, byte budgets and lifetime; each call must recheck admission. No method grants access to SQL blobs or permits URI fetching. */
export interface DatabaseFeedbackTargets {
  inspect(address: string): Promise<{kind: 'file' | 'directory' | 'missing'} | {kind: 'unavailable'; reason: string}>;
  readBytes?: CurrentBytesStore['readBytes'];
  /** Return at most maxChars UTF-16 code units; complete=false retains truncation. The host bounds original byte acquisition separately. */
  readText?(address: string, maxChars: number): Promise<{ok: true; text: string; complete: boolean} | {ok: false; reason: string}>;
}
/** @aiPurpose Borrow database reads and reference identity. @aiUsage The caller retains port lifetime and supplies a separate target adapter for host paths. */
export interface DatabaseFeedbackQueryInput {
  documents: Pick<DatabaseFeedbackDocuments, 'read' | 'list' | 'observe'>;
  bytes: Pick<CurrentBytesStore, 'readBytes'>;
  references: Pick<FeedbackReferences, 'reference'>;
  targets?: DatabaseFeedbackTargets;
  /** Positive safe integer, default 10000; a reached inventory or explicit-read bound is reported as partial. */
  maxRecords?: number;
}
/** @aiPurpose Bound query input consistently across database operations. @aiUsage A rejected request performs no storage reads. */
export function queryError(message: string): QueryError {return {error: {code: 'invalid_request', message}};}
/** @aiPurpose Validate an optional result limit. @aiUsage Inventory selection precedes this independent return limit. */
export function queryLimit(options?: CurrentQueryOptions): number | QueryError {
  const limit = options?.limit ?? 50;
  return Number.isSafeInteger(limit) && limit > 0 ? limit : queryError('limit must be a positive safe integer.');
}
/** @aiPurpose Bound normalized domain addresses independently from database key permissiveness. @aiUsage Directory dot names the declared root, not a physical directory observation. */
export function validAddress(address: unknown, directory = false): address is string {
  return typeof address === 'string' && encoder.encode(address).byteLength <= 16384 && (directory && address === '.' || isFeedbackAddress(address));
}

const encoder = new TextEncoder();

type CheckedLink = {relation: RelationItem; address?: string; read?: CurrentRead; bytes?: Uint8Array; physical?: 'file' | 'directory'};
const maxBytes = 8 * 1024 * 1024;

/** @aiPurpose Keep one query's finite observations and diagnostics together. @aiUsage Pages and explicit reads observe independent database reads; this cache makes no transaction or snapshot promise. */
export class DatabaseQueryRead<T> {
  readonly answer: CurrentQueryResult<T>;
  readonly input: DatabaseFeedbackQueryInput;
  readonly maximum: number;
  private readonly documents = new Map<string, CurrentDocument>();
  private readonly reads = new Map<string, Promise<CurrentRead>>();
  private readonly fingerprints = new Map<string, string>();
  constructor(input: DatabaseFeedbackQueryInput, maximum: number, scope: string) {
    this.input = input; this.maximum = maximum;
    this.answer = {items: [], diagnostics: [], relations: {validity: 'unchecked'}, coverage: {
      selection: {include: [scope], exclude: []}, complete: true, truncated: false,
      observation: 'database', formats: ['feedback-record'], omissions: [], ignore: {policy: 'none', sources: []},
      freshness: 'database-read', change_detection: 'database',
    }};
  }
  issue(code: string, message: string, address?: string): void {
    this.answer.diagnostics.push({code, message, ...(address ? {subject: {path: address}} : {})});
  }
  omitted(reason: string, address?: string, truncated = false): void {
    this.answer.coverage.complete = false; this.answer.coverage.truncated ||= truncated;
    this.answer.coverage.omissions.push({reason, ...(address ? {subject: {path: address}} : {})});
  }
  checked(document: CurrentDocument, fingerprint?: string): CurrentRead {
    const checked = checkCurrentRecord(document);
    this.answer.diagnostics.push(...checked.diagnostics.map(value => ({code: value.code, message: value.message, subject: {path: value.address}})));
    return checked.valid ? {state: 'valid', record: checked.record, ...(fingerprint ? {fingerprint} : {})}
      : {state: 'invalid', document, ...(fingerprint ? {fingerprint} : {})};
  }
  async inventory(selection: Pick<DatabaseFeedbackListInput, 'schema' | 'prefix'> = {}): Promise<CurrentDocument[]> {
    const documents: CurrentDocument[] = [];
    let offset = 0;
    while (documents.length < this.maximum) {
      const page = await this.input.documents.list({...selection, limit: Math.min(1000, this.maximum - documents.length), offset});
      if (!page.ok) {this.issue(page.error.code, page.error.message); this.omitted(page.error.code); break;}
      for (const document of page.value.documents) {documents.push(document); this.documents.set(document.address, document);}
      if (page.value.complete) return documents;
      if (page.value.nextOffset === undefined || page.value.nextOffset <= offset || !page.value.documents.length) {
        this.issue('incomplete_inventory', 'Storage did not provide a progressing inventory page.'); this.omitted('incomplete_inventory'); return documents;
      }
      offset = page.value.nextOffset;
    }
    if (documents.length === this.maximum) {
      this.omitted('max_records', undefined, true); this.issue('max_records', 'Database inventory reached the configured record bound before discovery completed.');
    }
    return documents;
  }
  async load(address: string): Promise<CurrentRead> {
    let pending = this.reads.get(address);
    if (!pending) {
      pending = this.observe(address); this.reads.set(address, pending);
    }
    return pending;
  }
  private async observe(address: string): Promise<CurrentRead> {
    const document = this.documents.get(address);
    if (document) return this.checked(document, this.fingerprints.get(address));
    if (this.reads.size >= this.maximum) {
      this.omitted('max_records', address, true); return {state: 'unavailable', address, reason: 'max_records'};
    }
    const observed = await this.input.documents.observe(address);
    if (!observed.ok) {
      this.omitted(observed.error.code, address); this.issue(observed.error.code, observed.error.message, address);
      return {state: 'unavailable', address, reason: observed.error.code};
    }
    this.documents.set(address, observed.value.document); this.fingerprints.set(address, observed.value.fingerprint);
    return this.checked(observed.value.document, observed.value.fingerprint);
  }
  readonly reader: CurrentDocumentReader = {read: async address => {
    const read = await this.load(address);
    return read.state === 'valid' ? {ok: true, value: read.record} : {ok: false, error: {
      code: read.state === 'invalid' ? 'invalid_document' : read.reason === 'not_found' ? 'not_found' : 'io_error',
      message: read.state === 'invalid' ? 'Discussion ancestry contains an invalid record.' : read.reason, address,
    }};
  }};
  async relation(owner: string, link: DirectLink): Promise<CheckedLink> {
    const relation: RelationItem = {from: {path: owner}, relation: link.relation, to: {unresolved: link.ref}, resolution: 'invalid', depth: 1,
      evidence: {source: owner, raw: link.ref, field: link.field}};
    if (link.invalid) {this.issue('invalid_reference', 'Expected a reference string in this authored slot.', owner); return {relation};}
    if (link.external) {relation.to = {uri: link.ref}; relation.resolution = 'external'; return {relation};}
    let address: string;
    try {address = this.input.references.reference(owner, link.ref, link.kind === 'directory');}
    catch (error) {this.issue('invalid_reference', String(error), owner); return {relation};}
    relation.to = {path: address}; relation.attributes = {target_address: address};
    if (link.schemas) {
      const read = await this.load(address);
      if (read.state === 'unavailable') relation.resolution = read.reason === 'not_found' ? 'missing' : 'unscanned';
      else if (read.state === 'invalid' || !link.schemas.includes(read.record.metadata.schema)) this.issue('wrong_reference_schema', `Reference requires ${link.schemas.join(' or ')}.`, address);
      else {relation.resolution = 'resolved'; if (read.fingerprint !== undefined) relation.target_fingerprint = read.fingerprint;}
      return {relation, address, read};
    }
    if (link.relation === 'feedback-response.output') {
      const descriptor = await this.input.documents.read(address);
      if (descriptor.ok) {
        const read = this.checked(descriptor.value);
        relation.resolution = read.state === 'valid' ? 'resolved' : 'invalid';
        return {relation, address, read};
      }
      if (descriptor.error.code !== 'not_found') {
        this.issue(descriptor.error.code, descriptor.error.message, address); this.omitted(descriptor.error.code, address);
        relation.resolution = 'unscanned'; return {relation, address};
      }
    }
    if (link.relation === 'feedback-resource.blob' || link.relation === 'feedback-response.output') {
      const bytes = await this.input.bytes.readBytes(address, maxBytes);
      if (bytes.ok) {relation.resolution = 'resolved'; return {relation, address, bytes: bytes.value};}
      relation.resolution = bytes.error.code === 'not_found' ? 'missing' : 'unscanned';
      this.issue(bytes.error.code, bytes.error.message, address); this.omitted(bytes.error.code, address);
      return {relation, address};
    }
    if (!['file', 'directory'].includes(link.kind ?? '') || !validAddress(address, link.kind === 'directory') || address !== '.' && currentRecordLocation(address).field.length) {
      this.issue('wrong_target_kind', 'Expected a canonical physical file or directory, without a record field fragment.', owner);
    } else if (!this.input.targets) {
      relation.resolution = 'unscanned'; this.omitted('target_unscanned', address);
      this.issue('target_unscanned', 'No source reader was supplied for this physical target; the database does not establish its availability.', address);
    } else {
      try {
        const observed = await this.input.targets.inspect(address);
        if (observed.kind === 'unavailable') {
          relation.resolution = 'unscanned'; this.omitted('target_unavailable', address); this.issue('target_unavailable', observed.reason, address);
        } else if (observed.kind === 'missing') {
          relation.resolution = 'missing'; this.omitted('missing_reference', address); this.issue('missing_reference', 'The explicitly selected physical target is missing.', address);
        } else if (observed.kind !== link.kind) this.issue('wrong_target_kind', `The declared ${link.kind} target is a physical ${observed.kind}.`, address);
        else {relation.resolution = 'resolved'; return {relation, address, physical: observed.kind};}
      } catch (error) {
        relation.resolution = 'unscanned'; this.omitted('target_unavailable', address); this.issue('target_unavailable', String(error), address);
      }
    }
    return {relation, address};
  }
  async outgoing(document: CurrentDocument, limit: number): Promise<RelationItem[]> {
    const relations: RelationItem[] = [], seen = new Set<string>();
    for (const link of directLinks(document)) {
      if (relations.length >= Math.min(limit, this.maximum)) {this.omitted('relation_limit', document.address, true); break;}
      const checked = await this.relation(document.address, link), key = JSON.stringify([link.field[0], checked.address]);
      if (typeof link.field[1] === 'number' && checked.address && seen.has(key)) {
        checked.relation.resolution = 'invalid'; this.issue('duplicate_reference', 'Multiple authored slots reference the same address.', document.address);
      }
      if (checked.address) seen.add(key);
      relations.push(checked.relation);
    }
    return relations;
  }
  complete(relations?: RelationItem[], limit?: number): CurrentQueryResult<T> {
    if (limit !== undefined && this.answer.items.length > limit) {
      this.answer.items.length = limit; this.omitted('result_limit', undefined, true);
    }
    let bytes = 0;
    const end = this.answer.items.findIndex(item => (bytes += encoder.encode(JSON.stringify(item)).byteLength) > maxBytes);
    if (end !== -1) {this.answer.items.length = end; this.omitted('result_bytes', undefined, true);}
    if (relations) relationValidity(this.answer, relations);
    return finish(this.answer);
  }
}
/** @aiPurpose Preserve the specific unavailable owner as a query failure. @aiUsage Call read to inspect an invalid body independently of owner-required queries. */
export function requireRecord(read: CurrentRead, schemas: string[]): CurrentResult<CurrentDocument> {
  if (read.state === 'unavailable') return {ok: false, error: {code: read.reason === 'not_found' ? 'not_found' : 'io_error', message: read.reason, address: read.address}};
  if (read.state === 'invalid' || !schemas.includes(read.record.metadata.schema)) return {ok: false, error: {code: 'invalid_document', message: `Expected a valid ${schemas.join(' or ')}.`}};
  return {ok: true, value: read.record};
}
