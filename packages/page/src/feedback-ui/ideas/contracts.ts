import type {RecoveryFile} from '../recovery-download.js';
import type {ContextComposer, ContextComposerOptions, ContextComposerPersistence, DraftReply, DraftRequest, PromptContent, PromptDraft} from '../context-composer/contracts.js';
export interface Idea {id: string; tags: string[]; source?: {url: string; title: string}; createdAt: string; updatedAt: string; content: PromptDraft}
export interface IdeaLibrary {version: 1; revision: number; ideas: Idea[]}
export type IdeaRequest = {operation: 'read-library'} | {operation: 'write-library'; expectedRevision: number; library: IdeaLibrary};
export type IdeaReply = {ok: true; library: IdeaLibrary} | {ok: false; conflict?: boolean; error: string; recovery?: readonly RecoveryFile[]};
export interface IdeaPersistence {request(input: IdeaRequest): Promise<IdeaReply>; onLegacyChange?(listener: () => void): () => void}
export interface IdeaStorage {read(): Promise<unknown>; write(library: IdeaLibrary): Promise<void>; exclusive?<T>(run: () => Promise<T>): Promise<T>}
/** The host executes the synchronous decision and optional write atomically, resolving only after commit. */
export interface IdeaTransactionStorage {transact<T>(decide: (current: unknown) => {result: T; write?: IdeaLibrary}): Promise<T>}
export interface IdeasWorkspaceOptions extends Omit<ContextComposerOptions, 'persistence' | 'noun' | 'palette' | 'onNewDraft' | 'newDraftControl' | 'onReloadDraft' | 'metadata'> {
  persistence: ContextComposerPersistence;
  ideas: IdeaPersistence;
  onComposer?(composer: ContextComposer | null): void;
  /** Borrow the shared heading when an embedded host owns floating placement. */
  onHeading?(heading: HTMLElement | null): void;
  /** Host journals may block switching even before an editor recovers its own state. */
  canSwitch?: () => boolean;
}
export type {ContextComposer, ContextComposerPersistence, DraftRequest, DraftReply, PromptContent, PromptDraft};
