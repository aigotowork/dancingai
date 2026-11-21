/** @aiPurpose Defines the private finite Editor child protocol using canonical Feedback result types. */
import type { FileFeedbackWorkspace, FileFeedbackConfiguration, FileFeedbackConfigurationChange, FileFeedbackConfigurationPreview, FileFeedbackAddressInput } from '@dancingai/feedback/storage/files';
import type {ReviewCalls} from './review-provider.js';
import type {ReviewPreferences} from './settings/preferences.js';
import type {EvidenceReference, ContextInputPage, CurrentQueryResponse, CurrentQueryProgress} from '@dancingai/feedback/service';

/** @aiPurpose Retains a connected repair path when the root configuration is invalid. @aiUsage A connection does not imply usable query configuration. */
export type FileConnection = { root: string; configuration: FileFeedbackConfiguration };

/** @aiPurpose Binds only current-file UI operations to the owned child. @aiUsage Never accept a script, runtime executable or arbitrary service method from the workspace. */
export type FileCalls = ReviewCalls & {
  workspace: { input: undefined; output: FileFeedbackWorkspace };
  configurationRead: { input: undefined; output: FileFeedbackConfiguration };
  configurationPreview: { input: { change: FileFeedbackConfigurationChange; sample: FileFeedbackAddressInput }; output: FileFeedbackConfigurationPreview };
  configurationUpdate: { input: { change: FileFeedbackConfigurationChange }; output: FileFeedbackConfiguration };
  sourceInputs: {input: {reference: EvidenceReference; cursor?: string}; output: ContextInputPage | Extract<CurrentQueryResponse<never>, {error: unknown}>};
  invalidate: { input: {paths?: string[]; policyChanged?: boolean}; output: null };
  close: { input: undefined; output: null };
};
/** @aiPurpose Preserves correlation for one finite current-file operation. @aiUsage Input/output limits apply before IPC send and after receive. */
export type FileRequest = { [K in keyof FileCalls]: { id: number; operation: K; input?: FileCalls[K]['input']; preferences?: ReviewPreferences } }[keyof FileCalls];
/** @aiPurpose Carries one JSON response or transport-visible failure. @aiUsage A failed request is never a receipt or proof that a mutation had no effect. */
export type FileResponse = { id: number; ok: true; value: unknown } | { id: number; ok: false; error: string };
/** @aiPurpose Carry attempted work separately from finite results. @aiUsage seq belongs to this request; canonical Context identity stays inside progress. Transport counts are cumulative, not physical work counters. */
export type FileProgress = {kind: 'progress'; id: number; seq: number; progress: CurrentQueryProgress; suppressed: number; dropped: number};
/** @aiPurpose Bound best-effort diagnostics independently of business budgets. @aiUsage Fixed transport policy, never a deadline extension or user tuning setting. */
export const FILE_PROGRESS_LIMITS = Object.freeze({coreBytes: 3072, messageBytes: 4096, windowMs: 1000, perWindow: 4, perRequest: 512});
/** @aiPurpose Bounds native IPC and waits for this host. @aiUsage These deployment limits do not shorten saved quotes or bodies. */
export const FILE_LIMITS = Object.freeze({ messageBytes: 8 * 1024 * 1024, requestMs: 10_000, scanMs: 120_000, closeMs: 10_000 });
/** @aiPurpose Checks the finite envelope and rejects oversized/unserializable messages. @aiUsage Child/provider result validation remains with the public domain owner. */
export function checkMessage(value: unknown): asserts value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Buffer.byteLength(JSON.stringify(value), 'utf8') > FILE_LIMITS.messageBytes) throw new Error('Current-file IPC message is invalid or exceeds 8 MiB.');
}
