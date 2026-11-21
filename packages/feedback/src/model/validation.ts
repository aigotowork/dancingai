import { parseContract } from "./boundary.js";
import { rejected, snapshot } from "./internal.js";
import { canonicalJson } from "./canonical-json.js";
import { inlineTextFacts } from "./integrity.js";
import type { ByteManifest } from "./integrity.js";
import type {
  Annotation, AnnotationRelation, CaptureDraft, CaptureInput, ContextGap, DomainResult, Evidence, EvidenceRef,
  JsonValue, ResourceRef, Revision, SourceProfile, Target, ValidationContext,
} from "./types.js";

/** @aiPurpose Checks revision/resource identity without reading external data. @aiUsage Supply authoritative resource and revision values. */
export function validateRevisionOwnership(resource: ResourceRef, revision: Revision): DomainResult<true> {
  const parsed = parseContract("revision", revision);
  if (!parsed.ok) return parsed;
  if (revision.resourceId !== resource.resourceId) return rejected("validation", "revision does not belong to resource");
  return { ok: true, value: true };
}

/** @aiPurpose Checks the captured target and its resource/revision relationship. @aiUsage Current resolution belongs in a separate Resolution value. */
export function validateTarget(target: Target, resource: ResourceRef, revision: Revision): DomainResult<true> {
  const parsed = parseContract("target", target);
  if (!parsed.ok) return parsed;
  const ownership = validateRevisionOwnership(resource, revision);
  if (!ownership.ok) return ownership;
  if (target.resourceId !== resource.resourceId || target.revisionId !== revision.revisionId) return rejected("validation", "target does not match resource and revision");
  return { ok: true, value: true };
}

/** @aiPurpose Checks evidence shape and the revision it claims to capture. @aiUsage For auxiliary environment evidence pass its own revision. */
export function validateEvidence(evidence: Evidence, revision: Revision): DomainResult<true> {
  const parsed = parseContract("evidence", evidence);
  if (!parsed.ok) return parsed;
  if (evidence.revisionId !== revision.revisionId) return rejected("validation", "evidence revision does not match supplied revision");
  return { ok: true, value: true };
}

/** @aiPurpose Checks a frozen representation against evidence metadata and an optional exact graph reference without hashing. @aiUsage Supply ref when validating a graph representation/binding; structured or external content must first become actual frozen blob bytes. */
export function validateEvidenceManifest(evidence: Evidence, manifest: ByteManifest, ref?: EvidenceRef): DomainResult<true> {
  const parsedEvidence = parseContract("evidence", evidence);
  if (!parsedEvidence.ok) return parsedEvidence;
  const parsedManifest = parseContract("byteManifest", manifest);
  if (!parsedManifest.ok) return parsedManifest;
  if (ref !== undefined) {
    const parsedRef = parseContract("evidenceRef", ref);
    if (!parsedRef.ok) return parsedRef;
    if (ref.evidenceId !== evidence.evidenceId || ref.revisionId !== evidence.revisionId) return rejected("validation", "manifest reference differs from evidence identity or revision");
  }
  if (evidence.completeness === "missing") return rejected("validation", "capture-time missing evidence cannot carry a manifest");
  if (evidence.mediaType !== manifest.mediaType || evidence.digest !== undefined && evidence.digest !== manifest.digest) return rejected("validation", "manifest media type or digest differs from evidence");
  if (evidence.content.kind === "blob") {
    if (evidence.content.byteLength !== manifest.byteLength) return rejected("validation", "manifest byte length differs from blob metadata");
  } else if (evidence.content.kind === "inline-text") {
    try {
      const facts = inlineTextFacts(evidence.content.text);
      if (facts.byteLength !== manifest.byteLength || canonicalJson(facts.representation) !== canonicalJson(manifest.representation)) return rejected("validation", "inline-text requires exact UTF-8/no-BOM length and preserved newline representation");
    } catch (error) { return rejected("validation", error instanceof Error ? error.message : "invalid inline representation"); }
  } else return rejected("validation", "a logical JSON value or external URI does not supply frozen bytes");
  return { ok: true, value: true };
}

