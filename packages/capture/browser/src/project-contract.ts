/** @aiPurpose Declares the Browser-owned required project composition without importing Product. */
import type { ActorRef, ClientMutationId, DomainResult, ProjectId, Review, SourceConnection } from '@dancingai/feedback/history-model';
import type { CallOptions, CommandKey, CommandReceipt, CommandRequest, CommandResult, Commands, ProjectClient, QueryResult } from '@dancingai/feedback/clients';
import type { SourceDescriptor } from '../../src/index.js';

/** @aiPurpose Retains the complete original provider and caller scope. @aiUsage Compare every field on acquisition and recovery; a profile label is never a target identity. */
export type BrowserProjectTarget = {
  readonly backend: 'sqlite' | 'filesystem';
  readonly dataDir: string;
  readonly projectId: ProjectId;
  readonly actor: ActorRef;
};

/** @aiPurpose Presents an already configured local project. @aiUsage Only trusted extension UI selects these values; pages cannot supply runtime or arbitrary paths. */
export type BrowserProjectProfile = { readonly id: string; readonly label: string; readonly target: BrowserProjectTarget };

/** @aiPurpose Restricts explicit Product actions to the existing registration and Review operations. @aiUsage This references the canonical Client command map and introduces no domain method registry. */
export type BrowserProjectActionOperation = 'registerSource' | 'createReview' | 'editBody' | 'appendMessage' | 'setReviewMembers' | 'submitReview';

/** @aiPurpose Supplies Browser registration facts without a fictitious filesystem source root. @aiUsage A stable preparation reference belongs to Product's sole action journal. */
export type BrowserSourceRegistrationInput = { readonly externalIdentity: string; readonly requestedSourceId: string | null; readonly label: string; readonly descriptor: SourceDescriptor };

/** @aiPurpose Reuses canonical human action input contracts. @aiUsage Sources retains an opaque action reference, never another durable action plan. */
export type BrowserProjectActionInput<K extends BrowserProjectActionOperation> =
  K extends 'registerSource' ? BrowserSourceRegistrationInput :
  K extends 'createReview' ? { readonly title: string } :
  K extends 'editBody' ? Omit<Commands['editBody']['input'], 'body'> & { readonly body: Pick<Commands['editBody']['input']['body'], 'text'> } :
  K extends 'appendMessage' ? Omit<Commands['appendMessage']['input'], 'kind' | 'basis'> & { readonly kind: 'comment' } : Commands[K]['input'];

/** @aiPurpose Returns visible original facts from Product's single action journal. @aiUsage This is a transient projection; retain only reference and target in Browser state. */
export type BrowserProjectActionIntent<K extends BrowserProjectActionOperation> = {
  readonly reference: ClientMutationId;
  readonly target: BrowserProjectTarget;
  readonly operation: K;
  readonly dispatch: 'prepared' | 'dispatched';
} & (K extends 'registerSource' ? { readonly source: SourceConnection } :
  K extends 'createReview' ? { readonly review: Review } : { readonly input: BrowserProjectActionInput<K> });

/** @aiPurpose Separates authoritative action results from local journal recording. @aiUsage Local recording or later close errors cannot demote a verified committed result. */
export type BrowserProjectActionOutcome<K extends BrowserProjectActionOperation> = {
  readonly reference: ClientMutationId;
  readonly result: CommandResult<K> | { readonly status: 'unresolved'; readonly key: CommandKey<K>; readonly reason: string };
  readonly localRecord: 'saved' | 'pending' | 'failed';
  readonly recordingError?: string;
};

/** @aiPurpose Requires stable-reference preparation and explicit action execution. @aiUsage Recover only queries the original receipt; losing prepare replies must not allocate a second plan. */
export type BrowserProjectAction<K extends BrowserProjectActionOperation> = {
  prepare(input: BrowserProjectActionInput<K>, options: CallOptions & { readonly reference: ClientMutationId }): Promise<QueryResult<BrowserProjectActionIntent<K>>>;
  listPending(options?: CallOptions): Promise<QueryResult<ReadonlyArray<BrowserProjectActionIntent<K>>>>;
  execute(reference: ClientMutationId, options?: CallOptions): Promise<QueryResult<BrowserProjectActionOutcome<K>>>;
  recover(reference: ClientMutationId, options?: CallOptions): Promise<QueryResult<BrowserProjectActionOutcome<K>>>;
};

/** @aiPurpose Offers only explicit target-bound Product journal actions. @aiUsage Saving a Browser capture never implicitly executes any Review action. */
export type BrowserProjectActions = { readonly [K in BrowserProjectActionOperation]: BrowserProjectAction<K> };

/** @aiPurpose Borrows a complete scoped Client and its Product-owned lifetime. @aiUsage Invalidation stops admission; close is idempotent, and verification uses Product's sole semantic projection. */
export type BrowserProjectSession = {
  readonly target: BrowserProjectTarget;
  readonly client: ProjectClient;
  readonly invalidated: AbortSignal;
  readonly actions: BrowserProjectActions;
  readonly verifyCaptureReceipt: (request: CommandRequest<'submitCapture'>, receipt: CommandReceipt<'submitCapture'>) => DomainResult<void>;
  close(): Promise<QueryResult<void>>;
};

/** @aiPurpose Injects configured acquisition into the trusted Browser host. @aiUsage Reacquisition must compare the full immutable original target before connecting; never silently reconnect or resend. */
export type BrowserProjectHostPort = {
  listProfiles(options?: CallOptions): Promise<QueryResult<ReadonlyArray<BrowserProjectProfile>>>;
  acquire(input: { readonly profileId: string; readonly expectedTarget: BrowserProjectTarget }, options?: CallOptions): Promise<QueryResult<BrowserProjectSession>>;
};
