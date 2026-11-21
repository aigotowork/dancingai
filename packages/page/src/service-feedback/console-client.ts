import type {FeedbackClient} from '@dancingai/api/feedback';
import {getActiveDebugTools, getDancingaiNamespace} from '@dancingai/inspection/client';
import type {PageServiceFeedbackOptions} from './contracts.js';

declare module '@dancingai/inspection/client' {
  interface DancingaiNamespace {readonly feedback?: FeedbackClient;}
}

const mutations = new Set<keyof FeedbackClient>(['createFeedback', 'reply', 'setStatus', 'submitFeedback', 'uploadAttachment']);

/** Expose the host's existing connection without its credentials or lifetime controls. */
export function exposePageFeedbackClient(document: Document, options: PageServiceFeedbackOptions): () => void {
  const view = document.defaultView;
  const namespace = view?.dancingai;
  if (!namespace || namespace !== getDancingaiNamespace(view) || !namespace.runtime || namespace.runtime !== getActiveDebugTools() ||
      'feedback' in namespace) return () => {};

  const originalUrl = document.location.href;
  const runtime = namespace.runtime;
  let disposed = false;
  const current = () => !disposed && document.location.href === originalUrl && namespace.runtime === runtime &&
    getActiveDebugTools() === runtime && getDancingaiNamespace(view) === namespace && options.isCurrent();
  const assertCurrent = () => {if (!current()) throw new Error('The original page feedback connection is no longer available');};
  const client = Object.create(null) as FeedbackClient;
  Object.defineProperty(client, 'discovery', {enumerable: true, get() {assertCurrent(); return structuredClone(options.client.discovery);}});
  for (const key of Object.keys(options.client) as Array<keyof FeedbackClient>) {
    const method = options.client[key];
    if (typeof method !== 'function') continue;
    Object.defineProperty(client, key, {enumerable: true, value: async (...args: unknown[]) => {
      assertCurrent();
      const result = await Reflect.apply(method, options.client, args);
      // An admitted write keeps its original receipt/unknown result, never a replay.
      if (!mutations.has(key)) assertCurrent();
      return result;
    }});
  }
  Object.freeze(client);
  const get = () => current() ? client : undefined;
  Object.defineProperty(namespace, 'feedback', {configurable: true, enumerable: true, get});
  let unsubscribe: (() => void) | undefined;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    unsubscribe?.();
    view?.removeEventListener('pagehide', dispose);
    if (Object.getOwnPropertyDescriptor(namespace, 'feedback')?.get === get) Reflect.deleteProperty(namespace, 'feedback');
  };
  try {
    unsubscribe = options.subscribe(() => {if (!current()) dispose();});
    if (disposed) unsubscribe();
    else {
      view?.addEventListener('pagehide', dispose, {once: true});
      if (!current()) dispose();
    }
  } catch (error) {dispose(); throw error;}
  return dispose;
}
