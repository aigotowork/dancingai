import { parseContract } from "./boundary.js";
import { validateResolution } from "./resolution.js";
import { rejected, snapshot } from "./internal.js";
import type {
  Annotation, AnnotationResolutionRecord, AnnotationWorkflow, DomainResult, EvidenceId,
  LocationStatus, Resolution, Revision, VerificationAuthority, ActorRef, IsoDateTime,
} from "./types.js";

/** @aiPurpose Lists canonical workflow values. @aiUsage Reuse these literals when rendering status controls. */
export const ANNOTATION_WORKFLOW_STATES = ["draft", "submitted", "in-progress", "awaiting-verification", "resolved", "reopened", "archived"] as const;
/** @aiPurpose Lists independent target-location values. @aiUsage Keep them separate from workflow. */
export const LOCATION_STATUSES = ["captured", "partial", "stale", "ambiguous", "unsupported"] as const;
/** @aiPurpose Defines workflow commands that do not constitute human verification. @aiUsage Use recordAnnotationResolution for verification or reopening. */
export type WorkflowAction = "submit" | "start-processing" | "processing-succeeded" | "processing-failed" | "archive";

const transitions: Readonly<Record<WorkflowAction, Partial<Record<AnnotationWorkflow, AnnotationWorkflow>>>> = {
  submit: { draft: "submitted" },
  "start-processing": { submitted: "in-progress", reopened: "in-progress" },
  "processing-succeeded": { "in-progress": "awaiting-verification" },
  "processing-failed": { "in-progress": "submitted" },
  archive: { submitted: "archived", resolved: "archived" },
};

/** @aiPurpose Checks optimistic concurrency before a state mutation. @aiUsage Supply an expectedVersion for every update and compare again in the persistence transaction. */
export function checkExpectedVersion(actualVersion: number, expectedVersion: number): DomainResult<true> {
  if (!Number.isSafeInteger(actualVersion) || actualVersion < 1 || !Number.isSafeInteger(expectedVersion) || expectedVersion < 1) return rejected("validation", "versions must be positive safe integers");
  if (actualVersion === Number.MAX_SAFE_INTEGER) return rejected("validation", "aggregate version cannot be incremented safely");
  if (actualVersion !== expectedVersion) return rejected("version-conflict", "aggregate version changed", { expectedVersion, actualVersion });
  return { ok: true, value: true };
}

/** @aiPurpose Applies the deterministic annotation workflow without changing target/location. @aiUsage Processing success produces awaiting-verification, never resolved. */
export function transitionAnnotationWorkflow(annotation: Annotation, action: WorkflowAction, expectedVersion: number): DomainResult<Annotation> {
  const check = checkExpectedVersion(annotation.version, expectedVersion);
  if (!check.ok) return check;
  const workflow = transitions[action]?.[annotation.workflow];
  if (!workflow) return rejected("invalid-transition", `cannot ${action} from ${annotation.workflow}`);
  return { ok: true, value: snapshot({ ...annotation, workflow, version: annotation.version + 1 }) };
}

/** @aiPurpose Changes location independently of workflow and historical target. @aiUsage Apply resolver outcomes through applyTargetResolution where possible. */
export function updateLocationStatus(annotation: Annotation, locationStatus: LocationStatus, expectedVersion: number): DomainResult<Annotation> {
  const check = checkExpectedVersion(annotation.version, expectedVersion);
  if (!check.ok) return check;
  if (!LOCATION_STATUSES.includes(locationStatus)) return rejected("validation", "invalid location status");
  return { ok: true, value: snapshot({ ...annotation, locationStatus, version: annotation.version + (annotation.locationStatus === locationStatus ? 0 : 1) }) };
}

/** @aiPurpose Maps locator facts to the independent location dimension. @aiUsage A not-attempted result leaves current location unchanged. */
export function locationStatusForResolution(status: Resolution["status"], current: LocationStatus): LocationStatus {
  switch (status) {
    case "exact": return "captured";
    case "candidate": return "partial";
    case "ambiguous": return "ambiguous";
    case "not-found": return "stale";
    case "unsupported": return "unsupported";
    case "not-attempted": return current;
  }
}

/** @aiPurpose Applies a locator result without rewriting captured target, evidence, or workflow. @aiUsage Retain the Resolution separately as an immutable audit fact. */
export function applyTargetResolution(annotation: Annotation, resolution: Resolution, observedRevision: Revision, expectedVersion: number): DomainResult<Annotation> {
  const checked = validateResolution(resolution, annotation.target, observedRevision);
  if (!checked.ok) return checked;
  return updateLocationStatus(annotation, locationStatusForResolution(resolution.status, annotation.locationStatus), expectedVersion);
}

/** @aiPurpose Records verification or reopening as an explicit fact alongside the workflow change. @aiUsage User verification requires human authority; approved project-policy decisions carry policyId and decisionId. */
export function recordAnnotationResolution(
  annotation: Annotation,
  input: {
    readonly resolutionRecordId: string; readonly outcome: "verified" | "reopened";
    readonly summary: string; readonly evidenceIds: ReadonlyArray<EvidenceId>; readonly actor: ActorRef;
    readonly createdAt: IsoDateTime; readonly authority?: VerificationAuthority;
  },
  expectedVersion: number,
): DomainResult<{ readonly annotation: Annotation; readonly record: AnnotationResolutionRecord }> {
  const check = checkExpectedVersion(annotation.version, expectedVersion);
  if (!check.ok) return check;
  const record = parseContract("resolutionRecord", snapshot({ ...input, annotationId: annotation.annotationId }));
  if (!record.ok) return record;
  const verified = input.outcome === "verified";
  if (verified && annotation.workflow !== "awaiting-verification") return rejected("invalid-transition", "verification requires awaiting-verification");
  if (!verified && annotation.workflow !== "awaiting-verification" && annotation.workflow !== "resolved") return rejected("invalid-transition", "reopening requires awaiting-verification or resolved");
  return { ok: true, value: snapshot({ annotation: { ...annotation, workflow: verified ? "resolved" : "reopened", version: annotation.version + 1 }, record: record.value }) };
}
