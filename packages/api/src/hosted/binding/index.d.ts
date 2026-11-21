/** @aiPurpose Own one listener-free service composition and its explicitly owned resources. */
import type {IncomingMessage, ServerResponse} from 'node:http';
import type {Duplex} from 'node:stream';
import type {Feedback, FeedbackInput} from '@dancingai/feedback/node';
import type {AuthenticatedInspectionBinding, AuthenticatedInspectionOptions, LocalInspectionOptions} from '../../inspection/server/index.js';
import type {ServiceDescriptor, WorkbenchBootstrap, FeedbackObservationGrant} from '../../service/index.js';
import type {FeedbackLocalInspectionDiscovery} from '../../feedback-service/contract.js';
import type {SourceFilesConfiguration} from '../../local-source/node.js';
import type {SourceBuildConfiguration} from '../../feedback-service/source-builds.js';

export type ServiceGrant = {read: boolean; create: boolean; reply: boolean; setStatus: boolean; observeCurrent?: boolean;
  /** Must cover the actual owner's complete population and all observation evidence; omission refuses observation. */
  observation?: FeedbackObservationGrant};
export type ServicePrincipal = {id: string; displayName?: string; projectRole?: 'submit' | 'manage'};
export type ServiceAccessAdapter = {
  mode: 'session' | 'token' | 'public' | 'native';
  authenticate(request: IncomingMessage): Promise<ServicePrincipal | undefined>;
  /** Recalled at actual read/write boundaries. Undefined refuses this space. */
  authorize(request: IncomingMessage, principal: ServicePrincipal, spaceId: string): Promise<ServiceGrant | undefined>;
};
export type ServiceSpace = {id: string; name: string; directory: string; contextDirectory?: string; existingRecords?: {access: 'read-write'}};
export type ServiceFeedback = ({kind: 'owned'; input: FeedbackInput; bytes?: import('@dancingai/feedback/model').FeedbackBytesStore} | {kind: 'borrowed'; owner: Feedback}) & {space: ServiceSpace};
export type ServiceWorkbench = false | {kind: 'bundled'} | {kind: 'directory'; directory: string} | {kind: 'assets'; assets: ReadonlyMap<string, {contentType: string; body: Uint8Array}>};
export type ServiceInspection = {kind: 'local'; projectId: string; options?: Omit<LocalInspectionOptions, 'basePath' | 'projectId'>;
  /** Permit only user-selected already-read values in the configured Feedback space. The actor still needs create. */
  feedbackExport?: Pick<NonNullable<FeedbackLocalInspectionDiscovery['feedbackExport']>, 'fields'>} | ({kind: 'owned'; options: AuthenticatedInspectionOptions} | {kind: 'borrowed'; binding: AuthenticatedInspectionBinding}) & {projectId: string; connectionMode?: 'local'};
export type InspectionServiceOptions = {
  mount: {publicOrigin: string; basePath?: string};
  server: {id: string; name: string}; feedback: ServiceFeedback; access: ServiceAccessAdapter;
  projectId?: string;
  managed?: boolean;
  logger?: import('../logging/logger.js').HostedApiLogger;
  allowedOrigins?: readonly string[];
  /** Cross-origin cookies are opt-in; same-origin session always uses the host's original policy. */
  allowCredentials?: boolean;
  workbench?: ServiceWorkbench; inspection?: ServiceInspection;
  sourceFiles?: {instanceId: string; sources: readonly SourceFilesConfiguration[]};
  /** Private, project-scoped CI publication for this exact Feedback space. */
  sourceBuilds?: SourceBuildConfiguration;
  maxPendingRequests?: number;
};
export interface InspectionServiceBinding {
  readonly endpoint: string; readonly layout: import('../../service/index.js').ServiceLayout; readonly descriptor: ServiceDescriptor; readonly bootstrap: WorkbenchBootstrap;
  readonly httpRoutes: readonly {path: string; match: 'exact' | 'prefix'}[]; readonly websocketPaths: readonly string[];
  /** Full external req.url. False leaves request/body/response untouched. No listener is acquired. */
  handleRequest(request: IncomingMessage, response: ServerResponse): Promise<boolean>;
  /** Unknown upgrades are untouched; only configured native paths can be claimed. */
  handleUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer): boolean;
  close(): Promise<void>;
}
/** Ready on successful resolution; failure releases acquired owned resources. Closed is terminal. */
export function createInspectionServiceBinding(options: InspectionServiceOptions): Promise<InspectionServiceBinding>;
export {createServiceLocator, serviceMetadata} from '../../service/index.js';

/** Dedicated public local service; mounts HTTP, Context, Runtime and bundled UI without acquiring a listener. */
export interface DancingAIOptions {
  publicOrigin: string;
  basePath?: string;
  dataDirectory?: string;
  projectId?: string;
  name?: string;
  allowedOrigins?: readonly string[];
  sourceDirectory?: string;
  sourceBuildToken?: string;
}
export function createDancingAI(options: DancingAIOptions): Promise<InspectionServiceBinding>;
