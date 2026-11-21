import {readRetainedAnnotation, retainedIssue} from '../annotation.js';
import { isIssueRecord, isSaasOrigin, isTimelineEvent } from "@dancingai/inspection-contracts/protocol";
import { bindingRetentionId } from "../../domain/retention-model.js";
import { ServerServiceError } from "../../domain/service-failure.js";
import {
  CREDENTIAL_PRESETS,
  type CredentialPreset,
  DEFAULT_FOUNDATION_LIMITS,
  type FoundationLimits,
  PROJECT_PERMISSIONS,
  RECORD_KINDS,
  type RecordKind,
} from "../../domain/service-model.js";
import { cloneBoundedJson } from "../clone.js";
import { isStoredResolutionMutation } from "../legacy-format.js";
import type { RepositoryState, ServiceRecords } from "../repository-ports.js";
import {
  OPERATIONS_FIELDS,
  validateOperationsRecord,
  validateOperationsRelations,
} from "./operations-state.js";
import { validateRetentionState } from "./retention-state.js";

export function emptyRepositoryState(): RepositoryState {
  return {
    records: {
      projects: [],
      reviews: [],
      bindings: [],
      credentials: [],
      tickets: [],
      mutations: [],
      activities: [],
      assets: [],
      destinations: [],
      deliveries: [],
      retention: [],
    },
    evidence: { issues: [], timeline: [], resolutionMutations: [] },
  };
}
export function foundationLimits(options: Partial<FoundationLimits> = {}): FoundationLimits {
  const result = { ...DEFAULT_FOUNDATION_LIMITS, ...options };
  for (const value of Object.values(result))
    if (!Number.isSafeInteger(value) || value < 1)
      throw new ServerServiceError("invalid-input", "Invalid repository bound");
  return result;
}
export function validateRepositoryState(input: unknown, limits: FoundationLimits): RepositoryState {
  try {
    const state = cloneBoundedJson(input, limits.maxSnapshotBytes) as RepositoryState;
    if (!state || !state.records || !state.evidence) throw new Error();
    exact(state, ["records", "evidence", "importDigest", "importMappingDigest"]);
    exact(state.records, RECORD_KINDS);
    exact(state.evidence, ["issues", "timeline", "resolutionMutations"]);
    for (const kind of RECORD_KINDS) {
      const rows = state.records[kind];
      if (!Array.isArray(rows)) throw new Error();
      const keys = new Set<string>();
      const counts = new Map<string, number>();
      for (const row of rows) {
        // Retention keys prepend a private kind to the full 256-character imported identity.
        // Exact prefix/identity agreement is checked by validateRetentionState below.
        const validId =
          kind === "retention"
            ? typeof row.id === "string" && row.id.length > 0 && row.id.length <= 264
            : boundedId(row.id);
        if (!validId || !boundedId(row.projectId) || !time(row.createdAt)) throw new Error();
        cloneBoundedJson(row, limits.maxRecordBytes);
        const key = JSON.stringify([row.projectId, row.id]);
        if (keys.has(key)) throw new Error();
        keys.add(key);
        const count = (counts.get(row.projectId) ?? 0) + 1;
        counts.set(row.projectId, count);
        if (count > limits.maxRecordsPerProject) throw new Error();
        validateRecord(kind, row);
      }
    }
    if (state.records.projects.length > limits.maxProjects) throw new Error();
    const issuanceKeys = new Set<string>();
    for (const record of state.records.mutations) {
      const value = record.result;
      if (value && typeof value === "object" && !Array.isArray(value) && "issuanceId" in value) {
        const key = JSON.stringify([record.projectId, value.issuanceId]);
        if (
          issuanceKeys.has(key) ||
          value.projectId !== record.projectId ||
          !boundedId(value.id) ||
          !time(value.createdAt)
        )
          throw new Error();
        issuanceKeys.add(key);
        validateRecord("credentials", {
          ...value,
          digest: "0".repeat(64),
        } as unknown as ServiceRecords["credentials"][number]);
      }
    }
    const projects = new Set(state.records.projects.map((row) => row.id));
    for (const kind of RECORD_KINDS)
      for (const row of state.records[kind]) if (!projects.has(row.projectId)) throw new Error();
    for (const binding of state.records.bindings)
      if (
        binding.reviewSessionId !== undefined &&
        !state.records.reviews.some(
          (review) =>
            review.id === binding.reviewSessionId && review.projectId === binding.projectId,
        )
      )
        throw new Error();
    const digests = new Set<string>();
    for (const credential of state.records.credentials) {
      if (digests.has(credential.digest)) throw new Error();
      digests.add(credential.digest);
    }
    for (const ticket of state.records.tickets) {
      const parent = state.records.credentials.find(
        (credential) =>
          credential.id === ticket.credentialId && credential.projectId === ticket.projectId,
      );
      if (
        !parent ||
        ticket.credentialRevision > parent.revision ||
        ticket.permissions.some((permission) => !parent.permissions.includes(permission)) ||
        (ticket.origin === null && !parent.nativeClient) ||
        digests.has(ticket.digest)
      )
        throw new Error();
      if (
        ticket.reviewSessionId &&
        !state.records.reviews.some(
          (review) => review.projectId === ticket.projectId && review.id === ticket.reviewSessionId,
        )
      )
        throw new Error();
      digests.add(ticket.digest);
    }
    for (const item of state.records.activities)
      if (
        item.reviewSessionId &&
        !state.records.reviews.some(
          (review) => review.projectId === item.projectId && review.id === item.reviewSessionId,
        )
      )
        throw new Error();
    if (
      !Array.isArray(state.evidence.issues) ||
      !Array.isArray(state.evidence.timeline) ||
      !Array.isArray(state.evidence.resolutionMutations)
    )
      throw new Error();
    const checkEvidence = (
      items: import("@dancingai/inspection-contracts/protocol").IssueRecord[] | typeof state.evidence.timeline,
      kind: "issue" | "event",
    ) => {
      const keys = new Set<string>();
      const counts = new Map<string, number>();
      for (const item of items) {
        cloneBoundedJson(item, limits.maxRecordBytes);
        const scope = "scope" in item ? item.scope : item;
        if (kind === "issue" ? !isIssueRecord(item, scope) : !isTimelineEvent(item, scope))
          throw new Error();
        if (
          !state.records.bindings.some(
            (binding) => binding.id === scope.sessionId && binding.projectId === scope.projectId,
          )
        )
          throw new Error();
        const key = JSON.stringify([scope.projectId, scope.sessionId, item.id]);
        if (keys.has(key)) throw new Error();
        keys.add(key);
        const count = (counts.get(scope.projectId) ?? 0) + 1;
        counts.set(scope.projectId, count);
        if (count > (kind === "issue" ? limits.maxIssues : limits.maxTimelineRecords))
          throw new Error();
      }
    };
    state.evidence.issues = state.evidence.issues.map(readRetainedAnnotation);
    checkEvidence(state.evidence.issues.map(retainedIssue), "issue");
    checkEvidence(state.evidence.timeline, "event");
    if (state.evidence.resolutionMutations.length > limits.maxIssues * limits.maxProjects * 4)
      throw new Error();
    const resolutionKeys = new Set<string>();
    for (const record of state.evidence.resolutionMutations) {
      if (
        !isStoredResolutionMutation(record, limits.maxRecordBytes) ||
        (!state.records.bindings.some(
          (binding) => binding.projectId === record.projectId && binding.id === record.sessionId,
        ) &&
          !state.records.retention.some(
            (row) =>
              row.projectId === record.projectId &&
              row.kind === "binding" &&
              row.id === bindingRetentionId(record.sessionId),
          ))
      )
        throw new Error();
      const key = JSON.stringify([
        record.projectId,
        record.sessionId,
        record.issueId,
        record.clientMutationId,
      ]);
      if (resolutionKeys.has(key)) throw new Error();
      resolutionKeys.add(key);
    }
    if (
      (state.importDigest === undefined) !== (state.importMappingDigest === undefined) ||
      (state.importDigest !== undefined && !digest(state.importDigest)) ||
      (state.importMappingDigest !== undefined && !digest(state.importMappingDigest))
    )
      throw new Error();
    validateOperationsRelations(state);
    validateRetentionState(state, limits.maxRecordsPerProject);
    return state;
  } catch {
    throw new ServerServiceError("corrupt-storage", "Invalid bounded repository state");
  }
}
export function boundedId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 256;
}
function time(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
function revision(value: unknown): boolean {
  return time(value) && value >= 1;
}
function validateRecord(kind: RecordKind, input: ServiceRecords[RecordKind][number]): void {
  const row = input as unknown as Record<string, unknown>;
  const fields: Record<RecordKind, string[]> = {
    projects: ["name", "status", "revision", "allowedOrigins"],
    reviews: ["label", "creatorId", "status", "revision", "expiresAt", "terminalAt"],
    bindings: ["reviewSessionId", "instanceId"],
    credentials: [
      "label",
      "preset",
      "issuanceId",
      "nativeClient",
      "principalId",
      "digest",
      "permissions",
      "revision",
      "expiresAt",
      "revokedAt",
    ],
    tickets: [
      "profile",
      "targetSessionId",
      "digest",
      "credentialId",
      "credentialRevision",
      "role",
      "origin",
      "reviewSessionId",
      "permissions",
      "expiresAt",
      "consumedAt",
    ],
    mutations: ["digest", "result", "expiresAt"],
    activities: ["type", "actorId", "requestId", "reviewSessionId"],
    retention: [
      "kind",
      "reviewSessionId",
      "runtimeSessionId",
      "status",
      "updatedAt",
      "reservedBindings",
    ],
    ...OPERATIONS_FIELDS,
  };
  exact(row, ["id", "projectId", "createdAt", ...fields[kind]]);
  validateOperationsRecord(kind, row);
  switch (kind) {
    case "projects":
      if (
        row.id !== row.projectId ||
        !boundedId(row.name) ||
        !["active", "disabled"].includes(String(row.status)) ||
        !revision(row.revision) ||
        !Array.isArray(row.allowedOrigins) ||
        row.allowedOrigins.length > 32 ||
        row.allowedOrigins.some((origin) => !originValue(origin)) ||
        new Set(row.allowedOrigins).size !== row.allowedOrigins.length
      )
        throw new Error();
      break;
    case "reviews":
      if (
        !boundedId(row.label) ||
        !boundedId(row.creatorId) ||
        !["open", "completed", "expired"].includes(String(row.status)) ||
        !revision(row.revision) ||
        (row.expiresAt !== undefined && !time(row.expiresAt)) ||
        (row.terminalAt !== undefined &&
          (!time(row.terminalAt) || row.terminalAt < Number(row.createdAt))) ||
        (row.expiresAt !== undefined && Number(row.expiresAt) <= Number(row.createdAt)) ||
        (row.status === "open" ? row.terminalAt !== undefined : row.terminalAt === undefined) ||
        (row.status === "expired" &&
          (row.expiresAt === undefined || Number(row.terminalAt) < Number(row.expiresAt)))
      )
        throw new Error();
      break;
    case "bindings":
      if (
        (row.reviewSessionId !== undefined && !boundedId(row.reviewSessionId)) ||
        !boundedId(row.instanceId)
      )
        throw new Error();
      break;
    case "credentials":
      if (
        !boundedId(row.principalId) ||
        !boundedId(row.label) ||
        !boundedId(row.issuanceId) ||
        typeof row.preset !== "string" ||
        !Object.hasOwn(CREDENTIAL_PRESETS, row.preset) ||
        typeof row.nativeClient !== "boolean" ||
        !revision(row.revision) ||
        !time(row.expiresAt) ||
        (row.revokedAt !== undefined && !time(row.revokedAt))
      )
        throw new Error();
      validateSecret(row);
      if (
        (row.expiresAt as number) <= Number(row.createdAt) ||
        (row.revokedAt !== undefined && Number(row.revokedAt) < Number(row.createdAt))
      )
        throw new Error();
      if (
        !samePermissions(
          row.permissions as string[],
          CREDENTIAL_PRESETS[row.preset as CredentialPreset],
        )
      )
        throw new Error();
      break;
    case "tickets":
      if (
        !["durable-v1", "authenticated-v1"].includes(String(row.profile)) ||
        (row.targetSessionId !== undefined &&
          (!boundedId(row.targetSessionId) || row.role !== "client")) ||
        (row.reviewSessionId !== undefined && !boundedId(row.reviewSessionId)) ||
        !boundedId(row.credentialId) ||
        !revision(row.credentialRevision) ||
        !["runtime", "client"].includes(String(row.role)) ||
        !(row.origin === null || isSaasOrigin(row.origin, row.role)) ||
        !time(row.expiresAt) ||
        (row.consumedAt !== undefined && !time(row.consumedAt)) ||
        (row.role === "runtime" &&
          ((row.profile === "durable-v1" && !boundedId(row.reviewSessionId)) ||
            row.origin === null)) ||
        (row.role === "client" && row.reviewSessionId !== undefined) ||
        Number(row.expiresAt) <= Number(row.createdAt) ||
        Number(row.expiresAt) > Number(row.createdAt) + 30000 ||
        (row.consumedAt !== undefined &&
          (Number(row.consumedAt) < Number(row.createdAt) ||
            Number(row.consumedAt) >= Number(row.expiresAt)))
      )
        throw new Error();
      validateSecret(row);
      if (
        row.role === "runtime"
          ? !samePermissions(row.permissions as string[], ["runtime:attach"])
          : (row.permissions as string[]).includes("runtime:attach")
      )
        throw new Error();
      break;
    case "mutations":
      if (
        !digest(row.digest) ||
        !time(row.expiresAt) ||
        row.expiresAt <= Number(row.createdAt) ||
        !Object.hasOwn(row, "result")
      )
        throw new Error();
      break;
    case "activities":
      if (
        !boundedId(row.type) ||
        !boundedId(row.actorId) ||
        !boundedId(row.requestId) ||
        (row.reviewSessionId !== undefined && !boundedId(row.reviewSessionId))
      )
        throw new Error();
      break;
  }
}
function validateSecret(row: Record<string, unknown>): void {
  if (
    !digest(row.digest) ||
    !Array.isArray(row.permissions) ||
    row.permissions.length === 0 ||
    new Set(row.permissions).size !== row.permissions.length ||
    row.permissions.some((permission) => !PROJECT_PERMISSIONS.includes(permission))
  )
    throw new Error();
}

function exact(value: object, keys: readonly string[]): void {
  if (Array.isArray(value) || Object.keys(value).some((key) => !keys.includes(key)))
    throw new Error();
}
function digest(value: unknown): boolean {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}
function samePermissions(actual: readonly string[], expected: readonly string[]): boolean {
  return (
    actual.length === expected.length && expected.every((permission) => actual.includes(permission))
  );
}
function originValue(value: unknown): boolean {
  return isSaasOrigin(value, "client");
}
