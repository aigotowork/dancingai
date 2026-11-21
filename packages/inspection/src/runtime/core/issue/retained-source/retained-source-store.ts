import {
  type AnomalyEvidence,
  type AuditFinding,
  type AuditRun,
  createId,
  type IssuePromotionRequest,
} from "@dancingai/inspection-contracts/values";
import { readIssueId } from "../issue-clone.js";
import { readIssueLimit } from "../issue-request.js";
import {
  type AuditRunLookupResult,
  DEFAULT_SOURCE_AUDIT_RUN_LIMIT,
  DEFAULT_SOURCE_BYTE_LIMIT,
  DEFAULT_SOURCE_QUERY_LIMIT,
  DEFAULT_SOURCE_TTL_MS,
  type IssuePromotionCapture,
  MAX_SOURCE_ANOMALIES,
  MAX_SOURCE_AUDIT_RUN_LIMIT,
  MAX_SOURCE_BYTE_LIMIT,
  MAX_SOURCE_QUERY_LIMIT,
  MAX_SOURCE_TTL_MS,
  type RetainAuditRunRequest,
  type RetainedAnomaliesResult,
  type RetainedAnomalyResult,
  type RetainedSourceOptions,
  type RetainVisualAnomaliesRequest,
  type SourceMissingResult,
  type SourceUnavailableResult,
} from "./retained-source-contracts.js";
import { bindAnomalySources, bindAuditSource } from "./retained-source-value.js";

interface SourceEntryBase {
  readonly key: string;
  readonly expiresAt: number;
  readonly byteSize: number;
}
type SourceEntry = SourceEntryBase &
  (
    | { readonly kind: "audit"; readonly run: AuditRun; readonly findings: readonly AuditFinding[] }
    | { readonly kind: "anomaly"; readonly anomaly: AnomalyEvidence }
  );

export type SourcePromotionResolution =
  | {
      readonly status: "found";
      readonly capture: IssuePromotionCapture;
      readonly isCurrent: () => boolean;
    }
  | SourceMissingResult
  | SourceUnavailableResult;

/** Owns only bounded observation payloads and recent expiration facts, never Issue mutations. */
export class RetainedSourceStore {
  readonly #entries = new Map<string, SourceEntry>();
  readonly #expired = new Map<
    string,
    Extract<SourceMissingResult, { status: "expired" }>["reason"]
  >();
  readonly #runLimit: number;
  readonly #ttlMs: number;
  readonly #byteLimit: number;
  readonly #clock: () => number;
  #bytes = 0;
  #sequence = 0;
  readonly #instanceId = createId("source");

