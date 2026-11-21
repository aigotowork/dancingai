/** Read and validate retained Context through the same scoped Resource adapter as import. */
import {createContextService} from '@dancingai/inspection-contracts/context';
import {createContextUploadAccess, feedbackContextAccess, projectContextResources} from '../context/project-resources.js';
import {equalIntent} from '../service/intent.js';
import type {FeedbackCreateInput} from './contract.js';
import type {FeedbackActor, FeedbackServiceSpaceConfiguration} from './provider.js';

export function feedbackContext(space: FeedbackServiceSpaceConfiguration, serverId: string, actor: FeedbackActor, authorize: () => Promise<void>) {
  const directory = space.contextDirectory ?? 'contexts';
  const scope = space.projectContext ? feedbackContextAccess(space.id, actor) : undefined;
  const resources = scope ? projectContextResources(space.feedback, scope, async () => {await authorize(); return scope;}) : space.feedback;
  const uploads = createContextUploadAccess(space, serverId, actor, async () => {await authorize(); return actor;});
  return createContextService({resources, directory, uploads});
}
export async function validateContexts(space: FeedbackServiceSpaceConfiguration, serverId: string, actor: FeedbackActor, links: FeedbackCreateInput['contextRefs'], authorize: () => Promise<void>): Promise<string | undefined> {
  if (!links.length) return;
  const context = feedbackContext(space, serverId, actor, authorize);
  try {
    for (const link of links) {
      await authorize();
      const read = await context.read(link.reference.resourceAddress, 'summary');
      if (read.state !== 'available' || !equalIntent(read.value, link.reference.summary)) return 'Context reference unavailable or changed';
    }
  } finally {context.stopAdmission(); await context.whenDrained();}
}
