/** @aiPurpose Read the original Browser IDB intent format without opening its writable store. */
import {retainBrowserCaptureIntent, type BrowserIntentRecord, type BrowserActionReference} from './intent-codec.js';

/** @aiPurpose Own an existing-only connection and independent original values. @aiUsage Local delivery is an observation; only the original provider can establish a receipt. No dispatch, repair or deletion is exposed. */
export type BrowserIntentHistory = {
  get(id: string): Promise<BrowserIntentRecord | undefined>;
  list(): Promise<readonly BrowserIntentRecord[]>;
  actionReferences(): Promise<readonly BrowserActionReference[]>;
  close(): void;
};

/** @aiPurpose Open only an existing version-1 database, aborting creation even during deletion races. @aiUsage Use from a trusted extension context; undefined means no local database, never proof that an old effect did not happen. */
export async function openBrowserIntentHistory(options: {name: string; indexedDB?: IDBFactory}): Promise<BrowserIntentHistory | undefined> {
  const factory = options.indexedDB ?? globalThis.indexedDB;
  if (!factory || !options.name) throw new Error('Select the original Browser database.');
  const database = await new Promise<IDBDatabase | undefined>((resolve, reject) => {
    // Omitting a version cannot upgrade an existing database. A missing database's
    // provisional versionchange transaction is aborted before it can create data.
    const request = factory.open(options.name);
    let missing = false, abandoned = false;
    const timeout = setTimeout(() => {abandoned = true; reject(new Error('Original Browser database open timed out.'));}, 5000);
    request.onupgradeneeded = () => {missing = true; request.transaction!.abort();};
    request.onerror = () => {clearTimeout(timeout); if (missing) resolve(undefined); else reject(request.error);};
    request.onblocked = () => {abandoned = true; clearTimeout(timeout); reject(new Error('Original Browser database is blocked.'));};
    request.onsuccess = () => {
      clearTimeout(timeout);
      const value = request.result;
      if (abandoned) {value.close(); return;}
      if (value.version !== 1 || value.objectStoreNames.length !== 2 || !value.objectStoreNames.contains('intents') || !value.objectStoreNames.contains('actions')) {
        value.close(); reject(new Error('Unknown original Browser database schema.')); return;
      }
      resolve(value);
    };
  });
  if (!database) return;
  const originalDatabase = database;
  let closed = false;
  const close = () => {closed = true; database.close();};
  database.onversionchange = close;
  async function read<T>(name: 'intents' | 'actions', run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    if (closed) throw new Error('Original Browser reader is closed.');
    return new Promise<T>((resolve, reject) => {
      const tx = originalDatabase.transaction(name, 'readonly'), store = tx.objectStore(name);
      if (store.keyPath !== (name === 'intents' ? 'intent.id' : 'reference') || store.autoIncrement) {tx.abort(); reject(new Error('Unknown original Browser store schema.')); return;}
      const request = run(store);
      tx.oncomplete = () => resolve(structuredClone(request.result));
      tx.onabort = () => reject(tx.error ?? request.error ?? new Error('Original Browser read was interrupted.'));
    });
  }
  async function validate(record: BrowserIntentRecord): Promise<BrowserIntentRecord> {
    if (!record || !Number.isSafeInteger(record.revision) || record.revision < 0 || !record.delivery ||
      !['prepared', 'dispatching', 'unknown', 'committed', 'rejected'].includes(record.delivery.status)) throw new Error('Invalid original Browser record.');
    const original = await retainBrowserCaptureIntent(record.intent);
    if (record.retainedBytes !== original.retainedBytes) throw new Error('Original Browser retained byte count differs.');
    return record;
  }
  return {
    async get(id) {if (!id || id.length > 1024) throw new Error('Select an original intent ID.'); const record = await read<BrowserIntentRecord | undefined>('intents', store => store.get(id)); return record ? validate(record) : undefined;},
    async list() {
      const records = await read<BrowserIntentRecord[]>('intents', store => store.getAll(undefined, 17));
      if (records.length > 16 || records.reduce((sum, record) => sum + record.retainedBytes, 0) > 128 * 1024 * 1024) throw new Error('Original Browser inventory exceeds its retention budget.');
      for (const record of records) await validate(record);
      return records;
    },
    async actionReferences() {
      const actions = await read<BrowserActionReference[]>('actions', store => store.getAll(undefined, 257));
      if (actions.length > 256 || new TextEncoder().encode(JSON.stringify(actions)).byteLength > 1024 * 1024) throw new Error('Original action references exceed the read budget.');
      return actions;
    }, close,
  };
}
