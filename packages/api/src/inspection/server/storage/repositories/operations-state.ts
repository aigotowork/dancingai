import type { RecordKind } from "../../domain/service-model.js";
import type { RepositoryState } from "../repository-ports.js";

export const OPERATIONS_FIELDS = {
  assets: [
    "reviewSessionId",
    "runtimeSessionId",
    "issueId",
    "referenceId",
    "key",
    "status",
    "revision",
    "updatedAt",
    "mimeType",
    "byteLength",
    "sha256",
    "width",
    "height",
    "capturedAt",
  ],
  destinations: ["url", "keyId", "enabled", "revision"],
  deliveries: [
    "eventId",
    "destinationId",
    "status",
    "attempts",
    "nextAttemptAt",
    "leaseToken",
    "leaseUntil",
    "deliveredAt",
    "lastFailure",
  ],
};
const id = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 256;
const number = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) >= 0;
/** Validates the new families as part of the same repository commit/open validation. */
export function validateOperationsRecord(kind: RecordKind, row: Record<string, unknown>): void {
  if (kind === "assets") {
    if (
      ![row.reviewSessionId, row.runtimeSessionId, row.issueId, row.referenceId].every(id) ||
      typeof row.key !== "string" ||
      !/^assets\/[a-f0-9]{64}\/[a-f0-9]{64}$/.test(row.key) ||
      !["staging", "ready", "deleting"].includes(String(row.status)) ||
      !number(row.revision) ||
      row.revision < 1 ||
      !number(row.updatedAt) ||
      row.updatedAt < Number(row.createdAt) ||
      !["image/png", "image/webp"].includes(String(row.mimeType)) ||
      !number(row.byteLength) ||
      row.byteLength < 1 ||
      row.byteLength > 196608 ||
      !id(row.sha256) ||
      !/^[a-f0-9]{64}$/.test(row.sha256) ||
      !number(row.width) ||
      !number(row.height) ||
      row.width < 1 ||
      row.height < 1 ||
      row.width > 4096 ||
      row.height > 4096 ||
      row.width * row.height > 4194304 ||
      !number(row.capturedAt)
    )
      throw new Error();
  } else if (kind === "destinations") {
    if (
      typeof row.url !== "string" ||
      row.url.length > 2048 ||
      !id(row.keyId) ||
      typeof row.enabled !== "boolean" ||
      !number(row.revision) ||
      row.revision < 1
    )
      throw new Error();
    const url = new URL(row.url);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.hash ||
      url.href !== row.url
    )
      throw new Error();
  } else if (kind === "deliveries") {
    if (
      !id(row.eventId) ||
      !id(row.destinationId) ||
      !["pending", "sending", "delivered", "failed"].includes(String(row.status)) ||
      !number(row.attempts) ||
      row.attempts > 100 ||
      !number(row.nextAttemptAt) ||
      (row.lastFailure !== undefined &&
        !["unavailable", "rejected", "timeout", "configuration"].includes(
          String(row.lastFailure),
        )) ||
      (row.status === "sending"
        ? !id(row.leaseToken) || !number(row.leaseUntil)
        : row.leaseToken !== undefined || row.leaseUntil !== undefined) ||
      (row.status === "delivered" ? !number(row.deliveredAt) : row.deliveredAt !== undefined)
    )
      throw new Error();
  }
}
export function validateOperationsRelations(state: RepositoryState): void {
  const scopes = new Set<string>();
  for (const asset of state.records.assets) {
    const identity = JSON.stringify([
      asset.projectId,
      asset.runtimeSessionId,
      asset.issueId,
      asset.referenceId,
    ]);
    if (
      scopes.has(identity) ||
      !state.records.bindings.some(
        (b) =>
          b.projectId === asset.projectId &&
          b.id === asset.runtimeSessionId &&
          b.reviewSessionId === asset.reviewSessionId,
      )
    )
      throw new Error();
    scopes.add(identity);
  }
  for (const delivery of state.records.deliveries) {
    if (
      !state.records.activities.some(
        (a) => a.projectId === delivery.projectId && a.id === delivery.eventId,
      ) ||
      !state.records.destinations.some(
        (d) => d.projectId === delivery.projectId && d.id === delivery.destinationId,
      )
    )
      throw new Error();
  }
}
