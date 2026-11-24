/** @aiPurpose Project the original command read surface from a pinned public history reader without mutable providers. */
import * as C from '@dancingai/feedback/history-model';
import type {FeedbackHistoryReader, HistoryKind, HistoryRecord, HistoryResult, HistoryValues} from '@dancingai/feedback/history-reading';

const commands = ['project', 'list', 'review get', 'annotation get', 'thread get'];
const options: Readonly<Record<string, readonly string[]>> = {
  project: [], 'review get': ['review'], 'annotation get': ['annotation', 'version', 'revision'], 'thread get': ['thread'],
  list: ['resource', 'review', 'workflow', 'page-size', 'group-by', 'snapshot', 'cursor'],
};
/** @aiPurpose Identify the historical metadata routes. @aiUsage Dispatch these before importing the old mutable command runtime. */
export function isHistoryQuery(command: string): boolean { return commands.includes(command); }

/** @aiPurpose Reject unused or repeated historical arguments before any configuration or provider read. @aiUsage Existing config/session selectors remain explicit; source copies may be selected separately. */
export function validateHistoryQuery(command: string, names: readonly string[]): void {
  const allowed = ['config', 'session', 'history-source', ...options[command] ?? []];
  if (new Set(names).size !== names.length) throw new TypeError('Repeated historical query options are not allowed');
  for (const name of names) if (!allowed.includes(name)) throw new TypeError(`--${name} is not applicable to ${command}`);
}

/** @aiPurpose Describe original-head or exact-version reads without selecting a source. @aiUsage Print before configuration or record I/O. */
export function historyQueryHelp(command: string): string {
  return `dancingai local ${command} — read original retained provider facts\nUsage: dancingai local ${command} --config ABS_CONFIG --session ABS_INIT_PLAN [--history-source ABS_CLOSED_COPY]${(options[command] ?? []).map(value => ` [--${value} VALUE]`).join('')}\nConfig/session are required explicit options, default unset, no ENV.\n--history-source defaults to config.dataDir; ENV ICOMMENT_RECOVERY_HISTORY_SOURCE; explicit CLI wins.\nDefault reads use the original provider head within this retained snapshot.\nannotation get requires --annotation; --version/--revision must be supplied together for an exact historical read.\nthread get requires --thread. review get defaults to the original initialization Review.\nlist defaults: page-size=50 (1..200), no filters, no cursor. --group-by accepts file.\nContinue with original --snapshot and --cursor together; original live query cursors are not supported.\nExit: complete=0, usage/integrity=1, missing source/record=2, interrupted=130. No writes or replay.\nUsage: hosts/cli/docs/intent-history.md\n`;
}

