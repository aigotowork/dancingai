import type {AuthenticatedInspectionOptions, ServerServiceFoundation} from '../inspection/server/index.js';
import type {FeedbackBytesStore} from '@dancingai/feedback/model';
import type {FeedbackProject} from './contract.js';
import type {HostedApiLogger} from './logging/logger.js';
export type {HostedApiLogger, HostedApiLogEvent} from './logging/logger.js';
export interface HostedApiOptions {
  /** Defaults to JSON stdout/stderr. Sink failures never alter host behavior. */
  logger?: HostedApiLogger;
  /** Same immutable Workbench build for development HTTP and production HTTPS; no source or data root. */
  workbench?: {directory: string};
  inspection: AuthenticatedInspectionOptions;
  projects: FeedbackProject[];
  /** Explicit byte owner for each physical project scope. Omit to retain SQLite storage. */
  feedbackBytes?: (storageId: string) => FeedbackBytesStore;
  /** One explicit Feedback/Context space borrows this already-open project's SQLite owner. */
  portable?: {
    server: {id: string; name: string};
    projectId: string;
    space: {id: string; name: string; directory: string; contextDirectory?: string; existingRecords?: {access: 'read-write'}};
    /** Exact HTTP(S) page or chrome-extension Origins; also provision them on the native project. */
    allowedOrigins: readonly string[];
    /** HTTP Feedback/Context only. Omission retains native project credentials on every route. */
    access?: {mode: 'public'; actor: {id: string; displayName?: string}} |
      {mode: 'token'; actor: {id: string; displayName?: string}; token: string};
    sourceBuilds?: {directory: string; publishToken: string};
  };
  /** Exact public origin. Production requires HTTPS; private HTTP additionally requires explicit developmentLan. Omit only on loopback. */
  publicOrigin?: string;
  /** Explicit single public project, private-network development with direct Runtime/Client sessions; no authentication handshake. Never enabled by default. */
  developmentLan?: boolean;
  /** Root by default for existing central configurations; custom mounts preserve complete external URLs. */
  basePath?: string;
  host?: string;
  port?: number;
}
export interface HostedApi {
  readonly url: string;
  readonly endpoint: string;
  readonly service: ServerServiceFoundation;
  close(): Promise<void>;
}
/** Acquires one binding, each Feedback owner, and one listener; rolls back on startup failure. */
export function createHostedApi(options: HostedApiOptions): Promise<HostedApi>;
export function createHostedApi(options: Omit<HostedApiOptions, 'inspection' | 'projects' | 'portable' | 'developmentLan'> & {
  inspection?: AuthenticatedInspectionOptions;
  managed: {configuration: import('../service/project-configuration.js').ManagedProjectsConfiguration; dataDirectory: string; resolveSecret(reference: string): unknown;
    /** Initialize the durable admin account and import the manifest only on first enablement. */
    adminPassword?: string; projectTokenKey?: string};
}): Promise<Omit<HostedApi, 'service'> & {readonly service: ServerServiceFoundation | undefined}>;
/** Register one independently bootstrapped Native project as admin-owned while the listener is stopped. */
export function registerHostedNativeProject(options: {dataDirectory: string;
  server: import('../service/project-configuration.js').ManagedProjectsConfiguration['server'];
  project: import('../service/project-configuration.js').ManagedProjectsConfiguration['projects'][number] & {inspection: true};
  resolveSecret(reference: string): unknown}): Promise<void>;
/** Inspect a closed, private copy and report only migration identity and policy. */
export function inspectHostedAccountMigration(options: {dataDirectory: string; configuration: unknown;
  resolveSecret(reference: string): unknown; adminPassword?: string}): Promise<import('../service/fetch.js').AccountMigrationReport>;