/** @aiPurpose Validates evidence revision/project ownership, including explicit same-resource auxiliary context. @aiUsage Reuse for Annotation and Packet graphs so D-009 has one executable rule. */
export function validateEvidenceOwnership(annotation: Pick<Annotation, "projectId" | "target">, evidence: Pick<Evidence, "revisionId" | "role">, context: Pick<ValidationContext, "resources" | "revisions">): DomainResult<true> {
  const revision = context.revisions.get(evidence.revisionId);
  if (!revision || revision.revisionId !== evidence.revisionId) return rejected("validation", "evidence revision is missing or mismatched in the explicit graph");
  const resource = context.resources.get(revision.resourceId);
  if (!resource || resource.resourceId !== revision.resourceId || resource.projectId !== annotation.projectId) return rejected("validation", "evidence resource is outside annotation project");
  if (evidence.revisionId === annotation.target.revisionId) {
    if (revision.resourceId !== annotation.target.resourceId) return rejected("validation", "target evidence revision belongs to another resource");
    return { ok: true, value: true };
  }
  if (evidence.role === "environment") return { ok: true, value: true };
  if (evidence.role === "context" && revision.resourceId === annotation.target.resourceId) return { ok: true, value: true };
  return rejected("validation", "cross-revision evidence requires same-resource context or explicit environment role");
}

/** @aiPurpose Enforces project/resource/revision/evidence ownership over a supplied aggregate graph. @aiUsage Invoke before a capture write; no storage or host access occurs. */
export function validateAnnotationGraph(annotation: Annotation, context: ValidationContext): DomainResult<true> {
  const parsed = parseContract("annotation", annotation);
  if (!parsed.ok) return parsed;
  const resource = context.resources.get(annotation.target.resourceId);
  const revision = context.revisions.get(annotation.target.revisionId);
  if (!resource || !revision) return rejected("not-found", "target resource or revision is unavailable");
  if (context.project && context.project.projectId !== annotation.projectId) return rejected("validation", "annotation project does not match validation project");
  if (resource.projectId !== annotation.projectId) return rejected("validation", "resource project does not match annotation project");
  const target = validateTarget(annotation.target, resource, revision);
  if (!target.ok) return target;
  for (const evidenceId of annotation.evidenceIds) {
    const evidence = context.evidence.get(evidenceId);
    if (!evidence) return rejected("evidence-gap", "referenced evidence metadata is unavailable", { evidenceId });
    if (evidence.evidenceId !== evidenceId) return rejected("validation", "evidence map key disagrees with evidence identity");
    const ownership = validateEvidenceOwnership(annotation, evidence, context);
    if (!ownership.ok) return ownership;
    const evidenceRevision = context.revisions.get(evidence.revisionId)!;
    const checked = validateEvidence(evidence, evidenceRevision);
    if (!checked.ok) return checked;
  }
  const ref = revision.identity.kind === "file" ? revision.identity.contentRef : revision.identity.kind === "snapshot" ? revision.identity.snapshotRef : undefined;
  if (ref) {
    const evidence = context.evidence.get(ref.evidenceId);
    if (!evidence || evidence.revisionId !== revision.revisionId || !annotation.evidenceIds.includes(ref.evidenceId)) return rejected("evidence-gap", "revision content reference is missing or mismatched", { evidenceId: ref.evidenceId });
    if (revision.availability === "available" && evidence.completeness !== "complete") return rejected("validation", "available file/snapshot revision needs complete captured content");
  }
  return { ok: true, value: true };
}

/** @aiPurpose Validates declared source capabilities against captured facts. @aiUsage Profiles describe serializable capability values; Sources owns live capability checks. */
export function validateCaptureProfile(input: CaptureInput, profile: SourceProfile): DomainResult<true> {
  const parsed = parseContract("sourceProfile", profile);
  if (!parsed.ok) return parsed;
  if (input.source.sourceType !== profile.sourceType) return rejected("validation", "capture source type differs from profile");
  if (!profile.targetKinds.includes(input.target.kind)) return rejected("unsupported", "target kind is not declared by source profile");
  if (input.target.selectors.some(selector => !profile.selectorTypes.includes(selector.type))) return rejected("unsupported", "selector type is not declared by source profile");
  if (input.evidence.some(evidence => evidence.content && !profile.evidenceKinds.includes(evidence.content.kind))) return rejected("unsupported", "evidence content kind is not declared by source profile");
  return { ok: true, value: true };
}

