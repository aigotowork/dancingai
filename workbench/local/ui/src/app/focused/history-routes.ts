/** @aiPurpose Preserve legacy project, object, fixed item and resource locators through explicit source selection. */
import type {FeedbackHistoryLocator} from '@dancingai/inspection-page/feedback-ui/history-reading';
const kinds = ['review', 'packetBundle', 'annotation', 'thread', 'resolutionRecord', 'resource', 'revision', 'evidence', 'sourceConnection', 'resolution'];
/** @aiPurpose Decode exact path/query values without selecting another object or newest version. @aiUsage Throw on malformed, duplicate or unsupported selectors; host presents an invalid route. */
export function focusedHistoryLocator(pathname: string, search: string): FeedbackHistoryLocator {
  const query = new URLSearchParams(search);
  for (const key of query.keys()) if (query.getAll(key).length !== 1) throw new TypeError('Repeated history selector.');
  const original = /^\/projects\/([^/]+)\/(review|resources|verification|packets)(?:\/([^/]+))?\/?$/u.exec(pathname);
  if (!original && pathname !== '/history') throw new TypeError('Unknown historical path.');
  const text = (key: string) => query.has(key) ? query.get(key)! : undefined;
  const projectId = original ? decodeURIComponent(original[1]!) : text('project');
  const kind = text('kind') ?? (query.has('annotation') ? 'annotation' : original?.[2] === 'review' ? 'review' : original?.[2] === 'packets' ? 'packetBundle' : original?.[2] === 'verification' ? 'resolutionRecord' : 'annotation');
  if (!kinds.includes(kind)) throw new TypeError('Unknown historical kind.');
  const id = text('id') ?? (kind === 'annotation' ? text('annotation') : kind === 'review' ? text('review') : kind === 'packetBundle' && original?.[3] ? decodeURIComponent(original[3]) : undefined);
  const version = text('version') === undefined ? undefined : Number(text('version'));
  if (version !== undefined && (!id || !Number.isSafeInteger(version) || version < 1)) throw new TypeError('Historical version requires its original identity.');
  return {sourceId: text('source'), snapshotId: text('snapshot'), projectId, kind: kind as FeedbackHistoryLocator['kind'], id, version, itemId: text('item'), reviewId: text('review'), targetRevisionId: text('revision'), resourceId: text('resource'), annotationId: text('annotation'), workflow: text('workflow')};
}
/** @aiPurpose Serialize the complete original locator into a refreshable focused history route. @aiUsage No source or record identity is inferred from the current UI. */
export function focusedHistoryHref(locator: FeedbackHistoryLocator): string {
  const query = new URLSearchParams();
  const fields = {source: locator.sourceId, snapshot: locator.snapshotId, project: locator.projectId, kind: locator.kind, id: locator.id, version: locator.version, item: locator.itemId, review: locator.reviewId, revision: locator.targetRevisionId, resource: locator.resourceId, annotation: locator.annotationId, workflow: locator.workflow};
  for (const [key, value] of Object.entries(fields)) if (value !== undefined) query.set(key, String(value));
  return '/history?' + query;
}
