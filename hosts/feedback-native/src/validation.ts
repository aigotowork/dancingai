/** @aiPurpose Validates original targets and control results with canonical public values. */
import { asProjectId, asJsonObject, canonicalJson, parseContract } from "@dancingai/feedback/history-model";
import type { QueryResult } from "@dancingai/feedback/clients";
import { parseClientQueryResult } from "@dancingai/feedback/clients";
import type { BrowserProjectProfile, BrowserProjectTarget } from "./shared-contracts.js";

/** @aiPurpose Rejects unknown control fields instead of silently widening the public contract. @aiUsage Apply before provider or action effects. */
export function record(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(key => !keys.includes(key))) throw new TypeError("Unsupported control fields");
  return value as Record<string, unknown>;
}

/** @aiPurpose Snapshots the full caller/provider identity using Core value validation. @aiUsage No path normalization or current-profile substitution is permitted. */
export function target(value: unknown): BrowserProjectTarget {
  const input = record(value, ["backend", "dataDir", "projectId", "actor"]), actor = parseContract("actor", input.actor);
  if (!actor.ok || !["sqlite", "filesystem"].includes(String(input.backend)) || typeof input.dataDir !== "string" || !input.dataDir || input.dataDir.includes("\0")) throw new TypeError("Invalid original project target");
  return Object.freeze({ projectId: asProjectId(input.projectId), actor: Object.freeze(structuredClone(actor.value)), backend: input.backend as "sqlite" | "filesystem", dataDir: input.dataDir });
}

/** @aiPurpose Compares complete canonical plain objects. @aiUsage Use exact original target/policy values before acquisition; a label is insufficient. */
export function equal(left: object, right: object): boolean { return canonicalJson(asJsonObject(left)) === canonicalJson(asJsonObject(right)); }

/** @aiPurpose Reports transport faults in the canonical Client error union. @aiUsage No transport failure is a rollback or domain rejection. */
export function failure(code: "cancelled" | "unsupported-contract" | "transport-unavailable" | "invalid-response", message: string): QueryResult<never> {
  return { ok: false, error: { kind: "client", code, message } };
}

/** @aiPurpose Validates canonical QueryResult wrappers for Product control. @aiUsage Value-specific parsers must still check the expected operation before consumption. */
export function controlResult(raw: unknown): QueryResult<unknown> {
  const parsed = parseClientQueryResult(raw, value => ({ ok: true, value }));
  if (!parsed.ok) throw new TypeError("Malformed control result");
  return parsed.value;
}

/** @aiPurpose Validates the finite public configured-profile discovery response. @aiUsage These immutable targets come from native deployment configuration only. */
export function profiles(raw: unknown): ReadonlyArray<BrowserProjectProfile> {
  if (!Array.isArray(raw) || raw.length > 32) throw new TypeError("Invalid configured profile list");
  const seen = new Set<string>();
  return Object.freeze(raw.map(value => {
    const profile = record(value, ["id", "label", "target"]);
    if (typeof profile.id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(profile.id) || seen.has(profile.id) || typeof profile.label !== "string" || !profile.label || profile.label.length > 256) throw new TypeError("Invalid configured profile");
    seen.add(profile.id);
    return Object.freeze({ id: profile.id, label: profile.label, target: target(profile.target) });
  }));
}
