import type { EvidenceScope } from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsTransport } from "@dancingai/api/inspection/transport";
import type { DevtoolsResource } from "../model.js";
import type { ReviewComposerAction } from "./actions.js";
import type { DevtoolsReviewDraft, DevtoolsReviewSeverity, DevtoolsReviewTarget } from "./model.js";
export interface ReviewComposerHostState {
  readonly connection: { readonly status: "connected" | "connecting" | "disconnected" };
  readonly selectedSessionId: string | null;
  readonly selectedComponentId: string | null;
  readonly runtimeInfo: DevtoolsResource<{ readonly capabilities: readonly string[] }>;
  readonly review: DevtoolsReviewDraft;
}
/** Host admission and overlay selection remain outside the composer; no transport lifecycle is acquired. */
export interface ReviewComposerContext<
  Token,
  S extends ReviewComposerHostState = ReviewComposerHostState,
> {
  readonly transport: Pick<DevtoolsTransport, "request">;
  readonly store: { getState(): S; dispatch(action: ReviewComposerAction): void };
  readonly freshness: {
    begin(
      channel: "review",
      identity?: { readonly sessionId?: string; readonly subjectId?: string },
    ): Token;
    isCurrent(token: Token, state: S): boolean;
    invalidate(channel: "review"): void;
  };
  getScope(): Readonly<EvidenceScope> | null;
  beginSelection(sessionId: string): Promise<void>;
  disableReviewForSession(sessionId: string | null): void;
  assertActive(): void;
  isDisposed(): boolean;
  requireRuntimeCapability(capability: string): void;
  nextId(namespace: "attempt" | "review"): string;
  now(): number;
}
export interface ReviewComposerHandoff {
  refreshIssues(): Promise<void>;
  selectIssue(issueId: string): Promise<void>;
}
export interface ReviewComposerCommands {
  /** Opening/replacing is a deliberate host decision; UI confirms discarding dirty input first. */
  openReview(target?: DevtoolsReviewTarget): Promise<void>;
  setReviewTarget(target: DevtoolsReviewTarget): void;
  updateReviewAnnotation(annotation: string): void;
  setReviewSeverity(severity: DevtoolsReviewSeverity): void;
  setReviewScreenshot(include: boolean): void;
  refreshReviewCapturePlan(): Promise<void>;
  refreshReviewEvidence(): Promise<void>;
  submitReview(): Promise<void>;
  recoverReviewDraft(): void;
  /** Permit only the original frozen same-admission request after deliberate outcome review. */
  acknowledgeReviewOutcome(): void;
  cancelReview(): void;
}
