import { isSaasOrigin, type JsonValue } from "@dancingai/inspection-contracts/protocol";
import { reviewRetentionId } from "../domain/retention-model.js";
import { ServerServiceError } from "../domain/service-failure.js";
import type {
  OwnedRecord,
  ProjectPermission,
  ReviewSessionRecord,
} from "../domain/service-model.js";
import { cloneBoundedJson } from "../storage/clone.js";
import type { ServiceTransaction } from "../storage/repository-ports.js";
import type { ContextAuthority } from "./context.js";
import type { ServiceContext } from "./contracts.js";
import { enqueueActivity } from "./event-delivery.js";

export function textId(value: string): string {
  if (typeof value !== "string" || !value || value.length > 128)
    throw new ServerServiceError("invalid-input");
  return value;
}
export function origins(values: string[]): string[] {
  if (!Array.isArray(values) || values.length > 32) throw new ServerServiceError("invalid-input");
  return [
    ...new Set(
      values.map((value) => {
        if (!isSaasOrigin(value, "client"))
          throw new ServerServiceError("invalid-input", "Invalid origin");
        return value;
      }),
    ),
  ];
}
export async function review(
  tx: ServiceTransaction,
  projectId: string,
  id: string,
  now: number,
  writable = false,
): Promise<ReviewSessionRecord> {
  const found = await tx.get("reviews", projectId, textId(id));
  if (!found || (await tx.get("retention", projectId, reviewRetentionId(id))))
    throw new ServerServiceError("not-found");
  if (
    writable &&
    (found.status !== "open" || (found.expiresAt !== undefined && found.expiresAt <= now))
  )
    throw new ServerServiceError("review-terminal");
  return found;
}
export async function activity(
  tx: ServiceTransaction,
  authority: ContextAuthority,
  context: ServiceContext,
  type: string,
  reviewSessionId?: string,
): Promise<void> {
  const event = {
    id: authority.crypto.id(),
    projectId: authority.project(context),
    createdAt: authority.clock.now(),
    actorId: context.principalId,
    requestId: context.requestId,
    type,
    ...(reviewSessionId === undefined ? {} : { reviewSessionId }),
  };
  await tx.put("activities", event);
  await enqueueActivity(tx, authority, event);
}
export async function transaction<T>(
  authority: ContextAuthority,
  context: ServiceContext,
  permission: ProjectPermission,
  work: (tx: ServiceTransaction) => Promise<T>,
  write = true,
): Promise<T> {
  const projectId = authority.project(context);
  const run = write
    ? authority.repositories.transaction.bind(authority.repositories)
    : authority.repositories.read.bind(authority.repositories);
  return run(projectId, async (tx) => {
    await authority.authorize(context, tx, permission);
    const result = await work(tx);
    await authority.authorize(context, tx, permission);
    return result;
  });
}
export async function mutation<T>(
  authority: ContextAuthority,
  tx: ServiceTransaction,
  context: ServiceContext,
  family: string,
  target: string,
  mutationId: string,
  input: unknown,
  action: () => Promise<T>,
): Promise<T> {
  const projectId = authority.project(context);
  const now = authority.clock.now();
  const { id, digest } = mutationIdentity(authority, context, family, target, mutationId, input);
  const prior = await priorMutation<T>(authority, tx, context, family, target, mutationId, input);
  if (prior !== undefined) return prior;
  const result = await action();
  await tx.put("mutations", {
    id,
    projectId,
    createdAt: now,
    expiresAt: now + authority.repositories.limits.mutationLifetimeMs,
    digest,
    result: cloneBoundedJson(result) as JsonValue,
  });
  return result;
}
function mutationIdentity(
  authority: ContextAuthority,
  context: ServiceContext,
  family: string,
  target: string,
  mutationId: string,
  input: unknown,
) {
  return {
    id: authority.crypto.digest(
      JSON.stringify([context.principalId, family, target, textId(mutationId)]),
    ),
    digest: authority.crypto.digest(
      stableJson(input, authority.repositories.limits.maxRecordBytes),
    ),
  };
}
export async function priorMutation<T>(
  authority: ContextAuthority,
  tx: ServiceTransaction,
  context: ServiceContext,
  family: string,
  target: string,
  mutationId: string,
  input: unknown,
): Promise<T | undefined> {
  const { id, digest } = mutationIdentity(authority, context, family, target, mutationId, input);
  const prior = await tx.get("mutations", authority.project(context), id);
  if (!prior) return;
  if (prior.digest !== digest) throw new ServerServiceError("conflict", "Mutation input changed");
  if (prior.expiresAt <= authority.clock.now())
    throw new ServerServiceError("conflict", "Mutation replay expired");
  return cloneBoundedJson(prior.result) as T;
}

/** Canonical, bounded input encoding; reject cycles/non-JSON before digest or side effects. */
export function stableJson(value: unknown, maxBytes = 262144): string {
  const seen = new Set<object>();
  let remaining = maxBytes;
  const take = (encoded: string): string => {
    remaining -= Buffer.byteLength(encoded, "utf8");
    if (remaining < 0) throw new ServerServiceError("limit-exceeded");
    return encoded;
  };
  const encode = (entry: unknown, depth: number): string => {
    if (depth > 64) throw new ServerServiceError("invalid-input");
    if (entry === null || typeof entry === "boolean") return take(JSON.stringify(entry));
    if (typeof entry === "string") {
      if (entry.length > remaining) throw new ServerServiceError("limit-exceeded");
      return take(JSON.stringify(entry));
    }
    if (typeof entry === "number" && Number.isFinite(entry)) return take(JSON.stringify(entry));
    if (!entry || typeof entry !== "object" || seen.has(entry))
      throw new ServerServiceError("invalid-input", "Expected bounded JSON input");
    seen.add(entry);
    try {
      if (Array.isArray(entry)) {
        if (entry.length > remaining) throw new ServerServiceError("limit-exceeded");
        return take("[") + entry.map((item) => encode(item, depth + 1)).join(take(",")) + take("]");
      }
      if (
        Object.getPrototypeOf(entry) !== Object.prototype &&
        Object.getPrototypeOf(entry) !== null
      )
        throw new ServerServiceError("invalid-input");
      const keys = Object.keys(entry).sort();
      if (keys.length > remaining) throw new ServerServiceError("limit-exceeded");
      const parts: string[] = [];
      for (const key of keys) {
        const descriptor = Object.getOwnPropertyDescriptor(entry, key);
        if (!descriptor || !("value" in descriptor)) throw new ServerServiceError("invalid-input");
        if (descriptor.value !== undefined)
          parts.push(take(JSON.stringify(key)) + take(":") + encode(descriptor.value, depth + 1));
      }
      return take("{") + parts.join(take(",")) + take("}");
    } finally {
      seen.delete(entry);
    }
  };
  const result = encode(value, 0);
  if (Buffer.byteLength(result, "utf8") > maxBytes) throw new ServerServiceError("limit-exceeded");
  return result;
}
/**
 * @aiPurpose Keep existing metadata services on the shared cursor implementation.
 * @aiUsage Page an authorized record collection with its canonical selector and creation key.
 */
export { page } from "./history-pagination.js";
export function recordKey(value: OwnedRecord): [number, string, string] {
  return [value.createdAt, value.id, ""];
}
