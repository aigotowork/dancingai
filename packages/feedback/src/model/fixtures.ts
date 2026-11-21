import {
  asActorId, asAnnotationId, asBodyVersionId, asClientMutationId, asEvidenceId, asIsoDateTime,
  asPacketId, asProjectId, asResourceId, asReviewId, asRevisionId, asSourceId, asTargetId, asThreadId,
} from "./ids.js";
import { snapshot } from "./internal.js";
import type {
  ActorRef, CaptureInput, ContextGap, Evidence, Project, Resolution, Resource, Revision,
  Review, SourceConnection, SourceProfile, Target, Thread, ValidationContext,
} from "./types.js";

const capturedAt = asIsoDateTime("2026-09-22T01:00:00.000Z");
const projectId = asProjectId("fixture-project");
const actor: ActorRef = { actorId: asActorId("fixture-user"), kind: "user", displayName: "Fixture author" };
const sourceIds = [asSourceId("fixture-editor"), asSourceId("fixture-git"), asSourceId("fixture-browser")];
const resourceIds = [asResourceId("fixture-unsaved-file"), asResourceId("fixture-deleted-file"), asResourceId("fixture-dynamic-page")];
const project: Project = { projectId, name: "Gate A synthetic project", members: [{ actor, role: "member" }], sourceIds, resourceIds, createdBy: actor, createdAt: capturedAt };

/** @aiPurpose Defines one portable capture fixture with declared expectations and limits. @aiUsage Convert its input through adapters while preserving expected domain invariants. */
export type CaptureFixture = {
  readonly id: string;
  readonly input: { readonly project: Project; readonly source: SourceConnection; readonly resource: Resource; readonly revision: Revision; readonly capture: CaptureInput };
  readonly expected: { readonly workflow: "draft"; readonly locationStatus: "captured" | "partial"; readonly invariant: string };
  readonly resolution?: Resolution;
  readonly observedRevision?: Revision;
  readonly limitations: ReadonlyArray<string>;
};

function source(id: SourceConnection["sourceId"], type: string, profile: Omit<SourceProfile, "sourceType" | "version">): SourceConnection {
  return { sourceId: id, projectId, sourceType: type, sourceVersion: "fixture-1", label: type, externalIdentity: `fixture:${type}`, profile: { ...profile, sourceType: type, version: "fixture-1" }, status: "active", createdAt: capturedAt };
}
function capture(id: string, source: SourceConnection, target: Target, evidence: ReadonlyArray<Evidence>, body: string): CaptureInput {
  return {
    draftId: `draft-${id}`, annotationId: asAnnotationId(`annotation-${id}`), threadId: asThreadId(`thread-${id}`), projectId,
    target, body: { bodyVersionId: asBodyVersionId(`body-${id}-1`), text: body, createdAt: capturedAt, createdBy: actor }, evidence,
    createdBy: actor, createdAt: capturedAt, source: { sourceId: source.sourceId, sourceType: source.sourceType, sourceVersion: source.sourceVersion, capabilities: target.sourceCapabilities },
    clientMutationId: asClientMutationId(`capture-${id}`),
  };
}
function emptyThread(input: CaptureInput): Thread {
  return { threadId: input.threadId, projectId: input.projectId, annotationId: input.annotationId, messages: [], version: 1 };
}

const editor = source(sourceIds[0]!, "editor-fixture", { targetKinds: ["text"], selectorTypes: ["text-quote", "line-range"], evidenceKinds: ["inline-text"], canResolve: true, canCaptureFullRevision: true });
const unsavedRevisionId = asRevisionId("revision-buffer-v2");
const bufferEvidenceId = asEvidenceId("evidence-unsaved-buffer");
const unsavedResource: Resource = { projectId, resourceId: resourceIds[0]!, kind: "file", canonicalKey: "fixture-workspace:src/total.ts", label: "src/total.ts", aliases: [{ sourceId: editor.sourceId, value: "src/total.ts" }], createdAt: capturedAt };
const unsavedRevision: Revision = { revisionId: unsavedRevisionId, resourceId: unsavedResource.resourceId, sourceId: editor.sourceId, capturedAt, identity: { kind: "file", workspaceId: "fixture-workspace", relativePath: "src/total.ts", dirtyState: "modified", contentRef: { evidenceId: bufferEvidenceId, revisionId: unsavedRevisionId } }, availability: "available", gaps: [] };
const unsavedTarget: Target = { targetId: asTargetId("target-unsaved"), resourceId: unsavedResource.resourceId, revisionId: unsavedRevisionId, kind: "text", selectors: [{ type: "text-quote", exact: "const total = 2;" }, { type: "line-range", startLine: 1, endLine: 1, side: "single" }], capturedLabel: "Unsaved total", sourceCapabilities: ["buffer", "text"] };
const unsavedEvidence: Evidence[] = [{ evidenceId: bufferEvidenceId, revisionId: unsavedRevisionId, role: "primary", mediaType: "text/typescript", content: { kind: "inline-text", text: "const total = 2;\n" }, completeness: "complete", capturedAt }];

