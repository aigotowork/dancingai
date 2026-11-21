/** @aiPurpose Borrow current Feedback signatures over an immutable native directory session. */
import type {Feedback} from '@dancingai/feedback/node';
import type {BrowserHostOptions} from '../shared-contracts.js';

/** @aiPurpose Bind the original physical root, independently of historical Projects. @aiUsage Only deployment may choose this existing directory; compare all fields on acquisition. */
export type NativeFileTarget = {readonly workspaceRoot: string};
/** @aiPurpose Present an explicitly configured current root. @aiUsage A profile label never replaces target identity. */
export type NativeFileProfile = {readonly id: string; readonly label: string; readonly target: NativeFileTarget};
/** @aiPurpose Reuse domain operations without a copied DTO model. @aiUsage Browser passes workspace-relative addresses; Node owns paths and lifetime. */
export type NativeFileMethods = Pick<Feedback,
  'createAnnotation' | 'createReply' | 'listDirectory' | 'materials' | 'importResource' | 'describeResource' |
  'readResource' | 'resources' | 'attachResource' | 'detachResource'> & {
  read: Feedback['records']['read'];
  responses: Feedback['service']['queries']['responses'];
};
/** @aiPurpose Keep a lost transport result distinct from domain errors. @aiUsage Unknown never permits replay; retain this original session, request and target for explicit readback. */
export type NativeFileAttempt = {profileId: string; target: NativeFileTarget; sessionId: string; requestId: number; method: string};
/** @aiPurpose Report transport admission and unknown effects independently of the enclosed domain result. @aiUsage An ok wrapper is only successful delivery; inspect the original domain result too. */
export type NativeFileResult<T> = {ok: true; value: T} | {ok: false; error: {message: string; effect: 'none' | 'unknown'; attempt?: NativeFileAttempt}};
/** @aiPurpose Own one finite session with explicit close and no reconnect. @aiUsage Observe invalidated and await close; readback after loss requires fresh explicit acquisition of the same target. */
export type NativeFileSession = {
  readonly target: NativeFileTarget; readonly profileId: string; readonly invalidated: AbortSignal;
  call<M extends keyof NativeFileMethods>(method: M, ...args: Parameters<NativeFileMethods[M]>): Promise<NativeFileResult<Awaited<ReturnType<NativeFileMethods[M]>>>>;
  close(): Promise<NativeFileResult<void>>;
};
/** @aiPurpose Discover and acquire only deployment roots. @aiUsage Trusted extension callers own user selection and UI lifetime. */
export type NativeFileHost = {
  listProfiles(): Promise<NativeFileResult<ReadonlyArray<NativeFileProfile>>>;
  acquire(profile: NativeFileProfile): Promise<NativeFileResult<NativeFileSession>>;
};
/** @aiPurpose Share the existing native deployment budgets. @aiUsage No HTTP fallback or automatic reconnection is performed. */
export type NativeFileHostOptions = BrowserHostOptions;
