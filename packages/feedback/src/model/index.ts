/**
 * @aiPurpose Exposes the canonical source-independent iComment Core contract.
 * @aiUsage Import this entry; use the fixtures subpath for synthetic Gate A examples.
 */
export type * from "./types.js";
/** @aiPurpose Exposes branded boundary constructors and JSON guards. @aiUsage Validate unknown IDs and metadata before domain operations. */
export {
  asProjectId, asSourceId, asResourceId, asRevisionId, asTargetId, asEvidenceId,
  asAnnotationId, asThreadId, asReviewId, asPacketId, asActorId, asMessageId,
  asRelationId, asBodyVersionId, asItemId, asClientMutationId, asIsoDateTime,
  asJsonObject, isJsonObject, isJsonValue,
} from "./ids.js";
/** @aiPurpose Exposes runtime boundary parsing. @aiUsage Validate external values then apply graph invariants. */
export { parseContract } from "./boundary.js";
/** @aiPurpose Exposes the parser's type-name mapping. @aiUsage Select one canonical contract at an external boundary. */
export type { DomainContracts } from "./boundary.js";
/** @aiPurpose Exposes workflow/location rules without I/O. @aiUsage Verification uses recordAnnotationResolution. */
export { ANNOTATION_WORKFLOW_STATES, LOCATION_STATUSES, checkExpectedVersion, transitionAnnotationWorkflow, updateLocationStatus, locationStatusForResolution, applyTargetResolution, recordAnnotationResolution } from "./lifecycle.js";
/** @aiPurpose Exposes non-verification workflow commands. @aiUsage Keep human decisions out of generic processing commands. */
export type { WorkflowAction } from "./lifecycle.js";
/** @aiPurpose Exposes aggregate boundary invariants and capture assembly. @aiUsage Supply authoritative graph context without storage imports. */
export { validateRevisionOwnership, validateTarget, validateEvidence, validateEvidenceManifest, validateEvidenceOwnership, validateAnnotationGraph, validateCaptureProfile, buildCaptureDraft, validateAnnotationRelation } from "./validation.js";
/** @aiPurpose Exposes original Packet reading and evidence values. @aiUsage Preserve fixed item and snapshot provenance. */
export { summarizeEvidence, packetItemIdForAnnotation, readPacketItem } from "./reviews.js";
/** @aiPurpose Exposes the fixed Packet read result. @aiUsage Preserve packet/item/version provenance in callers. */
export type { PacketItemRead } from "./reviews.js";
/** @aiPurpose Exposes mutation identity and receipt types. @aiUsage Do not confuse pure receipt replay with durable exactly-once processing. */
export type { MutationKey, MutationReceipt, MutationResult } from "./mutations.js";
/** @aiPurpose Exposes portable application results and persistence ports. @aiUsage Product composes these; Storage implements their guarantees without leaking adapter internals. */
export type * from "./ports.js";
/** @aiPurpose Exposes pure D-021 registration checks. @aiUsage Supply authoritative source/membership state; providers still own atomic persistence and receipt arbitration. */
export { validateSourceRegistrations } from "./source-registration.js";
/** @aiPurpose Exposes complete candidate validation and explicit stable selection. @aiUsage Pass the actual observed revision; host validity remains a Sources concern. */
export { validateResolution, selectResolutionCandidate } from "./resolution.js";

/** @aiPurpose Exposes frozen-byte values and validation. @aiUsage Storage verifies actual bytes; Core only validates values and relationships. */
export type { ByteDigest, ByteManifest, ByteRepresentation } from "./integrity.js";
/** @aiPurpose Exposes the strict digest constructor. @aiUsage Parse external digest strings without implying byte verification. */
export { asByteDigest } from "./integrity.js";
/** @aiPurpose Exposes the existing canonical command JSON rule. @aiUsage Use for semantic signatures, never as proof of original JSON bytes. */
export { canonicalJson } from "./canonical-json.js";
