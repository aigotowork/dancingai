/** @aiPurpose Keep deep links as scope and view preferences, independent of service admission. */
import type {ProductArea} from '../product/model/workspace';
import type {FeedbackCollectionFilter} from '@dancingai/inspection-page/feedback-ui';
type WorkbenchFeedbackFilter = Omit<FeedbackCollectionFilter,'queue'> & {queue: FeedbackCollectionFilter['queue'] | 'closed'};

/** @aiPurpose Recognize only the current shell routes. @aiUsage Reject unknown hashes before opening any resource view. */
export function isServiceHash(hash: string) {
  return ['', '#', '#/'].includes(hash) || /^#\/(overview|feedback|contexts|service-inspection|files|history|recovery|source-builds|resources|connections)(?:\?|$)/.test(hash);
}

/** Preserve the original scope and an explicit history intent, never a document or feedback ID. */
export function retiredInspectionDestination(hash: string): string | undefined {
  const [path, query] = hash.split('?', 2);
  if (path !== '#/service-inspection') return;
  const params = new URLSearchParams(query), scope = new URLSearchParams();
  const spaceId = params.get('space');
  if (spaceId) scope.set('space', spaceId);
  return `#/${params.get('view') === 'history' ? 'history' : 'feedback'}${scope.size ? '?' + scope : ''}`;
}

/** @aiPurpose Decode literal resource addresses without interpreting them as paths. @aiUsage Admission must independently authorize the selected space and address. */
export function serviceLocation(hash: string) {
  hash = retiredInspectionDestination(hash) ?? hash;
  const split = hash.indexOf('?'), path = split < 0 ? hash : hash.slice(0, split), params = new URLSearchParams(split < 0 ? '' : hash.slice(split + 1));
  const queue = params.get('queue') ?? 'all';
  return {
    area: (['overview','contexts','files','history','recovery','source-builds','resources','connections'].includes(path.slice(2)) ? path.slice(2) : 'feedback') as ProductArea,
    spaceId: params.get('space') ?? '', feedbackId: params.get('feedback') ?? '', conversationId: params.get('conversation') ?? '', resource: params.get('resource') ?? '',
    collection: (params.has('build') && (path === '#/feedback' || path === '#/contexts') || (params.get('collection') ?? (params.has('feedback') && !params.has('conversation') ? 'annotations' : 'conversations')) === 'annotations') ? 'annotations' as const : 'conversations' as const,
    filter: {queue: ['all','open','addressed','resolved','closed','unclassified'].includes(queue) ? queue : 'all', search: params.get('search') ?? ''} as WorkbenchFeedbackFilter,
    page: Math.max(1, Number(params.get('page')) || 1), sessionId: params.get('session') ?? '', history: path === '#/history' || params.get('view') === 'history',
    sourceBuildId: params.get('build') ?? '', sourceProjectId: params.get('project') ?? '',
    returnFeedbackId: params.get('fromFeedback') ?? '', sourcePath: params.get('sourcePath') ?? '', sourceDirectory: params.get('sourceDirectory') ?? '.',
  };
}
export type ServiceLocation = ReturnType<typeof serviceLocation>;
/** @aiPurpose Preserve the selected mount by changing only the fragment. @aiUsage Use for all in-shell links, including addresses containing their own fragments or queries. */
export function serviceHref(location: ServiceLocation, change: Partial<ServiceLocation> = {}) {
  const next = {...location, ...change}, query = new URLSearchParams();
  if (next.spaceId) query.set('space', next.spaceId);
  if (next.area === 'feedback') {
    if (next.collection === 'annotations' || next.feedbackId && !next.conversationId) query.set('collection', next.collection);
    if (next.conversationId) query.set('conversation', next.conversationId);
    if (next.feedbackId) query.set('feedback', next.feedbackId);
    if (next.filter.queue !== 'all') query.set('queue', next.filter.queue);
    if (next.filter.search) query.set('search', next.filter.search);
    if (next.page > 1) query.set('page', String(next.page));
    if (next.collection === 'annotations') setBuild();
  }
  if (next.area === 'contexts') {
    if (next.resource) query.set('resource', next.resource);
    if (next.returnFeedbackId) {
      if (next.conversationId) query.set('conversation', next.conversationId);
      if (next.collection === 'annotations') query.set('collection', 'annotations');
      query.set('fromFeedback', next.returnFeedbackId);
      if (next.filter.queue !== 'all') query.set('queue', next.filter.queue);
      if (next.filter.search) query.set('search', next.filter.search);
      if (next.page > 1) query.set('page', String(next.page));
      if (next.collection === 'annotations') setBuild();
    }
  }
  if (next.area === 'source-builds') setBuild();
  if (next.area === 'files') {if (next.sourcePath) query.set('sourcePath', next.sourcePath); if (next.sourceDirectory !== '.') query.set('sourceDirectory', next.sourceDirectory);}
  return `#/${next.area}${query.size ? '?' + query : ''}`;
  function setBuild() {
    if (next.sourceBuildId) query.set('build', next.sourceBuildId);
    if (next.sourceProjectId) query.set('project', next.sourceProjectId);
  }
}