/** @aiPurpose Supplies an unsaved editor buffer that differs from disk. @aiUsage Assert that capture preserves the modified buffer, never a disk reread. */
export const unsavedFileFixture: CaptureFixture & { readonly diskText: string } = snapshot({
  id: "unsaved-file", diskText: "const total = 1;\n",
  input: { project, source: editor, resource: unsavedResource, revision: unsavedRevision, capture: capture("unsaved", editor, unsavedTarget, unsavedEvidence, "Keep this change from the unsaved buffer.") },
  expected: { workflow: "draft", locationStatus: "captured", invariant: "Evidence equals the modified editor buffer and differs from disk." },
  limitations: ["Synthetic buffer facts only; no editor document lifecycle or disk adapter is executed."],
});

const git = source(sourceIds[1]!, "git-fixture", { targetKinds: ["diff"], selectorTypes: ["diff-hunk", "path", "line-range", "text-quote"], evidenceKinds: ["inline-text"], canResolve: true, canCaptureFullRevision: false });
const deletedRevisionId = asRevisionId("revision-deleted-base");
const deletedResource: Resource = { projectId, resourceId: resourceIds[1]!, kind: "file", canonicalKey: "fixture-repository:src/legacy.ts", label: "src/legacy.ts (deleted)", aliases: [{ sourceId: git.sourceId, value: "src/legacy.ts" }], createdAt: capturedAt };
const deletedGap: ContextGap = { code: "full-revision-unavailable", severity: "warning", description: "Only the deleted hunk and its selected base-side lines were captured.", canContinue: true };
const deletedRevision: Revision = { revisionId: deletedRevisionId, resourceId: deletedResource.resourceId, sourceId: git.sourceId, capturedAt, identity: { kind: "git", repository: "fixture-repository", base: "fixture-base-commit", head: "fixture-head-commit", side: "base", path: "src/legacy.ts" }, availability: "partial", gaps: [deletedGap] };
const hunk = "@@ -1,2 +0,0 @@\n-export function legacy() {\n-  return 42;\n";
const deletedTarget: Target = { targetId: asTargetId("target-deleted"), resourceId: deletedResource.resourceId, revisionId: deletedRevisionId, kind: "diff", selectors: [{ type: "path", path: "src/legacy.ts", commit: "fixture-base-commit", side: "base" }, { type: "diff-hunk", hunk, oldRange: { startLine: 1, endLine: 2 }, oldPath: "src/legacy.ts", newPath: "/dev/null" }, { type: "line-range", startLine: 1, endLine: 2, side: "base" }], capturedLabel: "Deleted legacy implementation", sourceCapabilities: ["git-diff", "base-side"] };
const deletedEvidence: Evidence[] = [{ evidenceId: asEvidenceId("evidence-deleted-hunk"), revisionId: deletedRevisionId, role: "primary", mediaType: "text/x-diff", content: { kind: "inline-text", text: hunk }, completeness: "bounded", capturedAt }];

/** @aiPurpose Supplies a deleted base-side Git hunk and a later not-found locator fact. @aiUsage Assert that not-found makes location stale while retaining original evidence/workflow. */
export const deletedDiffFixture: CaptureFixture = snapshot({
  id: "git-deletion", input: { project, source: git, resource: deletedResource, revision: deletedRevision, capture: capture("deleted", git, deletedTarget, deletedEvidence, "Confirm this removed behavior is no longer required.") },
  expected: { workflow: "draft", locationStatus: "partial", invariant: "Base/head, side, old path, hunk and original lines survive current deletion." },
  resolution: { resolutionId: "locate-deleted-current", targetId: deletedTarget.targetId, requestedRevisionId: asRevisionId("revision-deleted-head"), status: "not-found", candidates: [], resolvedAt: capturedAt, resolverSourceId: git.sourceId },
  observedRevision: { ...deletedRevision, revisionId: asRevisionId("revision-deleted-head"), identity: { ...deletedRevision.identity, kind: "git", repository: "fixture-repository", base: "fixture-base-commit", head: "fixture-head-commit", side: "head", path: "src/legacy.ts" }, availability: "unavailable", gaps: [{ code: "full-revision-unavailable", severity: "warning", description: "File was deleted at head; only historical base evidence remains.", canContinue: true }] },
  limitations: ["Commit IDs are synthetic; no Git process runs and no real repository is loaded.", "Full base revision is deliberately absent and reported as a gap."],
});

