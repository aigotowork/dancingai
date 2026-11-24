import {DraftRecoveryError} from '../recovery-download.js';
import {clone, emptyLibrary, validateLibrary} from './model.js';
import type {IdeaLibrary, IdeaPersistence, IdeaReply, IdeaRequest, IdeaStorage, IdeaTransactionStorage} from './contracts.js';
/** Read authority before every CAS; unreadable bytes are never replaced. */
export function createIdeaStore(storage: IdeaStorage | IdeaTransactionStorage): IdeaPersistence {
  let queue: Promise<unknown> = Promise.resolve();
  async function perform(input: IdeaRequest): Promise<IdeaReply> {
    const decide = (raw: unknown): {result: IdeaReply; write?: IdeaLibrary} => {
      const current = raw === undefined || raw === null ? emptyLibrary() : raw;
      validateLibrary(current);
      if (input.operation === 'read-library') return {result: {ok: true, library: clone(current)}};
      if (input.operation !== 'write-library') throw Error('不支持的草稿操作。');
      if (input.expectedRevision !== current.revision) return {result: {ok: false, conflict: true, error: '草稿已在其他页面更新；当前内容保留，请先复制再加载。'}};
      validateLibrary(input.library);
      if (input.library.revision !== current.revision) throw Error('草稿库版本不匹配。');
      const next = {...clone(input.library), revision: current.revision + 1};
      if (!Number.isSafeInteger(next.revision)) throw Error('草稿库版本超出范围。');
      return {result: {ok: true, library: clone(next)}, write: next};
    };
    if ('transact' in storage) return storage.transact(decide);
    const run = async (): Promise<IdeaReply> => {
      const decision = decide(await storage.read());
      if (decision.write) await storage.write(decision.write);
      return decision.result;
    };
    return input.operation === 'write-library' && storage.exclusive ? storage.exclusive(run) : run();
  }
  return {request(input) {const pending = queue.then(() => perform(clone(input))).catch(error => ({ok: false as const, error: error instanceof Error ? error.message : String(error), ...(error instanceof DraftRecoveryError ? {recovery: error.files, conflict: error.conflict} : {})})); queue = pending; return pending;}};
}
export function createMemoryIdeaStore(): IdeaPersistence {let state: unknown; return createIdeaStore({async read() {return clone(state ?? null);}, async write(next) {state = clone(next);}});}
