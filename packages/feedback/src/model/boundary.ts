/** @aiPurpose Parses canonical JSON values and command initial states without persistence or host effects. */
import { asIsoDateTime, isJsonObject, isJsonValue } from "./ids.js";
import { rejected, snapshot } from "./internal.js";
import { canonicalJson } from "./canonical-json.js";
import { asByteDigest } from "./integrity.js";
import type { ByteDigest, ByteManifest, ByteRepresentation } from "./integrity.js";
import type { InitializeProjectInput, ProjectInitialization, ListReviewsQuery, ListPacketsQuery, ReviewQueryPage, PacketQueryPage } from "./ports.js";
import type {
  ActorRef, Annotation, AnnotationRelation, AnnotationResolutionRecord, CaptureInput, ContextGap, DomainResult, Evidence, EvidenceReadResult,
  EvidenceRef, EvidenceSummary, JsonValue, Message, Packet, PacketItem, Project, Resolution,
  ResolutionCandidate, CandidateSelection, Resource, ResourceRef, Revision, Review, SourceConnection, SourceProfile, Target, Thread,
} from "./types.js";

type Check = (value: unknown, path: string) => void;
type Fields = Readonly<Record<string, Check>>;
const fail = (path: string, expected: string): never => { throw new TypeError(`${path}: expected ${expected}`); };
const text: Check = (value, path) => { if (typeof value !== "string") fail(path, "string"); };
const nonempty: Check = (value, path) => { if (typeof value !== "string" || !value.trim() || /[\u0000-\u001f]/.test(value)) fail(path, "nonempty string without control characters"); };
const nonblank: Check = (value, path) => { if (typeof value !== "string" || !value.trim()) fail(path, "nonblank text"); };
const number: Check = (value, path) => { if (typeof value !== "number" || !Number.isFinite(value)) fail(path, "finite number"); };
const nonnegative: Check = (value, path) => { number(value, path); if ((value as number) < 0) fail(path, "nonnegative number"); };
const integer: Check = (value, path) => { nonnegative(value, path); if (!Number.isSafeInteger(value)) fail(path, "nonnegative safe integer"); };
const positive: Check = (value, path) => { integer(value, path); if (value === 0) fail(path, "positive safe integer"); };
const bool: Check = (value, path) => { if (typeof value !== "boolean") fail(path, "boolean"); };
const timestamp: Check = (value, path) => { try { asIsoDateTime(value); } catch { fail(path, "ISO-8601 UTC instant"); } };
const json: Check = (value, path) => { if (!isJsonValue(value)) fail(path, "acyclic finite JSON value"); };
const jsonObject: Check = (value, path) => { if (!isJsonObject(value)) fail(path, "JSON object"); };
const digest: Check = (value, path) => { try { asByteDigest(value); } catch { fail(path, "sha256: followed by 64 lowercase hexadecimal digits"); } };
const oneOf = (...values: readonly string[]): Check => (value, path) => { if (!values.includes(value as string)) fail(path, values.join(" | ")); };
const list = (check: Check): Check => (value, path) => {
  if (!Array.isArray(value)) fail(path, "array");
  (value as unknown[]).forEach((item, index) => check(item, `${path}[${index}]`));
};
const uniqueList = (check: Check): Check => (value, path) => {
  list(check)(value, path);
  if (new Set(value as unknown[]).size !== (value as unknown[]).length) fail(path, "unique items");
};
const object = (required: Fields, optional: Fields = {}, refine?: (value: Record<string, unknown>, path: string) => void): Check => (value, path) => {
  if (!isJsonObject(value)) fail(path, "plain JSON object");
  const record = value as Record<string, unknown>;
  for (const [key, check] of Object.entries(required)) check(record[key], `${path}.${key}`);
  for (const [key, check] of Object.entries(optional)) if (Object.hasOwn(record, key)) check(record[key], `${path}.${key}`);
  for (const key of Object.keys(record)) if (!Object.hasOwn(required, key) && !Object.hasOwn(optional, key)) fail(`${path}.${key}`, "known field");
  refine?.(record, path);
};
const variant = (key: string, choices: Readonly<Record<string, Check>>): Check => (value, path) => {
  if (!isJsonObject(value)) fail(path, "object with discriminant");
  const tag = (value as Record<string, unknown>)[key];
  if (typeof tag !== "string" || !Object.hasOwn(choices, tag)) fail(`${path}.${key}`, Object.keys(choices).join(" | "));
  choices[tag as string]!(value, path);
};
const ordered = (start: string, end: string) => (value: Record<string, unknown>, path: string) => {
  if (value[start] !== undefined && value[end] !== undefined && (value[end] as number) < (value[start] as number)) fail(path, `${end} >= ${start}`);
};

