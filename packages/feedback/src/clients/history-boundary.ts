/** @aiPurpose Decodes exact annotation history metadata and its relationships without reads, authority or byte transport. */
import * as C from "../model/index.js";
import type { AnnotationContext } from "./index.js";
import { core, fail, json, list, object, oneOf, positive, runCheck, text, variant, via } from "./boundary-checks.js";

const frozen = object({ annotationId: via(C.asAnnotationId), version: positive, targetRevisionId: via(C.asRevisionId) });
const resourceRevision = { resource: core("resourceRef"), revision: core("revision") };
const evidenceSlot = variant("status", {
  available: object({ status: oneOf("available"), summary: core("evidenceSummary"), ...resourceRevision }),
  gap: object({
    status: oneOf("gap"), evidenceId: via(C.asEvidenceId),
    error: object({ code: oneOf("not-found", "permission-denied"), message: text, retryable: oneOf(true, false) }, { details: json }),
  }),
});
const contextShape = object({ basis: frozen, annotation: core("annotation"), target: object(resourceRevision), evidenceSlots: list(evidenceSlot) });

function sameBasis(left: C.FrozenAnnotation, right: C.FrozenAnnotation): boolean {
  return left.annotationId === right.annotationId && left.version === right.version && left.targetRevisionId === right.targetRevisionId;
}

/** Checks one consistent metadata projection; auxiliary evidence retains its own resource/revision. */
function checkRelationships(context: AnnotationContext, expectedBasis: C.FrozenAnnotation, path: string): void {
  const { basis, annotation, target, evidenceSlots } = context;
  if (!sameBasis(basis, expectedBasis) || !sameBasis(basis, { annotationId: annotation.annotationId, version: annotation.version, targetRevisionId: annotation.target.revisionId })) fail(`${path}.basis`, "the exact requested annotation/version/targetRevisionId");
  if (target.resource.resourceId !== annotation.target.resourceId || target.revision.revisionId !== annotation.target.revisionId) fail(`${path}.target`, "the annotation's original target resource and revision");
  if (evidenceSlots.length !== annotation.evidenceIds.length) fail(`${path}.evidenceSlots`, "one ordered slot per annotation evidence ID");

  const metadata = new Map<string, string>();
  const evidenceRevisions = new Map<C.EvidenceId, C.RevisionId>();
  const remember = (key: string, value: unknown, valuePath: string): void => {
    const signature = C.canonicalJson(value as C.JsonValue);
    const previous = metadata.get(key);
    if (previous !== undefined && previous !== signature) fail(valuePath, "consistent metadata for the same identity");
    metadata.set(key, signature);
  };
  const reference = (ref: C.EvidenceRef, refPath: string): void => {
    const previous = evidenceRevisions.get(ref.evidenceId);
    if (previous !== undefined && previous !== ref.revisionId) fail(refPath, "one original revision per evidence identity");
    evidenceRevisions.set(ref.evidenceId, ref.revisionId);
  };
  const contextRevision = (resource: C.ResourceRef, revision: C.Revision, valuePath: string): void => {
    if (resource.projectId !== annotation.projectId || revision.resourceId !== resource.resourceId) fail(valuePath, "resource/revision in the annotation project");
    remember(`resource:${resource.resourceId}`, resource, valuePath);
    remember(`revision:${revision.revisionId}`, revision, valuePath);
    if (revision.identity.kind === "file") reference(revision.identity.contentRef, valuePath);
    if (revision.identity.kind === "snapshot") reference(revision.identity.snapshotRef, valuePath);
  };

  contextRevision(target.resource, target.revision, `${path}.target`);
  for (const [index, slot] of evidenceSlots.entries()) {
    const slotPath = `${path}.evidenceSlots[${index}]`;
    const evidenceId = slot.status === "available" ? slot.summary.evidenceId : slot.evidenceId;
    if (evidenceId !== annotation.evidenceIds[index]) fail(slotPath, "the original ordered evidence ID");
    if (slot.status === "gap") continue;
    if (slot.summary.revisionId !== slot.revision.revisionId) fail(slotPath, "summary and evidence revision agreement");
    contextRevision(slot.resource, slot.revision, slotPath);
    reference(slot.summary, slotPath);
  }
}

/** @aiPurpose Validates exact history identity, project relationships and ordered available/gap metadata. @aiUsage Compose with parseClientQueryResult and check the bound client's project; Product separately proves authorized historical reachability, and parseEvidencePayload decodes bytes. */
export function parseAnnotationContext(expectedBasis: C.FrozenAnnotation, input: unknown): C.DomainResult<AnnotationContext> {
  return runCheck(input, (value, path) => {
    json(expectedBasis, "$expectedBasis");
    frozen(expectedBasis, "$expectedBasis");
    contextShape(value, path);
    checkRelationships(value as AnnotationContext, expectedBasis, path);
  });
}
