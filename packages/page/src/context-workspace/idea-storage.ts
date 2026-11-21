import type {IdeaTransactionStorage} from '../feedback-ui/ideas/index.js';

/** Origin-local transaction authority. Legacy bytes remain a read-only adoption basis. */
export function createPageIdeaStorage(document: Document, legacyKey: string): IdeaTransactionStorage {
  const databaseName = 'harness:inspection-page:ideas:1', storeName = 'libraries';
  const window = document.defaultView!;
  return {async transact(decide) {
    const perform = () => new Promise<ReturnType<typeof decide>['result']>((resolve, reject) => {
      if (!window.indexedDB) {reject(Error('本地草稿存储不可用；原数据保留，请先复制当前内容。')); return;}
      const opening = window.indexedDB.open(databaseName, 1);
      let settled = false;
      const fail = (error: unknown) => {if (!settled) {settled = true; reject(error);}};
      opening.onupgradeneeded = () => {opening.result.createObjectStore(storeName);};
      opening.onerror = () => fail(opening.error ?? Error('本地草稿库无法打开；原数据保留。'));
      opening.onblocked = () => fail(Error('本地草稿库正等待旧页面释放；请先复制当前内容。'));
      opening.onsuccess = () => {
        const database = opening.result;
        if (settled) {database.close(); return;}
        database.onversionchange = () => database.close();
        let transaction: IDBTransaction;
        try {transaction = database.transaction(storeName, 'readwrite');}
        catch (error) {database.close(); fail(error); return;}
        let result: ReturnType<typeof decide>['result'], failure: unknown;
        transaction.oncomplete = () => {database.close(); if (!settled) {settled = true; resolve(result);}};
        transaction.onabort = () => {database.close(); fail(failure ?? transaction.error ?? Error('本地草稿未提交；当前内容保留，请先复制。'));};
        const store = transaction.objectStore(storeName), reading = store.get(legacyKey);
        reading.onsuccess = () => {
          try {
            const legacyRaw = window.localStorage.getItem(legacyKey);
            const previous = reading.result as {legacyRaw: string | null; library: unknown} | undefined;
            if (previous !== undefined && (!previous || typeof previous !== 'object' || !('library' in previous) || previous.library == null || !(previous.legacyRaw === null || typeof previous.legacyRaw === 'string'))) throw Error('本地草稿存储格式无效；原数据保留，请先复制。');
            if (previous && previous.legacyRaw !== legacyRaw) throw Error('旧页面中的草稿库已改变；两份数据均保留，请先复制当前内容后核对，未自动合并。');
            // IndexedDB belongs to the target Document. Parent-installed frame
            // adapters validate in their own realm; preserve values while
            // cloning the storage result into that realm before validation.
            const original = previous ? previous.library : legacyRaw === null ? null : JSON.parse(legacyRaw);
            const decision = decide(structuredClone(original));
            result = decision.result;
            // Validation/CAS belongs to Feedback's decision. Never acknowledge a put before commit.
            if (decision.write) store.put({legacyRaw, library: decision.write}, legacyKey);
          } catch (error) {failure = error; transaction.abort();}
        };
      };
    });
    // Cooperate with an older localStorage writer where Web Locks is supplied.
    const locks = window.navigator.locks;
    return locks ? locks.request(legacyKey, perform) : perform();
  }};
}