const browser = source(sourceIds[2]!, "browser-fixture", { targetKinds: ["element"], selectorTypes: ["dom", "text-quote", "rect"], evidenceKinds: ["inline-text", "structured", "blob"], canResolve: true, canCaptureFullRevision: false });
const pageRevisionId = asRevisionId("revision-dynamic-page");
const pageResource: Resource = { projectId, resourceId: resourceIds[2]!, kind: "web-page", canonicalKey: "https://fixture.invalid/orders", label: "Dynamic orders", aliases: [{ sourceId: browser.sourceId, value: "https://fixture.invalid/orders?page=2" }], createdAt: capturedAt };
const pageGap: ContextGap = { code: "full-revision-unavailable", severity: "warning", description: "Only selected text and environment were captured; full DOM is absent.", canContinue: true };
const screenshotGap: ContextGap = { code: "screenshot-failed", severity: "warning", description: "Screenshot capture was denied; no image bytes exist.", canContinue: true };
const pageRevision: Revision = { revisionId: pageRevisionId, resourceId: pageResource.resourceId, sourceId: browser.sourceId, capturedAt, identity: { kind: "web", url: "https://fixture.invalid/orders?page=2", canonicalUrl: "https://fixture.invalid/orders", loadedAt: capturedAt, viewport: { width: 1200, height: 800, devicePixelRatio: 2, scrollX: 0, scrollY: 200 }, routeState: { page: 2 }, buildId: "fixture-build" }, availability: "partial", gaps: [pageGap, screenshotGap] };
const pageTarget: Target = { targetId: asTargetId("target-dynamic-row"), resourceId: pageResource.resourceId, revisionId: pageRevisionId, kind: "element", selectors: [{ type: "dom", testId: "order-row", role: "button", textQuote: "Review" }, { type: "text-quote", exact: "Review" }, { type: "rect", x: 10, y: 50, width: 200, height: 40, coordinate: "viewport-css-px" }], capturedLabel: "Review action in repeated order list", sourceCapabilities: ["dom", "text", "viewport"] };
const pageEvidence: Evidence[] = [
  { evidenceId: asEvidenceId("evidence-page-text"), revisionId: pageRevisionId, role: "primary", mediaType: "text/plain", content: { kind: "inline-text", text: "Order #42 — Review" }, completeness: "bounded", capturedAt },
  { evidenceId: asEvidenceId("evidence-page-environment"), revisionId: pageRevisionId, role: "environment", mediaType: "application/json", content: { kind: "structured", value: { route: "/orders", page: 2, viewport: { width: 1200, height: 800 }, scrollY: 200 } }, completeness: "complete", capturedAt },
  { evidenceId: asEvidenceId("evidence-missing-screenshot"), revisionId: pageRevisionId, role: "visual", mediaType: "image/png", completeness: "missing", gap: screenshotGap, capturedAt },
];

