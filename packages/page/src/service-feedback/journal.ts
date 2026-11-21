/** Keep the dispatch record outside Web Storage's quota, with one CAS slot per tab and authority. */
import {pageSessionId} from '../feedback-session/identity.js';

export type JournalEntry<T> = {revision: string; value: T};
type Change<T> = {next?: JournalEntry<T> | null; result: JournalEntry<T> | undefined};
export interface SubmissionJournal<T> {
  read(): Promise<JournalEntry<T> | undefined>;
  replace(expected: JournalEntry<T> | undefined, value: T | undefined): Promise<JournalEntry<T> | undefined>;
}
export function createSubmissionJournal<T>(document: Document, scopeKey: string, memory?: Map<string, JournalEntry<T>>): SubmissionJournal<T> {
  async function transact(decide: (old: JournalEntry<T> | undefined) => Change<T>): Promise<JournalEntry<T> | undefined> {
    if (memory) {
      const {next, result} = decide(structuredClone(memory.get(scopeKey)));
      if (next) memory.set(scopeKey, structuredClone(next)); else if (next === null) memory.delete(scopeKey);
      return structuredClone(result);
    }
    const window = document.defaultView!;
    const marker = `${scopeKey}:binary-session:1`;
    let session = window.sessionStorage.getItem(marker);
    if (!session) {
      session = pageSessionId(document);
      window.sessionStorage.setItem(marker, session);
    }
    const key = JSON.stringify([scopeKey, session]);
    return new Promise((resolve, reject) => {
      const opening = window.indexedDB.open('harness:inspection-page:submissions:1', 1);
      let cancelled = false;
      opening.onupgradeneeded = () => {opening.result.createObjectStore('attempts');};
      opening.onblocked = () => {cancelled = true; reject(new Error('原提交存储暂时无法打开。'));};
      opening.onerror = () => reject(opening.error);
      opening.onsuccess = () => {
        const db = opening.result;
        if (cancelled) {db.close(); return;}
        db.onversionchange = () => db.close();
        let transaction: IDBTransaction;
        try {transaction = db.transaction('attempts', 'readwrite');}
        catch (error) {db.close(); reject(error); return;}
        const store = transaction.objectStore('attempts');
        const reading = store.get(key);
        let result: JournalEntry<T> | undefined, cause: unknown;
        transaction.oncomplete = () => {db.close(); resolve(result);};
        transaction.onabort = () => {db.close(); reject(cause ?? transaction.error ?? new Error('原提交记录未保存。'));};
        reading.onsuccess = () => {
          try {
            const change = decide(reading.result as JournalEntry<T> | undefined);
            result = change.result;
            if (change.next === null) store.delete(key);
            else if (change.next) store.put(change.next, key);
          } catch (error) {cause = error; transaction.abort();}
        };
      };
    });
  }
  return {
    read: () => transact(result => ({result})),
    replace(expected, value) {
      return transact(old => {
        if (old?.revision !== expected?.revision) throw new Error('原提交记录已改变，请重新加载核对。');
        // A new attempt must not reuse a revision after the previous one is removed.
        const next = value === undefined ? null : {revision: pageSessionId(document), value};
        return {next, result: next ?? undefined};
      });
    },
  };
}
