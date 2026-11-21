import type {
  ActorId,
  AnnotationId,
  BodyVersionId,
  ClientMutationId,
  EvidenceId,
  IsoDateTime,
  ItemId,
  JsonObject,
  JsonValue,
  MessageId,
  PacketId,
  ProjectId,
  RelationId,
  ResourceId,
  RevisionId,
  ReviewId,
  SourceId,
  TargetId,
  ThreadId,
} from "./types.js";

function parseNonEmpty(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim().length === 0 || /[\u0000-\u001f]/.test(value)) {
    throw new TypeError(`${label} must be a non-empty string`);
  }
  return value;
}

function parseId<T extends string>(value: unknown, label: string): T {
  return parseNonEmpty(value, label) as T;
}

/** @aiPurpose Parses an external project ID into its branded form. @aiUsage Call at transport/import boundaries. */
export function asProjectId(value: unknown): ProjectId {
  return parseId<ProjectId>(value, "projectId");
}

/** @aiPurpose Parses an external source ID into its branded form. @aiUsage Call at transport/import boundaries. */
export function asSourceId(value: unknown): SourceId {
  return parseId<SourceId>(value, "sourceId");
}

/** @aiPurpose Parses an external resource ID into its branded form. @aiUsage Call at transport/import boundaries. */
export function asResourceId(value: unknown): ResourceId {
  return parseId<ResourceId>(value, "resourceId");
}

/** @aiPurpose Parses an external revision ID into its branded form. @aiUsage Call at transport/import boundaries. */
export function asRevisionId(value: unknown): RevisionId {
  return parseId<RevisionId>(value, "revisionId");
}

/** @aiPurpose Parses an external target ID into its branded form. @aiUsage Call at transport/import boundaries. */
export function asTargetId(value: unknown): TargetId {
  return parseId<TargetId>(value, "targetId");
}

/** @aiPurpose Parses an external evidence ID into its branded form. @aiUsage Call at transport/import boundaries. */
export function asEvidenceId(value: unknown): EvidenceId {
  return parseId<EvidenceId>(value, "evidenceId");
}

/** @aiPurpose Parses an external annotation ID into its branded form. @aiUsage Call at transport/import boundaries. */
export function asAnnotationId(value: unknown): AnnotationId {
  return parseId<AnnotationId>(value, "annotationId");
}

/** @aiPurpose Parses an external thread ID into its branded form. @aiUsage Call at transport/import boundaries. */
export function asThreadId(value: unknown): ThreadId {
  return parseId<ThreadId>(value, "threadId");
}

/** @aiPurpose Parses an external review ID into its branded form. @aiUsage Call at transport/import boundaries. */
export function asReviewId(value: unknown): ReviewId {
  return parseId<ReviewId>(value, "reviewId");
}

/** @aiPurpose Parses an external packet ID into its branded form. @aiUsage Call at transport/import boundaries. */
export function asPacketId(value: unknown): PacketId {
  return parseId<PacketId>(value, "packetId");
}

/** @aiPurpose Parses an external actor ID into its branded form. @aiUsage Call at transport/import boundaries. */
export function asActorId(value: unknown): ActorId {
  return parseId<ActorId>(value, "actorId");
}

/** @aiPurpose Parses an external message ID into its branded form. @aiUsage Call at transport/import boundaries. */
export function asMessageId(value: unknown): MessageId {
  return parseId<MessageId>(value, "messageId");
}

/** @aiPurpose Parses an external relation ID into its branded form. @aiUsage Call at transport/import boundaries. */
export function asRelationId(value: unknown): RelationId {
  return parseId<RelationId>(value, "relationId");
}

/** @aiPurpose Parses an external body-version ID into its branded form. @aiUsage Call at transport/import boundaries. */
export function asBodyVersionId(value: unknown): BodyVersionId {
  return parseId<BodyVersionId>(value, "bodyVersionId");
}

/** @aiPurpose Parses an external item ID into its branded form. @aiUsage Call at transport/import boundaries. */
export function asItemId(value: unknown): ItemId {
  return parseId<ItemId>(value, "itemId");
}

/** @aiPurpose Parses a retry-stable client mutation ID. @aiUsage Reuse exactly one value for one logical mutation. */
export function asClientMutationId(value: unknown): ClientMutationId {
  return parseId<ClientMutationId>(value, "clientMutationId");
}

/** @aiPurpose Parses a UTC ISO-8601 timestamp. @aiUsage Reject local or ambiguous timestamps at contract boundaries. */
export function asIsoDateTime(value: unknown): IsoDateTime {
  const parsed = parseNonEmpty(value, "timestamp");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(parsed) || Number.isNaN(Date.parse(parsed)) || new Date(parsed).toISOString() !== parsed.replace(/(?<=:\d{2})Z$/, ".000Z")) {
    throw new TypeError("timestamp must be an ISO-8601 UTC instant");
  }
  return parsed as IsoDateTime;
}

/** @aiPurpose Checks whether an unknown value can be represented as JSON. @aiUsage Guard custom metadata before storing it in a Core value. */
export function isJsonValue(value: unknown): value is JsonValue {
  const ancestors = new Set<object>();
  function visit(candidate: unknown, depth: number): boolean {
    if (candidate === null || typeof candidate === "string" || typeof candidate === "boolean") return true;
    if (typeof candidate === "number") return Number.isFinite(candidate);
    if (typeof candidate !== "object" || depth > 100 || ancestors.has(candidate)) return false;
    const prototype = Object.getPrototypeOf(candidate);
    if (!Array.isArray(candidate) && prototype !== Object.prototype && prototype !== null) return false;
    if (Object.getOwnPropertySymbols(candidate).length > 0) return false;
    ancestors.add(candidate);
    const keys = Object.keys(candidate);
    const valid = (!Array.isArray(candidate) || keys.length === candidate.length && keys.every((key, index) => key === String(index))) && keys.every((key) => {
      const descriptor = Object.getOwnPropertyDescriptor(candidate, key)!;
      return "value" in descriptor && visit(descriptor.value, depth + 1);
    });
    ancestors.delete(candidate);
    return valid;
  }
  try { return visit(value, 0); } catch { return false; }
}

/** @aiPurpose Checks whether an unknown value is a JSON object rather than an array or scalar. @aiUsage Validate object-only custom fields. */
export function isJsonObject(value: unknown): value is JsonObject {
  return isJsonValue(value) && typeof value === "object" && value !== null && !Array.isArray(value);
}

/** @aiPurpose Parses an unknown value as a JSON object. @aiUsage Use when a contract requires object-shaped metadata. */
export function asJsonObject(value: unknown): JsonObject {
  if (!isJsonObject(value)) throw new TypeError("value must be a JSON object");
  return value;
}
