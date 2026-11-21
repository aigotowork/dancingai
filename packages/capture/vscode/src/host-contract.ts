/** @aiPurpose Defines the consumer-owned desktop host injection boundary without activating a host, transport or provider. */
import type { ClientMutationId, DomainResult, Review, SourceConnection } from '@dancingai/feedback/history-model';
import type { CallOptions, CommandKey, CommandReceipt, CommandRequest, CommandResult, Commands, ProjectClient, QueryResult } from '@dancingai/feedback/clients';
import type { SourceDescriptor } from '@icomment/sources';
import type * as Vscode from 'vscode';
import type { VscodeWorkflowActions } from './workflow-contract.js';

/** @aiPurpose Fixes the non-secret store and caller identity of a desktop session. @aiUsage Product validates the exact target before opening a provider; recovery never substitutes the current target. */
export type VscodeProjectTarget = Readonly<Pick<ProjectClient, 'projectId' | 'actor'>> & {
  readonly backend: 'sqlite' | 'filesystem';
  readonly dataDir: string;
};

/** @aiPurpose Exposes a borrowed complete Client and Product-owned bounded lifetime. @aiUsage Observe invalidated before admitting work, preserve dispatched unknowns, and await close without disposing providers directly. */
export type VscodeProjectSession = {
  readonly target: VscodeProjectTarget;
  readonly client: ProjectClient;
  readonly invalidated: AbortSignal;
  readonly verifyCaptureReceipt: (
    request: CommandRequest<'submitCapture'>,
    receipt: CommandReceipt<'submitCapture'>,
  ) => DomainResult<void>;
  close(): Promise<QueryResult<void>>;
};

/** @aiPurpose Acquires the exact requested target through the Product composition owner. @aiUsage A failed or cancelled acquisition releases its owned resources and returns no session; it never initializes a project or replays a command. */
export type VscodeProjectAcquisition = (target: VscodeProjectTarget, options?: CallOptions) => Promise<QueryResult<VscodeProjectSession>>;

/** @aiPurpose Separates an authoritative action result from recording its outcome locally. @aiUsage Preserve commitment despite a local recording or subsequent session-close failure. */
export type VscodeActionOutcome<K extends keyof Commands> = {
  readonly reference: ClientMutationId;
  readonly result: CommandResult<K> | { readonly status: 'unresolved'; readonly key: CommandKey<K>; readonly reason: string };
  readonly localRecord: 'saved' | 'pending' | 'failed';
  readonly recordingError?: string;
};

/** @aiPurpose Shows the original registration intent without exposing Product's journal. @aiUsage Retain the reference and target; current source membership is not a recovered receipt. */
export type VscodeRegistrationIntent = {
  readonly reference: ClientMutationId;
  readonly target: VscodeProjectTarget;
  readonly sourceRootDirectory: string;
  readonly source: SourceConnection;
  readonly dispatch: 'prepared' | 'dispatched';
};

/** @aiPurpose Supplies explicit registration and bounded original-action recovery. @aiUsage Prepare/discovery have no Client effects; execute needs confirmation and recover never dispatches. */
export type VscodeRegistrationActions = {
  prepare(input: { readonly externalIdentity: string; readonly requestedSourceId: string | null; readonly label: string; readonly sourceRootDirectory: string; readonly descriptor: SourceDescriptor }, options?: CallOptions): Promise<QueryResult<VscodeRegistrationIntent>>;
  listPending(options?: CallOptions): Promise<QueryResult<ReadonlyArray<VscodeRegistrationIntent>>>;
  execute(reference: ClientMutationId, options?: CallOptions): Promise<QueryResult<VscodeActionOutcome<'registerSource'>>>;
  recover(reference: ClientMutationId, options?: CallOptions): Promise<QueryResult<VscodeActionOutcome<'registerSource'>>>;
};

/** @aiPurpose Shows one fixed new-round intent owned by Product. @aiUsage Preserve its original target, Review facts and opaque mutation reference. */
export type VscodeReviewIntent = { readonly reference: ClientMutationId; readonly target: VscodeProjectTarget; readonly review: Review; readonly dispatch: 'prepared' | 'dispatched' };

