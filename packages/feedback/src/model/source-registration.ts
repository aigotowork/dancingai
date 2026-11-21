/** @aiPurpose Validates D-021 source registration against an authoritative snapshot without performing writes. */
import { parseContract } from "./boundary.js";
import { canonicalJson } from "./canonical-json.js";
import { asJsonObject } from "./ids.js";
import { rejected, snapshot } from "./internal.js";
import type { ApplicationResult } from "./ports.js";
import type { Project, SourceConnection } from "./types.js";

const identity = (source: SourceConnection): string =>
  canonicalJson([source.projectId, source.sourceType, source.externalIdentity]);
const integrity = (message: string): ApplicationResult<never> =>
  ({ ok: false, error: { kind: "provider", code: "integrity", message, retryable: false } });

/**
 * @aiPurpose Rejects inconsistent membership and exact identity conflicts, returning only newly created sources.
 * @aiUsage Supply the complete current project's sources plus all existing requested-ID matches, including foreign matches, from the same commit arbitration. Parse registrations as active SourceConnection values; identical repeats/confirmations add nothing. The provider must still establish authoritative absence, append returned IDs once to the latest Project, and commit sources/membership/receipt atomically after original-receipt replay.
 */
export function validateSourceRegistrations(
  project: Project, existingSources: ReadonlyArray<SourceConnection>, registrations: ReadonlyArray<SourceConnection>,
): ApplicationResult<ReadonlyArray<SourceConnection>> {
  const parsedProject = parseContract("project", project);
  if (!parsedProject.ok) return integrity("source registration requires a valid authoritative Project");
  if (!Array.isArray(existingSources)) return integrity("source registration requires authoritative source records");
  if (!Array.isArray(registrations)) return rejected("validation", "source registrations must be an array");
  const current = parsedProject.value;
  const members = new Set(current.sourceIds);
  const byId = new Map<SourceConnection["sourceId"], SourceConnection>();
  const byIdentity = new Map<string, SourceConnection>();
  for (const value of existingSources) {
    const parsed = parseContract("sourceConnection", value);
    if (!parsed.ok) return integrity("source registration encountered an invalid existing source");
    const source = parsed.value;
    if (byId.has(source.sourceId) || byIdentity.has(identity(source))) return integrity("existing source identity is not unique");
    if (source.projectId === current.projectId && !members.has(source.sourceId)) return integrity("existing source is missing from Project.sourceIds");
    byId.set(source.sourceId, source);
    byIdentity.set(identity(source), source);
  }
  for (const sourceId of members) {
    if (byId.get(sourceId)?.projectId !== current.projectId) return integrity("Project.sourceIds has a missing or foreign source");
  }

  const additions: SourceConnection[] = [];
  for (const value of registrations) {
    const parsed = parseContract("sourceRegistration", value);
    if (!parsed.ok) return parsed;
    const source = parsed.value;
    if (source.projectId !== current.projectId) return rejected("validation", "source registration must match the Project scope");
    const previous = byId.get(source.sourceId);
    if (previous) {
      if (canonicalJson(asJsonObject(previous)) !== canonicalJson(asJsonObject(source))) return rejected("version-conflict", "sourceId already has a different registration", { sourceId: source.sourceId });
      continue;
    }
    if (byIdentity.has(identity(source))) return rejected("version-conflict", "source identity is already registered under another sourceId");
    byId.set(source.sourceId, source);
    byIdentity.set(identity(source), source);
    additions.push(source);
  }
  return { ok: true, value: snapshot(additions) };
}
