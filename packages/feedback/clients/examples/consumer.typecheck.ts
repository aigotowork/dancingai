import type * as C from "../../src/model/index.js";
import { asClientMutationId, asByteDigest, canonicalJson, parseContract } from "../../src/model/index.js";
import { headContextGraphFixture, crossSourceReviewFixture, textCoordinateFixture } from "../../src/model/fixtures.js";
import type { AttachmentStageKey, ByteRepresentation, CaptureGraph, ClientError, CommandRequest, CommandResult, ExternalRecordKey, PacketAgentClient, PacketPage, PacketSlot, ProjectClient, QueryResult, ResourceChoice, RevisionFact } from "../../src/clients/index.js";

// Consumer examples only: these functions are compiled, never connected to a service.
const fixture = headContextGraphFixture;
const localRevisionKey = (id: C.RevisionId): string => `local:${id}`;
const localEvidenceKey = (id: C.EvidenceId): string => `local:${id}`;

function revisionFact(revision: C.Revision): RevisionFact {
  const { identity, revisionId, resourceId: _resource, sourceId: _source, parentRevisionIds, ...facts } = revision;
  const mapped = identity.kind === "file" ? { kind: identity.kind, workspaceId: identity.workspaceId, relativePath: identity.relativePath, dirtyState: identity.dirtyState, contentEvidenceKey: localEvidenceKey(identity.contentRef.evidenceId) }
    : identity.kind === "snapshot" ? { kind: identity.kind, mediaType: identity.mediaType, snapshotEvidenceKey: localEvidenceKey(identity.snapshotRef.evidenceId) }
    : identity;
  return { ...facts, revisionKey: localRevisionKey(revisionId), identity: mapped, ...(parentRevisionIds ? { parentRevisionKeys: parentRevisionIds.map(localRevisionKey) } : {}) };
}

const { targetId: _target, resourceId: _resource, revisionId, ...target } = fixture.capture.target;
const graph: CaptureGraph = {
  captureId: "client-cross-revision-example",
  source: fixture.capture.source,
  resourceHint: { sourceId: fixture.capture.source.sourceId, kind: fixture.resource.kind, label: fixture.resource.label, knownResourceId: fixture.resource.resourceId, addresses: [] },
  revisions: fixture.revisions.map(revisionFact),
  target: { ...target, revisionKey: localRevisionKey(revisionId) },
  evidence: fixture.capture.evidence.map(evidence => {
    const common = { evidenceKey: localEvidenceKey(evidence.evidenceId), revisionKey: localRevisionKey(evidence.revisionId), role: evidence.role, mediaType: evidence.mediaType, capturedAt: evidence.capturedAt, ...(evidence.redactions ? { redactions: evidence.redactions } : {}) };
    if (evidence.completeness === "missing") return { ...common, state: "missing" as const, gap: evidence.gap };
    if (evidence.content.kind === "blob") throw new Error("This fixture adapter requires real bytes/staging for blobs");
    return { ...common, state: "inline" as const, completeness: evidence.completeness, content: evidence.content, ...(evidence.digest ? { digest: evidence.digest } : {}) };
  }),
  gaps: [...(fixture.capture.gaps ?? []), ...fixture.revisions.flatMap(revision => revision.gaps)],
};

/** @aiPurpose Demonstrates normal CLI submission and same-record re-import at the Client boundary. @aiUsage Compile only; Product must supply actual identity choice and durable external comparison. */
export async function cliReimport(client: ProjectClient, resourceChoice: ResourceChoice) {
  const external: ExternalRecordKey = { projectId: client.projectId, provider: "fixture-cli", collection: "review-records", externalRecordId: "base-head-1" };
  const request: CommandRequest<"submitCapture"> = {
    clientMutationId: asClientMutationId("example-import-1"), graph,
    resourceChoice,
    body: { text: fixture.capture.body.text }, stages: [], acceptedMissingEvidenceKeys: [], acceptedGaps: graph.gaps,
    external: {
      key: external, signatureProfile: "external-import/1", mappingVersion: "example-mapping/1",
      provenance: { provider: "fixture-cli", collection: "review-records", sourceFormat: "fixture/1" },
      resourceIdentity: { repository: "fixture-repository", path: "src/legacy.ts" },
      // This import variant has no upstream timestamps; graph capturedAt is an observation, not a substitute.
      upstreamCaptureTimes: { revisions: Object.fromEntries(graph.revisions.map(value => [value.revisionKey, null])), evidence: Object.fromEntries(graph.evidence.map(value => [value.evidenceKey, null])) },
    },
  };
  const first = await client.submitCapture(request);
  if (first.status !== "committed") return first;
  // A distinct import operation keeps the durable external key, not the old mutation ID.
  const next = await client.submitCapture({ ...request, clientMutationId: asClientMutationId("example-import-2") });
  // Provider requirement: same semantic content => reused; changed body => external-record-conflict.
  const changed = await client.submitCapture({ ...request, body: { text: "An explicit changed upstream record" }, clientMutationId: asClientMutationId("example-import-changed") });
  return { first: first.receipt.value, next, changed, durable: await client.lookupExternalRecord(external) };
}

