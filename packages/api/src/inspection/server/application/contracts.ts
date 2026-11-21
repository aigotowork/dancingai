import type {
  GetIssueTraceResult,
  IssueRecord,
  SaasBinding,
  SaasProfile,
  TimelineEvent,
} from "@dancingai/inspection-contracts/protocol";
import type {
  ActivityRecord,
  CredentialPreset,
  CredentialRecord,
  ProjectPermission,
  ProjectRecord,
  ReviewSessionRecord,
  RuntimeBindingRecord,
} from "../domain/service-model.js";
import type { ServiceClock, ServiceCrypto } from "../infrastructure/service-crypto.js";
import type { ServerRepositories } from "../storage/repository-ports.js";
import type {
  AssetService,
  EventDeliveryService,
  OperationsOptions,
} from "./operations-contracts.js";
import type { ReviewRetentionService } from "./retention-contracts.js";

/** Opaque in-process context. Only the issuing foundation can validate its provenance. */
export interface ServiceContext {
  readonly principalId: string;
  readonly projectId?: string;
  readonly requestId: string;
}
export interface ServiceRequestOptions {
  requestId?: string;
  signal?: AbortSignal;
}
export interface MutationCommand {
  mutationId: string;
}
export interface HistoryPageOptions {
  limit?: number;
  cursor?: string;
}
export interface HistoryPage<T> {
  records: T[];
  nextCursor?: string;
  truncated: boolean;
  snapshotAt: number;
  limit: number;
  cursor?: string;
}
export type CredentialView = Omit<CredentialRecord, "digest">;
export type IssuedCredential = { credential: CredentialView } & (
  | { status: "issued"; token: string }
  | { status: "replayed" }
);
export interface CreateProjectInput extends MutationCommand {
  name: string;
  allowedOrigins: string[];
}
/** Operator-only full-list replacement using the existing project revision and mutation journal. */
export interface SetProjectOriginsInput extends MutationCommand {
  expectedRevision: number;
  allowedOrigins: string[];
}
export interface CreateCredentialInput {
  label?: string;
  preset?: CredentialPreset;
  nativeClient?: boolean;
  issuanceId: string;
  principalId: string;
  permissions?: ProjectPermission[];
  expiresAt?: number;
}
export interface CreateReviewInput extends MutationCommand {
  label: string;
  expiresAt?: number;
}
export interface ReviewTransitionInput extends MutationCommand {
  reviewSessionId: string;
  expectedRevision: number;
}
export interface RuntimeBindingInput {
  reviewSessionId?: string;
  runtimeSessionId?: string;
}
export interface TicketInput {
  profile?: SaasProfile;
  targetSessionId?: string;
  role: "runtime" | "client";
  origin: string | null;
  reviewSessionId?: string;
}
export interface TicketResult {
  binding: SaasBinding;
  issuedAt: number;
  ticket: string;
  projectId: string;
  role: "runtime" | "client";
  reviewSessionId?: string;
  expiresAt: number;
}
export interface RedeemedTicket {
  binding: SaasBinding;
  authenticatedAt: number;
  expiresAt: number;
  context: ServiceContext;
  role: "runtime" | "client";
  reviewSessionId?: string;
}
export interface IssueBundle {
  annotation?: import("../storage/annotation.js").RetainedAnnotation;
  /** Original bytes required for complete preview validation. Authenticated durable bytes use AssetService separately. */
  screenshots?: readonly Extract<import("@dancingai/inspection-contracts/protocol").GetIssueScreenshotResult, {status: "found"}>[];
  issue: IssueRecord;
  events: TimelineEvent[];
}
export interface IssueLocator {
  reviewSessionId: string;
  runtimeSessionId: string;
  issueId: string;
}
export interface FoundationOptions {
  operations?: OperationsOptions;
  repositories: ServerRepositories;
  operatorSecret: string;
  crypto?: ServiceCrypto;
  clock?: ServiceClock;
  instanceId?: string;
}
export interface AuthorityInvalidation {
  projectId: string;
  credentialId?: string;
  reviewSessionId?: string;
}
export interface ServerServiceFoundation {
  retention: ReviewRetentionService;
  assets: AssetService;
  deliveries: EventDeliveryService;
  subscribeInvalidation(listener: (change: AuthorityInvalidation) => void): () => void;
  live: LiveService;
  open(): Promise<void>;
  dispose(): Promise<void>;
  authenticateOperator(secret: string, options?: ServiceRequestOptions): ServiceContext;
  authenticate(token: string, options?: ServiceRequestOptions): Promise<ServiceContext>;
  forProject(operator: ServiceContext, projectId: string): Promise<ServiceContext>;
  projects: {
    create(operator: ServiceContext, input: CreateProjectInput): Promise<ProjectRecord>;
    get(context: ServiceContext): Promise<ProjectRecord>;
    setStatus(
      operator: ServiceContext,
      projectId: string,
      input: MutationCommand & { expectedRevision: number; status: "active" | "disabled" },
    ): Promise<ProjectRecord>;
    /** Retains project/data/credential identity; exact retries return the original ProjectRecord. Live project sockets must reacquire authority. */
    setOrigins(
      operator: ServiceContext,
      projectId: string,
      input: SetProjectOriginsInput,
    ): Promise<ProjectRecord>;
  };
  auth: {
    check(
      context: ServiceContext,
      permission?: ProjectPermission,
      runtimeSessionId?: string,
    ): Promise<void>;
    matches(context: ServiceContext, change: AuthorityInvalidation): boolean;
    lookupCredentialIssuance(context: ServiceContext, issuanceId: string): Promise<CredentialView>;
    getCredential(context: ServiceContext, credentialId: string): Promise<CredentialView>;
    listCredentials(context: ServiceContext): Promise<CredentialView[]>;
    createCredential(
      context: ServiceContext,
      input: CreateCredentialInput,
    ): Promise<IssuedCredential>;
    rotateCredential(
      context: ServiceContext,
      credentialId: string,
      expectedRevision: number,
      issuanceId: string,
    ): Promise<IssuedCredential>;
    revokeCredential(
      context: ServiceContext,
      credentialId: string,
      expectedRevision: number,
      mutationId?: string,
    ): Promise<CredentialView>;
    /** Requires direct project bearer authentication; redeemed tickets cannot issue or renew tickets. */
    issueTicket(context: ServiceContext, input: TicketInput): Promise<TicketResult>;
    redeemTicket(
      ticket: string,
      role: "runtime" | "client",
      origin: string | null,
      options?: { profile?: SaasProfile; connectionLifetimeMs?: number; signal?: AbortSignal; projectId?: string },
    ): Promise<RedeemedTicket>;
  };
  reviews: {
    create(context: ServiceContext, input: CreateReviewInput): Promise<ReviewSessionRecord>;
    get(context: ServiceContext, id: string): Promise<ReviewSessionRecord>;
    list(
      context: ServiceContext,
      options?: HistoryPageOptions,
    ): Promise<HistoryPage<ReviewSessionRecord>>;
    complete(context: ServiceContext, input: ReviewTransitionInput): Promise<ReviewSessionRecord>;
    bindRuntime(context: ServiceContext, input: RuntimeBindingInput): Promise<RuntimeBindingRecord>;
    expireDue(context: ServiceContext): Promise<number>;
  };
  issues: {
    retain(
      context: ServiceContext,
      locator: Pick<IssueLocator, "reviewSessionId" | "runtimeSessionId">,
      bundle: IssueBundle,
      mutationId: string,
    ): Promise<IssueRecord>;
    listHistory(
      context: ServiceContext,
      reviewSessionId: string,
      options?: HistoryPageOptions,
    ): Promise<HistoryPage<IssueRecord>>;
    traceHistory(
      context: ServiceContext,
      locator: IssueLocator & { limit?: number },
    ): Promise<GetIssueTraceResult>;
    recentHistory(
      context: ServiceContext,
      reviewSessionId: string,
      options?: HistoryPageOptions,
    ): Promise<HistoryPage<TimelineEvent>>;
  };
  activity(
    context: ServiceContext,
    options?: HistoryPageOptions,
  ): Promise<HistoryPage<ActivityRecord>>;
  importLegacyFile(
    operator: ServiceContext,
    file: string,
    projects: readonly { projectId: string; name: string; allowedOrigins: string[] }[],
  ): Promise<{ digest: string; projects: number; issues: number; existing: boolean }>;
}

