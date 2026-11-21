/** Portable frozen capture delivery ports. Acquisition and business persistence remain external. */
import type { ActorRef, DomainResult, ProjectId } from '@dancingai/feedback/history-model';
import type { CallOptions, QueryResult, ReceiptLookup, AttachmentStageReceipt, CommandKey, CommandReceipt, CommandRequest, ProjectClient } from '@dancingai/feedback/clients';
import type { CapturedAttachment } from '../src/index.js';

/** Exact original store and caller; a current UI selection never changes a retained intent. */
export type CaptureTarget = { readonly backend: 'sqlite' | 'filesystem'; readonly dataDir: string; readonly projectId: ProjectId; readonly actor: ActorRef };
export type CaptureIntent = {
  readonly id: string;
  readonly target: CaptureTarget;
  readonly key: CommandKey<'submitCapture'>;
  readonly request: CommandRequest<'submitCapture'>;
  readonly attachments: readonly CapturedAttachment[];
};
export type CaptureDeliveryState =
  | { readonly status: 'prepared' }
  | { readonly status: 'dispatching'; readonly stages: readonly AttachmentStageReceipt[] }
  | { readonly status: 'unknown'; readonly stages: readonly AttachmentStageReceipt[]; readonly reason: string }
  | { readonly status: 'committed'; readonly receipt: CommandReceipt<'submitCapture'>; readonly stages: readonly AttachmentStageReceipt[] }
  | { readonly status: 'rejected'; readonly reason: string; readonly stages: readonly AttachmentStageReceipt[] };
export type CaptureIntentRecord = { readonly intent: CaptureIntent; readonly revision: number; readonly delivery: CaptureDeliveryState };
/** Resolved writes mean durable commit. compare must arbitrate revision and state atomically. */
export type CaptureDeliveryStore = {
  get(id: string): Promise<CaptureIntentRecord | undefined>;
  compare(id: string, revision: number, delivery: CaptureDeliveryState): Promise<CaptureIntentRecord | undefined>;
};
export type CaptureDeliverySession = {
  readonly target: CaptureTarget;
  readonly client: Pick<ProjectClient, 'projectId' | 'actor' | 'stageAttachment' | 'submitCapture' | 'getAttachmentStage'> & { lookupReceipt(key: CommandKey<'submitCapture'>, options?: CallOptions): Promise<QueryResult<ReceiptLookup<'submitCapture'>>> };
  readonly invalidated: AbortSignal;
  readonly verifyCaptureReceipt: (request: CommandRequest<'submitCapture'>, receipt: CommandReceipt<'submitCapture'>) => DomainResult<void>;
};
export type CaptureDeliveryOutcome =
  | { readonly status: 'committed'; readonly receipt: CommandReceipt<'submitCapture'>; readonly localRecord: 'saved' | 'failed'; readonly recordingError?: string }
  | { readonly status: 'unknown' | 'rejected' | 'not-dispatched'; readonly reason: string };
