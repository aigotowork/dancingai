/** @aiPurpose Define canonical Issue read state and its explicit resolution contribution. */

import type {
  EvidenceScope,
  GetIssueScreenshotResult,
  GetIssuesResult,
  GetIssueTraceResult,
  GetReviewContextParams,
  GetReviewContextResult,
  IssueRecord,
  IssueSummary,
  RuntimeSession,
} from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsTransport } from "@dancingai/api/inspection/transport";
import type { IssueQuery, IssueQueueState, IssueQueueView } from "./contracts.js";
import { createInitialIssueResolution, type IssueResolutionState } from "./resolution/model.js";
export type DevtoolsResourceStatus =
  | "idle"
  | "loading"
  | "ready"
  | "empty"
  | "error"
  | "disconnected";

export interface DevtoolsFailure {
  readonly code: string;
  readonly message: string;
  readonly source: "transport" | "protocol" | "validation";
}

export type DevtoolsResource<T> =
  | { readonly status: "idle" }
  | { readonly status: "loading" }
  | { readonly status: "disconnected" }
  | { readonly status: "ready"; readonly data: T }
  | { readonly status: "empty"; readonly data: T }
  | { readonly status: "error"; readonly failure: DevtoolsFailure };

export interface IssueTraceOpenAttempt {
  readonly attemptId: string;
  readonly issueId: string;
  readonly requestedSessionId: string;
  readonly requestId?: string;
  readonly startedAt: number;
  readonly settledAt: number;
  readonly stage: "session-check" | "request" | "result-validation" | "state-commit" | "render";
  readonly outcome:
    | "found"
    | "not-found"
    | "unavailable"
    | "rpc-error"
    | "render-error"
    | "stale-result"
    | "cancelled";
  readonly liveSessionIds: readonly string[];
  readonly response?: {
    readonly status?: "found" | "not-found" | "unavailable";
    readonly errorCode?: string;
    readonly partial?: boolean;
    readonly truncated?: boolean;
    readonly eventCount?: number;
  };
  readonly exception?: { readonly name: string; readonly message: string };
}

export type DevtoolsIssueResolutionStatus = IssueResolutionState["status"];
export type DevtoolsIssueResolution = IssueResolutionState;

export interface DevtoolsIssueState {
  readonly queue: IssueQueueState;
  readonly record: Readonly<IssueRecord> | null;
  readonly list: DevtoolsResource<Readonly<GetIssuesResult>>;
  readonly selectedIssueId: string | null;
  readonly trace: DevtoolsResource<Readonly<GetIssueTraceResult>>;
  readonly screenshot: DevtoolsResource<Readonly<GetIssueScreenshotResult>>;
  readonly resolution: DevtoolsIssueResolution;
  readonly traceAttempts: readonly IssueTraceOpenAttempt[];
}

export function createInitialIssueState(
  status: "idle" | "disconnected" = "idle",
): DevtoolsIssueState {
  return {
    record: null,
    queue: { query: { limit: 50 }, scope: null, pages: [], requestKind: "replace" },
    list: { status },
    selectedIssueId: null,
    trace: { status },
    screenshot: { status },
    resolution: createInitialIssueResolution(),
    traceAttempts: Object.freeze([]),
  };
}

export type IssueAction =
  | {
      readonly type: "review.insight.changed";
      readonly key: "context";
      readonly query: IssueContextQuery;
    }
  | { readonly type: "issues.query.changed"; readonly query: IssueQuery }
  | {
      readonly type: "issues.loading";
      readonly requestKind?: "replace" | "append";
      readonly scope?: import("@dancingai/inspection-contracts/protocol").EvidenceScope;
    }
  | {
      readonly type: "issues.resolved";
      readonly result: Readonly<GetIssuesResult>;
      readonly replace?: boolean;
    }
  | { readonly type: "issues.failed"; readonly failure: DevtoolsFailure }
  | { readonly type: "issue.selection.changed"; readonly issueId: string | null }
  | { readonly type: "issue.trace.loading" }
  | { readonly type: "issue.trace.resolved"; readonly result: Readonly<GetIssueTraceResult> }
  | { readonly type: "issue.trace.failed"; readonly failure: DevtoolsFailure }
  | { readonly type: "issue.trace.attempted"; readonly attempt: IssueTraceOpenAttempt }
  | { readonly type: "issue.screenshot.loading" }
  | {
      readonly type: "issue.screenshot.resolved";
      readonly result: Readonly<import("@dancingai/inspection-contracts/protocol").GetIssueScreenshotResult>;
    }
  | { readonly type: "issue.screenshot.failed"; readonly failure: DevtoolsFailure }
  | { readonly type: "issue.resolution.changed"; readonly resolution: IssueResolutionState };

