import type { ReferenceImage, ReferenceImageDraft } from "@dancingai/inspection-contracts/values";
import type {
  ComponentIndexRecord,
  ComponentStateSnapshot,
  IssueType as SharedIssueType,
  SourceLocation,
  ScreenshotSampling,
  TimelineRecord,
} from "@dancingai/inspection-contracts/values";
import type { OperationTerminalTrace } from "../operation/operation-contracts.js";
import type { ComponentVisualContextValue } from "../visual/component-visual-value.js";
import type {
  IssuePromotionCapture,
  RetainedSourceOptions,
} from "./retained-source/retained-source-contracts.js";

export type IssueType = SharedIssueType;
export type IssueSeverity = "bug" | "suggestion" | "question";
export type IssueResolutionStatus = "open" | "resolved";
export type EvidenceStatus = "captured" | "unavailable" | "error" | "not-requested";

export interface IssueViewport {
  readonly width: number;
  readonly height: number;
  readonly deviceScaleFactor?: number;
}

export type IssueTarget =
  | { readonly type: "page"; readonly anchor: string }
  | { readonly type: "component"; readonly componentId: string }
  | { readonly type: "region"; readonly rect: IssueRect };

export interface IssueRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface IssueAnnotation {
  readonly content: string;
  readonly severity: IssueSeverity;
  readonly author?: string;
}

export interface IssueEvidenceRequest {
  readonly state?: boolean;
  readonly visual?: boolean;
  readonly operations?: boolean;
  readonly timeline?: boolean;
  readonly browser?: boolean;
  readonly timelineSince?: number;
  readonly timelineUntil?: number;
  readonly timelineLimit?: number;
}

export interface IssueScreenshotReference {
  readonly role?: import("@dancingai/inspection-contracts/values").ScreenshotRole;
  readonly sourceComponentId?: string;
  /** Actual component sampling geometry; absent on historical or non-component images. */
  readonly sampling?: ScreenshotSampling;
  readonly id: string;
  readonly kind: "screenshot";
  readonly mimeType: "image/png" | "image/webp";
  readonly width: number;
  readonly height: number;
  readonly capturedAt: number;
}

export interface IssueScreenshotArtifact extends IssueScreenshotReference {
  readonly base64: string;
}

export interface IssueScreenshotCaptureRequest {
  readonly projectId: string;
  readonly sessionId: string;
  readonly componentId?: string;
  readonly target?: IssueTarget;
  readonly viewport?: IssueViewport;
  readonly captureStartedAt: number;
  readonly deadlineAt: number;
  readonly signal: AbortSignal;
}

export type IssueScreenshotCaptureOutcome =
  | { readonly status: "captured"; readonly artifact: IssueScreenshotArtifactDraft }
  | { readonly status: "unavailable"; readonly code: string }
  | { readonly status: "error"; readonly code: string; readonly message: string };

export interface IssueScreenshotArtifactDraft {
  /** Actual component sampling geometry; absent on historical or non-component images. */
  readonly sampling?: ScreenshotSampling;
  readonly mimeType: "image/png" | "image/webp";
  readonly width: number;
  readonly height: number;
  readonly base64: string;
}

export interface IssueScreenshotCapturePort {
  capture(request: IssueScreenshotCaptureRequest): Promise<IssueScreenshotCaptureOutcome>;
}

export interface IssueScreenshotGetRequest {
  readonly issueId: string;
  readonly referenceId: string;
}

export type IssueScreenshotGetResult =
  | { readonly status: "found"; readonly artifact: IssueScreenshotArtifact }
  | { readonly status: "not-found"; readonly issueId: string; readonly referenceId: string }
  | {
      readonly status: "unavailable";
      readonly issueId: string;
      readonly referenceId: string;
      readonly reason: "session-unavailable";
    }
  | { readonly status: "disposed"; readonly issueId: string; readonly referenceId: string };

export interface IssueCreateRequest {
  readonly previewId?: string;
  readonly selectionId?: string;
  readonly selectedAt?: number;
  readonly referenceImages?: readonly ReferenceImageDraft[];
  readonly clientMutationId: string;
  readonly sessionId?: string;
  readonly projectId?: string;
  readonly route?: string;
  readonly url?: string;
  readonly viewport?: IssueViewport;
  readonly type?: IssueType;
  readonly componentId?: string;
  readonly target?: IssueTarget;
  readonly annotation?: IssueAnnotation;
  readonly evidence?: IssueEvidenceRequest;
  /** Explicit opt-in. Screenshot capture is never inferred from visual evidence. */
  readonly includeScreenshot?: boolean;
}

/** Environment facts sampled only for a new mutation, never for an original replay.
 * Explicit request route/url take precedence. The guard is held only while collecting. */
export interface IssueScopeCapture {
  readonly route?: string;
  readonly url?: string;
  isCurrent(): boolean;
}

export type IssueScopeSource = () => IssueScopeCapture;

export type EvidenceCapture<T> =
  | {
      readonly status: "captured";
      readonly value: T;
      readonly capturedAt: number;
      readonly truncated?: boolean;
      readonly partial?: boolean;
      readonly limitations?: readonly string[];
      readonly snapshotId?: string;
    }
  | { readonly status: "unavailable"; readonly reason: string }
  | { readonly status: "error"; readonly code?: string; readonly message: string }
  | { readonly status: "not-requested" };

