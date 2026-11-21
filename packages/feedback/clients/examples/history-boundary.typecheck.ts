/** @aiPurpose Checks operation-specific public history contracts through the built package without constructing a partial Client. */
import type * as C from "../../src/model/index.js";
import {
  callClientCommand, callClientQuery, parseAnnotationContext, parseClientCommandRequest, parseClientCommandResult,
  parseClientReceiptLookup, parseEvidencePayload,
  type AnnotationContext, type AnnotationEvidenceContext, type CommandKey, type CommandRequest, type CommandResult,
  type EvidencePayload, type ProjectClient, type QueryResult,
} from "../../src/clients/index.js";

/** @aiPurpose Verifies createReview request/result/receipt inference and the bound command identity. @aiUsage Compile only; the supplied complete Client and original request/key are owned by Product and the host. */
export async function inspectNewReview(client: ProjectClient, request: CommandRequest<"createReview">, key: CommandKey<"createReview">, input: unknown) {
  const parsed = parseClientCommandRequest("createReview", input, key);
  if (parsed.ok) {
    const review: C.Review = parsed.value.review;
    // @ts-expect-error createReview cannot infer an initialization request.
    const initialization: C.ProjectInitialization = parsed.value.initialization;
    void review; void initialization;
  }
  const response = parseClientCommandResult(key, input);
  if (response.ok && response.value.status === "committed") {
    const review: C.Review = response.value.receipt.value;
    // @ts-expect-error createReview returns a Review, not a Packet.
    const packet: C.Packet = response.value.receipt.value;
    void review; void packet;
  }
  const lookup = parseClientReceiptLookup(key, input);
  if (lookup.ok && lookup.value.status === "found") {
    const review: C.Review = lookup.value.receipt.value;
    // @ts-expect-error Receipt identity retains its exact operation.
    const wrongKey: CommandKey<"submitReview"> = lookup.value.receipt.key;
    void review; void wrongKey;
  }
  const result: CommandResult<"createReview"> = await callClientCommand(key, () => client.createReview(request));
  const recovered = await callClientQuery(() => client.lookupReceipt(key), value => parseClientReceiptLookup(key, value));
  if (recovered.ok && recovered.value.status === "found") {
    const review: C.Review = recovered.value.receipt.value;
    void review;
  }
  // @ts-expect-error A complete fixed Review is required, not just its ID/title.
  await client.createReview({ clientMutationId: request.clientMutationId, review: { reviewId: request.review.reviewId, title: request.review.title } });
  // @ts-expect-error An expected key must not widen the operation-specific request type.
  parseClientCommandRequest("createReview", input, { ...key, operation: "submitReview" });
  return result;
}

/** @aiPurpose Checks exact context/evidence query types and the absence of current discussion or storage paths. @aiUsage Compile only; runtime tests exercise the public example and the existing bytes decoder separately. */
export async function inspectSavedHistory(client: ProjectClient, basis: C.FrozenAnnotation, ref: C.EvidenceRef, input: unknown) {
  const decoded = parseAnnotationContext(basis, input);
  if (decoded.ok) {
    const context: AnnotationContext = decoded.value;
    const slots: ReadonlyArray<AnnotationEvidenceContext> = context.evidenceSlots;
    // @ts-expect-error A frozen annotation does not freeze current discussion.
    context.thread;
    for (const slot of slots) {
      if (slot.status === "gap") {
        const code: "not-found" | "permission-denied" = slot.error.code;
        // @ts-expect-error Unknown revision metadata must not fabricate a ref.
        slot.ref;
        void code;
      } else {
        const summary: C.EvidenceSummary = slot.summary;
        // @ts-expect-error Summary metadata never contains raw content.
        summary.content;
      }
    }
  }
  const context: QueryResult<AnnotationContext> = await callClientQuery(() => client.readAnnotationContext(basis), raw => parseAnnotationContext(basis, raw));
  const evidence: QueryResult<EvidencePayload> = await callClientQuery(() => client.readAnnotationEvidence({ basis, ref }), raw => parseEvidencePayload(ref, raw));
  if (evidence.ok) {
    if (evidence.value.status === "bytes") {
      const bytes: Uint8Array = evidence.value.bytes;
      const manifest: C.ByteManifest = evidence.value.manifest;
      void bytes; void manifest;
    }
    // @ts-expect-error Every representation hides provider blob paths.
    evidence.value.blobRef;
  }
  // @ts-expect-error The complete annotation/version/targetRevisionId triple is mandatory.
  await client.readAnnotationContext({ annotationId: basis.annotationId });
  // @ts-expect-error An arbitrary evidenceId cannot replace a scoped exact basis/ref read.
  await client.readAnnotationEvidence({ evidenceId: ref.evidenceId });
  // @ts-expect-error Both query values retain their different operation-specific shape.
  const wrong: QueryResult<C.Thread> = context;
  void wrong;
  return { context, evidence };
}