/** @aiPurpose Supplies repeated dynamic elements and a capture-time screenshot failure. @aiUsage Keep text/body despite missing visual evidence; never auto-select one ambiguous candidate. */
export const dynamicElementFixture: CaptureFixture = snapshot<CaptureFixture>({
  id: "dynamic-element", input: { project, source: browser, resource: pageResource, revision: pageRevision, capture: capture("page", browser, pageTarget, pageEvidence, "The Review action is ambiguous after list reordering.") },
  expected: { workflow: "draft", locationStatus: "partial", invariant: "Two complete candidates remain ambiguous and missing screenshot has neither content nor digest." },
  resolution: { resolutionId: "locate-dynamic-row", targetId: pageTarget.targetId, requestedRevisionId: asRevisionId("revision-page-reordered"), resolvedRevisionId: asRevisionId("revision-page-reordered"), status: "ambiguous", candidates: [
    { candidateId: "row-A", label: "Order 41: Review", resourceId: pageResource.resourceId, revisionId: asRevisionId("revision-page-reordered"), locators: [{ type: "dom", testId: "order-row", css: "[data-order-id='41'] button" }, { type: "text-quote", exact: "Review" }], reasons: [{ selectorType: "dom", score: 0.8, reason: "Repeated component with order 41 scope" }, { selectorType: "text-quote", reason: "Matching action label" }] },
    { candidateId: "row-B", label: "Order 42: Review", resourceId: pageResource.resourceId, revisionId: asRevisionId("revision-page-reordered"), locators: [{ type: "dom", testId: "order-row", css: "[data-order-id='42'] button" }, { type: "text-quote", exact: "Review" }], reasons: [{ selectorType: "dom", score: 0.8, reason: "Repeated component with order 42 scope" }, { selectorType: "text-quote", reason: "Matching action label" }] },
  ], resolvedAt: capturedAt, resolverSourceId: browser.sourceId },
  observedRevision: { ...pageRevision, revisionId: asRevisionId("revision-page-reordered") },
  limitations: ["No DOM, browser or screenshot SDK executes.", "Core selection checks immutable attempt IDs only; Sources must check document/generation validity before Open."],
});

/** @aiPurpose Supplies a cross-source review and stable IDs for a historical Packet walkthrough. @aiUsage Submit the ordered capture drafts first, then use the post-submit returned annotations. */
export const crossSourceReviewFixture = snapshot({
  id: "cross-source-review-packet",
  input: {
    captures: [unsavedFileFixture, deletedDiffFixture, dynamicElementFixture],
    review: { reviewId: asReviewId("review-cross-source"), projectId, title: "Cross-source acceptance", status: "draft", annotationIds: [unsavedFileFixture.input.capture.annotationId, deletedDiffFixture.input.capture.annotationId, dynamicElementFixture.input.capture.annotationId], createdBy: actor, createdAt: capturedAt, version: 1 } satisfies Review,
    threads: [emptyThread(unsavedFileFixture.input.capture), emptyThread(deletedDiffFixture.input.capture), emptyThread(dynamicElementFixture.input.capture)],
    packetId: asPacketId("packet-cross-source"), actor, createdAt: capturedAt,
    submitMutationId: asClientMutationId("submit-cross-source"), packetMutationId: asClientMutationId("packet-cross-source"),
  },
  expected: { memberCount: 3, submittedAnnotationVersion: 2, submittedReviewVersion: 2, missingVisualEvidenceCount: 1, invariant: "Order, post-submit annotation versions and target revisions are frozen; later draft/message writes do not enter this Packet." },
  limitations: ["Pure write sets only; actual database transactions, permission engines, byte reads and multi-process retry behavior require adapter tests."],
});

/** @aiPurpose Constructs authoritative graph maps from the synthetic capture inputs. @aiUsage Pass this context to Core validation; adapters may convert the serialized input independently. */
export function fixtureContext(fixtures: ReadonlyArray<CaptureFixture> = crossSourceReviewFixture.input.captures): ValidationContext {
  return {
    project,
    resources: new Map(fixtures.map(f => [f.input.resource.resourceId, f.input.resource])),
    revisions: new Map(fixtures.map(f => [f.input.revision.revisionId, f.input.revision])),
    evidence: new Map(fixtures.flatMap(f => f.input.capture.evidence.map(e => [e.evidenceId, e] as const))),
  };
}

const editorObservedId = asRevisionId("revision-buffer-later");
const editorObserved: Revision = {
  ...unsavedRevision, revisionId: editorObservedId,
  identity: { kind: "file", workspaceId: "fixture-workspace", relativePath: "src/total.ts", dirtyState: "modified", contentRef: { evidenceId: asEvidenceId("evidence-later-buffer"), revisionId: editorObservedId } },
  availability: "partial", gaps: [{ code: "full-revision-unavailable", severity: "warning", description: "Candidate fixture includes selected line observations, not full current buffer bytes.", canContinue: true }],
};

