/** Node SDK entry for an already hosted DancingAI project. */
import {openFeedbackClient, type FeedbackClient, type FeedbackServiceOptions} from './feedback-service/client.js';

export {collectSourceBuild, publishSourceBuild} from './feedback-service/source-build-publication.js';
export type {FeedbackClient, FeedbackListInput, FeedbackListResult} from './feedback-service/client.js';
export type ProjectClientOptions = Omit<FeedbackServiceOptions, 'endpoint' | 'origin'> & {
  endpoint: string;
  token: string | undefined;
};

export async function openProjectClient({endpoint, token, headers, ...options}: ProjectClientOptions): Promise<FeedbackClient> {
  if (!token?.trim()) throw new TypeError('Supply the project token from your private environment.');
  const authenticated = new Headers(headers);
  authenticated.set('authorization', 'Bearer ' + token.trim());
  const client = await openFeedbackClient({...options, endpoint, headers: authenticated});
  if (!client.discovery.project) throw new TypeError('Use the full project URL from Workbench.');
  return client;
}