const byteRepresentation = variant("kind", {
  binary: object({ kind: oneOf("binary") }),
  text: object({ kind: oneOf("text"), encoding: oneOf("utf-8", "utf-16le", "utf-16be"), newline: oneOf("lf", "crlf", "cr", "mixed", "none"), bom: bool }),
  json: object({ kind: oneOf("json"), encoding: oneOf("utf-8"), serialization: nonempty }),
});
const byteManifest = object({ digest, byteLength: integer, mediaType: nonempty, representation: byteRepresentation });

const actor = object({ actorId: nonempty, kind: oneOf("user", "agent", "system") }, { displayName: text });
const evidenceRef = object({ evidenceId: nonempty, revisionId: nonempty });
const viewport = object({ width: positive, height: positive }, { devicePixelRatio: (v, p) => { number(v, p); if ((v as number) <= 0) fail(p, "positive ratio"); }, scrollX: number, scrollY: number });
const rangeFields = { startLine: positive, endLine: positive };
const rangeOptional = { startColumn: positive, endColumn: positive };
const lineOrder = (v: Record<string, unknown>, p: string) => {
  if ((v.startColumn === undefined) !== (v.endColumn === undefined)) fail(p, "both columns or neither column");
  ordered("startLine", "endLine")(v, p);
  if (v.startLine === v.endLine) ordered("startColumn", "endColumn")(v, p);
};
const lineRange = object(rangeFields, rangeOptional, lineOrder);
const contextGap = object({
  code: oneOf("full-revision-unavailable", "screenshot-failed", "selector-missing", "external-reference", "redacted", "missing-evidence"),
  severity: oneOf("info", "warning", "blocking"), description: nonempty, canContinue: bool,
}, {}, (v, p) => { if (v.severity === "blocking" && v.canContinue) fail(p, "blocking gaps cannot continue"); });
const selectorType = oneOf("text-quote", "text-position", "line-range", "path", "diff-hunk", "dom", "rect", "fragment", "custom");
const targetKind = oneOf("whole-resource", "text", "diff", "element", "region", "time-range", "custom");
const selector = variant("type", {
  "text-quote": object({ type: oneOf("text-quote"), exact: nonblank }, { prefix: text, suffix: text }),
  "text-position": object({ type: oneOf("text-position"), start: integer, end: integer, unit: oneOf("utf16", "codepoint") }, {}, ordered("start", "end")),
  "line-range": object({ type: oneOf("line-range"), ...rangeFields }, { ...rangeOptional, side: oneOf("base", "head", "single") }, lineOrder),
  path: object({ type: oneOf("path"), path: nonempty }, { commit: nonempty, side: oneOf("base", "head") }),
  "diff-hunk": object({ type: oneOf("diff-hunk"), hunk: nonblank }, { oldRange: lineRange, newRange: lineRange, oldPath: nonempty, newPath: nonempty }),
  dom: object({ type: oneOf("dom") }, { css: nonempty, xpath: nonempty, testId: nonempty, role: nonempty, textQuote: nonempty }, (v, p) => { if (Object.keys(v).length < 2) fail(p, "at least one DOM locator"); }),
  rect: object({ type: oneOf("rect"), x: number, y: number, width: nonnegative, height: nonnegative, coordinate: oneOf("viewport-css-px", "document-css-px", "image-px") }),
  fragment: object({ type: oneOf("fragment"), value: nonempty }, { conformsTo: nonempty }),
  custom: object({ type: oneOf("custom"), provider: nonempty, value: json }),
});
const sourceProfile = object({
  sourceType: nonempty, version: nonempty, targetKinds: uniqueList(targetKind), selectorTypes: uniqueList(selectorType),
  evidenceKinds: uniqueList(oneOf("inline-text", "blob", "structured", "external")), canResolve: bool, canCaptureFullRevision: bool,
}, { limits: object({}, { maxInlineBytes: integer, maxAttachmentBytes: integer }) });
const sourceConnection = object({ sourceId: nonempty, projectId: nonempty, sourceType: nonempty, sourceVersion: nonempty, label: nonempty, externalIdentity: nonempty, profile: sourceProfile, status: oneOf("active", "revoked", "offline"), createdAt: timestamp }, {}, (v, p) => {
  if (v.sourceType !== (v.profile as Record<string, unknown>).sourceType) fail(p, "sourceType matching profile");
});
const sourceRegistration: Check = (value, path) => {
  sourceConnection(value, path);
  if ((value as SourceConnection).status !== "active") fail(path, "active source registration");
};
const resourceFields = { projectId: nonempty, resourceId: nonempty, kind: oneOf("file", "web-page", "image", "design", "pdf", "log", "other"), canonicalKey: nonempty, label: nonempty, aliases: list(object({ sourceId: nonempty, value: nonempty })) };
const resourceRef = object(resourceFields);
const resource = object({ ...resourceFields, createdAt: timestamp }, { updatedAt: timestamp });
const identity = variant("kind", {
  file: object({ kind: oneOf("file"), workspaceId: nonempty, relativePath: nonempty, dirtyState: oneOf("clean", "modified", "untracked", "unknown"), contentRef: evidenceRef }),
  git: object({ kind: oneOf("git"), repository: nonempty, path: nonempty }, { base: nonempty, head: nonempty, side: oneOf("base", "head", "working-tree", "index"), commit: nonempty }),
  web: object({ kind: oneOf("web"), url: nonempty, loadedAt: timestamp }, { canonicalUrl: nonempty, title: text, viewport, routeState: jsonObject, buildId: nonempty }),
  snapshot: object({ kind: oneOf("snapshot"), snapshotRef: evidenceRef, mediaType: nonempty }),
  other: object({ kind: oneOf("other"), provider: nonempty, attributes: jsonObject }, { externalId: nonempty }),
});
const revision = object({ revisionId: nonempty, resourceId: nonempty, capturedAt: timestamp, sourceId: nonempty, identity, availability: oneOf("available", "partial", "unavailable"), gaps: list(contextGap) }, { contentDigest: digest, sizeBytes: integer, parentRevisionIds: uniqueList(nonempty) }, (v, p) => {
  if (v.availability !== "available" && (v.gaps as unknown[]).length === 0) fail(p, "explicit gaps for unavailable or partial revision");
  const id = v.identity as Record<string, unknown>;
  const ref = (id.contentRef ?? id.snapshotRef) as Record<string, unknown> | undefined;
  if (ref && ref.revisionId !== v.revisionId) fail(p, "evidence reference belonging to this revision");
  if ((v.parentRevisionIds as unknown[] | undefined)?.includes(v.revisionId)) fail(p, "distinct parent revision");
});
const target = object({ targetId: nonempty, resourceId: nonempty, revisionId: nonempty, kind: targetKind, selectors: list(selector), sourceCapabilities: uniqueList(nonempty) }, { capturedLabel: nonempty }, (v, p) => {
  if (v.kind !== "whole-resource" && (v.selectors as unknown[]).length === 0) fail(p, "selectors for a fragment target");
  if ((v.selectors as Array<Record<string, unknown>>).some(s => s.type === "custom") && !v.capturedLabel) fail(p, "human label for custom selector");
});
const content = variant("kind", {
  "inline-text": object({ kind: oneOf("inline-text"), text }, { start: integer, end: integer }, ordered("start", "end")),
  blob: object({ kind: oneOf("blob"), blobRef: nonempty, byteLength: integer }),
  structured: object({ kind: oneOf("structured"), value: json }),
  external: object({ kind: oneOf("external"), uri: nonempty }, { expiresAt: timestamp }),
});
const evidenceRole = oneOf("primary", "context", "visual", "environment", "operation");
const completeness = oneOf("complete", "bounded", "missing");
const summaryFields = { evidenceId: nonempty, revisionId: nonempty, role: evidenceRole, mediaType: nonempty, completeness };
const missingFields = { ...summaryFields, completeness: oneOf("missing"), gap: contextGap };
const presentFields = { ...summaryFields, completeness: oneOf("complete", "bounded") };
const evidence = variant("completeness", {
  missing: object({ ...missingFields, capturedAt: timestamp }, { redactions: list(object({ rule: nonempty, appliedAt: timestamp }, { summary: nonblank })) }),
  complete: object({ ...presentFields, content, capturedAt: timestamp }, { digest, redactions: list(object({ rule: nonempty, appliedAt: timestamp }, { summary: nonblank })) }),
  bounded: object({ ...presentFields, content, capturedAt: timestamp }, { digest, redactions: list(object({ rule: nonempty, appliedAt: timestamp }, { summary: nonblank })) }),
});
const evidenceSummary = variant("completeness", {
  missing: object(missingFields), complete: object(presentFields, { digest }), bounded: object(presentFields, { digest }),
});
const body = object({ bodyVersionId: nonempty, text: nonblank, createdAt: timestamp, createdBy: actor }, { template: object({ templateId: nonempty, templateVersion: nonempty, fields: jsonObject }) });
const annotation = object({
  annotationId: nonempty, projectId: nonempty, target, body, evidenceIds: uniqueList(nonempty), threadId: nonempty, labels: uniqueList(nonempty),
  workflow: oneOf("draft", "submitted", "in-progress", "awaiting-verification", "resolved", "reopened", "archived"),
  locationStatus: oneOf("captured", "partial", "stale", "ambiguous", "unsupported"), createdBy: actor, createdAt: timestamp, version: positive,
}, { reviewId: nonempty, priority: oneOf("low", "normal", "high", "critical"), supersedes: nonempty });
const message = object({ messageId: nonempty, threadId: nonempty, author: actor, kind: oneOf("comment", "ai-response", "processing-note", "system"), text: nonblank, createdAt: timestamp }, { evidenceIds: uniqueList(nonempty), inReplyTo: nonempty, basedOn: list(object({ packetId: nonempty, annotationVersion: positive })) });
const thread = object({ threadId: nonempty, projectId: nonempty, annotationId: nonempty, messages: list(message), version: positive }, {}, (v, p) => {
  const messages = v.messages as Message[];
  if (messages.some(m => m.threadId !== v.threadId)) fail(p, "messages in this thread");
  if (new Set(messages.map(m => m.messageId)).size !== messages.length) fail(p, "unique message IDs");
  if (messages.some((m, i) => i > 0 && Date.parse(m.createdAt) < Date.parse(messages[i - 1]!.createdAt))) fail(p, "chronological messages");
});
const frozen = object({ annotationId: nonempty, version: positive, targetRevisionId: nonempty });
const review = object({ reviewId: nonempty, projectId: nonempty, title: nonempty, status: oneOf("draft", "submitted", "closed", "archived"), annotationIds: uniqueList(nonempty), createdAt: timestamp, createdBy: actor, version: positive }, { submittedAt: timestamp, submittedBy: actor, submittedSnapshot: list(frozen) }, (v, p) => {
  const submitted = v.submittedSnapshot as Array<Record<string, unknown>> | undefined;
  if ((v.status === "submitted" || v.status === "closed") && (v.annotationIds as unknown[]).length === 0) fail(p, "nonempty submitted review");
  if (v.status === "draft" && (submitted || v.submittedAt || v.submittedBy)) fail(p, "no submission snapshot on draft");
  if ((v.status === "submitted" || v.status === "closed") && (!submitted || !v.submittedAt || !v.submittedBy)) fail(p, "submission fields on submitted/closed review");
  if ((submitted || v.submittedAt || v.submittedBy) && (!submitted || !v.submittedAt || !v.submittedBy)) fail(p, "complete submission metadata");
  if (submitted && (JSON.stringify(submitted.map(a => a.annotationId)) !== JSON.stringify(v.annotationIds))) fail(p, "ordered snapshot matching review membership");
});
const candidate = object({
  candidateId: nonempty, label: nonempty, resourceId: nonempty, revisionId: nonempty, locators: list(selector),
  reasons: list(object({ selectorType, reason: nonblank }, { score: (v, p) => { nonnegative(v, p); if ((v as number) > 1) fail(p, "score <= 1"); } })),
}, {}, (v, p) => {
  const locators = v.locators as Array<Record<string, unknown>>;
  const reasons = v.reasons as Array<Record<string, unknown>>;
  if (!locators.length || !reasons.length) fail(p, "nonempty locators and matching reasons");
  if (reasons.some(reason => !locators.some(locator => locator.type === reason.selectorType))) fail(p, "reason refers to a candidate locator type");
});
const candidateSelection = object({ resolutionId: nonempty, candidateId: nonempty });
const resolution = object({ resolutionId: nonempty, targetId: nonempty, status: oneOf("exact", "candidate", "ambiguous", "not-found", "unsupported", "not-attempted"), candidates: list(candidate), resolvedAt: timestamp, resolverSourceId: nonempty }, { requestedRevisionId: nonempty, resolvedRevisionId: nonempty }, (v, p) => {
  const candidates = v.candidates as ResolutionCandidate[];
  const n = candidates.length;
  if (((v.status === "exact" || v.status === "candidate") && n !== 1) || (v.status === "ambiguous" && n < 2) || (["not-found", "unsupported", "not-attempted"].includes(v.status as string) && n !== 0)) fail(p, "candidate cardinality matching resolution status");
  if (new Set(candidates.map(c => c.candidateId)).size !== n) fail(p, "unique attempt-local candidate IDs");
  if (new Set(candidates.map(c => c.label)).size !== n) fail(p, "distinguishable candidate labels");
  const locations = candidates.map(c => canonicalJson({ resourceId: c.resourceId, revisionId: c.revisionId, locators: c.locators.map(l => canonicalJson(l as unknown as JsonValue)).sort() }));
  if (new Set(locations).size !== n) fail(p, "distinct complete candidate landing points");
  if (n > 0 && (!v.resolvedRevisionId || candidates.some(c => c.revisionId !== v.resolvedRevisionId))) fail(p, "candidate revisions matching resolvedRevisionId");
  if (new Set(candidates.map(c => c.resourceId)).size > 1) fail(p, "one observed resource per attempt");
  if (n > 0 && v.requestedRevisionId && v.requestedRevisionId !== v.resolvedRevisionId) fail(p, "requested and observed revision consistency");
});
const packetGap = object({ code: oneOf("evidence-unavailable", "permission-denied", "annotation-unavailable", "packet-expired"), description: nonempty, blocking: bool }, { itemId: nonempty, evidenceIds: uniqueList(nonempty) });
const packet = object({ packetId: nonempty, projectId: nonempty, itemIds: uniqueList(nonempty), createdAt: timestamp, sourceSnapshot: list(frozen), schemaVersion: nonempty, readPolicy: oneOf("embedded-evidence", "on-demand-evidence", "hybrid") }, { reviewId: nonempty, expiresAt: timestamp, gaps: list(packetGap) }, (v, p) => {
  if (new Set((v.sourceSnapshot as Array<Record<string, unknown>>).map(a => a.annotationId)).size !== (v.sourceSnapshot as unknown[]).length) fail(p, "unique annotation snapshot membership");
  if ((v.itemIds as unknown[]).length !== (v.sourceSnapshot as unknown[]).length) fail(p, "one snapshot per packet item");
  if (v.expiresAt && Date.parse(v.expiresAt as string) <= Date.parse(v.createdAt as string)) fail(p, "expiry after creation");
});
const packetItem = object({ itemId: nonempty, annotation, thread: list(message), target, evidence: list(evidenceSummary) }, { resolution }, (v, p) => {
  const a = v.annotation as Annotation;
  if (canonicalJson(a.target as unknown as JsonValue) !== canonicalJson(v.target as JsonValue)) fail(p, "packet target matching annotation target");
  if ((v.thread as Message[]).some(m => m.threadId !== a.threadId)) fail(p, "packet thread matching annotation");
});
const queryPageSize: Check = (value, path) => { positive(value, path); if ((value as number) > 1000) fail(path, "pageSize between 1 and 1000"); };
const queryContinuation = object({ snapshotId: nonempty, cursor: nonempty });
const listReviewsQuery = object({ pageSize: queryPageSize }, { page: queryContinuation });
const listPacketsQuery = object({ pageSize: queryPageSize }, { page: queryContinuation, reviewId: nonempty });
const discoveryPage = (item: Check, idField: string): Check => object({
  snapshotId: nonempty, expiresAt: timestamp, items: list(item), nextCursor: (value, path) => { if (value !== null) nonempty(value, path); },
}, {}, (value, path) => {
  const items = value.items as Array<Record<string, unknown>>;
  if (items.length > 1000 || (value.nextCursor !== null && items.length === 0)) fail(path, "a bounded progressing page");
  const ids = new Set<unknown>();
  let previous: Record<string, unknown> | undefined;
  for (const item of items) {
    if (ids.has(item[idField])) fail(path, "unique catalogue entries");
    if (previous && ((previous.createdAt as string) > (item.createdAt as string) || (previous.createdAt === item.createdAt && (previous[idField] as string) >= (item[idField] as string)))) fail(path, `createdAt/${idField} ordering`);
    ids.add(item[idField]); previous = item;
  }
});
const reviewQueryPage = discoveryPage(review, "reviewId"), packetQueryPage = discoveryPage(packet, "packetId");
const authority = variant("kind", {
  human: object({ kind: oneOf("human") }),
  "project-policy": object({ kind: oneOf("project-policy"), policyId: nonempty, decisionId: nonempty }),
});
const resolutionRecord = object({ resolutionRecordId: nonempty, annotationId: nonempty, outcome: oneOf("verified", "reopened"), summary: nonempty, evidenceIds: uniqueList(nonempty), actor, createdAt: timestamp }, { authority }, (v, p) => {
  if (v.outcome === "verified" && !v.authority) fail(p, "explicit verification authority");
  if ((v.authority as Record<string, unknown> | undefined)?.kind === "human" && (v.actor as ActorRef).kind !== "user") fail(p, "user actor for human verification");
});
const relation = object({ relationId: nonempty, projectId: nonempty, fromAnnotationId: nonempty, toAnnotationId: nonempty, kind: oneOf("related", "duplicates", "blocks", "derived-from"), createdBy: actor, createdAt: timestamp }, {}, (v, p) => { if (v.fromAnnotationId === v.toAnnotationId) fail(p, "distinct relation endpoints"); });
const project = object({ projectId: nonempty, name: nonempty, members: list(object({ actor, role: nonempty })), sourceIds: uniqueList(nonempty), resourceIds: uniqueList(nonempty), createdBy: actor, createdAt: timestamp }, { description: text });

