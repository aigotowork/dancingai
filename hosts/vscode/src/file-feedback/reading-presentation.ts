/** @aiPurpose Present explicit Feedback summaries and direct record details within finite Editor transport bounds. */
import type {CurrentTextQuote} from '@dancingai/feedback/model';
import type {CurrentRecordSummary, EvidenceReference, CurrentQueryObservation, CurrentQueryResponse, CurrentQueryResult, CurrentRead, ResponseMatch} from '@dancingai/feedback/service';

type Coverage = CurrentQueryResult<unknown>['coverage'];
/** @aiPurpose Distinguish displayed text from complete stored content. @aiUsage Only complete text is a full observed body; previews and summaries are never write inputs. */
export type DisplayText = {kind: 'complete' | 'preview' | 'summary'; text: string; totalBytes: number};
/** @aiPurpose Retain only discussion presentation fields from validated metadata. @aiUsage Identity and fingerprint remain exact; omitted selectors never authorize quote location. */
export type DisplayRecord = {
  address: string; fingerprint?: string; body: DisplayText; omittedFields: string[];
  metadata: {schema: string; status?: string; author?: string; role?: string; created_at?: string; sequence?: number;
    target?: {kind: 'file' | 'directory' | 'resource'; ref: string; selectors?: CurrentTextQuote[]}};
};
/** @aiPurpose Keep invalid/unavailable records visible without transferring opaque documents. @aiUsage A valid presentation is not a CurrentRecord and cannot be passed to a writer. */
export type DisplayRead = {state: 'valid'; record: DisplayRecord} | {state: 'invalid' | 'unavailable'; address: string; reason: string};
/** @aiPurpose Borrow only publicly resolved target identity. @aiUsage An unresolved or omitted target cannot authorize source navigation. */
export type DisplayTarget = {resolution: string; kind?: string; address?: string; label: string};
/** @aiPurpose Preserve an explicit summary row without inventing a validated record or a body. @aiUsage Missing preview means unprovided; source navigation requires a resolved target. */
export type DisplayAnnotation = Omit<CurrentRecordSummary, 'target'> & {target: DisplayTarget};
/** @aiPurpose Preserve reply order and direct parent identity. @aiUsage The array retains the public query's order; replyTo is an observed normalized address. */
export type DisplayResponse = {address: string; read: DisplayRead; replyTo?: string};
type SampleCount = {total: number; omitted: number; shortened: number};
type QueryEvidence = CurrentQueryObservation['evidence'];
type QueryFailure = Extract<CurrentQueryResponse<never>, {error: unknown}>['error'];
/** @aiPurpose Preserve current demand quality independently of historical maintenance. @aiUsage Scope and demand are display summaries, never executable query authority. */
export type DisplayQueryEvidence = Pick<QueryEvidence, 'generation' | 'discovery' | 'requirements' | 'content' | 'pending' | 'sources' | 'capabilities' | 'discoveryWork'> & {
  scope: DisplayText; demand: DisplayText; population?: DisplayText; reasons: SampleCount & {samples: string[]};
  relations?: {plans: DisplayText; frames: DisplayText};
};
/** @aiPurpose Separate source observation guarantees from transport presentation limits. @aiUsage Evidence samples are incomplete when their omitted/shortened counts are nonzero; moreAvailable never follows presentation clipping. */
export type DisplayResult<T> = {
  items: T[];
  coverage: Pick<Coverage, 'complete' | 'truncated' | 'freshness' | 'observation' | 'change_detection'> & {nearby: boolean};
  relations: CurrentQueryResult<unknown>['relations'];
  diagnostics: {code: string; message: string}[];
  evidence: {diagnostics: SampleCount; omissions: SampleCount & {samples: string[]}; sources: Omit<SampleCount, 'total' | 'omitted'> & {total: number | null; omitted: number | null; samples: string[]};
    policy?: {sources: number; omitted: number}; context: DisplayText};
  presentation: {itemTotal: number; itemsOmitted: number; moreAvailable: boolean};
  direct?: {kind: 'direct'; paths: string[]};
  observations?: {stale: boolean; read: 'current-observation' | 'snapshot'; publication: CurrentQueryObservation['publication']; invalidationRevision: number;
    inputReference?: EvidenceReference; inputQuality?: CurrentQueryObservation['inputQuality'];
    evidence: DisplayQueryEvidence;
    receipt: {contextId: string; epoch: string; generation: number; verification: string; completedAt: string; sourceComplete: boolean; sourceCount: number; scope: DisplayText}}[];
};
/** @aiPurpose Return a bounded domain error or a presentation observation. @aiUsage Errors are readable failures, never empty successful lists. */
export type DisplayQuery<T> = DisplayResult<T> | {error: QueryFailure};
/** @aiPurpose Bound the complete read response separately from the 8 MiB transport ceiling. @aiUsage Writes and workspace configuration are outside this policy. */
export const READ_PRESENTATION_BYTES = 1024 * 1024;
const bytes = (value: unknown): number => Buffer.byteLength(JSON.stringify(value), 'utf8');
const limitError = (): {error: {code: string; message: string}} => ({error: {code: 'presentation_limit', message: '读取内容无法在显示范围内容纳；请打开原文件或缩小评审范围。'}});