/** Authenticated live evidence operations; original scope comes from a persisted runtime binding. */
export interface LiveService {
  readAnnotation(context: ServiceContext, runtimeSessionId: string, issueId: string): Promise<import('../storage/annotation.js').RetainedAnnotation | undefined>;
  handleAnnotation(context: ServiceContext, runtimeSessionId: string, issueId: string, input: import('@dancingai/inspection-contracts/values').InspectionHandlingRequest): Promise<import('@dancingai/inspection-contracts/values').InspectionHandlingResult<import('../storage/annotation.js').RetainedInspectionContext>>;
  replyAnnotation(context: ServiceContext, runtimeSessionId: string, issueId: string, input: import('@dancingai/inspection-contracts/values').InspectionReplyRequest): Promise<import('@dancingai/inspection-contracts/values').InspectionReplyResult<import('../storage/annotation.js').RetainedInspectionContext>>;
  create(
    context: ServiceContext,
    runtimeSessionId: string,
    bundle: IssueBundle,
  ): Promise<import("@dancingai/inspection-contracts/protocol").CreateReviewIssueResult>;
  list(
    context: ServiceContext,
    runtimeSessionId: string,
    params: import("@dancingai/inspection-contracts/protocol").GetIssuesParams,
  ): Promise<import("@dancingai/inspection-contracts/protocol").GetIssuesResult>;
  trace(
    context: ServiceContext,
    runtimeSessionId: string,
    params: import("@dancingai/inspection-contracts/protocol").GetIssueTraceParams,
  ): Promise<GetIssueTraceResult>;
  resolve(
    context: ServiceContext,
    runtimeSessionId: string,
    params: import("@dancingai/inspection-contracts/protocol").ResolveIssueParams,
  ): Promise<import("@dancingai/inspection-contracts/protocol").ResolveIssueResult>;
  recent(
    context: ServiceContext,
    runtimeSessionId: string,
    params: import("@dancingai/inspection-contracts/protocol").GetRecentTimelineParams,
  ): Promise<import("@dancingai/inspection-contracts/protocol").GetRecentTimelineResult>;
}
