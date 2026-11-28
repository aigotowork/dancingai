/** @aiPurpose Keep reference originals in one atomic extension-owned library. */
import {validateLocalReference, type LocalReference} from '@dancingai/inspection-page/local-reference/contract';

const maxEntries = 50, maxBytes = 16 * 1024 * 1024;

function transaction<T>(mode: IDBTransactionMode, apply: (store: IDBObjectStore, current: unknown[]) => T): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('dancingai-local-references', 1);
    let blocked = false;
    open.onblocked = () => {blocked = true; reject(Error('本机参考库正在升级，请重载扩展后重试。'));};
    open.onupgradeneeded = () => open.result.createObjectStore('references', {keyPath: 'id'});
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      if (blocked) {db.close(); return;}
      db.onversionchange = () => db.close();
      let tx: IDBTransaction;
      try {tx = db.transaction('references', mode);}
      catch (error) {db.close(); reject(error); return;}
      const store = tx.objectStore('references'), read = store.getAll();
      let result: T, failure: unknown;
      tx.onabort = () => {db.close(); reject(failure ?? tx.error);};
      tx.oncomplete = () => {db.close(); resolve(result);};
      read.onsuccess = () => {
        try {result = apply(store, read.result);}
        catch (error) {failure = error; tx.abort();}
      };
    };
  });
}

export function listLocalReferences() {
  return transaction('readonly', (_store, records) => {
    const items: LocalReference[] = [], unreadable: unknown[] = [];
    for (const record of records) {
      try {items.push(validateLocalReference(record));}
      catch {unreadable.push(record);}
    }
    items.sort((a, b) => b.capture.capturedAt.localeCompare(a.capture.capturedAt));
    return {items, unreadable};
  });
}

export function addLocalReference(reference: LocalReference) {
  return transaction('readwrite', (store, records) => {
    const items = records.map(validateLocalReference);
    const bytes = (item: LocalReference) => atob(item.capture.image.base64).length +
      new TextEncoder().encode(JSON.stringify({...item, capture: {...item.capture, image: {mediaType: item.capture.image.mediaType}}})).length;
    if (items.length >= maxEntries || items.reduce((size, item) => size + bytes(item), bytes(reference)) > maxBytes) {
      throw Error('本机参考库已满。请下载或删除不再需要的参考后重试。');
    }
    store.add(reference);
  });
}

export function deleteLocalReference(id: string) {
  return transaction('readwrite', store => {store.delete(id);});
}
