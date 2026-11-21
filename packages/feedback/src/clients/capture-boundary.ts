import * as C from "../model/index.js";
import type { CaptureGraph, SubmitCapture, CaptureSubmission } from "./capture.js";
import { object, list, oneOf, text, nonempty, finite, natural, positive, json, jsonObject, via, core, variant, runCheck, fail, type Check } from "./boundary-checks.js";

const time = via(C.asIsoDateTime);
const strings = list(nonempty);
const redactions = list(object({ rule: nonempty, appliedAt: time }, { summary: text }));
const gaps = list(core("contextGap"));
const nonnegative: Check = (value, path) => { finite(value, path); if ((value as number) < 0) fail(path, "nonnegative number"); };
const lineFields = { startLine: positive, endLine: positive };
const lineColumns = { startColumn: positive, endColumn: positive };
const lineOrder: Check = (value, path) => {
  const v = value as Record<string, number>;
  if (v.endLine! < v.startLine! || (v.startColumn === undefined) !== (v.endColumn === undefined)) fail(path, "ordered range with both or neither columns");
  if (v.startLine === v.endLine && v.startColumn !== undefined && v.endColumn! < v.startColumn) fail(path, "ordered half-open columns");
};
const lineRange: Check = (value, path) => { object(lineFields, lineColumns)(value, path); lineOrder(value, path); };
const selector = variant("type", {
  "text-quote": object({ type: oneOf("text-quote"), exact: text }, { prefix: text, suffix: text }),
  "text-position": (value, path) => {
    object({ type: oneOf("text-position"), start: natural, end: natural, unit: oneOf("utf16", "codepoint") })(value, path);
    const v = value as { start: number; end: number };
    if (v.end < v.start) fail(path, "ordered half-open offsets");
  },
  "line-range": (value, path) => { object({ type: oneOf("line-range"), ...lineFields }, { ...lineColumns, side: oneOf("base", "head", "single") })(value, path); lineOrder(value, path); },
  path: object({ type: oneOf("path"), path: nonempty }, { commit: nonempty, side: oneOf("base", "head") }),
  "diff-hunk": object({ type: oneOf("diff-hunk"), hunk: text }, { oldRange: lineRange, newRange: lineRange, oldPath: nonempty, newPath: nonempty }),
  dom: object({ type: oneOf("dom") }, { css: nonempty, xpath: nonempty, testId: nonempty, role: nonempty, textQuote: text }),
  rect: object({ type: oneOf("rect"), x: finite, y: finite, width: nonnegative, height: nonnegative, coordinate: oneOf("viewport-css-px", "document-css-px", "image-px") }),
  fragment: object({ type: oneOf("fragment"), value: nonempty }, { conformsTo: nonempty }),
  custom: object({ type: oneOf("custom"), provider: nonempty, value: json }),
} satisfies Record<C.Selector["type"], Check>);

const identity = variant("kind", {
  file: object({ kind: oneOf("file"), workspaceId: nonempty, relativePath: nonempty, dirtyState: oneOf("clean", "modified", "untracked", "unknown"), contentEvidenceKey: nonempty }),
  snapshot: object({ kind: oneOf("snapshot"), snapshotEvidenceKey: nonempty, mediaType: nonempty }),
  git: object({ kind: oneOf("git"), repository: nonempty, path: nonempty }, { base: nonempty, head: nonempty, side: oneOf("base", "head", "working-tree", "index"), commit: nonempty }),
  web: object({ kind: oneOf("web"), url: nonempty, loadedAt: time }, { canonicalUrl: nonempty, title: text, viewport: object({ width: nonnegative, height: nonnegative }, { devicePixelRatio: nonnegative, scrollX: finite, scrollY: finite }), routeState: jsonObject, buildId: nonempty }),
  other: object({ kind: oneOf("other"), provider: nonempty, attributes: jsonObject }, { externalId: nonempty }),
} satisfies Record<C.RevisionIdentity["kind"], Check>);
const revision = object({ revisionKey: nonempty, capturedAt: time, identity, availability: oneOf("available", "partial", "unavailable"), gaps }, { contentDigest: via(C.asByteDigest), sizeBytes: natural, parentRevisionKeys: strings });
const inlineContent = variant("kind", {
  "inline-text": (value, path) => {
    object({ kind: oneOf("inline-text"), text }, { start: natural, end: natural })(value, path);
    const v = value as { start?: number; end?: number };
    if (v.start !== undefined && v.end !== undefined && v.end < v.start) fail(path, "ordered content offsets");
  },
  structured: object({ kind: oneOf("structured"), value: json }),
  external: object({ kind: oneOf("external"), uri: nonempty }, { expiresAt: time }),
});
const bytes = object({ byteLength: natural, representation: core("byteRepresentation"), digest: object({ algorithm: oneOf("sha256"), value: (value, path) => { text(value, path); C.asByteDigest(`sha256:${value}`); } }), normalization: variant("kind", { none: object({ kind: oneOf("none") }), recorded: object({ kind: oneOf("recorded"), description: nonempty }) }), redactions });
const evidenceFields = { evidenceKey: nonempty, revisionKey: nonempty, role: oneOf("primary", "context", "visual", "environment", "operation"), mediaType: nonempty, capturedAt: time };
const evidence = variant("state", {
  missing: object({ ...evidenceFields, state: oneOf("missing"), gap: core("contextGap") }, { redactions }),
  inline: object({ ...evidenceFields, state: oneOf("inline"), completeness: oneOf("complete", "bounded"), content: inlineContent }, { redactions, digest: via(C.asByteDigest) }),
  acquired: object({ ...evidenceFields, state: oneOf("acquired"), completeness: oneOf("complete", "bounded"), bytes }, { redactions }),
});
const resourceKinds = oneOf("file", "web-page", "image", "design", "pdf", "log", "other");
const graphShape = object({
  captureId: nonempty,
  source: object({ sourceId: via(C.asSourceId), sourceType: nonempty, sourceVersion: nonempty, capabilities: strings }),
  resourceHint: object({ kind: resourceKinds, label: text, sourceId: via(C.asSourceId), addresses: list(object({ value: text, kind: oneOf("path", "url", "external"), redactions })) }, { knownResourceId: via(C.asResourceId), stableSourceIdentity: nonempty }),
  revisions: list(revision),
  target: object({ revisionKey: nonempty, kind: oneOf("whole-resource", "text", "diff", "element", "region", "time-range", "custom"), selectors: list(selector), sourceCapabilities: strings }, { capturedLabel: text }),
  evidence: list(evidence), gaps,
}, { textRepresentation: object({ evidenceKey: nonempty, unit: oneOf("utf16", "codepoint"), description: text }) });

