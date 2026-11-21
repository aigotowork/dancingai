import type { ComponentSummary, ReviewSelectionEventPayload } from "@dancingai/inspection-contracts/protocol";
import type { PageInspectionHostSnapshot } from "./contracts.js";

const INSPECT_CAPABILITY = "overlay-inspect";
const REVIEW_CAPABILITY = "review-issues";
const INTERACTION_CAPABILITY = "interaction-control";

export interface PageTaskAvailability {
  readonly inspect: boolean;
  readonly review: boolean;
  readonly missing: readonly string[];
}

export function resolvePageTaskAvailability(capabilities: readonly string[]): PageTaskAvailability {
  const hasInteraction = capabilities.includes(INTERACTION_CAPABILITY);
  const hasInspect = capabilities.includes(INSPECT_CAPABILITY);
  const hasReview = capabilities.includes(REVIEW_CAPABILITY);
  return {
    inspect: hasInteraction && hasInspect,
    review: hasInteraction && hasReview,
    missing: [
      ...(hasInteraction ? [] : [INTERACTION_CAPABILITY]),
      ...(hasInspect ? [] : [INSPECT_CAPABILITY]),
      ...(hasReview ? [] : [REVIEW_CAPABILITY]),
    ],
  };
}

export interface SessionIdentity {
  readonly sessionEpoch: number;
  readonly sessionId: string;
}

export interface OwnedLease extends SessionIdentity {
  readonly leaseId: string;
}

export function copyHostSnapshot(snapshot: PageInspectionHostSnapshot): PageInspectionHostSnapshot {
  if (
    (snapshot.status !== "waiting" &&
      snapshot.status !== "ready" &&
      snapshot.status !== "disposed") ||
    !Number.isSafeInteger(snapshot.sessionEpoch) ||
    snapshot.sessionEpoch < 0
  ) {
    throw new TypeError("Invalid Review page-host snapshot");
  }
  if (snapshot.status === "ready") {
    if (!isCanonicalIdentifier(snapshot.sessionId)) {
      throw new TypeError("Ready Review page-host snapshots require a sessionId");
    }
    return Object.freeze({
      status: "ready",
      sessionEpoch: snapshot.sessionEpoch,
      sessionId: snapshot.sessionId,
    });
  }
  return Object.freeze({ status: snapshot.status, sessionEpoch: snapshot.sessionEpoch });
}

export function readyIdentity(snapshot: PageInspectionHostSnapshot | null): SessionIdentity | null {
  return snapshot?.status === "ready" && snapshot.sessionId !== undefined
    ? { sessionEpoch: snapshot.sessionEpoch, sessionId: snapshot.sessionId }
    : null;
}

export function sameIdentity(left: SessionIdentity | null, right: SessionIdentity | null): boolean {
  return (
    left === right ||
    (left !== null &&
      right !== null &&
      left.sessionEpoch === right.sessionEpoch &&
      left.sessionId === right.sessionId)
  );
}

export function sameHostSnapshot(
  left: PageInspectionHostSnapshot | null,
  right: PageInspectionHostSnapshot,
): boolean {
  return (
    left !== null &&
    left.status === right.status &&
    left.sessionEpoch === right.sessionEpoch &&
    left.sessionId === right.sessionId
  );
}

export function createPageMutationId(
  namespace: "control" | "issue",
  identity: SessionIdentity,
  timestamp: number,
  sequence: number,
): string {
  const boundedTimestamp = Number.isSafeInteger(timestamp) && timestamp >= 0 ? timestamp : 0;
  return `page_${namespace}_${identity.sessionEpoch.toString(36)}_${boundedTimestamp.toString(36)}_${sequence.toString(36)}`;
}

export function copyReviewSelection(
  selection: ReviewSelectionEventPayload,
): ReviewSelectionEventPayload {
  return Object.freeze({
    selectionId: selection.selectionId,
    target:
      selection.target.type === "page"
        ? Object.freeze({ type: "page", anchor: selection.target.anchor })
        : selection.target.type === "component"
        ? Object.freeze({ type: "component", componentId: selection.target.componentId })
        : Object.freeze({
            type: "region",
            rect: Object.freeze({ ...selection.target.rect }),
            ...(selection.target.componentId === undefined
              ? {}
              : { componentId: selection.target.componentId }),
          }),
    selectedAt: selection.selectedAt,
  });
}

/**
 * @aiPurpose Label a selected component or region using only matching verified identity.
 * @aiUsage Pass the page selection and its optional bounded summary; IDs alone never imply a name.
 */
export function reviewTargetLabel(
  selection: ReviewSelectionEventPayload | null,
  summary: Pick<ComponentSummary, "id" | "displayName"> | null = null,
): string | null {
  if (selection === null) return null;
  if (selection.target.type === "page") return "整个页面";
  const name = summary?.id === selection.target.componentId ? summary?.displayName : null;
  if (selection.target.type === "component") return name ?? "所选组件";
  const { width, height } = selection.target.rect;
  const size = `${Math.round(width)} x ${Math.round(height)}`;
  return selection.target.componentId === undefined
    ? `Region ${size}`
    : `Region ${size} in ${name ?? "selected component"}`;
}

export function boundedFailureMessage(prefix: string, error: unknown): string {
  const detail = error instanceof Error ? error.message.trim() : "Unknown failure";
  return `${prefix}: ${detail.slice(0, 180)}`;
}

export function readyTaskMessage(inspectAvailable: boolean, reviewAvailable: boolean): string {
  if (inspectAvailable && reviewAvailable) return "Ready for Pick or Review";
  return inspectAvailable
    ? "Pick is ready; Review is unavailable for this runtime"
    : "Review is ready; Pick is unavailable for this runtime";
}

function isCanonicalIdentifier(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= 256 &&
    value.trim() === value &&
    !value.includes("\0")
  );
}
