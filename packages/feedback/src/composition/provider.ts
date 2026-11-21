/** One selected original owner, one validated local caller, one explicit drain/close handle. */
import {createRouterClient} from '@orpc/server';
import type {FeedbackClient} from '../contract/index.js';
import {bindFeedbackContract} from '../bindings/contract.js';
import type {FeedbackContractBinding, FeedbackRouter} from '../bindings/contract.js';
import {createFeedback} from './node.js';
import type {FeedbackInput} from './contracts.js';
import {feedbackLifetime} from './lifetime.js';

export type FeedbackProviderOptions = Omit<FeedbackContractBinding<Record<never, never>>, 'feedback' | 'run'>;
export type FeedbackProvider = {
  router: FeedbackRouter;
  client: FeedbackClient;
  close(): Promise<void>;
};

export async function createFeedbackProvider(input: FeedbackInput, options: FeedbackProviderOptions = {}): Promise<FeedbackProvider> {
  const owner = await createFeedback(input);
  const lifetime = feedbackLifetime(), observationStop = new AbortController();
  try {
    const feedback: typeof owner = {...owner, observeCurrent: (request, callOptions = {}) => owner.observeCurrent(request, {...callOptions,
      signal: callOptions.signal ? AbortSignal.any([callOptions.signal, observationStop.signal]) : observationStop.signal})};
    const router = bindFeedbackContract({...options, feedback, run: operation => lifetime.run(operation)});
    const client: FeedbackClient = createRouterClient(router, {context: {}});
    return {router, client, close: () => {observationStop.abort(); return lifetime.close(() => owner.close());}};
  } catch (error) {
    await owner.close();
    throw error;
  }
}
