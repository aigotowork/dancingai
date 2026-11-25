/** @aiPurpose Compose finite exact Feedback observations without loading query or index resources. */
import {checkCurrentRecord, isFeedbackAddress} from '../../model/model/index.js';
import type {CurrentDiagnostic, CurrentDocument, CurrentFailure, CurrentResult} from '../../model/model/index.js';
import {openFileFeedbackReader} from '../../storage/files/index.js';
import type {FileFeedbackReader, FileFeedbackRecordObservation, FileFeedbackWorkspace, FileFeedbackScope} from '../../storage/files/index.js';
import {openPathAccess} from '@icomment/xschema/access';
import type {Coverage, Diagnostic, QueryBudgets, QueryError} from '@icomment/xschema';
import type {PathAccessResult} from '@icomment/xschema/access';
import type {CurrentQueryOptions, CurrentQueryResponse, CurrentQueryResult, CurrentRead, CurrentRecordSummary, ReviewMember} from '../../services/contracts.js';
import type {CurrentDirectoryQuery, CurrentMaterials, SourceBuildSelection} from '../../services/creation-contracts.js';
import {readCurrentMaterials} from './file-materials.js';
import {checkDirectRelation, directLinks, checkDirectOutgoing, type DirectRelationHost} from './direct/relations.js';
import {currentReference} from './references.js';
import {directRecordSummary} from '../../services/summary.js';

/** @aiPurpose Borrow one operation's direct reader and exact use cases. @aiUsage Only use inside withDirectReader; hydrate refuses changed indexed versions and never adds query provenance. */
export interface CurrentDirectReader {
  readonly reader: FileFeedbackReader;
  /** Use the same disclosure budget as read/hydrate, without expanding outgoing relationships. */
  exact(address: string): Promise<CurrentResult<FileFeedbackRecordObservation>>;
  read(address: string, options?: CurrentQueryOptions): Promise<CurrentQueryResponse<CurrentRead>>;
  reviewMembers(review: string, options?: CurrentQueryOptions): Promise<CurrentQueryResponse<ReviewMember>>;
  listDirectory(input: CurrentDirectoryQuery): Promise<CurrentQueryResponse<CurrentRecordSummary>>;
  hydrate(address: string, fingerprint?: string): Promise<CurrentQueryResponse<CurrentRead>>;
  materials(address: string, options?: {limit?: number; maxChars?: number}): Promise<CurrentMaterials>;
}

const defaults = {max_request_bytes: 64 * 1024, max_file_bytes: 8 * 1024 * 1024, max_total_bytes: 64 * 1024 * 1024,
  max_sources: 1000, max_diagnostics: 100, max_result_bytes: 8 * 1024 * 1024};
const positive = (value: number) => Number.isSafeInteger(value) && value > 0;
const invalid = (message: string): QueryError => ({error: {code: 'invalid_request', message}});
const diagnostic = (value: CurrentDiagnostic): Diagnostic => ({code: value.code, message: value.message, subject: {path: value.address},
  ...(value.field ? {evidence: {source: value.address, field: value.field, ...(value.ref ? {raw: value.ref} : {})}} : {})});

function matchesSourceBuild({metadata}: CurrentDocument, selected: SourceBuildSelection): boolean {
  const extension = metadata.feedbackService as {
    serverId?: unknown; spaceId?: unknown; sourceBuild?: Pick<SourceBuildSelection, 'projectId' | 'buildId'>;
    sourceCapture?: {positions?: {evidence?: {kind?: string; build?: Pick<SourceBuildSelection, 'projectId' | 'buildId'>}}[]};
  } | undefined;
  if (metadata.schema !== 'feedback-annotation' || extension?.serverId !== selected.serverId || extension.spaceId !== selected.spaceId) return false;
  const matches = (build?: typeof extension.sourceBuild) => build?.projectId === selected.projectId && build.buildId === selected.buildId;
  if (extension.sourceBuild !== undefined) return matches(extension.sourceBuild);
  const positions = extension.sourceCapture?.positions;
  return Array.isArray(positions) && positions.some(position => position?.evidence?.kind === 'generated' && matches(position.evidence.build));
}