const projectInitialization = object({ project, source: sourceConnection, review }, {}, (v, p) => {
  const initialProject = v.project as Project;
  const initialSource = v.source as SourceConnection;
  const initialReview = v.review as Review;
  if (initialSource.projectId !== initialProject.projectId || initialReview.projectId !== initialProject.projectId) fail(p, "one project scope for all initialization objects");
  if (initialProject.sourceIds.length !== 1 || initialProject.sourceIds[0] !== initialSource.sourceId || initialProject.resourceIds.length !== 0) fail(p, "exactly the configured source and no initial resources");
  if (initialSource.status !== "active") fail(p, "active initial source");
  if (initialReview.status !== "draft" || initialReview.version !== 1 || initialReview.annotationIds.length !== 0) fail(p, "empty initial draft Review at version 1");
  if (initialProject.createdAt !== initialSource.createdAt || initialProject.createdAt !== initialReview.createdAt) fail(p, "one fixed initialization timestamp");
  if (initialProject.createdBy.actorId !== initialReview.createdBy.actorId || initialProject.createdBy.kind !== initialReview.createdBy.kind) fail(p, "the same creator identity for project and Review");
});
const initializeProjectInput = object({
  key: object({ projectId: nonempty, actorId: nonempty, operation: oneOf("initializeProject"), clientMutationId: nonempty }),
  initialization: projectInitialization,
}, {}, (v, p) => {
  const input = v as InitializeProjectInput;
  if (input.key.projectId !== input.initialization.project.projectId || input.key.actorId !== input.initialization.project.createdBy.actorId) fail(p, "initialization scope and creator matching the mutation key");
});