export interface IssueContextQuery {
  readonly scope: Readonly<EvidenceScope> | null;
  readonly params: Readonly<GetReviewContextParams> | null;
  readonly resource: DevtoolsResource<Readonly<GetReviewContextResult>>;
}
/** Validated publication borrowed from the host; names preserve the original console store port. */
export interface IssueWorkspaceState {
  readonly connection: { readonly status: "connected" | "connecting" | "disconnected" };
  readonly selectedSessionId: string | null;
  readonly sessions: DevtoolsResource<readonly Readonly<RuntimeSession>[]>;
  readonly runtimeInfo: DevtoolsResource<{ readonly capabilities: readonly string[] }>;
  readonly issues: DevtoolsIssueState;
  readonly reviewInsights: { readonly context: IssueContextQuery };
}
export type IssueReadChannel = "issues" | "issue-trace" | "issue-resolution" | "review-context";
export interface IssueReadContext<Token, S extends IssueWorkspaceState = IssueWorkspaceState> {
  /** Omitted uses the original 100-event trace bound. */
  readonly traceLimit?: number;
  /** Next page normally appends (up to ten); narrow hosts may replace the current page. */
  readonly pageTraversal?: "append" | "replace";
  readonly transport: Pick<DevtoolsTransport, "request">;
  readonly store: { getState(): S; dispatch(action: IssueAction): void };
  readonly freshness: {
    begin(
      channel: IssueReadChannel,
      identity?: { readonly sessionId?: string; readonly subjectId?: string },
    ): Token;
    isCurrent(token: Token, state: S): boolean;
    invalidate(channel: IssueReadChannel): void;
  };
  assertActive(): void;
  isDisposed(): boolean;
  requireRuntimeCapability(capability: "review-issues"): void;
  now(): number;
  nextId(namespace: string): string;
  readLiveSessionIds(): Promise<readonly string[]>;
}
export interface IssueReadCommands {
  setIssueQuery(query: IssueQuery): Promise<void>;
  refreshIssues(): Promise<void>;
  loadMoreIssues(): Promise<void>;
  selectIssue(issueId: string | null): Promise<void>;
  refreshIssueTrace(): Promise<void>;
  refreshIssueScreenshot(referenceId: string): Promise<void>;
}
export interface IssueCapabilityView {
  readonly id: string;
  readonly status:
    | "available"
    | "disconnected"
    | "requires-session"
    | "runtime-pending"
    | "runtime-unsupported"
    | "unavailable";
  readonly missingRuntimeCapabilities: readonly string[];
}
export interface IssueWorkspaceView {
  readonly issues: {
    readonly queue: IssueQueueView;
    readonly record: DevtoolsIssueState["record"];
    readonly list: DevtoolsIssueState["list"];
    readonly selectedIssueId: string | null;
    readonly selectedIssue: Readonly<IssueSummary> | null;
    readonly trace: DevtoolsIssueState["trace"];
    readonly screenshot: DevtoolsIssueState["screenshot"];
    readonly resolution: DevtoolsIssueState["resolution"];
  };
  readonly capabilities: readonly IssueCapabilityView[];
  readonly review: {
    readonly insights: { readonly context: IssueContextQuery };
    readonly insightAccess: {
      readonly context: "ready" | "disconnected" | "requires-session" | "pending" | "unavailable";
    };
  };
}