/** @aiPurpose Own exact access policy and Storage for one admitted application operation. @aiUsage Prepared scope is configured authority, not an inventory; finally drains Storage before releasing its borrowed access policy. */
export async function withDirectReader<T>(prepared: {workspace: FileFeedbackWorkspace; readingScope: FileFeedbackScope; queryInput: {budgets?: QueryBudgets}},
  action: (direct: CurrentDirectReader) => Promise<T>): Promise<T> {
  const budgets = {...defaults, ...prepared.queryInput.budgets};
  for (const [name, value] of Object.entries(budgets)) if (value !== undefined && !positive(value)) throw new Error(`${name} must be a positive safe integer.`);
  const policy = await openPathAccess(prepared.workspace.root, {selection: {include: prepared.readingScope.include, exclude: prepared.readingScope.exclude},
    sourcePolicy: {ignore: prepared.readingScope.ignore, denied: [], symlinks: 'observe-only'},
    budgets: {max_file_bytes: budgets.max_file_bytes, max_total_bytes: budgets.max_total_bytes}});
  const paths = new Map<string, PathAccessResult>();
  let reader: FileFeedbackReader | undefined;
  try {
    reader = openFileFeedbackReader(prepared.workspace, {maxFileBytes: budgets.max_file_bytes, maxTotalBytes: budgets.max_total_bytes,
      maxDirectoryEntries: budgets.max_sources, maxRecords: budgets.max_sources,
      async admit(path) {
        const checked = await policy.check(path); paths.set(path, checked);
        if (checked.kind === 'admitted') return {ok: true, value: checked};
        const code = checked.kind === 'denied' ? checked.reason : checked.error.code;
        const message = checked.kind === 'denied' ? checked.detail : checked.error.message;
        return {ok: false, error: {code: checked.kind === 'denied' ? 'out_of_scope' : 'io_error', address: path, message,
          diagnostics: [{code, message, address: path}]}};
      }});
    return await action(composeDirect(reader, paths, prepared.readingScope, budgets));
  } finally {
    try {await reader?.close();} finally {await policy.close();}
  }
}

