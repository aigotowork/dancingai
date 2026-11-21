import type { OwnedRecord } from "./service-model.js";

/** Private metadata only; original evidence remains in the canonical Issue repository. */
export interface AssetRecord extends OwnedRecord {
  reviewSessionId: string;
  runtimeSessionId: string;
  issueId: string;
  referenceId: string;
  key: string;
  status: "staging" | "ready" | "deleting";
  revision: number;
  updatedAt: number;
  mimeType: "image/png" | "image/webp";
  byteLength: number;
  sha256: string;
  width: number;
  height: number;
  capturedAt: number;
}
export type AssetDescriptor = Omit<AssetRecord, "key">;
export interface DestinationRecord extends OwnedRecord {
  url: string;
  keyId: string;
  enabled: boolean;
  revision: number;
}
export interface DeliveryRecord extends OwnedRecord {
  eventId: string;
  destinationId: string;
  status: "pending" | "sending" | "delivered" | "failed";
  attempts: number;
  nextAttemptAt: number;
  leaseToken?: string;
  leaseUntil?: number;
  deliveredAt?: number;
  lastFailure?: "unavailable" | "rejected" | "timeout" | "configuration";
}