export type IssueComponentCapture =
  | { readonly status: "captured"; readonly component: ComponentIndexRecord }
  | { readonly status: "unavailable"; readonly componentId: string; readonly reason: string }
  | { readonly status: "not-requested" };

export interface IssueEvidence {
  readonly component: IssueComponentCapture;
  readonly state: EvidenceCapture<ComponentStateSnapshot>;
  readonly visual: EvidenceCapture<ComponentVisualContextValue>;
  readonly operations: EvidenceCapture<readonly OperationTerminalTrace[]>;
  readonly timeline: EvidenceCapture<readonly TimelineRecord[]>;
  readonly browser: EvidenceCapture<readonly TimelineRecord[]>;
  readonly screenshot: EvidenceCapture<readonly IssueScreenshotReference[]>;
}

export interface IssueResolution {
  readonly status: IssueResolutionStatus;
  readonly resolvedAt?: number;
  readonly resolvedBy?: string;
  readonly note?: string;
}

export interface RuntimeIssue {
  readonly previewId?: string;
  readonly referenceImages?: readonly ReferenceImage[];
  readonly id: string;
  readonly mutation: IssueMutationIdentity;
  readonly sessionId: string;
  readonly projectId: string;
  readonly route?: string;
  readonly url?: string;
  readonly viewport?: IssueViewport;
  readonly type: IssueType;
  readonly target?: IssueTarget;
  readonly component?: ComponentIndexRecord;
  readonly source?: SourceLocation;
  readonly evidence: IssueEvidence;
  readonly annotation?: IssueAnnotation;
  readonly timestamp: number;
  readonly resolved: boolean;
  readonly resolution: IssueResolution;
  readonly version: number;
  readonly promotion?: IssuePromotionCapture;
}

export interface IssueListFilter {
  readonly componentId?: string;
  readonly type?: IssueType;
  readonly resolved?: boolean;
  readonly limit?: number;
}

export interface IssueListResult {
  readonly issues: readonly RuntimeIssue[];
  readonly truncated: boolean;
}

export interface IssueMutationScope {
  readonly projectId: string;
  readonly sessionId: string;
}

export interface IssueMutationIdentity extends IssueMutationScope {
  readonly clientMutationId: string;
}

export type IssueCreateConflictReason =
  | "mutation-request-mismatch"
  | "mutation-scope-mismatch"
  | "mutation-result-expired";

/**
 * @aiPurpose Returns immutable Issue capture facts or an explicit non-commit outcome.
 * @aiUsage Success includes the original retained lifecycle; replay never rereads the live timeline.
 */
export type IssueCreateResult =
  | { readonly status: "created"; readonly issue: RuntimeIssue; readonly lifecycle: TimelineRecord }
  | {
      readonly status: "existing";
      readonly issue: RuntimeIssue;
      readonly lifecycle: TimelineRecord;
    }
  | { readonly status: "not-found"; readonly componentId: string }
  | {
      readonly status: "conflict";
      readonly reason: IssueCreateConflictReason;
      readonly clientMutationId: string;
    }
  | {
      readonly status: "error";
      readonly error: {
        readonly code:
          | "preview-unavailable"
          | "invalid-request"
          | "project-unavailable"
          | "project-mismatch"
          | "session-unavailable"
          | "session-mismatch"
          | "mutation-capacity"
          | "collection-invalidated"
          | "disposed";
        readonly message: string;
      };
    };

export type IssueMutationResult =
  | {
      readonly status: "resolved" | "reopened" | "already-resolved" | "already-open";
      readonly issue: RuntimeIssue;
    }
  | { readonly status: "not-found"; readonly issueId: string }
  | {
      readonly status: "error";
      readonly error: { readonly code: "stale-resolution" | "retained-authority" | "disposed"; readonly message: string };
    };

export type IssueTraceResult =
  | { readonly status: "found"; readonly issue: RuntimeIssue }
  | { readonly status: "not-found"; readonly issueId: string }
  | { readonly status: "disposed"; readonly issueId: string };

export interface IssueResolutionRequest {
  readonly expectedVersion?: number;
  readonly resolvedBy?: string;
  readonly note?: string;
}

export interface ComponentIssueOptions {
  readonly sessionId?: string;
  readonly projectId?: string;
  readonly route?: string;
  readonly url?: string;
  readonly viewport?: IssueViewport;
  readonly issueLimit?: number;
  readonly clock?: () => number;
  readonly sources?: RetainedSourceOptions;
}

export const DEFAULT_ISSUE_LIMIT = 100;
export const MAX_ISSUE_LIMIT = 1_000;
export const DEFAULT_ISSUE_LIST_LIMIT = 50;
export const MAX_ISSUE_LIST_LIMIT = 200;
export const DEFAULT_ISSUE_CAUSAL_WINDOW_MS = 120_000;
export const ISSUE_SCREENSHOT_CAPTURE_DEADLINE_MS = 5_000;
export const ISSUE_SCREENSHOT_ARTIFACT_LIMIT = 32;
export const ISSUE_SCREENSHOT_BASE64_LIMIT = 262_144;
export const ISSUE_SCREENSHOT_STORE_BASE64_LIMIT = 8_388_608;
export const ISSUE_SCREENSHOT_PIXEL_LIMIT = 4_194_304;