const captureInput = object({
  draftId: nonempty, annotationId: nonempty, threadId: nonempty, projectId: nonempty, target, body,
  evidence: list(evidence), createdBy: actor, createdAt: timestamp, clientMutationId: nonempty,
  source: object({ sourceId: nonempty, sourceType: nonempty, sourceVersion: nonempty, capabilities: uniqueList(nonempty) }),
}, { reviewId: nonempty, labels: uniqueList(nonempty), priority: oneOf("low", "normal", "high", "critical"), gaps: list(contextGap), warnings: list(nonblank) });
const evidenceReadResult = variant("status", {
  available: object({ status: oneOf("available"), ref: evidenceRef, content }),
  unavailable: object({ status: oneOf("unavailable"), ref: evidenceRef, description: nonblank }),
  forbidden: object({ status: oneOf("forbidden"), ref: evidenceRef, description: nonblank }),
});

/**
 * @aiPurpose Maps boundary contract names to validated domain values.
 * @aiUsage Select the value kind passed to `parseContract` and receive its branded type.
 */
export type DomainContracts = {
  listReviewsQuery: ListReviewsQuery; listPacketsQuery: ListPacketsQuery; reviewQueryPage: ReviewQueryPage; packetQueryPage: PacketQueryPage;
  projectInitialization: ProjectInitialization; initializeProjectInput: InitializeProjectInput;
  byteDigest: ByteDigest; byteManifest: ByteManifest; byteRepresentation: ByteRepresentation;
  captureInput: CaptureInput; contextGap: ContextGap; evidenceReadResult: EvidenceReadResult;
  resolutionCandidate: ResolutionCandidate; candidateSelection: CandidateSelection;
  actor: ActorRef; project: Project; sourceProfile: SourceProfile; sourceConnection: SourceConnection; sourceRegistration: SourceConnection;
  resource: Resource; resourceRef: ResourceRef; revision: Revision; target: Target; evidenceRef: EvidenceRef;
  evidence: Evidence; evidenceSummary: EvidenceSummary; annotation: Annotation; message: Message;
  thread: Thread; review: Review; packet: Packet; packetItem: PacketItem; resolution: Resolution;
  resolutionRecord: AnnotationResolutionRecord; relation: AnnotationRelation;
};
const checks: Record<keyof DomainContracts, Check> = {
  listReviewsQuery, listPacketsQuery, reviewQueryPage, packetQueryPage,
  projectInitialization, initializeProjectInput,
  byteDigest: digest, byteManifest, byteRepresentation,
  resolutionCandidate: candidate, candidateSelection, captureInput, contextGap, evidenceReadResult, actor, project, sourceProfile, sourceConnection, sourceRegistration, resource, resourceRef, revision, target, evidenceRef,
  evidence, evidenceSummary, annotation, message, thread, review, packet, packetItem, resolution, resolutionRecord, relation,
};

/**
 * @aiPurpose Rejects malformed JSON, unknown fields and invalid domain value shapes at module boundaries.
 * @aiUsage Call with untrusted deserialized data, then validate cross-entity ownership with the graph functions.
 */
export function parseContract<K extends keyof DomainContracts>(kind: K, value: unknown): DomainResult<DomainContracts[K]> {
  try {
    checks[kind](value, kind);
    return { ok: true, value: snapshot(value) as DomainContracts[K] };
  } catch (error) {
    return rejected("validation", error instanceof Error ? error.message : "invalid contract input", { contract: kind } as JsonValue);
  }
}