/** @aiPurpose Demonstrates conservative VSCode unknown-outcome recovery without recapturing. @aiUsage A found receipt confirms the original write; absence/expiry without durable identity stays unresolved. */
export async function recoverUnknown(client: ProjectClient, original: CommandRequest<"submitCapture">, outcome: CommandResult<"submitCapture">) {
  if (outcome.status !== "unknown") return outcome;
  const query = await client.lookupReceipt(outcome.key);
  if (!query.ok) return { state: "unresolved" as const, original, error: query.error };
  if (query.value.status === "found") return { state: "confirmed" as const, capture: query.value.receipt.value };
  if (original.external) return { state: "reconcile-external" as const, original, binding: await client.lookupExternalRecord(original.external.key) };
  // No retry with a fresh key; a missing receipt does not prove rollback.
  return { state: "unresolved" as const, original, receiptStatus: query.value.status };
}

/** @aiPurpose Demonstrates acquired-byte upload recovery as distinct from capture-time absence. @aiUsage Keep these frozen bytes and stage key; only a staged/bound response can support submit. */
export async function acquiredBytes(client: ProjectClient, bytes: Uint8Array, representation: ByteRepresentation) {
  const stageKey: AttachmentStageKey = { mutation: { projectId: client.projectId, actorId: client.actor.actorId, operation: "submitCapture", clientMutationId: asClientMutationId("example-with-attachment") }, captureId: graph.captureId, evidenceKey: "visual" };
  const stage = await client.stageAttachment({ stageKey, mediaType: "image/png", representation, bytes });
  if (!stage.ok) return { state: "upload-unconfirmed" as const, bytes, stageKey, lookup: await client.getAttachmentStage(stageKey) };
  if (stage.value.status !== "staged" && stage.value.status !== "bound") return { state: "not-ready" as const, bytes, observed: stage.value };
  return { state: "ready-for-authoritative-submit" as const, receipt: stage.value.receipt };
}

/** @aiPurpose Demonstrates fixed Packet pagination with explicit item gaps. @aiUsage Compile only; verify returned snapshot, offset and each slot against the original manifest. */
export async function readAllPacketSlots(client: PacketAgentClient, packetId: C.PacketId) {
  const manifest = await client.readPacket(packetId);
  if (!manifest.ok) return manifest; // packet-expired/permission-denied stops all reads.
  const pages: PacketPage[] = [];
  let cursor: string | undefined;
  let offset = 0;
  do {
    const page = await client.readPacketItems({ packetId, pageSize: 2, ...(cursor ? { cursor } : {}) });
    if (!page.ok) return page; // Restart only the same still-valid Packet after cursor expiry.
    const value = page.value;
    if (value.snapshotId !== packetId || value.startIndex !== offset || value.slots.some((slot, i) => slot.itemId !== manifest.value.itemIds[offset + i])) throw new Error("Invalid fixed Packet page");
    if (value.nextCursor !== null && value.slots.length === 0) throw new Error("Non-advancing page");
    pages.push(value);
    offset += value.slots.length;
    cursor = value.nextCursor ?? undefined;
  } while (cursor !== undefined);
  if (offset !== manifest.value.itemIds.length) throw new Error("Packet page omitted fixed slots");
  return { ok: true as const, pages };
}