function graphCheck(input: unknown, path: string): void {
  graphShape(input, path);
  const graph = input as CaptureGraph;
  const revisions = new Map(graph.revisions.map(value => [value.revisionKey, value]));
  const evidence = new Map(graph.evidence.map(value => [value.evidenceKey, value]));
  if (revisions.size !== graph.revisions.length || evidence.size !== graph.evidence.length) fail(path, "unique local graph keys");
  if (!revisions.has(graph.target.revisionKey)) fail(path, "target revision in graph");
  if (graph.resourceHint.sourceId !== graph.source.sourceId) fail(path, "matching source hint");
  for (const value of graph.evidence) if (!revisions.has(value.revisionKey)) fail(path, "evidence revision in graph");
  for (const value of graph.revisions) {
    if ((value.parentRevisionKeys ?? []).some(key => key === value.revisionKey || !revisions.has(key))) fail(path, "graph-local parent revision");
    const key = value.identity.kind === "file" ? value.identity.contentEvidenceKey : value.identity.kind === "snapshot" ? value.identity.snapshotEvidenceKey : undefined;
    if (key && evidence.get(key)?.revisionKey !== value.revisionKey) fail(path, "same-revision content evidence key");
  }
  if (graph.textRepresentation && !evidence.has(graph.textRepresentation.evidenceKey)) fail(path, "text representation evidence in graph");
}

/** @aiPurpose Validates the actual local-key capture DTO without assigning canonical IDs. @aiUsage Product must still normalize and authoritatively validate the resulting graph. */
export function parseCaptureGraph(input: unknown): C.DomainResult<CaptureGraph> { return runCheck(input, graphCheck); }

/** @aiPurpose Checks Client body input reused by capture and body edits. @aiUsage This internal shape does not allocate a body version or author. */
export const bodyCheck: Check = object({ text }, { template: object({ templateId: nonempty, templateVersion: nonempty, fields: jsonObject }) });

/** @aiPurpose Checks an exact alias precondition using Core key fields. @aiUsage A bound claim compares its owner/version; it is not Resource.version. */
const aliasKey = object({ projectId: via(C.asProjectId), sourceId: via(C.asSourceId), policyNamespace: nonempty, policyVersion: nonempty, identityKey: nonempty });
/** @aiPurpose Checks the versioned alias claim carried by a write. @aiUsage Existing resource selection instead carries the observed key/version pair. */
export const aliasCheck: Check = object({
  key: aliasKey,
  expected: variant("kind", { absent: object({ kind: oneOf("absent") }), bound: object({ kind: oneOf("bound"), resourceId: via(C.asResourceId), version: positive }) }),
});

