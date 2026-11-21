/** @aiPurpose Compose directory-native Feedback into the existing API listener without historical Project storage. */
import type {LocalInspectionBinding} from '../inspection/server/index.js';
import type {FileFeedbackInput} from '@dancingai/feedback/node';
import type {ApiHost, HostAsset, HostBinding, HostInspection} from '../host.js';
import type {LocalFeedbackDocument, LocalFeedbackLocation} from './contract.js';
/** @aiPurpose Share native routes and a read-only same-file locator with explicitly composed hosts. @aiUsage locateCurrent accepts only host-owned original workspace facts, checks configured caller/root/scan access and never grants a binding. */
export type LocalFeedbackHostBinding = HostBinding & {
  allowsOrigin(origin: string): boolean;
  /** Host-only context resource port from the original configured root and serialized write lane. */
  contextResources(input: {rootDirectory: string; directory: string}): Promise<import('@dancingai/inspection-contracts/context').ContextResources>;
  locateCurrent(input: {origin: string; workspace: string; address: string}): Promise<LocalFeedbackLocation | undefined>;
};
/** @aiPurpose Supply the host's root and finite caller policy. @aiUsage The server never accepts these filesystem/configuration values from HTTP callers; explicit workspace prevents ancestor discovery. */
export type LocalFeedbackRootOptions = {
  directory: string;
  label?: string;
  pageOrigins?: readonly string[];
  writable?: boolean;
  allowExtensions?: boolean;
  feedback?: Pick<FileFeedbackInput, 'configFile' | 'scan' | 'query'>;
  /** Rechecked before every page operation/effect; return false on navigation, disconnection or grant withdrawal. */
  admitDocument?: (input: {origin: string; document: LocalFeedbackDocument; directory: string}) => boolean | Promise<boolean>;
  /** Optional independent current root token; re-admission changes it. New binds capture a fresh token. */
  admit?: () => string | undefined;
};
/** @aiPurpose Configure one local listener and its owned root bindings. @aiUsage Inspection is optional and keeps its own runtime isolation; no Feedback Project initialization is performed. */
export type LocalFeedbackApplicationOptions = {
  roots: readonly LocalFeedbackRootOptions[];
  feedbackService?: import('../feedback-service/node.js').FeedbackServiceHostBinding;
  context?: import('../context/node.js').LocalContextOptions;
  contextBinding?: import('../context/node.js').ContextHostBinding;
  /** Same-origin retained Inspection reads; no extension access is implied. */
  pageReview?: (scope: {instanceId: string; origin(): string}) => HostBinding | Promise<HostBinding>;
  /** Original-source read-only extension adapter; independent from directory grants. */
  browserRecovery?: (scope: {instanceId: string; origin(): string}) => HostBinding | Promise<HostBinding>;
  /** Existing current-file access migration, borrowing only the admitted same-file locator. */
  currentFeedback?: (scope: {instanceId: string; origin(): string; directoryFeedback: LocalFeedbackHostBinding}) => HostBinding | Promise<HostBinding>;
  extensionOrigins?: readonly string[];
  inspection?: LocalInspectionBinding | HostInspection;
  runtimeOrigins?: readonly string[];
  pageClientOrigins?: readonly string[];
  port?: number;
  assets?: ReadonlyMap<string, HostAsset>;
  closeTimeoutMs?: number;
  maxConcurrent?: number;
};
/** @aiPurpose Open explicit local roots and compose their finite API. @aiUsage start() opens the one loopback listener; close()/whenClosed() drain admitted work before releasing providers. */
export {createLocalFeedbackApplication} from './application.js';
/** @aiPurpose Read the original static assets for this directory host's assets option. @aiUsage Select an already prepared directory; reading starts no listener or domain provider. */
export {readWorkbenchAssets} from '../assets.js';
/** @aiPurpose Compose the same directory HTTP routes into an explicitly owned listener. @aiUsage Supply the listener origin and generation; fence allowsOrigin, call stopAdmission/whenDrained/dispose in order, and do not start a second host for these roots. */
export {createLocalFeedbackBinding} from './binding.js';
/** @aiPurpose Share the existing route and lifetime contract with finite host compositions. @aiUsage The owning listener drains admitted requests before binding disposal. */
export type {HostBinding} from '../host.js';
/** @aiPurpose Expose the owned host lifecycle type to Node consumers. @aiUsage A closed host is terminal; reconnect obtains new root and binding handles. */
export type {ApiHost};