/** @aiPurpose Demonstrates explicit member versions, old Packet reply basis and human verification calls. @aiUsage Receipts must confirm each stage before callers advance; this example runs no provider. */
export async function reviewAndPacket(client: ProjectClient, observedMembers: ReadonlyArray<C.FrozenAnnotation>) {
  const review = crossSourceReviewFixture.input.review;
  const submit = await client.submitReview({ reviewId: review.reviewId, expectedVersion: review.version, observedMembers, clientMutationId: asClientMutationId("example-review-submit") });
  if (submit.status !== "committed") return submit;
  // Real provider must return post-submit annotation versions; later body edits cannot rewrite them.
  return client.createPacket({ reviewId: submit.receipt.value.review.reviewId, readPolicy: "on-demand-evidence", clientMutationId: asClientMutationId("example-packet-create") });
}

/** @aiPurpose Demonstrates a reply based on a fixed historical item with current thread concurrency. @aiUsage The provider validates basis annotationVersion against the Packet; version-conflict requires caller intervention. */
export async function reply(client: PacketAgentClient, item: C.PacketItem, packetId: C.PacketId) {
  const current = await client.getThread(item.annotation.threadId);
  if (!current.ok) return current;
  return client.appendMessage({ threadId: current.value.threadId, expectedVersion: current.value.version, kind: "ai-response", text: "Suggested correction, awaiting human review.", basis: { packetId, itemId: item.itemId, annotationVersion: item.annotation.version }, clientMutationId: asClientMutationId("example-reply") });
}

/** @aiPurpose Demonstrates explicit human verification separate from an AI response. @aiUsage Pass the current awaiting-verification version; client actor must be a user under the initial policy. */
export async function verify(client: ProjectClient, annotation: C.Annotation) {
  return client.recordResolution({ annotationId: annotation.annotationId, expectedVersion: annotation.version, outcome: "verified", summary: "Human confirmed the change against the cited evidence.", evidenceIds: annotation.evidenceIds, clientMutationId: asClientMutationId("example-human-verify") });
}

/** @aiPurpose Demonstrates an on-demand evidence read anchored to a fixed Packet item. @aiUsage Unavailable content preserves the item's original summary and revision reference. */
export async function evidence(client: PacketAgentClient, packetId: C.PacketId, item: C.PacketItem) {
  const summary = item.evidence[0];
  if (!summary) return { status: "no-evidence" as const };
  return client.readEvidence({ packetId, itemId: item.itemId, ref: { evidenceId: summary.evidenceId, revisionId: summary.revisionId } });
}

/** @aiPurpose Expresses the accepted two-page Packet protocol and its distinct failure owners. @aiUsage Compile only using already-frozen first/last items; the absent middle item keeps its original manifest position. */
export function fixedPacketProtocol(packet: C.Packet, first: C.PacketItem, last: C.PacketItem) {
  const [firstId, missingId, lastId] = packet.itemIds;
  if (!firstId || !missingId || !lastId || packet.itemIds.length !== 3 || first.itemId !== firstId || last.itemId !== lastId) throw new Error("This consumer trace requires exactly three fixed slots");
  const firstPage: PacketPage = {
    packetId: packet.packetId, snapshotId: packet.packetId, startIndex: 0,
    slots: [
      { status: "item", itemId: firstId, item: first, gaps: [] },
      { status: "gap", itemId: missingId, gaps: [{ itemId: missingId, code: "annotation-unavailable", description: "The exact historical member is unavailable", blocking: true }] },
    ],
    nextCursor: "fixture-second-page",
  };
  const lastPage: PacketPage = { packetId: packet.packetId, snapshotId: packet.packetId, startIndex: 2, slots: [{ status: "item", itemId: lastId, item: last, gaps: [] }], nextCursor: null };
  const wrongCursorScope: QueryResult<PacketPage> = { ok: false, error: { kind: "application", code: "query-cursor-invalid", message: "Cursor belongs to another Packet or actor scope", retryable: false, details: { scope: "packet" } } };
  const expiredCursor: QueryResult<PacketPage> = { ok: false, error: { kind: "application", code: "query-snapshot-expired", message: "Restart this still-valid Packet explicitly", retryable: false, details: { packetId: packet.packetId } } };
  const expiredPacket: QueryResult<PacketPage> = { ok: false, error: { kind: "domain", error: { code: "packet-expired", message: "No content is returned for the expired Packet", retryable: false } } };
  const metadataOutage: QueryResult<PacketPage> = { ok: false, error: { kind: "provider", code: "unavailable", message: "Metadata cannot be read; this is not three missing items", retryable: true } };
  return { firstPage, lastPage, wrongCursorScope, expiredCursor, expiredPacket, metadataOutage };
}

