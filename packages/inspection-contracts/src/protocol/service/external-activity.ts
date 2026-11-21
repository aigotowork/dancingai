/** Versioned minimized external delivery. No secret, network, clock or cryptographic state. */
import { id, optional, record, time } from "./validation.js";

export const EXTERNAL_ACTIVITY_VERSION = 1 as const;
export const EXTERNAL_ACTIVITY_LIMITS = {
  type: 64,
  keyId: 64,
  bodyBytes: 8192,
  timestampToleranceMs: 300_000,
} as const;
export const EXTERNAL_ACTIVITY_HEADERS = {
  timestamp: "x-dancingai-timestamp",
  keyId: "x-dancingai-key-id",
  signature: "x-dancingai-signature",
} as const;
export interface ExternalActivityEvent {
  version: typeof EXTERNAL_ACTIVITY_VERSION;
  deliveryId: string;
  eventId: string;
  projectId: string;
  type: string;
  committedAt: number;
  reviewSessionId?: string;
}
export interface ExternalActivityHeaders {
  "x-dancingai-timestamp": string;
  "x-dancingai-key-id": string;
  "x-dancingai-signature": string;
}
export function isExternalActivityEvent(value: unknown): value is ExternalActivityEvent {
  return (
    record(value, [
      "version",
      "deliveryId",
      "eventId",
      "projectId",
      "type",
      "committedAt",
      "reviewSessionId",
    ]) &&
    value.version === EXTERNAL_ACTIVITY_VERSION &&
    id(value.deliveryId) &&
    id(value.eventId) &&
    id(value.projectId) &&
    typeof value.type === "string" &&
    value.type.length <= EXTERNAL_ACTIVITY_LIMITS.type &&
    /^[a-z][a-z0-9._-]*$/.test(value.type) &&
    time(value.committedAt) &&
    optional(value, "reviewSessionId", id) &&
    new TextEncoder().encode(serialize(value as unknown as ExternalActivityEvent)).byteLength <=
      EXTERNAL_ACTIVITY_LIMITS.bodyBytes
  );
}
/** Canonical compact JSON; validate first so projection can never silently discard unexpected data. */
export function serializeExternalActivityEvent(event: ExternalActivityEvent): string {
  if (!isExternalActivityEvent(event)) throw new TypeError("Invalid external activity event");
  return serialize(event);
}
/** HMAC-SHA256 operates on the UTF-8 encoding of this exact string; secrets stay with the caller. */
export function createExternalActivitySigningInput(
  event: ExternalActivityEvent,
  timestamp: number,
): string {
  const body = serializeExternalActivityEvent(event);
  if (!time(timestamp) || timestamp < event.committedAt)
    throw new TypeError("Invalid activity attempt timestamp");
  return `${timestamp}.${body}`;
}
export function isExternalActivityHeaders(value: unknown): value is ExternalActivityHeaders {
  if (!record(value, Object.values(EXTERNAL_ACTIVITY_HEADERS))) return false;
  const timestamp = value[EXTERNAL_ACTIVITY_HEADERS.timestamp];
  const keyId = value[EXTERNAL_ACTIVITY_HEADERS.keyId];
  const signature = value[EXTERNAL_ACTIVITY_HEADERS.signature];
  return (
    typeof timestamp === "string" &&
    /^(0|[1-9][0-9]{0,15})$/.test(timestamp) &&
    time(Number(timestamp)) &&
    typeof keyId === "string" &&
    keyId.length <= EXTERNAL_ACTIVITY_LIMITS.keyId &&
    /^[A-Za-z0-9_-]+$/.test(keyId) &&
    typeof signature === "string" &&
    /^v1=[a-f0-9]{64}$/.test(signature)
  );
}
function serialize(event: ExternalActivityEvent): string {
  return JSON.stringify({
    version: event.version,
    deliveryId: event.deliveryId,
    eventId: event.eventId,
    projectId: event.projectId,
    type: event.type,
    committedAt: event.committedAt,
    ...(event.reviewSessionId === undefined ? {} : { reviewSessionId: event.reviewSessionId }),
  });
}