  constructor(options: RetainedSourceOptions, clock: () => number) {
    this.#runLimit = readIssueLimit(
      options.auditRunLimit,
      DEFAULT_SOURCE_AUDIT_RUN_LIMIT,
      MAX_SOURCE_AUDIT_RUN_LIMIT,
      "Audit runs",
    );
    this.#ttlMs = readIssueLimit(
      options.ttlMs,
      DEFAULT_SOURCE_TTL_MS,
      MAX_SOURCE_TTL_MS,
      "Source TTL",
    );
    this.#byteLimit = readIssueLimit(
      options.byteLimit,
      DEFAULT_SOURCE_BYTE_LIMIT,
      MAX_SOURCE_BYTE_LIMIT,
      "Source bytes",
    );
    this.#clock = clock;
  }

  retainAudit(request: RetainAuditRunRequest): AuditRunLookupResult {
    const { run, findings } = bindAuditSource(request, this.#allocateId("run"));
    const entry: SourceEntry = {
      kind: "audit",
      key: `audit:${run.id}`,
      run,
      findings,
      expiresAt: this.#clock() + this.#ttlMs,
      byteSize: byteSize({ run, findings }),
    };
    if (!this.#insert([entry])) return { status: "unavailable", reason: "capacity" };
    return this.getAudit(run.id, MAX_SOURCE_QUERY_LIMIT);
  }

  retainAnomalies(request: RetainVisualAnomaliesRequest): RetainedAnomaliesResult {
    const anomalies = bindAnomalySources(request, () => this.#allocateId("anomaly"));
    const expiresAt = this.#clock() + this.#ttlMs;
    const entries: SourceEntry[] = anomalies.map((anomaly) => ({
      kind: "anomaly",
      key: `anomaly:${anomaly.id}`,
      anomaly,
      expiresAt,
      byteSize: byteSize(anomaly),
    }));
    if (!this.#insert(entries)) return { status: "unavailable", reason: "capacity" };
    return {
      status: request.truncated ? "truncated" : anomalies.length === 0 ? "empty" : "found",
      anomalies: structuredClone(anomalies),
      truncated: request.truncated,
      limitations: [...request.limitations],
      expiresAt,
    };
  }

  getAudit(runId: string, requestedLimit?: number): AuditRunLookupResult {
    readIssueId(runId, "runId");
    const limit = readIssueLimit(
      requestedLimit,
      DEFAULT_SOURCE_QUERY_LIMIT,
      MAX_SOURCE_QUERY_LIMIT,
      "Audit query",
    );
    this.#expire();
    const key = `audit:${runId}`;
    const entry = this.#entries.get(key);
    if (entry?.kind !== "audit") return this.#missing(key);
    const limited = entry.findings.length > limit;
    const truncated = entry.run.truncated || limited;
    const limitations = [...entry.run.limitations];
    if (limited) {
      if (limitations.length === 32) limitations.pop();
      limitations.push(`finding-limit:${limit}`);
    }
    return {
      status: truncated ? "truncated" : entry.findings.length === 0 ? "empty" : "found",
      run: structuredClone(entry.run),
      findings: structuredClone(entry.findings.slice(0, limit)),
      truncated,
      limitations,
      expiresAt: entry.expiresAt,
    };
  }

  getAnomaly(findingId: string): RetainedAnomalyResult {
    readIssueId(findingId, "findingId");
    this.#expire();
    const key = `anomaly:${findingId}`;
    const entry = this.#entries.get(key);
    return entry?.kind === "anomaly"
      ? { status: "found", anomaly: structuredClone(entry.anomaly), expiresAt: entry.expiresAt }
      : this.#missing(key);
  }

  resolve(request: IssuePromotionRequest): SourcePromotionResolution {
    this.#expire();
    if (request.origin === "manual") return { status: "unavailable", reason: "unsupported-origin" };
    const key =
      request.origin === "audit" ? `audit:${request.runId}` : `anomaly:${request.findingId}`;
    const entry = this.#entries.get(key);
    if (entry === undefined) return this.#missing(key);
    let capture: IssuePromotionCapture;
    if (entry.kind === "audit") {
      const finding = entry.findings.find(({ id }) => id === request.findingId);
      if (finding === undefined) return { status: "not-found" };
      if (entry.run.status !== "completed")
        return { status: "unavailable", reason: "source-not-promotable" };
      capture = { origin: "audit", request, finding };
    } else capture = { origin: "visual-anomaly", request, anomaly: entry.anomaly };
    return {
      status: "found",
      capture: structuredClone(capture),
      isCurrent: () => {
        this.#expire();
        return this.#entries.get(key) === entry;
      },
    };
  }

  clear(): void {
    for (const key of this.#entries.keys()) this.#remove(key, "session-replaced");
  }

  dispose(): void {
    this.#entries.clear();
    this.#expired.clear();
    this.#bytes = 0;
  }

  #allocateId(kind: string): string {
    return `${this.#instanceId}:${kind}:${++this.#sequence}`;
  }

  #insert(entries: readonly SourceEntry[]): boolean {
    const bytes = entries.reduce((sum, entry) => sum + entry.byteSize, 0);
    if (bytes > this.#byteLimit) return false;
    this.#expire();
    const incomingRuns = entries.filter((entry) => entry.kind === "audit").length;
    const incomingAnomalies = entries.length - incomingRuns;
    while (this.#count("audit") + incomingRuns > this.#runLimit) this.#evictOldest("audit");
    while (this.#count("anomaly") + incomingAnomalies > MAX_SOURCE_ANOMALIES)
      this.#evictOldest("anomaly");
    while (this.#bytes + bytes > this.#byteLimit) this.#evictOldest();
    for (const entry of entries) {
      this.#entries.set(entry.key, entry);
      this.#bytes += entry.byteSize;
    }
    return true;
  }

  #count(kind: SourceEntry["kind"]): number {
    return [...this.#entries.values()].filter((entry) => entry.kind === kind).length;
  }

  #expire(): void {
    const now = this.#clock();
    for (const [key, entry] of this.#entries) {
      if (now >= entry.expiresAt) this.#remove(key, "ttl");
    }
  }

  #evictOldest(kind?: SourceEntry["kind"]): void {
    for (const [key, entry] of this.#entries) {
      if (kind === undefined || kind === entry.kind) {
        this.#remove(key, "evicted");
        return;
      }
    }
  }

  #remove(
    key: string,
    reason: Extract<SourceMissingResult, { status: "expired" }>["reason"],
  ): void {
    const entry = this.#entries.get(key);
    if (entry === undefined) return;
    this.#bytes -= entry.byteSize;
    this.#entries.delete(key);
    this.#expired.set(key, reason);
    if (this.#expired.size > this.#runLimit + MAX_SOURCE_ANOMALIES) {
      const oldest = this.#expired.keys().next().value;
      if (oldest !== undefined) this.#expired.delete(oldest);
    }
  }

  #missing(key: string): SourceMissingResult {
    const reason = this.#expired.get(key);
    return reason === undefined ? { status: "not-found" } : { status: "expired", reason };
  }
}

function byteSize(value: unknown): number {
  // UTF-16 storage is bounded conservatively without a browser or Node-specific encoder.
  return JSON.stringify(value).length * 2;
}
