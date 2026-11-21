/** @aiPurpose Defines the optional consumer-owned human workflow port without importing Product or exposing its journal. */
import type { AnnotationWorkflow, ClientMutationId, EvidenceRef, FrozenAnnotation, ItemId, Message, MessageId, PacketGap, PacketId, PacketItem, Thread } from '@dancingai/feedback/history-model';
import type { AnnotationContext, CallOptions, CommandKey, CommandReceipt, Commands, EvidencePayload, QueryResult } from '@dancingai/feedback/clients';
import type { VscodeActionOutcome, VscodeProjectTarget } from './host-contract.js';

/** @aiPurpose Limits effects to independent processing and human decisions. @aiUsage Existing native actions remain unchanged. */
export type VscodeWorkflowOperation = 'transitionAnnotation' | 'recordResolution';

/** @aiPurpose Pins one explicitly observed annotation version and processing action. @aiUsage Success means awaiting verification, never human acceptance. */
export type VscodeWorkflowProcessingInput = Omit<Commands['transitionAnnotation']['input'], 'action'> & {
  readonly action: 'start-processing' | 'processing-succeeded' | 'processing-failed';
};

/** @aiPurpose Shows the authoritative current context for a proposed processing action. @aiUsage Preview is query-only and must be shown before confirmation. */
export type VscodeWorkflowProcessingPreview = {
  readonly input: VscodeWorkflowProcessingInput;
  readonly context: AnnotationContext;
  readonly nextWorkflow: AnnotationWorkflow;
};

/** @aiPurpose Carries validated original append provenance as display facts. @aiUsage Only Product derives this from the selected original plan and matching current-user receipt; it is not caller-supplied decision authority. */
export type VscodeWorkflowResponse = {
  readonly packetId: PacketId;
  readonly itemId: ItemId;
  readonly basis: FrozenAnnotation;
  readonly messageId: MessageId;
  readonly receiptKey: CommandKey<'appendMessage'>;
};

/** @aiPurpose Returns one immutable response with its exact original target and receipt. @aiUsage The opaque reference binds only the validated selection; after restart explicitly reselect the original plan for a new decision. */
export type VscodeWorkflowResponseSelection = {
  readonly reference: ClientMutationId;
  readonly target: VscodeProjectTarget;
  readonly response: VscodeWorkflowResponse;
  readonly item: PacketItem;
  readonly gaps: ReadonlyArray<PacketGap>;
  readonly message: Message;
  readonly responseReceipt: CommandReceipt<'appendMessage'>;
};

/** @aiPurpose Requests a separate human decision about an already validated response. @aiUsage A Message ID or caller-supplied receipt key cannot replace responseReference. */
export type VscodeWorkflowDecisionInput = Commands['recordResolution']['input'] & { readonly responseReference: ClientMutationId };

/** @aiPurpose Shows B's validated fixed/current comparison and exact summary before confirmation. @aiUsage Evidence gaps remain visible; concurrent new messages are not claimed reviewed and the summary is not a typed response foreign key. */
export type VscodeWorkflowDecisionPreview = {
  readonly input: Commands['recordResolution']['input'] & { readonly response: VscodeWorkflowResponse };
  readonly context: AnnotationContext;
  readonly item: PacketItem;
  readonly gaps: ReadonlyArray<PacketGap>;
  readonly thread: Thread;
  readonly message: Message;
  readonly responseReceipt: CommandReceipt<'appendMessage'>;
  readonly summary: string;
  readonly evidence: ReadonlyArray<{ readonly ref: EvidenceRef; readonly status: 'available' | 'bytes' | 'external-unarchived'; readonly payload: EvidencePayload }>;
  readonly comparison: {
    readonly frozenVersion: number;
    readonly currentVersion: number;
    readonly versionChanged: boolean;
    readonly bodyChanged: boolean;
    readonly targetChanged: boolean;
    readonly evidenceChanged: boolean;
  };
};

/** @aiPurpose Displays one persisted original workflow request. @aiUsage Preserve full target and reference; recovery requires no fresh response selection or Packet reread. */
export type VscodeWorkflowIntent<K extends VscodeWorkflowOperation> = {
  readonly reference: ClientMutationId;
  readonly target: VscodeProjectTarget;
  readonly operation: K;
  readonly input: K extends 'transitionAnnotation' ? VscodeWorkflowProcessingInput : Commands['recordResolution']['input'];
  readonly dispatch: 'prepared' | 'dispatched';
};

/** @aiPurpose Consumes a target-bound journal-backed action over the existing borrowed session. @aiUsage Preview/discovery have no effects; prepare fixes one request, execute requires fresh explicit confirmation, and recover only queries its original key/signature. */
export type VscodeWorkflowAction<K extends VscodeWorkflowOperation, Input, Preview> = {
  preview(input: Input, options?: CallOptions): Promise<QueryResult<Preview>>;
  prepare(input: Input, options?: CallOptions): Promise<QueryResult<VscodeWorkflowIntent<K>>>;
  listPending(options?: CallOptions): Promise<QueryResult<ReadonlyArray<VscodeWorkflowIntent<K>>>>;
  execute(reference: ClientMutationId, options?: CallOptions): Promise<QueryResult<VscodeActionOutcome<K>>>;
  recover(reference: ClientMutationId, options?: CallOptions): Promise<QueryResult<VscodeActionOutcome<K>>>;
};

/** @aiPurpose Injects optional trusted workflow capabilities while retaining Product's original journal and authority. @aiUsage Sources may pass an explicitly selected plan path but never reads it; Product validates complete user/project/backend/physical dataDir/sourceRoot and original append receipt. Missing injection or provenance is unavailable, with zero fallback dispatch. */
export type VscodeWorkflowActions = {
  selectResponse(input: { readonly originalPlanPath: string }, options?: CallOptions): Promise<QueryResult<VscodeWorkflowResponseSelection>>;
  readonly transitionAnnotation: VscodeWorkflowAction<'transitionAnnotation', VscodeWorkflowProcessingInput, VscodeWorkflowProcessingPreview>;
  readonly recordResolution: VscodeWorkflowAction<'recordResolution', VscodeWorkflowDecisionInput, VscodeWorkflowDecisionPreview>;
};