const mutationKey = object({ projectId: via(C.asProjectId), actorId: via(C.asActorId), operation: oneOf("submitCapture"), clientMutationId: via(C.asClientMutationId) });
const stage = object({ stageKey: object({ mutation: mutationKey, captureId: nonempty, evidenceKey: nonempty }), stageId: nonempty, manifest: core("byteManifest"), expiresAt: time, projectId: via(C.asProjectId), captureId: nonempty, evidenceKey: nonempty });
const externalKey = object({ projectId: via(C.asProjectId), provider: nonempty, collection: nonempty, externalRecordId: nonempty });
const times: Check = (input, path) => { jsonObject(input, path); for (const [key, value] of Object.entries(input as Record<string, unknown>)) if (value !== null) time(value, `${path}.${key}`); };
const external = object({ key: externalKey, signatureProfile: oneOf("external-import/1"), mappingVersion: nonempty, provenance: jsonObject, resourceIdentity: jsonObject, upstreamCaptureTimes: object({ revisions: times, evidence: times }) });
const choice = variant("kind", { existing: object({ kind: oneOf("existing"), resourceId: via(C.asResourceId) }, { binding: object({ key: aliasKey, version: positive }) }), "create-new": object({ kind: oneOf("create-new") }) });

/** @aiPurpose Validates a complete capture command before dispatch. @aiUsage Receipt structure and graph bindings are checked; actual stage readiness and access remain authoritative provider decisions. */
export const submitCaptureCheck: Check = (input, path) => {
  object({ graph: graphCheck, resourceChoice: choice, body: bodyCheck, stages: list(stage), acceptedMissingEvidenceKeys: strings, acceptedGaps: gaps, clientMutationId: via(C.asClientMutationId) }, { reviewId: via(C.asReviewId), labels: list(text), priority: oneOf("low", "normal", "high", "critical"), external })(input, path);
  const request = input as SubmitCapture & { clientMutationId: C.ClientMutationId };
  const acquired = new Map(request.graph.evidence.filter(value => value.state === "acquired").map(value => [value.evidenceKey, value]));
  const seen = new Set<string>();
  for (const receipt of request.stages) {
    const value = acquired.get(receipt.evidenceKey);
    const key = receipt.stageKey;
    if (!value || seen.has(receipt.evidenceKey) || receipt.captureId !== request.graph.captureId || key.captureId !== receipt.captureId || key.evidenceKey !== receipt.evidenceKey || key.mutation.projectId !== receipt.projectId || key.mutation.clientMutationId !== request.clientMutationId) fail(path, "one matching stage per acquired evidence");
    seen.add(receipt.evidenceKey);
    if (receipt.manifest.mediaType !== value.mediaType || receipt.manifest.byteLength !== value.bytes.byteLength || receipt.manifest.digest !== `sha256:${value.bytes.digest.value}` || C.canonicalJson(receipt.manifest.representation) !== C.canonicalJson(value.bytes.representation)) fail(path, "stage manifest matching frozen capture facts");
  }
  // Product checks that every required stage is actually ready, using the canonical application error.
  if (request.acceptedMissingEvidenceKeys.some(key => !request.graph.evidence.some(value => value.evidenceKey === key && value.state === "missing"))) fail(path, "explicit captured-missing evidence key");
  if (request.external) {
    for (const [map, keys] of [[request.external.upstreamCaptureTimes.revisions, request.graph.revisions.map(value => value.revisionKey)], [request.external.upstreamCaptureTimes.evidence, request.graph.evidence.map(value => value.evidenceKey)]] as const) {
      if (Object.keys(map).length !== keys.length || keys.some(key => !Object.hasOwn(map, key))) fail(path, "complete exact upstream timestamp key map");
    }
  }
};

/** @aiPurpose Validates the complete canonical capture value returned in a command receipt. @aiUsage It checks scope/identity links without replacing Product's authoritative commit. */
export const captureSubmissionCheck: Check = (input, path) => {
  const draft = object({ draftId: nonempty, annotation: core("annotation"), evidence: list(core("evidence")), gaps, warnings: list(text), clientMutationId: via(C.asClientMutationId) });
  object({ disposition: oneOf("created", "reused"), capture: object({ resource: core("resource"), revisions: list(core("revision")), draft, revisionBindings: list(object({ revisionKey: nonempty, revisionId: via(C.asRevisionId) })), evidenceBindings: list(object({ evidenceKey: nonempty, ref: core("evidenceRef") }, { stageId: nonempty })) }), gaps })(input, path);
  const { capture } = input as CaptureSubmission;
  const revisionIds = new Set(capture.revisions.map(value => value.revisionId));
  if (capture.draft.annotation.projectId !== capture.resource.projectId || capture.draft.annotation.target.resourceId !== capture.resource.resourceId || capture.revisions.some(value => value.resourceId !== capture.resource.resourceId)) fail(path, "one canonical capture scope");
  if (capture.revisionBindings.some(value => !revisionIds.has(value.revisionId)) || capture.evidenceBindings.some(value => !capture.draft.evidence.some(e => e.evidenceId === value.ref.evidenceId && e.revisionId === value.ref.revisionId))) fail(path, "canonical bindings resolving inside capture");
};