function composeDirect(reader: FileFeedbackReader, paths: Map<string, PathAccessResult>, scope: FileFeedbackScope, budgets: typeof defaults): CurrentDirectReader {
  const resultBytes = new WeakMap<CurrentQueryResult<unknown>, number>();
  function reserve(answer: CurrentQueryResult<unknown>, value: unknown, address: string): boolean {
    const used = resultBytes.get(answer) ?? 0, bytes = Buffer.byteLength(JSON.stringify(value));
    if (used + bytes > budgets.max_result_bytes) {
      answer.coverage.complete = false; answer.coverage.truncated = true;
      answer.coverage.omissions.push({reason: 'result_limit', subject: {path: address}, detail: 'Direct result exceeds max_result_bytes.'});
      answer.diagnostics.push({code: 'result_limit', message: 'Direct result exceeds max_result_bytes.', subject: {path: address}});
      return false;
    }
    resultBytes.set(answer, used + bytes); return true;
  }
  function result<T>(items: T[] = []): CurrentQueryResult<T> {
    return {items, diagnostics: [], relations: {validity: 'unchecked'}, coverage: {selection: {include: [], exclude: []},
      complete: true, truncated: false, observation: 'per-file', formats: [], omissions: [],
      ignore: {policy: scope.ignore ?? 'standard', sources: []}, freshness: 'metadata-validated', change_detection: 'filesystem'}};
  }
  function finish<T>(answer: CurrentQueryResult<T>): CurrentQueryResult<T> {
    const footprint = [...paths.keys()].sort();
    answer.direct = {kind: 'direct', paths: footprint}; answer.coverage.selection.include = footprint;
    const sources = new Map<string, Coverage['ignore']['sources'][number]>();
    for (const observed of paths.values()) {
      answer.diagnostics.push(...observed.diagnostics); answer.coverage.omissions.push(...observed.omissions);
      for (const source of observed.ignore.sources) sources.set(source.path, source);
      if (observed.kind !== 'admitted' || observed.omissions.length) answer.coverage.complete = false;
    }
    answer.coverage.ignore.sources = [...sources.values()].sort((a, b) => a.path.localeCompare(b.path));
    answer.coverage.formats = [...new Set(footprint.flatMap(path => /\.ya?ml$/i.test(path) ? ['yaml'] : /\.(?:md|markdown)$/i.test(path) ? ['markdown'] : []))];
    answer.diagnostics = [...new Map(answer.diagnostics.map(value => [JSON.stringify(value), value])).values()];
    if (answer.diagnostics.length > budgets.max_diagnostics) {
      answer.diagnostics.length = budgets.max_diagnostics;
      answer.coverage.omissions.push({reason: 'diagnostic_limit', detail: 'Additional diagnostics exceeded the finite operation budget.'});
      answer.coverage.complete = false; answer.coverage.truncated = true;
    }
    answer.coverage.omissions = [...new Map(answer.coverage.omissions.map(value => [JSON.stringify(value), value])).values()];
    return answer;
  }
  function request(address: string, options?: CurrentQueryOptions): QueryError | undefined {
    if (typeof address !== 'string' || Buffer.byteLength(address) > budgets.max_request_bytes || !isFeedbackAddress(address)) return invalid('Expected a bounded canonical Feedback address.');
    if (options?.limit !== undefined && !positive(options.limit)) return invalid('limit must be a positive safe integer.');
  }
  function failure(answer: CurrentQueryResult<unknown>, address: string, error: CurrentFailure): CurrentRead {
    answer.diagnostics.push(...(error.diagnostics?.length ? error.diagnostics.map(diagnostic) : [{code: error.code, message: error.message, subject: {path: address}}]));
    const reason = error.diagnostics?.[0]?.code ?? error.code;
    answer.coverage.complete = false;
    answer.coverage.truncated ||= /limit|budget|too_large/.test(reason);
    answer.coverage.omissions.push({reason, subject: {path: address}, detail: error.message});
    return {state: 'unavailable', address, reason};
  }
  function document(document: CurrentDocument, fingerprint: string, answer: CurrentQueryResult<unknown>): CurrentRead {
    const checked = checkCurrentRecord(document); answer.diagnostics.push(...checked.diagnostics.map(diagnostic));
    return checked.valid ? {state: 'valid', record: checked.record, fingerprint} : {state: 'invalid', document, fingerprint};
  }
  function resultLimit(document: CurrentDocument, address: string): CurrentFailure | undefined {
    if (Buffer.byteLength(JSON.stringify(document)) > budgets.max_result_bytes)
      return {code: 'invalid_document', message: 'Record exceeds max_result_bytes.',
        diagnostics: [{code: 'result_limit', message: 'Complete record exceeds max_result_bytes; body was withheld.', address}]};
  }
  async function exact(address: string): Promise<CurrentResult<FileFeedbackRecordObservation>> {
    if (request(address)) return {ok: false, error: {code: 'invalid_input', address, message: 'Expected a bounded canonical Feedback address.'}};
    const observed = await reader.observeRecord(address), limit = observed.ok && resultLimit(observed.value.document, address);
    return limit ? {ok: false, error: limit} : observed;
  }
  async function load(address: string, answer: CurrentQueryResult<unknown>, fingerprint?: string): Promise<CurrentRead> {
    const observed = await reader.observeRecord(address);
    if (!observed.ok) return failure(answer, address, observed.error);
    if (fingerprint !== undefined && observed.value.fingerprint !== fingerprint) {
      return failure(answer, address, {code: 'invalid_document', message: 'Source changed since the selected query observation.',
        diagnostics: [{code: 'stale_observation', message: 'Source fingerprint differs from the selected query observation; current body was withheld.', address}]});
    }
    answer.diagnostics.push(...observed.value.diagnostics.map(diagnostic));
    const limit = resultLimit(observed.value.document, address);
    if (limit) return failure(answer, address, limit);
    return document(observed.value.document, observed.value.fingerprint, answer);
  }
  const host = (answer: CurrentQueryResult<unknown>): DirectRelationHost => ({reader,
    load: address => load(address, answer), diagnostics: answer.diagnostics, maximum: budgets.max_sources,
    incomplete(address, reason) {
      answer.coverage.complete = false; answer.coverage.truncated = true;
      answer.coverage.omissions.push({reason, subject: {path: address}});
    }});
  const direct: CurrentDirectReader = {
    reader, exact,
    async hydrate(address, fingerprint) {
      const error = request(address); if (error) return error;
      if (fingerprint !== undefined && (typeof fingerprint !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(fingerprint))) return invalid('Expected a sha256: source fingerprint.');
      const answer = result<CurrentRead>(); answer.items.push(await load(address, answer, fingerprint)); return finish(answer);
    },
    async read(address, options) {
      const error = request(address, options); if (error) return error;
      const answer = result<CurrentRead>(), read = await load(address, answer);
      if (!reserve(answer, read, address)) return finish(answer);
      answer.items.push(read);
      if (read.state !== 'unavailable') answer.relations.validity = await checkDirectOutgoing(read.state === 'valid' ? read.record : read.document, host(answer), options?.limit);
      if (read.state !== 'unavailable') {
        const carrier = await reader.observe(address);
        if (carrier.ok) {
          answer.diagnostics.push(...carrier.value.diagnostics.map(diagnostic));
          const maximum = Math.min(options?.limit ?? budgets.max_sources, budgets.max_sources);
          answer.embeddedResponses = [];
          for (const entry of carrier.value.records) {
            if (entry.metadata.schema !== 'feedback-response' || entry.address === address) continue;
            let related = false;
            for (const field of ['reply_to', 'thread']) {
              try {if (typeof entry.metadata[field] === 'string' && currentReference(entry.address, entry.metadata[field]) === address) related = true;}
              catch { /* Body validation below preserves a malformed explicit parent. */ }
            }
            if (!related) continue;
            if (answer.embeddedResponses.length === maximum) {host(answer).incomplete(address, 'embedded_response_limit'); break;}
            const parent = directLinks(entry).next().value;
            if (!parent) continue;
            const checked = await checkDirectRelation(entry.address, parent, host(answer));
            const response = {address: entry.address, read: document(entry, carrier.value.fingerprint, answer), replyTo: checked.relation};
            if (!reserve(answer, response, entry.address)) break;
            answer.embeddedResponses.push(response);
          }
          answer.embeddedResponses.sort((a, b) => {
            const sequence = (value: typeof a) => value.read.state === 'valid' && typeof value.read.record.metadata.sequence === 'number' ? value.read.record.metadata.sequence : Number.MAX_SAFE_INTEGER;
            return sequence(a) - sequence(b) || a.address.localeCompare(b.address);
          });
        }
      }
      return finish(answer);
    },
    async reviewMembers(address, options) {
      const error = request(address, options); if (error) return error;
      const answer = result<ReviewMember>(), root = await load(address, answer);
      if (root.state === 'unavailable') return finish(answer);
      const owner = root.state === 'valid' ? root.record : root.document;
      if (owner.metadata.schema !== 'feedback-review' || !Array.isArray(owner.metadata.members)) {
        answer.diagnostics.push({code: 'invalid_review', message: 'Expected a Review with an authored members array.', subject: {path: address}});
        answer.relations.validity = 'invalid'; return finish(answer);
      }
      const maximum = Math.min(options?.limit ?? budgets.max_sources, budgets.max_sources), relationHost = host(answer), seen = new Set<string>();
      for (const link of directLinks(owner)) {
        if (link.field[0] !== 'members') continue;
        if (answer.items.length === maximum) {relationHost.incomplete(address, 'member_limit'); break;}
        const checked = await checkDirectRelation(owner.address, link, relationHost);
        if (checked.address && seen.has(checked.address)) {
          checked.relation.resolution = 'invalid';
          answer.diagnostics.push({code: 'duplicate_reference', message: 'Multiple member slots reference the same normalized address.',
            subject: {path: address}, evidence: checked.relation.evidence});
        }
        if (checked.address) seen.add(checked.address);
        const member: ReviewMember = {position: Number(link.field[1]), ref: link.ref, relation: checked.relation,
          read: checked.read ?? {state: 'unavailable', address: checked.address ?? link.ref, reason: checked.relation.resolution}};
        if (!reserve(answer, member, address)) break;
        answer.items.push(member);
      }
      answer.relations.validity = answer.items.some(item => ['invalid', 'missing', 'unsupported', 'conflict'].includes(item.relation.resolution)) ? 'invalid'
        : !answer.coverage.complete || answer.items.some(item => item.relation.resolution === 'unscanned') ? 'incomplete' : 'valid';
      return finish(answer);
    },
    async listDirectory(input) {
      if (!input || typeof input.directory !== 'string' || Buffer.byteLength(input.directory) > budgets.max_request_bytes ||
        (input.directory !== '.' && !isFeedbackAddress(input.directory)) || input.directory.includes('#') ||
        input.limit !== undefined && !positive(input.limit)) return invalid('Expected a bounded canonical directory and positive limit.');
      if (input.recursive) return invalid('Recursive directory selection requires the indexed query owner.');
      const build = input.sourceBuild;
      if (build && (input.pageAnchor || ![build.projectId, build.buildId, build.serverId, build.spaceId].every(value => typeof value === 'string' && value.length)))
        return invalid('Expected exact build and service identity.');
      const answer = result<CurrentRecordSummary>();
      const selected = await reader.listDirectory(input.directory, {limit: Math.min(input.limit ?? budgets.max_sources, budgets.max_sources), ...(input.schema ? {schemas: [input.schema]} : {}),
        ...(build ? {matches: (document: CurrentDocument) => matchesSourceBuild(document, build) && checkCurrentRecord(document).valid} : {})});
      if (!selected.ok) {failure(answer, input.directory, selected.error); return finish(answer);}
      answer.coverage.complete = selected.value.complete; answer.coverage.truncated = selected.value.truncated;
      answer.diagnostics.push(...selected.value.diagnostics.map(diagnostic));
      for (const observed of selected.value.records) {
        if (input.admit && !await input.admit(observed.document)) continue;
        const read = document(observed.document, observed.fingerprint, answer);
        const summary = directRecordSummary(observed.document, observed.fingerprint, read.state === 'valid' ? 'supported' : 'invalid');
        if (!summary) continue;
        if (!reserve(answer, summary, observed.document.address)) break;
        answer.items.push(summary);
      }
      for (const location of selected.value.locations) if (location.status === 'truncated' || location.status === 'unavailable') {
        answer.coverage.omissions.push({reason: location.status, subject: {path: location.path}});
      }
      return finish(answer);
    },
    materials: (address, options) => readCurrentMaterials(direct, address, options, {maxItems: budgets.max_sources, maxChars: budgets.max_result_bytes}),
  };
  return direct;
}