function prefix(text: string, maximum: number): string {
  let end = Math.min(text.length, maximum);
  if (Buffer.byteLength(text.slice(0, end), 'utf8') > maximum) {
    let low = 0, high = end;
    while (low < high) {const mid = Math.ceil((low + high) / 2); if (Buffer.byteLength(text.slice(0, mid), 'utf8') <= maximum) low = mid; else high = mid - 1;}
    end = low;
  }
  if (end && /[\uD800-\uDBFF]/u.test(text[end - 1]!)) end--;
  return text.slice(0, end);
}
function displayText(text: string, maximum: number, summary = false): DisplayText {
  let shown = prefix(text, maximum);
  if (summary) {let count = 0, end = 0; for (const point of shown) {if (++count > 512) break; end += point.length;} shown = shown.slice(0, end);}
  return {kind: summary ? 'summary' : shown.length === text.length ? 'complete' : 'preview', text: shown, totalBytes: Buffer.byteLength(text, 'utf8')};
}
function label(text: string): string {const shown = prefix(text, 1024); return shown === text ? text : `${shown}…`;}
function identity(text: string): string {if (bytes(text) > 16_384) throw new Error('presentation_identity_limit'); return text;}
function samples(values: readonly unknown[]): SampleCount & {samples: string[]} {
  let shortened = 0;
  const selected = values.slice(0, 16).map(value => {const full = JSON.stringify(value), shown = label(full); if (shown !== full) shortened++; return shown;});
  return {total: values.length, omitted: values.length - selected.length, shortened, samples: selected};
}
function queryEvidence(evidence: QueryEvidence): DisplayQueryEvidence {
  const reasons = samples(evidence.reasons);
  reasons.total += evidence.omittedReasons; reasons.omitted += evidence.omittedReasons;
  return {generation: evidence.generation, discovery: evidence.discovery, requirements: evidence.requirements, content: evidence.content,
    pending: evidence.pending, sources: evidence.sources, capabilities: structuredClone(evidence.capabilities),
    scope: displayText(JSON.stringify(evidence.selection), 4096), demand: displayText(JSON.stringify(evidence.demand), 4096), reasons,
    ...(evidence.population ? {population: displayText(JSON.stringify(evidence.population), 4096)} : {}),
    ...(evidence.discoveryWork ? {discoveryWork: {...evidence.discoveryWork}} : {}),
    ...(evidence.demand.relationPlans || evidence.relations ? {relations: {
      plans: displayText(JSON.stringify(evidence.demand.relationPlans ?? []), 4096),
      frames: displayText(JSON.stringify(evidence.relations ?? []), 4096)}} : {})};
}
function queryFailure(error: QueryFailure): QueryFailure {
  const {subject, attempt} = error;
  if (subject && bytes(subject) > 16_384) throw new Error('presentation_identity_limit');
  return {code: label(error.code), message: label(error.message) + (subject ? ` (${label(subject.path)})` : '')
      + (error.code === 'context_reconcile_required' ? '；扫描规则已变化，请点击“刷新意见”核对后继续。' : ''),
    ...(subject ? {subject: structuredClone(subject)} : {}),
    ...(attempt ? {attempt: {capability: attempt.capability, limit: {...attempt.limit, name: identity(attempt.limit.name)},
      ...(attempt.logical ? {logical: {...attempt.logical}} : {}), ...(attempt.physical ? {physical: {...attempt.physical}} : {}),
      ...(attempt.reason ? {reason: label(attempt.reason)} : {})}} : {})};
}
function displayRead(read: CurrentRead): DisplayRead {
  if (read.state !== 'valid') return {state: read.state, address: identity(read.state === 'invalid' ? read.document.address : read.address), reason: read.state === 'invalid' ? '记录格式有误；打开原文件查看。' : label(read.reason)};
  const {record, fingerprint} = read, source = record.metadata;
  const metadata: DisplayRecord['metadata'] = {schema: source.schema}, omittedFields: string[] = [];
  for (const key of ['status', 'author', 'role', 'created_at'] as const) {
    const value = source[key];
    if (typeof value === 'string') {if (bytes(value) <= 2048) metadata[key] = value; else omittedFields.push(key);}
  }
  if (typeof source.sequence === 'number') metadata.sequence = source.sequence;
  if (source.schema === 'feedback-annotation') {
    const target = source.target;
    if (bytes(target.ref) <= 16_384) {
      metadata.target = {kind: target.kind, ref: target.ref};
      if (target.kind !== 'directory' && target.selectors) {
        if (bytes(target.selectors) <= 16_384) metadata.target.selectors = structuredClone(target.selectors);
        else omittedFields.push('selectors');
      }
    } else omittedFields.push('target');
  }
  return {state: 'valid', record: {address: identity(record.address), ...(fingerprint ? {fingerprint: identity(fingerprint)} : {}),
    metadata, body: displayText(record.content, 65_536), omittedFields}};
}
function project<T, U>(response: CurrentQueryResponse<T>, map: (item: T) => U, limit: number): DisplayQuery<U> {
  if ('error' in response) return {error: queryFailure(response.error)};
  const {coverage, provenance} = response;
  let shortened = 0;
  const diagnostics = response.diagnostics.slice(0, 16).map(item => {
    const code = label(item.code), message = label(item.message);
    if (code !== item.code || message !== item.message || Object.keys(item).some(key => !['code', 'message'].includes(key))) shortened++;
    return {code, message};
  });
  const items = response.items.slice(0, 200).map(map);
  const omittedDiagnostics = response.inputQuality?.omittedDiagnostics ?? 0;
  const omissions = samples(coverage.omissions);
  omissions.total += response.inputQuality?.omittedOmissions ?? 0;
  omissions.omitted += response.inputQuality?.omittedOmissions ?? 0;
  const inputReference = provenance?.kind === 'query-input-reference' ? provenance.reference : undefined;
  const sourceCount = inputReference ? response.observations?.find(item => item.inputReference
    && item.inputReference.id === inputReference.id
    && item.inputReference.bindingRevision === inputReference.bindingRevision
    && item.inputReference.planId === inputReference.planId
    && JSON.stringify(item.inputReference.publication) === JSON.stringify(inputReference.publication))?.evidence.sources ?? null : undefined;
  return {items, ...(response.direct ? {direct: structuredClone(response.direct)} : {}), coverage: {complete: coverage.complete, truncated: coverage.truncated, freshness: coverage.freshness,
    observation: coverage.observation, change_detection: coverage.change_detection, nearby: coverage.omissions.some(item => item.reason === 'nearby_read')},
    relations: {...response.relations}, diagnostics,
    ...(response.observations ? {observations: response.observations.map(({receipt, evidence, ...observation}) => ({...observation, evidence: queryEvidence(evidence),
      receipt: {contextId: identity(receipt.contextId), epoch: identity(receipt.epoch), generation: receipt.generation, verification: receipt.verification,
        completedAt: receipt.completedAt, sourceComplete: receipt.sourceComplete, sourceCount: receipt.sourceCount, scope: displayText(JSON.stringify(receipt.selection), 4096)}}))} : {}),
    evidence: {diagnostics: {total: response.diagnostics.length + omittedDiagnostics, omitted: response.diagnostics.length - diagnostics.length + omittedDiagnostics, shortened},
      omissions, sources: inputReference ? {total: sourceCount ?? null, omitted: sourceCount ?? null, shortened: 0, samples: []} : samples(provenance?.kind === 'query-inputs' ? provenance.sources : []),
      ...(response.inputQuality?.ignoreSources !== undefined ? {policy: {sources: response.inputQuality.ignoreSources, omitted: response.inputQuality.omittedIgnoreSources ?? 0}} : {}),
      context: displayText(JSON.stringify({scope: coverage.selection, ignore: coverage.ignore, formats: coverage.formats, tables: provenance?.tables}), 4096)},
    presentation: {itemTotal: response.items.length, itemsOmitted: response.items.length - items.length,
      // SQL/list truncation has no subject; per-body/relationship clipping is scoped to its subject.
      moreAvailable: coverage.truncated && coverage.omissions.some(item => item.reason === 'truncated' && !item.subject)
        && response.items.length >= limit && items.length === response.items.length}};
}
/** @aiPurpose Render canonical list summaries without fetching or manufacturing record bodies. @aiUsage Preserve model, preview absence, field omissions and exact identity; only resolved target addresses permit source navigation. */
export function presentAnnotations(response: CurrentQueryResponse<CurrentRecordSummary>, limit = 50): DisplayQuery<DisplayAnnotation> {
  try {return project(response, item => {
    const {target} = item;
    return {kind: 'summary', address: identity(item.address), schema: item.schema, model: item.model, omittedFields: [...item.omittedFields],
      ...(item.fingerprint ? {fingerprint: identity(item.fingerprint)} : {}),
      ...(item.description === undefined ? {} : {description: item.description}), ...(item.status === undefined ? {} : {status: item.status}),
      ...(item.author === undefined ? {} : {author: item.author}), ...(item.role === undefined ? {} : {role: item.role}),
      ...(item.created_at === undefined ? {} : {created_at: item.created_at}), ...(item.resourceCount === undefined ? {} : {resourceCount: item.resourceCount}),
      ...(item.preview === undefined ? {} : {preview: {...item.preview}}), ...(item.applicability === undefined ? {} : {applicability: item.applicability}),
      target: {resolution: target?.resolution ?? 'unchecked', kind: target?.kind,
        ...(target?.resolution === 'resolved' && target.address ? {address: identity(target.address)} : {}),
        label: label(target?.address ?? target?.ref ?? '目标未提供')}};
  }, limit);} catch {return limitError();}
}
/** @aiPurpose Present a version-bound owner read as complete text or an explicit preview. @aiUsage Preserve the fingerprint produced by the public body/metadata observation. */
export function presentRecord(response: CurrentQueryResponse<CurrentRead>): DisplayQuery<DisplayRead> {
  try {return project(response, item => displayRead(item), 1);} catch {return limitError();}
}
/** @aiPurpose Present ordered replies while retaining each direct parent. @aiUsage Full reply bodies remain in their original carriers and are never overwritten by previews. */
export function presentResponses(response: CurrentQueryResponse<ResponseMatch>): DisplayQuery<DisplayResponse> {
  try {return project(response, item => {
    const parent = item.replyTo.attributes?.target_address;
    return {address: identity(item.address), read: displayRead(item.read), ...(typeof parent === 'string' ? {replyTo: identity(parent)} : {})};
  }, 50);} catch {return limitError();}
}
type ReadValue = DisplayQuery<DisplayAnnotation | DisplayResponse> | {target: string; result: DisplayQuery<DisplayAnnotation>}
  | {address?: string; record: DisplayQuery<DisplayRead>; embeddedResponses: DisplayQuery<DisplayResponse>};
