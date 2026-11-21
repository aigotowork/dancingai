/** @aiPurpose Atomically retains one finite Browser capture intent and exact bytes before any dispatch. */
import {canonicalJson, type JsonValue} from '@dancingai/feedback/history-model';
import {retainBrowserCaptureIntent} from './intent-codec.js';
import type {BrowserCaptureIntent, BrowserIntentRecord, BrowserIntentDelivery, BrowserActionReference} from './intent-codec.js';
export {retainBrowserCaptureIntent} from './intent-codec.js';
export type {BrowserCaptureIntent, BrowserIntentRecord, BrowserIntentDelivery, BrowserActionReference} from './intent-codec.js';

/** @aiPurpose Defines the sole capture-intent persistence boundary for worker and fault checks. @aiUsage All resolving writes mean transaction complete; implementations return independent byte copies. */
export type BrowserIntentStore = {
  add(intent: BrowserCaptureIntent): Promise<BrowserIntentRecord>;
  get(id: string): Promise<BrowserIntentRecord | undefined>;
  list(): Promise<ReadonlyArray<BrowserIntentRecord>>;
  compare(id: string, revision: number, delivery: BrowserIntentDelivery): Promise<BrowserIntentRecord | undefined>;
  remove(id: string): Promise<boolean>;
  rememberAction(reference: BrowserActionReference): Promise<void>;
  actionReferences(): Promise<ReadonlyArray<BrowserActionReference>>;
  forgetAction(reference: string): Promise<void>;
  close(): void;
};

/** @aiPurpose Records the actual browser retention guarantees without claiming an external backup. @aiUsage Strict is a durability hint; persisted=false and unavailable estimates remain visible to the user. */
export type BrowserIntentRetention = { readonly durability: 'strict'; readonly persisted: boolean; readonly usage?: number; readonly quota?: number };

const maxRecords = 16;
const maxRetainedBytes = 128 * 1024 * 1024;
const json = (value: unknown) => canonicalJson(value as JsonValue);

function transition(record: BrowserIntentRecord, delivery: BrowserIntentDelivery): BrowserIntentRecord {
  const before = record.delivery.status;
  if (before === 'committed' || before === 'rejected' || delivery.status === 'prepared' ||
    (before === 'prepared' && delivery.status !== 'dispatching')) throw new Error('Illegal capture delivery transition.');
  return { ...record, revision: record.revision + 1, delivery: structuredClone(delivery) };
}

/** @aiPurpose Opens the extension-origin atomic IndexedDB intent store. @aiUsage Call from the trusted worker; no content-script storage, unknown deletion or automatic eviction is allowed. */
export async function openBrowserIntentStore(options: { readonly name?: string; readonly indexedDB?: IDBFactory; readonly storage?: StorageManager } = {}): Promise<{ readonly store: BrowserIntentStore; readonly retention: BrowserIntentRetention }> {
  const factory = options.indexedDB ?? globalThis.indexedDB;
  if (!factory) throw new Error('IndexedDB is unavailable; no capture may be dispatched.');
  const storage = options.storage ?? globalThis.navigator?.storage;
  let persisted = false, estimate: StorageEstimate = {};
  try { persisted = await storage?.persist?.() ?? false; estimate = await storage?.estimate?.() ?? {}; } catch { /* Actual transaction failure remains authoritative. */ }
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open(options.name ?? 'icomment-browser-capture-intents-v1', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('intents', { keyPath: 'intent.id' });
      request.result.createObjectStore('actions', { keyPath: 'reference' });
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Another extension context blocks the intent database upgrade.'));
    request.onsuccess = () => resolve(request.result);
  });
  database.onversionchange = () => database.close();
  function transaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore, result: (value: T) => void) => void, name = 'intents'): Promise<T> {
    return new Promise((resolve, reject) => {
      let value: T, failure: unknown;
      const tx = database.transaction(name, mode, { durability: 'strict' });
      tx.oncomplete = () => resolve(structuredClone(value));
      tx.onabort = () => reject(failure ?? tx.error ?? new Error('Capture transaction aborted; nothing was retained.'));
      tx.onerror = () => { failure = tx.error; };
      try { run(tx.objectStore(name), result => { value = result; }); } catch (error) { failure = error; tx.abort(); }
    });
  }
  const store: BrowserIntentStore = {
    async add(intent) {
      const record = await retainBrowserCaptureIntent(intent);
      return transaction('readwrite', (objects, result) => {
        const request = objects.getAll();
        request.onsuccess = () => {
          const records = request.result as BrowserIntentRecord[];
          if (records.length >= maxRecords || records.reduce((sum, item) => sum + item.retainedBytes, 0) + record.retainedBytes > maxRetainedBytes) { request.transaction?.abort(); return; }
          objects.add(record); result(record);
        };
      });
    },
    get(id) { return transaction('readonly', (objects, result) => { const read = objects.get(id); read.onsuccess = () => result(read.result as BrowserIntentRecord | undefined); }); },
    list() { return transaction('readonly', (objects, result) => { const read = objects.getAll(); read.onsuccess = () => result(read.result as BrowserIntentRecord[]); }); },
    compare(id, revision, delivery) {
      return transaction('readwrite', (objects, result) => {
        const read = objects.get(id);
        read.onsuccess = () => {
          const record = read.result as BrowserIntentRecord | undefined;
          if (!record || record.revision !== revision) { result(undefined); return; }
          try { const updated = transition(record, delivery); objects.put(updated); result(updated); }
          catch { read.transaction?.abort(); }
        };
      });
    },
    remove(id) {
      return transaction('readwrite', (objects, result) => {
        const read = objects.get(id);
        read.onsuccess = () => {
          const record = read.result as BrowserIntentRecord | undefined;
          if (!record || record.delivery.status === 'dispatching' || record.delivery.status === 'unknown') { result(false); return; }
          objects.delete(id); result(true);
        };
      });
    },
    rememberAction(reference) {
      return transaction('readwrite', (objects, result) => {
        const read = objects.getAll();
        read.onsuccess = () => {
          const references = read.result as BrowserActionReference[];
          const existing = references.find(item => item.reference === reference.reference);
          if (existing) { if (json(existing) !== json(reference)) read.transaction?.abort(); else result(undefined); return; }
          if (references.some(item => item.operation === reference.operation && json(item.target) === json(reference.target))) { read.transaction?.abort(); return; }
          if (references.length >= 256) { read.transaction?.abort(); return; }
          objects.add(structuredClone(reference)); result(undefined);
        };
      }, 'actions');
    },
    actionReferences() {
      return transaction('readonly', (objects, result) => { const read = objects.getAll(); read.onsuccess = () => result(read.result as BrowserActionReference[]); }, 'actions');
    },
    forgetAction(reference) {
      return transaction('readwrite', (objects, result) => { objects.delete(reference); result(undefined); }, 'actions');
    },
    close() { database.close(); },
  };
  return { store, retention: { durability: 'strict', persisted, ...estimate } };
}
