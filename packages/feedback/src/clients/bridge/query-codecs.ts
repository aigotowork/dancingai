/** @aiPurpose Checks query DTOs missing from the canonical Core/Client parsers; it never owns domain operations or history/capture decoding. */
import * as C from "../../model/index.js";
import type { AttachmentStageKey, AttachmentStageState, ByteRepresentation, ExternalRecordKey, ExternalRecordLookup, ResourceMatch } from "../capture.js";
import type { AnnotationPage, ProjectClient } from "../index.js";
import type { BridgeScope } from "./contracts.js";
import { aliasCheck } from "../capture-boundary.js";
import { core, fail, list, nonempty, object, oneOf, positive, runCheck, text, variant, via } from "../boundary-checks.js";

/** @aiPurpose Checks a complete frozen historical identity. @aiUsage Reuse for both context and evidence requests; result decoding stays in the canonical history parser. */
export const frozenCheck = object({ annotationId: via(C.asAnnotationId), version: positive, targetRevisionId: via(C.asRevisionId) });
/** @aiPurpose Checks the canonical attachment key without accepting another operation. @aiUsage Compare scope separately and retain the original key after an interrupted stage. */
export const stageKeyCheck = object({ mutation: object({ projectId: via(C.asProjectId), actorId: via(C.asActorId), operation: oneOf("submitCapture"), clientMutationId: via(C.asClientMutationId) }), captureId: nonempty, evidenceKey: nonempty });
/** @aiPurpose Checks an unchanged external import identity. @aiUsage Do not normalize the provider, collection or external record fields. */
export const externalKeyCheck = object({ projectId: via(C.asProjectId), provider: nonempty, collection: nonempty, externalRecordId: nonempty });
/** @aiPurpose Checks project/actor ownership of an attachment identity. @aiUsage Shape validation precedes this scope comparison. */
export function checkStageScope(key: AttachmentStageKey, scope: BridgeScope): void {
  if (key.mutation.projectId !== scope.projectId || key.mutation.actorId !== scope.actor.actorId) fail("$.stageKey", "the bound project and actor");
}

const redactions = list(object({ rule: nonempty, appliedAt: via(C.asIsoDateTime) }, { summary: text }));
const representationCheck = object({
  byteLength: (value, path) => { if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) fail(path, "nonnegative safe byteLength"); },
  representation: core("byteRepresentation"), digest: object({ algorithm: oneOf("sha256"), value: (value, path) => { text(value, path); C.asByteDigest(`sha256:${value}`); } }),
  normalization: variant("kind", { none: object({ kind: oneOf("none") }), recorded: object({ kind: oneOf("recorded"), description: nonempty }) }), redactions,
});
const stageReceiptCheck = object({ stageKey: stageKeyCheck, stageId: nonempty, manifest: core("byteManifest"), expiresAt: via(C.asIsoDateTime), projectId: via(C.asProjectId), captureId: nonempty, evidenceKey: nonempty });

/** @aiPurpose Validates acquired typed bytes and their original representation facts. @aiUsage This is an effectful query; a failed wait requires original-stage-key inspection. */
export function parseStageRequest(input: unknown, scope: BridgeScope): C.DomainResult<Parameters<ProjectClient["stageAttachment"]>[0]> {
  return runCheck(input, (raw, path) => {
    object({ stageKey: stageKeyCheck, mediaType: nonempty, representation: representationCheck, bytes: (bytes, p) => { if (!(bytes instanceof Uint8Array)) fail(p, "Uint8Array"); } })(raw, path);
    const value = raw as Parameters<ProjectClient["stageAttachment"]>[0];
    checkStageScope(value.stageKey, scope);
    if (value.bytes.byteLength !== value.representation.byteLength) fail(path, "bytes matching the frozen representation length");
  }, false);
}

/** @aiPurpose Verifies stage state identity and receipt consistency without trusting a stage as a permanent blob ref. @aiUsage For an upload response, also compare its manifest to the frozen upload facts. */
export function parseStageState(input: unknown, key: AttachmentStageKey, representation?: ByteRepresentation, mediaType?: string): C.DomainResult<AttachmentStageState> {
  return runCheck(input, (raw, path) => {
    variant("status", {
      uploading: object({ status: oneOf("uploading"), stageKey: stageKeyCheck, expiresAt: via(C.asIsoDateTime) }),
      staged: object({ status: oneOf("staged"), receipt: stageReceiptCheck }),
      bound: object({ status: oneOf("bound"), receipt: stageReceiptCheck, ref: core("evidenceRef") }),
      expired: object({ status: oneOf("expired"), stageKey: stageKeyCheck, reason: text }),
      unavailable: object({ status: oneOf("unavailable"), stageKey: stageKeyCheck, reason: text }),
    })(raw, path);
    const value = raw as AttachmentStageState;
    const receipt = value.status === "staged" || value.status === "bound" ? value.receipt : undefined;
    const actual = receipt ? receipt.stageKey : (value as Exclude<AttachmentStageState, { status: "staged" | "bound" }>).stageKey;
    if (C.canonicalJson(actual) !== C.canonicalJson(key)) fail(path, "the original stage key");
    if (receipt && (receipt.projectId !== key.mutation.projectId || receipt.captureId !== key.captureId || receipt.evidenceKey !== key.evidenceKey)) fail(path, "receipt matching the original stage scope");
    if (receipt && representation) {
      const expected = { digest: C.asByteDigest(`sha256:${representation.digest.value}`), byteLength: representation.byteLength, mediaType: mediaType!, representation: representation.representation };
      if (C.canonicalJson(receipt.manifest) !== C.canonicalJson(expected)) fail(path, "receipt matching the uploaded manifest");
    }
  });
}