function readParts(value: ReadValue): DisplayQuery<DisplayAnnotation | DisplayRead | DisplayResponse>[] {
  return 'record' in value ? [value.record, value.embeddedResponses] : 'result' in value ? [value.result] : [value];
}
/** @aiPurpose Enforce a final JSON envelope bound after all reads have been composed. @aiUsage Operates on new presentation objects only; source coverage and every write response stay untouched. */
export function boundReadPresentation<T extends ReadValue>(value: T, id: number): T {
  const fit = (): boolean => bytes({id, ok: true, value}) <= READ_PRESENTATION_BYTES;
  if (fit()) return value;
  const queries = readParts(value);
  for (const query of queries) if (!('error' in query)) {
    query.evidence.diagnostics.omitted += query.diagnostics.length; query.evidence.diagnostics.shortened = 0; query.diagnostics = [];
    for (const part of [query.evidence.omissions, query.evidence.sources]) {if (part.omitted !== null) part.omitted += part.samples.length; part.shortened = 0; part.samples = [];}
    for (const item of query.items) {
      if ('kind' in item && item.kind === 'summary') continue;
      const read = 'read' in item ? item.read : item;
      if ('state' in read && read.state === 'valid' && Buffer.byteLength(read.record.body.text, 'utf8') > 512) {
        read.record.body.text = prefix(read.record.body.text, 512);
        if (read.record.body.kind === 'complete') read.record.body.kind = 'preview';
      }
    }
  }
  while (!fit()) {
    const candidate = [...queries].reverse().find(query => !('error' in query) && query.items.length > ('record' in value && query === value.record ? 1 : 0));
    if (!candidate || 'error' in candidate) throw new Error('读取身份或定位信息超过显示预算；请打开原文件或缩小评审范围。');
    candidate.items.pop(); candidate.presentation.itemsOmitted++; candidate.presentation.moreAvailable = false;
  }
  return value;
}

/** @aiPurpose Combine observed carrier replies with indexed replies by their complete addresses. @aiUsage Preserve embedded bodies on query failure; this union never changes either observation's completeness. */
export function mergeResponses(embedded: DisplayQuery<DisplayResponse>, external?: DisplayQuery<DisplayResponse>): DisplayResponse[] {
  const items = new Map<string, DisplayResponse>();
  if (external && !('error' in external)) for (const item of external.items) items.set(item.address, item);
  if (!('error' in embedded)) for (const item of embedded.items) items.set(item.address, item);
  return [...items.values()].sort((left, right) => {
    const sequence = (item: DisplayResponse): number => item.read.state === 'valid' ? item.read.record.metadata.sequence ?? Number.MAX_SAFE_INTEGER : Number.MAX_SAFE_INTEGER;
    return sequence(left) - sequence(right);
  });
}