/** @aiPurpose Supplies complete duplicate text candidates for a source-independent file/editor selection check. @aiUsage Choose line-B by attempt-local ID after list reordering; no editor Open is performed. */
export const editorCandidateFixture = snapshot({
  id: "editor-candidate-choice", target: unsavedTarget, observedRevision: editorObserved,
  selection: { resolutionId: "locate-editor-duplicate", candidateId: "line-B" },
  resolution: {
    resolutionId: "locate-editor-duplicate", targetId: unsavedTarget.targetId, requestedRevisionId: editorObservedId, resolvedRevisionId: editorObservedId,
    status: "ambiguous", resolvedAt: capturedAt, resolverSourceId: editor.sourceId,
    candidates: [
      { candidateId: "line-A", label: "src/total.ts:12", resourceId: unsavedResource.resourceId, revisionId: editorObservedId, locators: [{ type: "line-range", startLine: 12, endLine: 12, side: "single" }], reasons: [{ selectorType: "line-range", reason: "First matching statement after edits", score: 0.7 }] },
      { candidateId: "line-B", label: "src/total.ts:24", resourceId: unsavedResource.resourceId, revisionId: editorObservedId, locators: [{ type: "line-range", startLine: 24, endLine: 24, side: "single" }], reasons: [{ selectorType: "line-range", reason: "Second matching statement after edits", score: 0.7 }] },
    ],
  } satisfies Resolution,
  expected: { selectedLine: 24, unchangedWorkflow: "draft", unchangedTargetRevisionId: unsavedRevisionId },
  limitations: ["Synthetic canonical revision; no buffer generation/host handle is validated and no editor is opened."],
});

/** @aiPurpose Supplies exact emoji/CRLF coordinate expectations shared with Sources (D-008). @aiUsage Core validates fields; Sources must verify host/text-length mappings against the same representation. */
export const textCoordinateFixture = snapshot({
  id: "utf16-crlf-coordinates",
  text: "A😀B\r\nC😀D\r\n",
  representation: { encoding: "UTF-16 code units", newline: "CRLF preserved" },
  cases: [
    { name: "first-emoji", lineRange: { startLine: 1, startColumn: 2, endLine: 1, endColumn: 4 }, textPosition: { type: "text-position", start: 1, end: 3, unit: "utf16" }, expectedText: "😀" },
    { name: "cross-line-exclusive-column-one", lineRange: { startLine: 1, startColumn: 2, endLine: 2, endColumn: 1 }, textPosition: { type: "text-position", start: 1, end: 6, unit: "utf16" }, expectedText: "😀B\r\n" },
  ],
  wholeLines: { startLine: 1, endLine: 2 },
  codepointPosition: { type: "text-position", start: 1, end: 2, unit: "codepoint" },
  invalidRanges: [{ startLine: 1, startColumn: 2, endLine: 1 }, { startLine: 1, endLine: 1, endColumn: 4 }],
  limitations: ["This is a fixed representation, not a VSCode/DOM converter. Core cannot validate actual text length or surrogate boundaries from range numbers alone."],
});

const headContextRevision: Revision = {
  ...deletedRevision, revisionId: asRevisionId("revision-head-context"),
  identity: { kind: "git", repository: "fixture-repository", base: "fixture-base-commit", head: "fixture-head-commit", side: "head", path: "src/legacy.ts" },
  parentRevisionIds: [deletedRevision.revisionId],
};
const headContextEvidence: Evidence = {
  evidenceId: asEvidenceId("evidence-head-context"), revisionId: headContextRevision.revisionId,
  role: "context", mediaType: "text/plain", completeness: "bounded", capturedAt,
  content: { kind: "inline-text", text: "// Head-side replacement context was captured.\n" },
};

/** @aiPurpose Supplies the D-009 base-target/head-context graph with preserved evidence provenance. @aiUsage Supply both revisions and the same Resource/project explicitly; application graph persistence remains I-014. */
export const headContextGraphFixture = snapshot({
  id: "base-target-head-context", resource: deletedResource, revisions: [deletedRevision, headContextRevision],
  capture: { ...deletedDiffFixture.input.capture, evidence: [...deletedEvidence, headContextEvidence] },
  expected: { workflow: "draft", locationStatus: "partial", invariant: "Keep base Target and head context on their own revisions under one Resource/project." },
  limitations: ["Domain graph only; I-014 attachment staging, upload, graph persistence and Storage recovery remain external."],
});

/** @aiPurpose Exposes real synthetic frozen-byte vectors. @aiUsage Verify manifests with test-only hashing; no runtime byte acquisition is supplied. */
export { byteIntegrityFixtures } from "./integrity-fixtures.js";
