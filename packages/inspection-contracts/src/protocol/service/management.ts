import {SaasProjectSchema, ProjectCredentialSchema, DurableReviewSessionSchema} from "../schema/service.js";
/** Project/review/credential metadata and command correlation. Authorization and transitions are Server-owned. */

import { equalReviewJson } from "../review/validation.js";
import { RPC_METHODS } from "../transport/catalog.js";
import type {
  DurableReviewSession,
  ProjectCredential,
  SaasMethod,
  SaasPageParams,
  SaasProject,
  SaasResultContext,
} from "./model.js";
import {
  id,
  label,
  optional,
  ordered,
  origins,
  page,
  pageParams,
  record,
  revision,
  secret,
  time,
} from "./validation.js";

export function checkSaasProjectConstraints(value: unknown): value is SaasProject {
  return (
    record(value, ["projectId", "name", "status", "revision", "allowedOrigins", "createdAt"]) &&
    id(value.projectId) &&
    label(value.name) &&
    (value.status === "active" || value.status === "disabled") &&
    revision(value.revision) &&
    origins(value.allowedOrigins) &&
    time(value.createdAt)
  );
}
export function checkDurableReviewSessionConstraints(value: unknown): value is DurableReviewSession {
  if (
    !record(value, [
      "projectId",
      "reviewSessionId",
      "label",
      "createdBy",
      "status",
      "revision",
      "createdAt",
      "expiresAt",
      "terminalAt",
    ]) ||
    !id(value.projectId) ||
    !id(value.reviewSessionId) ||
    !label(value.label) ||
    !id(value.createdBy) ||
    !revision(value.revision) ||
    !time(value.createdAt) ||
    !optional(value, "expiresAt", time) ||
    (typeof value.expiresAt === "number" && value.expiresAt <= value.createdAt)
  )
    return false;
  if (value.status === "open") return !Object.hasOwn(value, "terminalAt");
  if (!time(value.terminalAt) || value.terminalAt < value.createdAt || value.revision < 2)
    return false;
  return value.status === "completed"
    ? !Object.hasOwn(value, "expiresAt") || value.terminalAt < (value.expiresAt as number)
    : value.status === "expired" && time(value.expiresAt) && value.terminalAt >= value.expiresAt;
}
export function checkProjectCredentialConstraints(value: unknown): value is ProjectCredential {
  return (
    record(value, [
      "projectId",
      "credentialId",
      "issuanceId",
      "nativeClient",
      "label",
      "preset",
      "revision",
      "status",
      "createdAt",
      "expiresAt",
      "revokedAt",
    ]) &&
    id(value.projectId) &&
    id(value.credentialId) &&
    id(value.issuanceId) &&
    typeof value.nativeClient === "boolean" &&
    label(value.label) &&
    preset(value.preset) &&
    revision(value.revision) &&
    time(value.createdAt) &&
    optional(value, "expiresAt", time) &&
    (!Object.hasOwn(value, "expiresAt") || (value.expiresAt as number) > value.createdAt) &&
    (value.status === "active"
      ? !Object.hasOwn(value, "revokedAt")
      : value.status === "revoked" &&
        value.revision >= 2 &&
        time(value.revokedAt) &&
        value.revokedAt >= value.createdAt)
  );
}
function preset(value: unknown): boolean {
  return value === "viewer" || value === "editor" || value === "admin" || value === "runtime";
}
function mutation(p: Record<string, unknown>, expected = false): boolean {
  return (
    id(p.mutationId) &&
    (!expected || (revision(p.expectedRevision) && p.expectedRevision < Number.MAX_SAFE_INTEGER))
  );
}
export function isSaasManagementParams(method: SaasMethod, value: unknown): boolean {
  switch (method) {
    case RPC_METHODS.createProject:
      return (
        record(value, ["mutationId", "name", "allowedOrigins"]) &&
        mutation(value) &&
        label(value.name) &&
        origins(value.allowedOrigins)
      );
    case RPC_METHODS.getProject:
      return record(value, ["projectId"]) && id(value.projectId);
    case RPC_METHODS.setProjectStatus:
      return (
        record(value, ["projectId", "mutationId", "expectedRevision", "status"]) &&
        id(value.projectId) &&
        mutation(value, true) &&
        (value.status === "active" || value.status === "disabled")
      );
    case RPC_METHODS.getProjectCredential:
      return (
        record(value, ["projectId", "credentialId"]) &&
        id(value.projectId) &&
        id(value.credentialId)
      );
    case RPC_METHODS.getCredentialIssuance:
      return (
        record(value, ["projectId", "issuanceId"]) && id(value.projectId) && id(value.issuanceId)
      );
    case RPC_METHODS.listProjectCredentials:
      return (
        record(value, ["projectId", "limit", "cursor"]) && id(value.projectId) && pageParams(value)
      );
    case RPC_METHODS.createProjectCredential:
      return (
        record(value, [
          "projectId",
          "issuanceId",
          "nativeClient",
          "label",
          "preset",
          "expiresAt",
        ]) &&
        id(value.projectId) &&
        id(value.issuanceId) &&
        typeof value.nativeClient === "boolean" &&
        label(value.label) &&
        preset(value.preset) &&
        optional(value, "expiresAt", time)
      );
    case RPC_METHODS.rotateProjectCredential:
      return (
        record(value, ["projectId", "credentialId", "issuanceId", "expectedRevision"]) &&
        id(value.projectId) &&
        id(value.credentialId) &&
        id(value.issuanceId) &&
        revision(value.expectedRevision) &&
        value.expectedRevision < Number.MAX_SAFE_INTEGER
      );
    case RPC_METHODS.revokeProjectCredential:
      return (
        record(value, ["projectId", "credentialId", "mutationId", "expectedRevision"]) &&
        id(value.projectId) &&
        id(value.credentialId) &&
        mutation(value, true)
      );
    case RPC_METHODS.createReviewSession:
      return (
        record(value, ["projectId", "mutationId", "label", "expiresAt"]) &&
        id(value.projectId) &&
        mutation(value) &&
        label(value.label) &&
        optional(value, "expiresAt", time)
      );
    case RPC_METHODS.listReviewSessions:
      return (
        record(value, ["projectId", "limit", "cursor"]) && id(value.projectId) && pageParams(value)
      );
    case RPC_METHODS.getReviewSession:
      return (
        record(value, ["projectId", "reviewSessionId"]) &&
        id(value.projectId) &&
        id(value.reviewSessionId)
      );
    case RPC_METHODS.completeReviewSession:
      return (
        record(value, ["projectId", "reviewSessionId", "mutationId", "expectedRevision"]) &&
        id(value.projectId) &&
        id(value.reviewSessionId) &&
        mutation(value, true)
      );
    default:
      return false;
  }
}
/** Request validation must precede this internal dispatcher; exact-key guards still reject unsolicited fields. */
export function isSaasManagementResult(
  method: SaasMethod,
  value: unknown,
  p: Record<string, unknown>,
  context: SaasResultContext,
): boolean {
  if (
    !isSaasManagementParams(method, p) ||
    (method !== RPC_METHODS.createProject &&
      (!id(context.projectId) || p.projectId !== context.projectId))
  )
    return false;
  const mutating = Object.hasOwn(p, "mutationId");
  const mutationKeys = mutating ? ["mutationId"] : [];
  if (
    method === RPC_METHODS.createProject ||
    method === RPC_METHODS.getProject ||
    method === RPC_METHODS.setProjectStatus
  ) {
    if (
      !record(value, ["project", ...mutationKeys]) ||
      (mutating && value.mutationId !== p.mutationId) ||
      !checkSaasProjectConstraints(value.project) ||
      (method !== RPC_METHODS.createProject && value.project.projectId !== context.projectId)
    )
      return false;
    if (method === RPC_METHODS.createProject)
      return (
        value.project.name === p.name &&
        value.project.status === "active" &&
        value.project.revision === 1 &&
        equalReviewJson(value.project.allowedOrigins, p.allowedOrigins)
      );
    return (
      method !== RPC_METHODS.setProjectStatus ||
      (value.project.status === p.status &&
        value.project.revision === (p.expectedRevision as number) + 1)
    );
  }
  if (method === RPC_METHODS.listReviewSessions) {
    return (
      record(value, [
        "projectId",
        "items",
        "limit",
        "cursor",
        "snapshotAt",
        "nextCursor",
        "limitations",
      ]) &&
      value.projectId === context.projectId &&
      page(value, p as unknown as SaasPageParams) &&
      (value.items as unknown[]).every(
        (item) => checkDurableReviewSessionConstraints(item) && item.projectId === context.projectId,
      ) &&
      ordered(
        value.items as DurableReviewSession[],
        (item) => [item.createdAt, "", item.reviewSessionId],
        value.snapshotAt as number,
      )
    );
  }
  if (
    method === RPC_METHODS.createReviewSession ||
    method === RPC_METHODS.getReviewSession ||
    method === RPC_METHODS.completeReviewSession
  ) {
    if (
      !record(value, ["review", ...mutationKeys]) ||
      (mutating && value.mutationId !== p.mutationId) ||
      !checkDurableReviewSessionConstraints(value.review) ||
      value.review.projectId !== context.projectId
    )
      return false;
    if (method === RPC_METHODS.createReviewSession)
      return (
        value.review.label === p.label &&
        (p.expiresAt === undefined || value.review.expiresAt === p.expiresAt) &&
        value.review.status === "open" &&
        value.review.revision === 1
      );
    return (
      value.review.reviewSessionId === p.reviewSessionId &&
      (method !== RPC_METHODS.completeReviewSession ||
        (value.review.status === "completed" &&
          value.review.revision === (p.expectedRevision as number) + 1))
    );
  }
  if (method === RPC_METHODS.getProjectCredential || method === RPC_METHODS.getCredentialIssuance) {
    const issuance = method === RPC_METHODS.getCredentialIssuance;
    return (
      record(value, ["credential", ...(issuance ? ["issuanceId"] : [])]) &&
      checkProjectCredentialConstraints(value.credential) &&
      value.credential.projectId === context.projectId &&
      (issuance
        ? value.issuanceId === p.issuanceId &&
          value.credential.issuanceId === p.issuanceId &&
          value.credential.status === "active"
        : value.credential.credentialId === p.credentialId)
    );
  }
  if (method === RPC_METHODS.listProjectCredentials) {
    return (
      record(value, [
        "projectId",
        "items",
        "limit",
        "cursor",
        "snapshotAt",
        "nextCursor",
        "limitations",
      ]) &&
      value.projectId === context.projectId &&
      page(value, p as unknown as SaasPageParams) &&
      (value.items as unknown[]).every(
        (item) => checkProjectCredentialConstraints(item) && item.projectId === context.projectId,
      ) &&
      ordered(
        value.items as ProjectCredential[],
        (item) => [item.createdAt, "", item.credentialId],
        value.snapshotAt as number,
      )
    );
  }
  const revoke = method === RPC_METHODS.revokeProjectCredential;
  if (
    method !== RPC_METHODS.createProjectCredential &&
    method !== RPC_METHODS.rotateProjectCredential &&
    !revoke
  )
    return false;
  const key = revoke ? "mutationId" : "issuanceId";
  if (
    !record(value, ["credential", key, ...(revoke ? [] : ["status", "secret"])]) ||
    value[key] !== p[key] ||
    !checkProjectCredentialConstraints(value.credential) ||
    value.credential.projectId !== context.projectId
  )
    return false;
  const credential = value.credential;
  if (!revoke && credential.issuanceId !== p.issuanceId) return false;
  if (method === RPC_METHODS.createProjectCredential) {
    if (
      credential.revision !== 1 ||
      credential.label !== p.label ||
      credential.preset !== p.preset ||
      credential.nativeClient !== p.nativeClient ||
      (p.expiresAt !== undefined && credential.expiresAt !== p.expiresAt)
    )
      return false;
  } else if (
    credential.credentialId !== p.credentialId ||
    credential.revision !== (p.expectedRevision as number) + 1
  )
    return false;
  return revoke
    ? credential.status === "revoked"
    : credential.status === "active" &&
        (value.status === "issued"
          ? secret(value.secret)
          : value.status === "replayed" && !Object.hasOwn(value, "secret"));
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isSaasProject(value: unknown): value is SaasProject {
  try {return checkSaasProjectConstraints(value) && SaasProjectSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isProjectCredential(value: unknown): value is ProjectCredential {
  try {return checkProjectCredentialConstraints(value) && ProjectCredentialSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isDurableReviewSession(value: unknown): value is DurableReviewSession {
  try {return checkDurableReviewSessionConstraints(value) && DurableReviewSessionSchema.safeParse(value).success;} catch {return false;}
}