/** @aiPurpose Demonstrates that later edits and mismatched evidence do not alter fixed Packet reads. @aiUsage Compile only; the application must reject a reference outside the item instead of reading a different item or latest evidence. */
export async function oldPacketAfterEdit(client: ProjectClient, packetId: C.PacketId, frozenItem: C.PacketItem, currentAnnotation: C.Annotation, refOutsideItem: C.EvidenceRef) {
  const edited = await client.editBody({ annotationId: currentAnnotation.annotationId, expectedVersion: currentAnnotation.version, body: { text: "A later body outside the old Packet" }, clientMutationId: asClientMutationId("example-edit-after-packet") });
  if (edited.status !== "committed") return edited;
  const fixedRead = await client.readPacketItems({ packetId, pageSize: 2 });
  const outsideRead = await client.readEvidence({ packetId, itemId: frozenItem.itemId, ref: refOutsideItem });
  // Provider requirements: fixedRead retains the frozen body/thread/version; outsideRead is a scope error.
  return { originalBody: frozenItem.annotation.body, originalThread: frozenItem.thread, fixedRead, outsideRead };
}

/** @aiPurpose Checks Client wire values against the promoted Core manifest, errors and application-port inputs. @aiUsage Compile-only consumer mapping; semanticRequest is already Product-projected, and no hashing or provider I/O occurs here. */
export function promotedCoreBoundary(client: ProjectClient, stageKey: AttachmentStageKey, bytes: ByteRepresentation, mediaType: string, semanticRequest: C.JsonValue, error: C.OperationError) {
  const manifest: C.ByteManifest = { byteLength: bytes.byteLength, digest: asByteDigest(`sha256:${bytes.digest.value}`), mediaType, representation: bytes.representation };
  const parsedManifest = parseContract("byteManifest", manifest);
  const providerKey: Parameters<C.EvidenceStore["begin"]>[0] = stageKey;
  const fixedQuery: Parameters<C.MetadataRepository["listAnnotations"]>[0] = { projectId: client.projectId, actor: client.actor, filter: {}, pageSize: 2 };
  const publicError: ClientError = "kind" in error ? error : { kind: "domain", error };
  return { parsedManifest, providerKey, fixedQuery, publicError, requestSignature: canonicalJson(semanticRequest) };
}

// Intentional type negatives catch boundary ambiguity without simulating a service.
function invalidCalls(client: ProjectClient, agent: PacketAgentClient, request: CommandRequest<"submitCapture">) {
  // @ts-expect-error An exact historical read requires the frozen target revision as well as the version.
  void client.getAnnotation({ annotationId: fixture.capture.annotationId, version: 2 });
  // @ts-expect-error Updating a body requires explicit expectedVersion.
  void client.editBody({ annotationId: fixture.capture.annotationId, body: { text: "changed" }, clientMutationId: asClientMutationId("invalid-no-version") });
  // @ts-expect-error AI replies require their fixed packet/item/version provenance.
  void client.appendMessage({ threadId: fixture.capture.threadId, expectedVersion: 1, kind: "ai-response", text: "missing basis", clientMutationId: asClientMutationId("invalid-no-basis") });
  // @ts-expect-error The AI view does not expose human verification.
  void agent.recordResolution;
  // @ts-expect-error Durable external identity is not a mutation retry identifier.
  const retryId: C.ClientMutationId = request.external!.key;
  // @ts-expect-error Bytes are not serialized inline capture content and a blobRef cannot be fabricated.
  const invalidContent: CaptureGraph["evidence"][number] = { ...graph.evidence[0]!, state: "inline", completeness: "complete", content: { kind: "blob", blobRef: "made-up", byteLength: 1 } };
  // @ts-expect-error A missing historical item must carry at least one gap.
  const emptyGap: PacketSlot = { status: "gap", itemId: {} as C.ItemId, gaps: [] };
  // @ts-expect-error A server cursor error is application protocol failure, not local transport failure.
  const cursorOwner: ClientError = { kind: "client", code: "query-snapshot-expired", message: "Server snapshot lease expired" };
  // @ts-expect-error Only the declared signature profile can be submitted through this typed surface.
  const unknownProfile: NonNullable<CommandRequest<"submitCapture">["external"]>["signatureProfile"] = "external-import/99";
  void retryId; void invalidContent; void emptyGap; void cursorOwner; void unknownProfile;
}
void invalidCalls;
void textCoordinateFixture; // D-008 fixture remains canonical in Core, not rewritten here.