/** @aiPurpose Builds a validated draft with visible partial or missing context. @aiUsage Supply server-assigned IDs and captured facts; atomic persistence is an application responsibility. */
export function buildCaptureDraft(input: CaptureInput, context: ValidationContext): DomainResult<CaptureDraft> {
  const parsed = parseContract("captureInput", input);
  if (!parsed.ok) return parsed;
  if (!input.draftId.trim() || !input.clientMutationId.trim()) return rejected("validation", "draft and mutation IDs are required");
  if (input.target.sourceCapabilities.some(capability => !input.source.capabilities.includes(capability))) return rejected("validation", "target capability was not declared by capture source");
  if (input.evidence.some(e => context.evidence.has(e.evidenceId) && canonicalJson(context.evidence.get(e.evidenceId)! as unknown as JsonValue) !== canonicalJson(e as unknown as JsonValue))) return rejected("validation", "capture evidence conflicts with supplied historical metadata");
  const revision = context.revisions.get(input.target.revisionId);
  if (revision?.sourceId !== input.source.sourceId) return rejected("validation", "capture source does not own revision");
  const gaps: ContextGap[] = [...(input.gaps ?? []), ...(revision?.gaps ?? [])];
  for (const evidence of input.evidence) {
    if (evidence.completeness === "missing") gaps.push(evidence.gap);
    else if (evidence.content.kind === "external") gaps.push({ code: "external-reference", severity: "warning", description: "External content may expire or become unreadable; it is not a durable historical snapshot.", canContinue: true });
  }
  if (!input.evidence.some(e => e.role === "primary" && e.completeness !== "missing" && e.content.kind !== "external")) gaps.push({ code: "missing-evidence", severity: "warning", description: "No durable primary evidence was captured.", canContinue: true });
  if (gaps.some(gap => gap.severity === "blocking" || !gap.canContinue)) return rejected("evidence-gap", "capture has blocking context gaps", { gaps });
  const uniqueGaps = [...new Map(gaps.map(gap => [`${gap.code}:${gap.severity}:${gap.description}`, gap])).values()];
  const annotation: Annotation = snapshot({
    annotationId: input.annotationId, projectId: input.projectId, reviewId: input.reviewId, target: input.target,
    body: input.body, evidenceIds: input.evidence.map(e => e.evidenceId), threadId: input.threadId,
    labels: input.labels ?? [], priority: input.priority, workflow: "draft", locationStatus: uniqueGaps.length ? "partial" : "captured",
    createdBy: input.createdBy, createdAt: input.createdAt, version: 1,
  });
  const valid = validateAnnotationGraph(annotation, { ...context, evidence: new Map([...context.evidence, ...input.evidence.map(e => [e.evidenceId, e] as const)]) });
  if (!valid.ok) return valid;
  return { ok: true, value: snapshot({ draftId: input.draftId, annotation, evidence: input.evidence, gaps: uniqueGaps, warnings: input.warnings ?? [], clientMutationId: input.clientMutationId }) };
}

/** @aiPurpose Prevents cross-project or invalid annotation relations. @aiUsage Supply both endpoint annotations from authorized reads. */
export function validateAnnotationRelation(relation: AnnotationRelation, from: Annotation, to: Annotation): DomainResult<true> {
  const parsed = parseContract("relation", relation);
  if (!parsed.ok) return parsed;
  if (relation.fromAnnotationId !== from.annotationId || relation.toAnnotationId !== to.annotationId || relation.projectId !== from.projectId || relation.projectId !== to.projectId) return rejected("validation", "relation endpoints must match identities and project");
  return { ok: true, value: true };
}
