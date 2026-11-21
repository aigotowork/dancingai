import type {ContextCapture, ContextRetainResult} from '../context-composer/contracts.js';
import type {ContextJson} from '@dancingai/inspection-contracts/context';
export type FeedbackOwner = {ownerId: string; host: 'page' | 'extension'};
export type FeedbackSessionScope = {documentGeneration: string; namespace: string};
export type FeedbackSessionRequest = {requestId: string; operation: 'show'} | {requestId: string; operation: 'add-local'; capture: ContextCapture} | {requestId: string; operation: 'add-retained'; capture: ContextCapture; retention: Extract<ContextRetainResult, {state: 'saved'}>} | {requestId: string; operation: 'notes'; method: string; input: ContextJson};
export type FeedbackSessionReply = {requestId: string; state: 'accepted'; ownerId: string; value?: ContextJson} | {requestId: string; state: 'rejected' | 'unknown'; message: string};
export interface FeedbackSessionHandler {
  /** Optional original-owner contract endpoint; older owners explicitly refuse it. */
  callNotes?(method: string, input: ContextJson): Promise<ContextJson | undefined>;
  show(): Promise<boolean>;
  addLocalCapture(capture: ContextCapture): Promise<boolean>;
  addRetainedCapture(capture: ContextCapture, retention: Extract<ContextRetainResult, {state: 'saved'}>): Promise<boolean>;
}
export interface FeedbackSessionPort {
  currentOwner(): Promise<FeedbackOwner | null>;
  request(input: FeedbackSessionRequest): Promise<FeedbackSessionReply>;
  outcome(requestId: string): Promise<FeedbackSessionReply>;
  /** Release a known result payload; its ID remains a tombstone until session disposal. */
  acknowledge(requestId: string): Promise<boolean>;
}
export interface FeedbackSessionClient extends FeedbackSessionPort {dispose(): void}
export interface FeedbackSessionCoordinator {
  readonly scope: FeedbackSessionScope;
  connect(owner: FeedbackOwner, handler: FeedbackSessionHandler): FeedbackSessionClient;
  /** Explicit terminal owner retirement. Pending/unknown refuses; successful release revokes its old client, retaining the ledger. */
  release(ownerId: string): boolean;
  dispose(): void;
}
export interface FeedbackSessionBridgeOptions {window: Window; namespace: string}
export interface FeedbackSessionBridgeLease {
  readonly scope: FeedbackSessionScope;
  /** MAIN host's explicit retirement of its owner. Never replaces an owner with pending/unknown work or clears the Document ledger. */
  releaseOwner(ownerId: string): boolean;
  /** Release this installation lease only. Does not retire the owner or destroy the Document ledger. */
  dispose(): void;
}
export interface FeedbackSessionBridgeConnectionOptions extends FeedbackSessionBridgeOptions {owner: FeedbackOwner; handler: FeedbackSessionHandler}
export const FEEDBACK_SESSION_PROTOCOL = 'harness:feedback-session/1';
export const FEEDBACK_SESSION_WAIT_MS = 5000;
export const FEEDBACK_SESSION_RESULTS = 128;
export const FEEDBACK_SESSION_INFLIGHT = 8;
/** Bounded lifetime ID ledger; when full start no more operations, never forget a delivered ID. */
export const FEEDBACK_SESSION_IDS = 4096;
export type FeedbackSessionCall = {operation: 'current-owner'} | {operation: 'request'; input: FeedbackSessionRequest} | {operation: 'outcome' | 'acknowledge'; requestId: string};
export type FeedbackSessionWire =
  | {protocol: typeof FEEDBACK_SESSION_PROTOCOL; type: 'connect'; namespace: string; connectionId: string; owner: FeedbackOwner}
  | {protocol: typeof FEEDBACK_SESSION_PROTOCOL; type: 'connected'; connectionId: string; scope: FeedbackSessionScope}
  | {protocol: typeof FEEDBACK_SESSION_PROTOCOL; type: 'call'; scope: FeedbackSessionScope; callId: string; call: FeedbackSessionCall}
  | {protocol: typeof FEEDBACK_SESSION_PROTOCOL; type: 'reply'; scope: FeedbackSessionScope; callId: string; value: FeedbackOwner | FeedbackSessionReply | boolean | null}
  | {protocol: typeof FEEDBACK_SESSION_PROTOCOL; type: 'invoke'; scope: FeedbackSessionScope; callId: string; input: FeedbackSessionRequest}
  | {protocol: typeof FEEDBACK_SESSION_PROTOCOL; type: 'result'; scope: FeedbackSessionScope; callId: string; accepted?: boolean; value?: ContextJson; error?: string}
  | {protocol: typeof FEEDBACK_SESSION_PROTOCOL; type: 'disconnect'; scope: FeedbackSessionScope};
