/** @aiPurpose Gate original creation ports without owning the write lane, resource lifetime or host policy. */
import type {CurrentDocumentWriter, CurrentCollectionWriter, CurrentWriteResult} from '../model/model/index.js';
import type {CreationAdmission} from './facade-contracts.js';

/** @aiPurpose Wrap only the original creation mutation ports with borrowed admission. @aiUsage Use with the unqueued service inside its existing lane. A thrown writer remains unknown through the original writeAttempt; only a thrown admission is effect:none. */
export function admitFeedbackCreation(writer: CurrentDocumentWriter, collections: CurrentCollectionWriter | undefined, admit: CreationAdmission) {
  async function step<T>(kind: Parameters<CreationAdmission>[0]['kind'], address: string, action: () => Promise<CurrentWriteResult<T>>): Promise<CurrentWriteResult<T>> {
    try {await admit({kind, address});}
    catch (cause) {return {ok: false, effect: 'none', error: {code: 'out_of_scope', address, message: cause instanceof Error ? cause.message : String(cause)}};}
    return action();
  }
  return {
    writer: {
      create: document => step('create', document.address, () => writer.create(document)),
      update: (address, patch) => step('reserveReply', address, () => writer.update(address, patch)),
      remove: address => writer.remove(address),
    } satisfies CurrentDocumentWriter,
    collections: collections ? {
      createAnnotation: (address, draft) => step('createAnnotation', address, () => collections.createAnnotation(address, draft)),
    } satisfies CurrentCollectionWriter : undefined,
  };
}
