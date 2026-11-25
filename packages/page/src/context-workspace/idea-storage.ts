/** @aiPurpose Adopt and preserve same-origin draft originals in a single IndexedDB transaction. */
import {createCompactId} from '@dancingai/ui/dom';
import {sameJson, validatePromptDraft} from '../feedback-ui/context-composer/model.js';
import type {PromptDraft} from '../feedback-ui/context-composer/contracts.js';
import {contentPresent, emptyLibrary, validateLibrary} from '../feedback-ui/ideas/model.js';
import type {IdeaLibrary, IdeaTransactionStorage} from '../feedback-ui/ideas/contracts.js';
import {DraftRecoveryError, type RecoveryFile} from '../feedback-ui/recovery-download.js';

type Envelope = {legacyRaw: string | null; legacyDraftRaw?: string | null; library: IdeaLibrary};
const databaseName = 'harness:inspection-page:ideas:1', storeName = 'libraries';

function isOriginal(raw: unknown): raw is string | null {return raw === null || typeof raw === 'string';}

function singleDraft(raw: string): PromptDraft {
  const draft: PromptDraft = JSON.parse(raw);
  validatePromptDraft(draft);
  return draft;
}

function adopt(legacyRaw: string | null, draft?: PromptDraft): IdeaLibrary {
  const library = legacyRaw === null ? emptyLibrary() : JSON.parse(legacyRaw);
  validateLibrary(library);
  if (library.ideas.length || !draft || !contentPresent(draft)) return library;
  const time = new Date().toISOString();
  // The single-draft format did not claim a source page or creation time.
  return {...library, ideas: [{id: createCompactId(), tags: [], createdAt: time, updatedAt: time, content: draft}]};
}

/** @aiPurpose Provide the origin-local transaction authority. @aiUsage The caller supplies only this draft scope's exact library and optional predecessor key. */
export function createPageIdeaStorage(document: Document, legacyKey: string, singleKey?: string): IdeaTransactionStorage {
  const window = document.defaultView!;
  return {async transact(decide) {
    function readOriginals() {
      const storage = window.localStorage;
      return {legacyRaw: storage.getItem(legacyKey), legacyDraftRaw: singleKey === undefined ? null : storage.getItem(singleKey)};
    }
    function problem(message: string, originals: ReturnType<typeof readOriginals> | undefined, library?: unknown, conflict = false) {
      const files: RecoveryFile[] = [];
      if (originals?.legacyRaw != null) files.push({name: 'legacy-ideas.json', label: '下载旧草稿库原件', raw: originals.legacyRaw});
      if (originals?.legacyDraftRaw != null) files.push({name: 'legacy-draft.json', label: '下载旧单稿原件', raw: originals.legacyDraftRaw});
      if (library != null) {
        try {files.push({name: 'current-ideas.json', label: '下载当前草稿库原件', raw: JSON.stringify(library)});}
        catch { /* Non-JSON corruption cannot be represented by an original library file. */ }
      }
      return new DraftRecoveryError(message, files, conflict);
    }
    const perform = () => new Promise<ReturnType<typeof decide>['result']>((resolve, reject) => {
      const opening = window.indexedDB.open(databaseName, 1);
      let settled = false;
      const fail = (error: unknown) => {if (!settled) {settled = true; reject(error);}};
      opening.onupgradeneeded = () => {opening.result.createObjectStore(storeName);};
      opening.onerror = () => fail(opening.error);
      opening.onblocked = () => fail(Error('本地草稿库正等待旧页面释放。'));
      opening.onsuccess = () => {
        const database = opening.result;
        if (settled) {database.close(); return;}
        database.onversionchange = () => database.close();
        let transaction: IDBTransaction;
        try {transaction = database.transaction(storeName, 'readwrite');}
        catch (error) {database.close(); fail(error); return;}
        let result: ReturnType<typeof decide>['result'], failure: unknown;
        transaction.oncomplete = () => {database.close(); if (!settled) {settled = true; resolve(result);}};
        transaction.onabort = () => {database.close(); fail(failure ?? transaction.error);};
        const store = transaction.objectStore(storeName), reading = store.get(legacyKey);
        reading.onsuccess = () => {
          let originals: ReturnType<typeof readOriginals> | undefined, previousLibrary: unknown;
          try {
            const previous = reading.result as Envelope | undefined;
            originals = readOriginals();
            if (previous !== undefined && (!previous || typeof previous !== 'object' || previous.library == null || !isOriginal(previous.legacyRaw) || ('legacyDraftRaw' in previous && !isOriginal(previous.legacyDraftRaw)))) throw Error('本地草稿存储格式无效。');
            previousLibrary = previous?.library;
            if (previous && (previous.legacyRaw !== originals.legacyRaw || ('legacyDraftRaw' in previous && singleKey !== undefined && previous.legacyDraftRaw !== originals.legacyDraftRaw))) {
              throw problem('旧页面中的草稿已改变；两份数据均保留，未自动合并。', {
                legacyRaw: originals.legacyRaw ?? previous.legacyRaw,
                legacyDraftRaw: originals.legacyDraftRaw ?? previous.legacyDraftRaw ?? null,
              }, previousLibrary, true);
            }
            const addSingleBasis = singleKey !== undefined && (!previous || !('legacyDraftRaw' in previous));
            const single = addSingleBasis && originals.legacyDraftRaw !== null ? singleDraft(originals.legacyDraftRaw) : undefined;
            // Clone from the storage realm before the current draft validator and CAS.
            const original = previous ? structuredClone(previous.library) : adopt(originals.legacyRaw, single);
            const decision = decide(original);
            // A populated legacy library or an older envelope does not prove that it superseded the single draft.
            if (single && contentPresent(single) && !original.ideas.some(idea => sameJson(idea.content, single))) {
              throw problem('无法确认旧单稿是否已接收；两份数据均保留，未自动合并。', originals, previousLibrary, true);
            }
            result = decision.result;
            // Record an empty basis too: later old-client creations are not a first adoption.
            if (decision.write || !previous || addSingleBasis) {
              const basis = addSingleBasis ? {legacyDraftRaw: originals.legacyDraftRaw} : {};
              store.put({...previous, legacyRaw: originals.legacyRaw, ...basis, library: decision.write ?? original}, legacyKey);
            }
          } catch (error) {
            failure = error instanceof DraftRecoveryError ? error : problem('本地草稿无法读取或保存；原数据保留。', originals, previousLibrary);
            transaction.abort();
          }
        };
      };
    });
    try {
      // Cooperate with surviving Web Locks clients where available. IDB owns the actual commit.
      const locks = window.navigator.locks;
      return await (locks ? locks.request(legacyKey, perform) : perform());
    } catch (error) {
      if (error instanceof DraftRecoveryError) throw error;
      let originals: ReturnType<typeof readOriginals> | undefined;
      try {originals = readOriginals();} catch { /* Storage may be denied for this Document. */ }
      throw problem('本地草稿存储不可用；原数据保留，请先复制当前内容。', originals);
    }
  }};
}
