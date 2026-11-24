import {retainedIssue, type RetainedAnnotation} from '../annotation.js';
import type Database from "better-sqlite3";
import { ServerServiceError } from "../../domain/service-failure.js";
import type { FoundationLimits, RecordKind, ServiceRecordMap } from "../../domain/service-model.js";
import { assertHistoryQuery } from "../history-query.js";
import { MemoryStorageCore } from "../memory-storage.js";
import { emptyRepositoryState, validateRepositoryState } from "../repositories/state.js";
import { createRepositoryTransaction } from "../repositories/transaction.js";
import type {
  EvidenceHistoryRecords,
  RepositoryState,
  ServiceTransaction,
} from "../repository-ports.js";
import { decodeSqliteRow, readSqliteState } from "./row-mapping.js";

const targetedKinds = new Set<RecordKind>(["projects", "credentials", "reviews", "bindings"]);

/**
 * @aiPurpose Read related SQLite records without reconstructing unrelated project evidence.
 * @aiUsage Own inside the existing BEGIN IMMEDIATE callback; close after commit or rollback.
 */
export function createSqliteReadTransaction(
  db: Database.Database,
  limits: FoundationLimits,
  projectId: string | undefined,
) {
  let active = true;
  let fallback: ReturnType<typeof createRepositoryTransaction> | undefined;
  const assert = (scope?: string) => {
    if (!active) throw new ServerServiceError("unavailable", "Transaction capability is closed");
    if (scope !== undefined && projectId !== undefined && scope !== projectId)
      throw new ServerServiceError("not-found");
  };
  const readonly = async () => {
    assert();
    throw new ServerServiceError("unavailable", "Transaction capability is read-only");
  };
  const full = () => {
    assert();
    fallback ??= createRepositoryTransaction(
      readSqliteState(db, projectId, limits),
      limits,
      projectId,
      false,
    );
    return fallback.tx;
  };
  const get = <K extends RecordKind>(
    kind: K,
    scope: string,
    id: string,
  ): ServiceRecordMap[K] | undefined => {
    const row = db
      .prepare(`SELECT * FROM foundation_${kind} WHERE project_id=? AND id=?`)
      .get(scope, id);
    return row === undefined
      ? undefined
      : (decodeSqliteRow(`foundation_${kind}`, row) as ServiceRecordMap[K]);
  };
  const include = <K extends RecordKind>(
    state: RepositoryState,
    kind: K,
    scope: string,
    id: string,
  ) => {
    if (state.records[kind].some((record) => record.projectId === scope && record.id === id))
      return;
    const record = get(kind, scope, id);
    if (!record) throw new ServerServiceError("corrupt-storage", "Missing SQLite parent record");
    (state.records[kind] as ServiceRecordMap[K][]).push(record);
  };
  const validate = (state: RepositoryState) => {
    try {
      for (const value of [...state.evidence.issues, ...state.evidence.timeline]) {
        const scope = "context" in value ? value.context.scope : value;
        include(state, "bindings", scope.projectId, scope.sessionId);
      }
      for (const kind of ["credentials", "reviews", "bindings"] as const)
        for (const record of state.records[kind])
          include(state, "projects", record.projectId, record.projectId);
      for (const binding of state.records.bindings)
        if (binding.reviewSessionId !== undefined)
          include(state, "reviews", binding.projectId, binding.reviewSessionId);
      return validateRepositoryState(state, limits);
    } catch {
      throw new ServerServiceError("corrupt-storage", "Invalid related SQLite records");
    }
  };
  const retention = (scope: string) => {
    // Withdrawal checks need journal reservation/tombstone relations, but no evidence payloads.
    const state = emptyRepositoryState();
    for (const kind of ["projects", "reviews", "bindings", "retention"] as const)
      (state.records[kind] as unknown[]).push(
        ...db
          .prepare(`SELECT * FROM foundation_${kind} WHERE project_id=? LIMIT ?`)
          .all(scope, limits.maxRecordsPerProject + 1)
          .map((row) => decodeSqliteRow(`foundation_${kind}`, row)),
      );
    return validateRepositoryState(state, limits).records.retention;
  };
  const tx: ServiceTransaction = {
    async queryHistory(kind, query) {
      assert(query.projectId);
      assertHistoryQuery(query);
      const timestamp = kind === "issues" ? "createdAt" : "occurredAt";
      const time = `json_extract(e.data,'$.${timestamp}')`;
      const after = query.after ? ` AND (${time},e.runtime_id,e.id) > (?,?,?)` : "";
      const values = db
        .prepare(`SELECT e.* FROM foundation_${kind} e
        JOIN foundation_bindings b ON b.project_id=e.project_id AND b.id=e.runtime_id
        WHERE e.project_id=? AND b.review_id=? AND ${time}<=?${after}
        ORDER BY ${time},e.runtime_id,e.id LIMIT ?`)
        .all(
          query.projectId,
          query.reviewSessionId,
          query.cutoff,
          ...(query.after ?? []),
          query.limit,
        );
      const state = emptyRepositoryState();
      (state.evidence[kind] as unknown[]).push(
        ...values.map((row) => decodeSqliteRow(`foundation_${kind}`, row)),
      );
      const checked = validate(state);
      return (kind === "issues" ? checked.evidence.issues.map(retainedIssue) : checked.evidence.timeline) as EvidenceHistoryRecords[typeof kind][];
    },
    async traceIssue(scope, params) {
      assert(scope.projectId);
      const row = db
        .prepare("SELECT * FROM foundation_issues WHERE project_id=? AND runtime_id=? AND id=?")
        .get(scope.projectId, scope.sessionId, params.issueId);
      if (row === undefined) return { status: "not-found", issueId: params.issueId, ...scope };
      const state = emptyRepositoryState();
      state.evidence.issues.push(
        decodeSqliteRow("foundation_issues", row) as RetainedAnnotation,
      );
      const canonical = validate(state).evidence.issues[0];
      const issue = canonical && retainedIssue(canonical);
      if (!issue) throw new ServerServiceError("corrupt-storage");
      const references =
        issue.evidence.timeline.status === "captured"
          ? issue.evidence.timeline.references.map((reference) => reference.id)
          : [];
      if (references.length) {
        const rows = db
          .prepare(
            `SELECT * FROM foundation_timeline WHERE project_id=? AND runtime_id=? AND id IN (${references.map(() => "?").join(",")})`,
          )
          .all(scope.projectId, scope.sessionId, ...references);
        state.evidence.timeline = rows.map(
          (value) =>
            decodeSqliteRow("foundation_timeline", value) as EvidenceHistoryRecords["timeline"],
        );
      }
      const engine = new MemoryStorageCore("volatile", limits);
      try {
        engine.openCanonical(validate(state).evidence);
        return await engine.issues.trace(scope, params);
      } finally {
        await engine.close();
      }
    },
    async projectIds() {
      assert();
      if (projectId !== undefined) throw new ServerServiceError("forbidden");
      const state = emptyRepositoryState();
      state.records.projects = db
        .prepare("SELECT * FROM foundation_projects LIMIT ?")
        .all(limits.maxProjects + 1)
        .map((row) => decodeSqliteRow("foundation_projects", row) as ServiceRecordMap["projects"]);
      return validate(state).records.projects.map((record) => record.id);
    },
    async get(kind, scope, id) {
      assert(scope);
      const record = get(kind, scope, id);
      if (record === undefined) return undefined;
      if (kind === "retention")
        return retention(scope).find((row) => row.id === id) as
          | ServiceRecordMap[typeof kind]
          | undefined;
      if (!targetedKinds.has(kind)) return full().get(kind, scope, id);
      const state = emptyRepositoryState();
      (state.records[kind] as ServiceRecordMap[typeof kind][]).push(record);
      return validate(state).records[kind][0];
    },
    async list(kind, scope) {
      assert(scope);
      if (kind === "retention") return retention(scope) as ServiceRecordMap[typeof kind][];
      if (!targetedKinds.has(kind)) return full().list(kind, scope);
      const state = emptyRepositoryState();
      (state.records[kind] as unknown[]).push(
        ...db
          .prepare(`SELECT * FROM foundation_${kind} WHERE project_id=? LIMIT ?`)
          .all(scope, limits.maxRecordsPerProject + 1)
          .map((row) => decodeSqliteRow(`foundation_${kind}`, row)),
      );
      return validate(state).records[kind];
    },
    put: readonly,
    remove: readonly,
    purgeReviewEvidence: readonly,
    importState: readonly,
    async evidence(scope) {
      assert(scope);
      return full().evidence(scope);
    },
    async getImportIdentity() {
      return full().getImportIdentity();
    },
    async isEmpty() {
      return full().isEmpty();
    },
  };
  return {
    tx,
    async close() {
      active = false;
      await fallback?.close();
    },
  };
}
