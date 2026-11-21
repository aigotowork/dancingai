/** @aiPurpose Define the host-bound page task, scratch draft and guarded observation contracts. */
import type {ReferenceImage, ReferenceImageDraft, GetIssueReferenceImageResult} from "@dancingai/inspection-contracts/protocol";
import type {
  ComponentSummary,
  GetReviewIssueCapturePlanResult,
  IssueRecord,
  IssueSeverity,
  ReviewContextProjection,
  ReviewSelectionEventPayload,
  RpcContractMethod,
  RpcEvent,
  RpcMethodParams,
  SetInteractionControlResult,
} from "@dancingai/inspection-contracts/protocol";

export type PageInspectionPhase =
  | "waiting"
  | "ready"
  | "controlling"
  | "controlled-elsewhere"
  | "submitted"
  | "unavailable"
  | "disposed";

export type PageInspectionHostStatus = "waiting" | "ready" | "disposed";

export interface PageInspectionHostSnapshot {
  readonly status: PageInspectionHostStatus;
  readonly sessionEpoch: number;
  readonly sessionId?: string;
}

/** Structural projection of the accepted Client page-host bridge. */
export interface PageInspectionHostBridge {
  getSnapshot(): PageInspectionHostSnapshot;
  subscribe(listener: (snapshot: PageInspectionHostSnapshot) => void): () => void;
  acquireInteractionControl(clientMutationId: string): SetInteractionControlResult | Promise<SetInteractionControlResult>;
  releaseInteractionControl(leaseId: string): SetInteractionControlResult | Promise<SetInteractionControlResult>;
}

export interface PageInspectionNavigationIntent {
  readonly sessionId: string | null;
  readonly componentId?: string | null;
  readonly issueId: string | null;
  readonly view: "component" | "review" | "issue";
}

export type PageInspectionTask =
  | "idle"
  | "inspect-selecting"
  | "inspect-result"
  | "review-selecting"
  | "review-draft"
  | "submitting"
  | "outcome-unknown"
  | "unbound-unknown"
  | "submitted"
  | "submitted-read-error"
  | "command-error";

export interface PageInspectionFrozenInput {
  readonly sessionId: string;
  readonly targetLabel: string | null;
  readonly annotation: string;
  readonly severity: IssueSeverity;
  readonly includeScreenshot: boolean;
  readonly referenceImages?: readonly ReferenceImage[];
}

export type PageInspectionReadState =
  | { readonly status: "idle" }
  | { readonly status: "loading" }
  | { readonly status: "checked"; readonly count: number; readonly truncated: boolean }
  | { readonly status: "ready"; readonly context: ReviewContextProjection }
  | { readonly status: "error"; readonly message: string };

export type PageInspectionControlState =
  | "none"
  | "acquiring"
  | "owned"
  | "controlled-elsewhere"
  | "lost";

export type PageInspectionSelectionMode = "inspect" | "review";

/**
 * @aiPurpose Restore author scratch fields without restoring historical target authority.
 * @aiUsage Supply session-local values to restoreDraft; frozen or saved submissions remain unchanged.
 */
export interface PageInspectionDraft {
  readonly annotation: string;
  readonly severity: IssueSeverity;
  readonly includeScreenshot: boolean;
}

export interface PageInspectionSnapshot {
  readonly phase: PageInspectionPhase;
  readonly sessionLabel: string | null;
  readonly targetLabel: string | null;
  readonly annotation: string;
  readonly severity: IssueSeverity;
  readonly canSubmit: boolean;
  readonly busy?: boolean;
  readonly message?: string;
  readonly task: PageInspectionTask;
  readonly control: PageInspectionControlState;
  readonly componentId: string | null;
  readonly issueId: string | null;
  readonly issueOutcome: "created" | "existing" | null;
  readonly retryMode: PageInspectionSelectionMode | null;
  readonly canStartInspect: boolean;
  readonly canStartReview: boolean;
  /** Current host identity may re-run capability preparation without acquiring control. */
  readonly canRetryInspect?: boolean;
  /** Current host identity may re-run capability preparation without acquiring control. */
  readonly canRetryReview?: boolean;
  readonly canDiscard: boolean;
  readonly includeScreenshot?: boolean;
  readonly frozenInput?: PageInspectionFrozenInput | null;
  readonly receipt?: IssueRecord | null;
  readonly readState?: PageInspectionReadState;
  readonly canRead?: boolean;
  readonly selection?: ReviewSelectionEventPayload | null;
  readonly component?: ComponentSummary | null;
  readonly capturePlan?: GetReviewIssueCapturePlanResult | null;
  readonly capturePlanLoading?: boolean;
  readonly capturePlanError?: string | null;
  readonly capabilities?: readonly string[];
}

export interface PageInspectionControllerOptions {
  /** Explicit local development connection; reconnect sockets without replaying commands. */
  readonly reconnectOnDisconnect?: boolean;
  readonly now?: () => number;
  readonly onNavigate?: (intent: PageInspectionNavigationIntent) => void;
}

export interface PageInspectionController {
  readonly ready: Promise<void>;
  getSnapshot(): PageInspectionSnapshot;
  subscribe(listener: () => void): () => void;
  startReview(mode?: "component" | "region" | "component-or-region"): Promise<void>;
  /** Read a current component without interaction control; default starts a Review draft, inspect mode only selects it. */
  selectComponent(componentId: string, mode?: "inspect" | "review"): Promise<void>;
  /** Read the current selection's evidence plan; never collect evidence. */
  refreshCapturePlan(): Promise<void>;
  /** Reprepare the original bridge/connection, preserving scratch fields without mutation replay. */
  reconnect(): Promise<void>;
  restoreDraft(draft: PageInspectionDraft): void;
  /** Stop presenting a pending submission; preserve unknown outcome and ignore its late reply. */
  cancelSubmissionWait(): void;
  /** Start a page-wide draft under the existing exact host session. Anchor is context, not authority. */
  startPageReview(anchor: string): Promise<void>;
  cancelReview(): void;
  updateAnnotation(annotation: string): void;
  setSeverity(severity: IssueSeverity): void;
  setIncludeScreenshot(include: boolean): void;
  setReferenceImages(images: readonly ReferenceImageDraft[]): void;
  /** Explicit editor read only; byte drafts are excluded from presentation snapshots. */
  getReferenceImageDrafts(): readonly ReferenceImageDraft[];
  readReferenceImage(referenceId: string): Promise<GetIssueReferenceImageResult>;
  submitReview(): Promise<void>;
  checkSubmission(): Promise<void>;
  readIssue(): Promise<void>;
  cancelRead(): void;
  openDetails(): void;
  startInspect(): Promise<void>;
  discardTask(): void;
  dispose(): void;
}

/** Required dedicated connection lease. The controller may connect/disconnect it; the host owns endpoint/authentication and terminal transport disposal. */
export interface PageInspectionTransport {
  getConnectionSnapshot(): PageInspectionConnection;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  request<M extends RpcContractMethod>(request: PageInspectionRequest<M>): Promise<unknown>;
  subscribeConnection(listener: (snapshot: PageInspectionConnection) => void): () => void;
  subscribeEvents(listener: (event: RpcEvent) => void): () => void;
}
export interface PageInspectionConnection {
  readonly status: "disconnected" | "connecting" | "connected";
  readonly failure: { readonly message: string } | null;
}
/** Raw RPC results must be validated by the feature against the selected request/scope. */
export interface PageInspectionRequest<M extends RpcContractMethod = RpcContractMethod> {
  readonly method: M;
  readonly params?: RpcMethodParams<NoInfer<M>>;
  readonly sessionId?: string;
}
