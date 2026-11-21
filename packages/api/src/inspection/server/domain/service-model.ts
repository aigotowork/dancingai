import type { JsonValue, SaasProfile } from "@dancingai/inspection-contracts/protocol";
import type { AssetRecord, DeliveryRecord, DestinationRecord } from "./operations-model.js";
import type { RetentionRecord } from "./retention-model.js";

/** Server-owned durable records; these are not HTTP or RPC DTOs. */
export const PROJECT_PERMISSIONS = [
  "history:read",
  "review:write",
  "issue:write",
  "runtime:attach",
  "runtime:inspect",
  "runtime:operate",
  "project:admin",
] as const;
export type ProjectPermission = (typeof PROJECT_PERMISSIONS)[number];
export interface OwnedRecord {
  id: string;
  projectId: string;
  createdAt: number;
}
export interface ProjectRecord extends OwnedRecord {
  name: string;
  status: "active" | "disabled";
  revision: number;
  allowedOrigins: string[];
}
export interface ReviewSessionRecord extends OwnedRecord {
  label: string;
  creatorId: string;
  status: "open" | "completed" | "expired";
  revision: number;
  expiresAt?: number;
  terminalAt?: number;
}
export interface RuntimeBindingRecord extends OwnedRecord {
  reviewSessionId?: string;
  instanceId: string;
}
export type CredentialPreset = "viewer" | "editor" | "admin" | "runtime";
export const CREDENTIAL_PRESETS: Record<CredentialPreset, readonly ProjectPermission[]> = {
  viewer: ["history:read", "runtime:inspect"],
  editor: ["history:read", "review:write", "issue:write", "runtime:attach", "runtime:inspect"],
  admin: PROJECT_PERMISSIONS,
  runtime: ["runtime:attach"],
};
export interface CredentialRecord extends OwnedRecord {
  label: string;
  preset: CredentialPreset;
  issuanceId: string;
  nativeClient: boolean;
  principalId: string;
  digest: string;
  permissions: ProjectPermission[];
  revision: number;
  expiresAt: number;
  revokedAt?: number;
}
export interface TicketRecord extends OwnedRecord {
  profile: SaasProfile;
  targetSessionId?: string;
  digest: string;
  credentialId: string;
  credentialRevision: number;
  role: "runtime" | "client";
  origin: string | null;
  reviewSessionId?: string;
  permissions: ProjectPermission[];
  expiresAt: number;
  consumedAt?: number;
}
export interface MutationRecord extends OwnedRecord {
  digest: string;
  result: JsonValue;
  expiresAt: number;
}
export interface ActivityRecord extends OwnedRecord {
  type: string;
  actorId: string;
  requestId: string;
  reviewSessionId?: string;
}
export interface ServiceRecordMap {
  projects: ProjectRecord;
  reviews: ReviewSessionRecord;
  bindings: RuntimeBindingRecord;
  credentials: CredentialRecord;
  tickets: TicketRecord;
  mutations: MutationRecord;
  activities: ActivityRecord;
  assets: AssetRecord;
  destinations: DestinationRecord;
  deliveries: DeliveryRecord;
  retention: RetentionRecord;
}
export type RecordKind = keyof ServiceRecordMap;
export const RECORD_KINDS: readonly RecordKind[] = [
  "projects",
  "reviews",
  "bindings",
  "credentials",
  "tickets",
  "mutations",
  "activities",
  "assets",
  "destinations",
  "deliveries",
  "retention",
];
export interface FoundationLimits {
  maxProjects: number;
  maxRecordsPerProject: number;
  maxIssues: number;
  maxTimelineRecords: number;
  maxRecordBytes: number;
  maxSnapshotBytes: number;
  credentialLifetimeMs: number;
  contextLifetimeMs: number;
  mutationLifetimeMs: number;
}
export const DEFAULT_FOUNDATION_LIMITS: FoundationLimits = {
  maxProjects: 100,
  maxRecordsPerProject: 1000,
  maxIssues: 1000,
  maxTimelineRecords: 5000,
  maxRecordBytes: 262144,
  maxSnapshotBytes: 64 * 1024 * 1024,
  credentialLifetimeMs: 86400000,
  contextLifetimeMs: 60000,
  mutationLifetimeMs: 86400000,
};