/** @aiPurpose Consumes the target-bound new-round capability. @aiUsage Select the original target before execution or query-only recovery; keep preparation independent of Client acquisition. */
export type VscodeReviewActions = {
  prepare(input: { readonly title: string }, options?: CallOptions): Promise<QueryResult<VscodeReviewIntent>>;
  listPending(options?: CallOptions): Promise<QueryResult<ReadonlyArray<VscodeReviewIntent>>>;
  execute(reference: ClientMutationId, options?: CallOptions): Promise<QueryResult<VscodeActionOutcome<'createReview'>>>;
  recover(reference: ClientMutationId, options?: CallOptions): Promise<QueryResult<VscodeActionOutcome<'createReview'>>>;
};

/** @aiPurpose Limits native business actions to the settled four operations. @aiUsage New rounds use review; capture delivery remains Sources-owned. */
export type VscodeNativeActionOperation = 'editBody' | 'appendMessage' | 'setReviewMembers' | 'submitReview';

/** @aiPurpose Preserves canonical concurrency inputs while restricting edits to text and replies to human comments. @aiUsage Product allocates the mutation ID; do not add templates, AI replies or packet basis. */
export type VscodeNativeActionInput<K extends VscodeNativeActionOperation> =
  K extends 'editBody' ? Omit<Commands['editBody']['input'], 'body'> & { readonly body: Pick<Commands['editBody']['input']['body'], 'text'> } :
  K extends 'appendMessage' ? Omit<Commands['appendMessage']['input'], 'kind' | 'basis'> & { readonly kind: 'comment' } : Commands[K]['input'];

/** @aiPurpose Projects the original visible action facts for confirmation and restart discovery. @aiUsage Late results and recovery retain this target and input, never the current selection. */
export type VscodeNativeActionIntent<K extends VscodeNativeActionOperation> = {
  readonly reference: ClientMutationId;
  readonly target: VscodeProjectTarget;
  readonly operation: K;
  readonly input: VscodeNativeActionInput<K>;
  readonly dispatch: 'prepared' | 'dispatched';
};

/** @aiPurpose Consumes one target-bound native action with its Product-owned durable intent. @aiUsage Explicitly select the original target before execute/recover; recover is query-only. */
export type VscodeNativeAction<K extends VscodeNativeActionOperation> = {
  prepare(input: VscodeNativeActionInput<K>, options?: CallOptions): Promise<QueryResult<VscodeNativeActionIntent<K>>>;
  listPending(options?: CallOptions): Promise<QueryResult<ReadonlyArray<VscodeNativeActionIntent<K>>>>;
  execute(reference: ClientMutationId, options?: CallOptions): Promise<QueryResult<VscodeActionOutcome<K>>>;
  recover(reference: ClientMutationId, options?: CallOptions): Promise<QueryResult<VscodeActionOutcome<K>>>;
};

/** @aiPurpose Groups exactly the settled registration, new-round and native action capabilities. @aiUsage Binding validates target/journal configuration without acquiring a Client, provider or child. */
export type VscodeProjectActions = {
  readonly registration: VscodeRegistrationActions;
  readonly review: VscodeReviewActions;
  readonly native: { readonly [K in VscodeNativeActionOperation]: VscodeNativeAction<K> };
  readonly workflow?: VscodeWorkflowActions;
};

/** @aiPurpose Supplies complete Client acquisition and required action binding without importing Product. @aiUsage Preserve original intent targets; each acquired session owns its scope-bound capture verifier. */
export type VscodeHostDependencies = {
  readonly acquire: VscodeProjectAcquisition;
  bindActions(target: VscodeProjectTarget, options?: CallOptions): Promise<QueryResult<VscodeProjectActions>>;
};

/** @aiPurpose Gives Product activation an awaitable Sources host cleanup boundary. @aiUsage Close is idempotent, stops native admission immediately, preserves durable plans, and awaits Product session shutdown. */
export type VscodeHostController = { close(): Promise<QueryResult<void>> };

/** @aiPurpose Defines the public C02 host factory signature. @aiUsage Product injects the actual VSCode API and dependencies into activateVscodeHost and awaits controller cleanup. */
export type ActivateVscodeHost = (
  api: typeof Vscode,
  context: Vscode.ExtensionContext,
  dependencies: VscodeHostDependencies,
) => VscodeHostController;
