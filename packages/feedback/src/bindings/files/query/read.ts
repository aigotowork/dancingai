/** @aiPurpose Map public xschema observations to current records without mixing metadata and body versions. */
import type {Diagnostic, Json} from "@icomment/xschema";
import type {ContextInputQuality} from "@icomment/xschema/contexts";
import type {CurrentDirectReader} from "../direct.js";
import type {CurrentRead, CurrentQueryObservation, FeedbackCoverage} from "../../../services/contracts.js";

/** @aiPurpose Type one private public-SQL projection row. @aiUsage Keep raw projection decoding within this query adapter. */
export type Row = Record<string, Json>;
/** @aiPurpose Return a body observation with its original diagnostics. @aiUsage Merge its coverage before claiming complete current data. */
export type ReadResult = {read: CurrentRead; diagnostics: Diagnostic[]; coverage?: FeedbackCoverage};

/** @aiPurpose Decode JSON projected by SQLite without treating absent facts as objects. @aiUsage Only pass values from the public SQL observation. */
export function mapping(value: Json | undefined): Record<string, Json> | undefined {
  const decoded: unknown = typeof value === "string" ? JSON.parse(value) : value;
  return decoded && typeof decoded === "object" && !Array.isArray(decoded) ? decoded as Record<string, Json> : undefined;
}

/** @aiPurpose Hydrate an indexed hit through the operation's direct reader with its original source version. @aiUsage Both YAML and Markdown bodies are checked against the indexed fingerprint; no SQL read or projected body is a fallback. */
export async function readRow(row: Row, direct: Pick<CurrentDirectReader, "hydrate">): Promise<ReadResult> {
  const address = typeof row.path === "string" ? row.path : "";
  const unavailable = (reason: string, message: string): ReadResult => ({read: {state: "unavailable", address, reason},
    diagnostics: [{code: reason, message, subject: {path: address}}]});
  if (!mapping(row.metadata) || row.kind !== "file") return unavailable("invalid_document", "The selected address has no readable file metadata.");
  if (typeof row.fingerprint !== "string" || !row.fingerprint) return unavailable("unversioned_source", "The indexed record has no source fingerprint for body hydration.");
  const response = await direct.hydrate(address, row.fingerprint);
  if ("error" in response) return unavailable(response.error.code, response.error.message);
  const read = response.items[0];
  if (!read) return {...unavailable("incomplete_content", "The direct reader returned no record observation."), coverage: response.coverage};
  if (read.state === "valid" && (row.model === "invalid" || row.model === "conflict")) {
    return {read: {state: "invalid", document: read.record, ...(read.fingerprint ? {fingerprint: read.fingerprint} : {})}, diagnostics: response.diagnostics, coverage: response.coverage};
  }
  return {read, diagnostics: response.diagnostics, coverage: response.coverage};
}

/** @aiPurpose Merge actual sub-observation coverage without upgrading incomplete results. @aiUsage Per-file observations do not create a multi-file snapshot. */
export function absorb<T>(result: {items: T[]; coverage: FeedbackCoverage; diagnostics: Diagnostic[]; observations?: CurrentQueryObservation[]; inputQuality?: ContextInputQuality}, observed: {coverage: FeedbackCoverage; diagnostics: Diagnostic[]; observation?: CurrentQueryObservation; observations?: CurrentQueryObservation[]; inputQuality?: ContextInputQuality}): void {
  result.diagnostics.push(...observed.diagnostics);
  result.coverage.complete &&= observed.coverage.complete;
  result.coverage.truncated ||= observed.coverage.truncated;
  result.coverage.omissions.push(...observed.coverage.omissions);
  if (observed.inputQuality) {
    const total = result.inputQuality ??= {diagnostics: 0, omissions: 0, omittedDiagnostics: 0, omittedOmissions: 0};
    for (const key of ['diagnostics', 'omissions', 'omittedDiagnostics', 'omittedOmissions'] as const) total[key] += observed.inputQuality[key];
    for (const key of ['ignoreSources', 'omittedIgnoreSources'] as const) if (observed.inputQuality[key] !== undefined) total[key] = (total[key] ?? 0) + observed.inputQuality[key];
  }
  for (const observation of observed.observations ?? (observed.observation ? [observed.observation] : [])) {
    const existing = result.observations ??= [];
    if (!existing.some(item => item.receipt.contextId === observation.receipt.contextId && item.receipt.epoch === observation.receipt.epoch && item.receipt.generation === observation.receipt.generation
      && JSON.stringify(item.inputReference) === JSON.stringify(observation.inputReference)
      && item.read === observation.read && JSON.stringify(item.publication) === JSON.stringify(observation.publication) && item.invalidationRevision === observation.invalidationRevision
      && item.stale === observation.stale && JSON.stringify(item.evidence) === JSON.stringify(observation.evidence))) existing.push(observation);
  }
}