const bindingCheck = object({ key: (key, path) => aliasCheck({ key, expected: { kind: "absent" } }, path), version: positive });
const matchCheck = variant("status", {
  matched: object({ status: oneOf("matched"), resource: core("resourceRef"), basis: (value, path) => { if (!C.isJsonObject(value)) fail(path, "JSON object"); } }, { binding: bindingCheck }),
  unmatched: object({ status: oneOf("unmatched") }),
  insufficient: object({ status: oneOf("insufficient"), reason: text }),
  ambiguous: object({ status: oneOf("ambiguous"), candidates: list(core("resourceRef")), reason: text }),
  conflict: object({ status: oneOf("conflict"), candidates: list(core("resourceRef")), reason: text }),
});

/** @aiPurpose Checks preview matching and gaps in the bound project. @aiUsage Matching remains a Product decision; this decoder only verifies the returned DTO. */
export function parsePreview(input: unknown, scope: BridgeScope): C.DomainResult<{ readonly resource: ResourceMatch; readonly gaps: ReadonlyArray<C.ContextGap> }> {
  return runCheck(input, (raw, path) => {
    object({ resource: matchCheck, gaps: list(core("contextGap")) })(raw, path);
    const match = (raw as { resource: ResourceMatch }).resource;
    const resources = match.status === "matched" ? [match.resource] : match.status === "ambiguous" || match.status === "conflict" ? match.candidates : [];
    if (resources.some(resource => resource.projectId !== scope.projectId) || (match.status === "matched" && match.binding && match.binding.key.projectId !== scope.projectId)) fail(path, "matches in the bound project");
  });
}

/** @aiPurpose Preserves exact external-record lookup identity. @aiUsage Missing/unavailable states do not prove a command rolled back. */
export function parseExternalLookup(input: unknown, key: ExternalRecordKey): C.DomainResult<ExternalRecordLookup> {
  return runCheck(input, (raw, path) => {
    variant("status", {
      found: object({ status: oneOf("found"), key: externalKeyCheck, annotationId: via(C.asAnnotationId), importedVersion: positive, state: oneOf("active", "tombstone"), fingerprint: nonempty, signatureVersion: nonempty }),
      "not-found": object({ status: oneOf("not-found"), key: externalKeyCheck }),
      unavailable: object({ status: oneOf("unavailable"), key: externalKeyCheck, reason: text }),
    })(raw, path);
    if (C.canonicalJson((raw as ExternalRecordLookup).key) !== C.canonicalJson(key)) fail(path, "the original external record key");
  });
}

const workflows = { draft: true, submitted: true, "in-progress": true, "awaiting-verification": true, resolved: true, reopened: true, archived: true } satisfies Record<C.AnnotationWorkflow, true>;
/** @aiPurpose Checks a canonical bounded annotation query. @aiUsage A continuation keeps its original filter and snapshot/cursor tuple. */
export const annotationQueryCheck = object({ filter: object({}, { resourceId: via(C.asResourceId), reviewId: via(C.asReviewId), workflow: oneOf(...Object.keys(workflows)) }), pageSize: positive }, { page: object({ snapshotId: nonempty, cursor: nonempty }) });

/** @aiPurpose Reuse the canonical annotation query boundary in finite HTTP hosts. @aiUsage Host policy may impose a smaller page-size ceiling. */
export function parseAnnotationQuery(input: unknown): C.DomainResult<Parameters<ProjectClient["listAnnotations"]>[0]> {
  return runCheck(input, annotationQueryCheck);
}

/** @aiPurpose Checks page bounds, identity, scope, filter and frozen ordering. @aiUsage Provider expiry and cursor errors remain whole-query failures. */
export function parseAnnotationPage(input: unknown, request: Parameters<ProjectClient["listAnnotations"]>[0], scope: BridgeScope): C.DomainResult<AnnotationPage> {
  return runCheck(input, (raw, path) => {
    object({ snapshotId: nonempty, expiresAt: via(C.asIsoDateTime), items: list(core("annotation")), nextCursor: (value, p) => { if (value !== null) nonempty(value, p); } })(raw, path);
    const page = raw as AnnotationPage;
    if (request.page && (page.snapshotId !== request.page.snapshotId || page.nextCursor === request.page.cursor)) fail(path, "the original snapshot and an advancing cursor");
    if (page.items.length > request.pageSize || (page.nextCursor !== null && page.items.length === 0)) fail(path, "a bounded progressing page");
    const seen = new Set<C.AnnotationId>();
    let previous: C.Annotation | undefined;
    for (const annotation of page.items) {
      const filter = request.filter;
      if (annotation.projectId !== scope.projectId || seen.has(annotation.annotationId)) fail(path, "unique annotations in the bound project");
      if ((filter.resourceId && annotation.target.resourceId !== filter.resourceId) || (filter.reviewId && annotation.reviewId !== filter.reviewId) || (filter.workflow && annotation.workflow !== filter.workflow)) fail(path, "annotations matching the original filter");
      if (previous && (previous.createdAt > annotation.createdAt || (previous.createdAt === annotation.createdAt && previous.annotationId >= annotation.annotationId))) fail(path, "createdAt/annotationId ordering");
      seen.add(annotation.annotationId); previous = annotation;
    }
  });
}

/** @aiPurpose Validate an original upload key at a host boundary. @aiUsage Supply the bound project and full Actor; no upload is performed. */
export function parseAttachmentStageKey(input: unknown, scope: BridgeScope): C.DomainResult<AttachmentStageKey> {
  return runCheck(input, (raw, path) => {stageKeyCheck(raw, path); checkStageScope(raw as AttachmentStageKey, scope);});
}