/** @aiPurpose Adapt retained facts while making snapshot selection explicit. @aiUsage The caller binds original configuration/session and owns reader closure; head means the original provider head retained in this snapshot. */
export function readHistoryQuery(reader: FeedbackHistoryReader, command: string, values: Readonly<Record<string, unknown>>, actor: C.ActorRef, defaultReview: string) {
  const history = {mode: 'retained-history', source: reader.selection, versionSelection: values.version === undefined ? 'original-head' : 'exact'};
  const report = <T>(result: HistoryResult<T>) => result.status === 'available'
    ? {exitCode: 0, output: {ok: true, value: result.value, history}}
    : {exitCode: result.reason === 'missing' ? 2 : 1, output: {ok: false, history, error: result}};
  if (command === 'project') return report({status: 'available', value: reader.selection.project});
  if (command === 'review get') return report(head(reader, 'review', optional(values, 'review') ?? defaultReview));
  if (command === 'thread get') return report(head(reader, 'thread', required(values, 'thread')));
  if (command === 'annotation get') {
    const id = required(values, 'annotation'), version = optional(values, 'version'), revision = optional(values, 'revision');
    if ((version === undefined) !== (revision === undefined)) throw new TypeError('Historical reads require both --version and --revision');
    if (version === undefined) return report(head(reader, 'annotation', id));
    const result = reader.read({kind: 'annotation', id, version: positive(version, 'version')});
    if (result.status !== 'available') return report(result);
    if (result.value.value.target.revisionId !== revision) return report({status: 'unavailable', reason: 'invalid', description: 'The exact retained annotation does not have the requested target revision.'});
    return report({status: 'available', value: result.value.value});
  }
  if (command !== 'list') throw new TypeError('Unsupported historical query');
  if (values['group-by'] !== undefined && values['group-by'] !== 'file') throw new TypeError('--group-by must be file');
  const resource = optional(values, 'resource'), review = optional(values, 'review'), workflow = optional(values, 'workflow');
  if (workflow && !C.ANNOTATION_WORKFLOW_STATES.some(value => value === workflow)) throw new TypeError('Invalid --workflow');
  const filter = {...(resource ? {resourceId: resource} : {}), ...(review ? {reviewId: review} : {}), ...(workflow ? {workflow} : {})};
  let members: readonly string[] | undefined;
  if (review) {
    const found = head(reader, 'review', review);
    if (found.status !== 'available') return report(found);
    members = found.value.annotationIds;
  }
  const collected = all(reader, 'annotation');
  if (collected.status !== 'available') return report(collected);
  const annotations = collected.value.map(row => row.value as C.Annotation)
    .filter(value => (!resource || value.target.resourceId === resource) && (!workflow || value.workflow === workflow) && (!members || members.includes(value.annotationId)))
    .sort((a, b) => a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.annotationId < b.annotationId ? -1 : a.annotationId > b.annotationId ? 1 : 0);
  const pageSize = positive(optional(values, 'page-size') ?? '50', 'page-size');
  if (pageSize > 200) throw new TypeError('--page-size must not exceed 200 for retained history');
  const snapshot = optional(values, 'snapshot'), cursor = optional(values, 'cursor');
  if ((snapshot === undefined) !== (cursor === undefined)) throw new TypeError('List continuation requires --snapshot and --cursor');
  const cursorFor = (offset: number) => Buffer.from(JSON.stringify(['icomment.history-list/1', reader.selection.sourceId, reader.selection.snapshotId, reader.selection.project.projectId, C.canonicalJson(C.asJsonObject(actor)), filter, offset])).toString('base64url');
  let offset = 0;
  if (cursor !== undefined) {
    try {
      const decoded: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
      if (!Array.isArray(decoded) || decoded.length !== 7 || !Number.isSafeInteger(decoded[6]) || decoded[6] <= 0 || decoded[6] >= annotations.length || snapshot !== reader.selection.snapshotId || cursorFor(decoded[6]) !== cursor) throw new Error();
      offset = decoded[6];
    } catch {throw new TypeError('Cursor does not match this retained source, snapshot, full actor and filter; start a new historical list. Original live query cursors are not accepted.');}
  }
  const items = annotations.slice(offset, offset + pageSize), next = offset + items.length;
  const groups = new Map<string, Map<string, C.Annotation[]>>();
  for (const annotation of items) {
    const revisions = groups.get(annotation.target.resourceId) ?? new Map<string, C.Annotation[]>();
    const values = revisions.get(annotation.target.revisionId) ?? [];
    values.push(annotation); revisions.set(annotation.target.revisionId, values); groups.set(annotation.target.resourceId, revisions);
  }
  return {exitCode: 0, output: {ok: true, history, value: {items, snapshotId: reader.selection.snapshotId, nextCursor: next < annotations.length ? cursorFor(next) : null, total: annotations.length}, groupingScope: 'current-page', groups: [...groups].map(([resourceId, revisions]) => ({resourceId, revisions: [...revisions].map(([revisionId, annotations]) => ({revisionId, annotations}))}))}};
}

function all(reader: FeedbackHistoryReader, kind: HistoryKind, id?: string): HistoryResult<readonly HistoryRecord[]> {
  const rows: HistoryRecord[] = []; let offset = 0;
  for (;;) {
    const page = reader.list({kind, versions: 'heads', ...(id ? {id} : {}), offset, limit: 200});
    if (page.status !== 'available') return page;
    rows.push(...page.value.records);
    if (page.value.nextOffset === null) return {status: 'available', value: rows};
    offset = page.value.nextOffset;
  }
}
function head<K extends HistoryKind>(reader: FeedbackHistoryReader, kind: K, id: string): HistoryResult<HistoryValues[K]> {
  const found = reader.head({kind, id});
  return found.status === 'available' ? {status: 'available', value: found.value.value} : found;
}
function optional(values: Readonly<Record<string, unknown>>, name: string): string | undefined {const value = values[name]; if (value === undefined) return undefined; if (typeof value !== 'string' || !value) throw new TypeError(`--${name} requires a value`); return value;}
function required(values: Readonly<Record<string, unknown>>, name: string): string {const value = optional(values, name); if (value === undefined) throw new TypeError(`--${name} is required`); return value;}
function positive(raw: string, name: string): number {if (!/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(Number(raw))) throw new TypeError(`--${name} must be a positive safe integer`); return Number(raw);}
