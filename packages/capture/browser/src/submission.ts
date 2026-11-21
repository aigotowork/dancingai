/** Adapts the existing IndexedDB record schema to the shared capture coordinator. */
import { dispatchCapture, recoverCapture } from '../../delivery/index.js';
import type { CaptureDeliveryStore, CaptureDeliverySession, CaptureIntentRecord, CaptureDeliveryOutcome } from '../../delivery/index.js';
import type { BrowserIntentRecord, BrowserIntentStore } from './pending-intent.js';
export type BrowserSubmissionOutcome = CaptureDeliveryOutcome;
const record = (value: BrowserIntentRecord | undefined): CaptureIntentRecord | undefined => value && ({
  intent: { id: value.intent.id, target: value.intent.target, key: value.intent.key, request: value.intent.request, attachments: value.intent.facts.attachments },
  revision: value.revision, delivery: value.delivery,
});
function deliveryStore(store: BrowserIntentStore): CaptureDeliveryStore {
  return { get: async id => record(await store.get(id)), compare: async (id, revision, delivery) => record(await store.compare(id, revision, delivery)) };
}
export function dispatchBrowserCapture(store: BrowserIntentStore, session: CaptureDeliverySession, id: string, signal?: AbortSignal): Promise<BrowserSubmissionOutcome> {
  return dispatchCapture(deliveryStore(store), session, id, signal);
}
export function recoverBrowserCapture(store: BrowserIntentStore, session: CaptureDeliverySession, id: string, signal?: AbortSignal): Promise<BrowserSubmissionOutcome> {
  return recoverCapture(deliveryStore(store), session, id, signal);
}
