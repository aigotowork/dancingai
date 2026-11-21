import {feedbackSchemas} from './schema.js';
import type {FeedbackServiceSpaceConfiguration} from './provider.js';

/** Project the saved annotations only; read neither attachment bytes nor historical providers. */
export async function readPageFeedback(space: FeedbackServiceSpaceConfiguration, serverId: string, pageUrl: string, authorize: () => Promise<void>) {
  const listed = await space.feedback.listDirectory({directory: space.directory, schema: 'feedback-annotation', limit: 200,
    pageAnchor: {pageUrl, serverId, spaceId: space.id}});
  await authorize();
  if (!('items' in listed)) throw Error('Page feedback unavailable.');
  let complete = listed.coverage.complete;
  const items = [];
  for (const summary of listed.items) {
    await authorize();
    const value = await space.feedback.service.queries.read(summary.address);
    if ('items' in value) complete &&= value.coverage.complete;
    const observed = 'items' in value ? value.items[0] : undefined;
    if (observed?.state !== 'valid' || observed.record.metadata.schema !== 'feedback-annotation') {complete = false; continue;}
    const {metadata} = observed.record;
    const marker = metadata.feedbackService;
    if (!marker || typeof marker !== 'object' || Array.isArray(marker) || !('serverId' in marker) || !('spaceId' in marker) || !('pageAnchors' in marker) || marker.serverId !== serverId || marker.spaceId !== space.id) {complete = false; continue;}
    const anchors = feedbackSchemas.pageAnchors.safeParse(marker.pageAnchors);
    const domIds = anchors.success ? anchors.data.filter(anchor => anchor.pageUrl === pageUrl).map(anchor => anchor.domId) : [];
    if (!domIds.length) {complete = false; continue;}
    items.push({feedbackId: summary.address, domIds, title: metadata.title, status: metadata.status});
  }
  await authorize();
  return feedbackSchemas.pageFeedback.parse({serverId, spaceId: space.id, pageUrl, complete, items});
}
