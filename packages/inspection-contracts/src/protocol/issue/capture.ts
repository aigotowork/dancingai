import {canonicalJson} from '@dancingai/feedback/model';
import {InspectionAnnotationSchema} from '../schema/inspection-annotation.js';
import {inspectionOpinion, inspectionResolution} from '../../values/inspection-annotation.js';
import type { EvidenceScope } from "../evidence.js";
import { hasOnlyDataProperties, hasOnlyKeys, isPlainRecord } from "../internal/validation.js";
import {
  isPromoteIssueResult,
  type PromoteIssueParams,
  type PromoteIssueResult,
} from "../review/promotion.js";
import { isJsonValue } from "../transport/json.js";
import {
  type CreateReviewIssueParams,
  type CreateReviewIssueResult,
  isCreateReviewIssueResult,
} from "./commands.js";
import type { IssueRecord } from "./model.js";
import {
  isTimelineEvent,
  isTimelineEventCollection,
  MAX_ISSUE_EVIDENCE_REFERENCES,
  type TimelineEvent,
} from "./timeline.js";

/**
 * @aiPurpose Carries bounded producer facts required for atomic Server retention.
 * @aiUsage Validate against the command result, original mutation and trusted scope; screenshot bytes remain separate.
 */
export type IssueCaptureReceipt = import("zod").infer<typeof import("../schema/review-issue.js").IssueCaptureReceiptSchema>;

type CapturedResult<Result> = Result extends { issue: IssueRecord }
  ? { result: Result; receipt: IssueCaptureReceipt }
  : { result: Result };

/**
 * @aiPurpose Types the create producer response.
 * @aiUsage Consumer create results stay unchanged.
 */
export type CreateReviewIssueCaptureResult = import("zod").infer<typeof import("../schema/review-issue.js").CreateReviewIssueCaptureResultSchema>;
/**
 * @aiPurpose Types the promotion producer response.
 * @aiUsage Consumer promotion results stay unchanged.
 */
export type PromoteIssueCaptureResult = import("zod").infer<typeof import("../schema/review-issue.js").PromoteIssueCaptureResultSchema>;

/**
 * @aiPurpose Validates exact captured evidence and the separate creation lifecycle.
 * @aiUsage Supply an already validated Issue and the original command mutation ID.
 */
export function isIssueCaptureReceipt(
  value: unknown,
  issue: IssueRecord,
  clientMutationId: string,
): value is IssueCaptureReceipt {
  try {
    if (
      !isPlainRecord(value) ||
      !isJsonValue(value) ||
      !hasOnlyDataProperties(value) ||
      !hasOnlyKeys(value, ["clientMutationId", "events", "lifecycle", "annotation"]) ||
      value.clientMutationId !== clientMutationId ||
      !isTimelineEventCollection(
        value.events,
        issue.scope,
        MAX_ISSUE_EVIDENCE_REFERENCES,
        "ascending",
      ) ||
      !isTimelineEvent(value.lifecycle, issue.scope)
    )
      return false;
    if (value.annotation !== undefined) {
      const parsed = InspectionAnnotationSchema.safeParse(value.annotation);
      if (!parsed.success) return false;
      const {id, revision, createdAt, annotation, resolution, ...context} = issue;
      if (parsed.data.annotation.address !== id || parsed.data.revision !== revision || parsed.data.createdAt !== createdAt ||
        captureJson(parsed.data.context) !== captureJson(context) ||
        captureJson(inspectionOpinion(parsed.data) ?? null) !== captureJson(annotation ?? null) ||
        captureJson(inspectionResolution(parsed.data)) !== captureJson(resolution)) return false;
    }
    const refs =
      issue.evidence.timeline.status === "captured" ? issue.evidence.timeline.references : [];
    const lifecycle = value.lifecycle;
    const events = value.events;
    return (
      events.length === refs.length &&
      refs.every((ref) =>
        events.some(
          (event) =>
            event.id === ref.id && event.type === ref.type && event.occurredAt === ref.occurredAt,
        ),
      ) &&
      lifecycle.type === "issue_created" &&
      lifecycle.correlationId === issue.id &&
      lifecycle.occurredAt === issue.createdAt &&
      lifecycle.componentId === (issue.component?.id ?? (issue.target.type === "page" ? undefined : issue.target.componentId)) &&
      !refs.some((ref) => ref.id === lifecycle.id) &&
      !events.some((event) => event.type === "issue_created" && event.correlationId === issue.id)
    );
  } catch {
    return false;
  }
}

/**
 * @aiPurpose Guards the create receipt boundary.
 * @aiUsage Pass original params and Server-owned scope.
 */
export function isCreateReviewIssueCaptureResult(
  value: unknown,
  params: CreateReviewIssueParams,
  scope: EvidenceScope,
): value is CreateReviewIssueCaptureResult {
  try {
    if (
      !isCaptureEnvelope(value) ||
      !isCreateReviewIssueResult(value.result, params, scope.sessionId)
    )
      return false;
    const result = value.result;
    return "issue" in result
      ? result.issue.scope.projectId === scope.projectId &&
          hasOnlyKeys(value, ["result", "receipt"]) &&
          isIssueCaptureReceipt(value.receipt, result.issue, params.clientMutationId)
      : result.projectId === scope.projectId && hasOnlyKeys(value, ["result"]);
  } catch {
    return false;
  }
}

/**
 * @aiPurpose Guards the promotion receipt boundary.
 * @aiUsage Pass original params and Server-owned scope.
 */
export function isPromoteIssueCaptureResult(
  value: unknown,
  params: PromoteIssueParams,
  scope: EvidenceScope,
): value is PromoteIssueCaptureResult {
  try {
    if (!isCaptureEnvelope(value) || !isPromoteIssueResult(value.result, params, scope))
      return false;
    return "issue" in value.result
      ? hasOnlyKeys(value, ["result", "receipt"]) &&
          isIssueCaptureReceipt(value.receipt, value.result.issue, params.requestId)
      : hasOnlyKeys(value, ["result"]);
  } catch {
    return false;
  }
}

function isCaptureEnvelope(value: unknown): value is Record<string, unknown> {
  return isPlainRecord(value) && isJsonValue(value) && hasOnlyDataProperties(value);
}

function captureJson(value: unknown): string {
  if (!isJsonValue(value)) throw new TypeError('Capture must contain JSON facts');
  return canonicalJson(value);
}
