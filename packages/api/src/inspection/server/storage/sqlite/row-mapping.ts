import {readRetainedAnnotation} from '../annotation.js';
import { isDeepStrictEqual } from "node:util";
import type Database from "better-sqlite3";
import { ServerServiceError } from "../../domain/service-failure.js";
import { type FoundationLimits, RECORD_KINDS } from "../../domain/service-model.js";
import { emptyRepositoryState, validateRepositoryState } from "../repositories/state.js";
import type { RepositoryState } from "../repository-ports.js";

/**
 * @aiPurpose Validate SQLite ownership columns before reconstructing a canonical record.
 * @aiUsage Decode selected rows, then validate their payload and related records before returning them.
 */
export function decodeSqliteRow(table: string, value: unknown): unknown {
  const row = value as {
    project_id: string;
    id: string;
    runtime_id?: string;
    review_id?: string | null;
    credential_id?: string;
    data: string;
  };
  try {
    const parsed = JSON.parse(row.data);
    const record = table === "foundation_issues" ? readRetainedAnnotation(parsed) : parsed;
    const scope = record.schema === 'inspection-annotation/1' ? record.context.scope : record.scope ?? record;
    const id =
      table === "foundation_resolution_mutations"
        ? JSON.stringify([record.issueId, record.clientMutationId])
        : record.schema === 'inspection-annotation/1' ? record.annotation.address : record.id;
    if (
      row.project_id !== scope.projectId ||
      row.id !== id ||
      (row.runtime_id !== undefined && row.runtime_id !== scope.sessionId) ||
      (row.review_id !== undefined && (row.review_id ?? undefined) !== record.reviewSessionId) ||
      (row.credential_id !== undefined && row.credential_id !== record.credentialId)
    )
      throw new Error();
    return record;
  } catch {
    throw new ServerServiceError("corrupt-storage", "SQLite record ownership mismatch");
  }
}

export function readSqliteState(
  db: Database.Database,
  scope: string | undefined,
  limits: FoundationLimits,
): RepositoryState {
  const state = emptyRepositoryState();
  const query = (table: string, maximum: number) => {
    const bound = maximum * (scope === undefined ? limits.maxProjects : 1) + 1;
    const rows =
      scope === undefined
        ? db.prepare(`SELECT * FROM ${table} LIMIT ?`).all(bound)
        : db.prepare(`SELECT * FROM ${table} WHERE project_id=? LIMIT ?`).all(scope, bound);
    return rows.map((value) => decodeSqliteRow(table, value));
  };
  for (const kind of RECORD_KINDS)
    (state.records[kind] as unknown[]) = query(`foundation_${kind}`, limits.maxRecordsPerProject);
  state.evidence.issues = query(
    "foundation_issues",
    limits.maxIssues,
  ) as RepositoryState["evidence"]["issues"];
  state.evidence.timeline = query(
    "foundation_timeline",
    limits.maxTimelineRecords,
  ) as RepositoryState["evidence"]["timeline"];
  state.evidence.resolutionMutations = query(
    "foundation_resolution_mutations",
    limits.maxIssues * 4,
  ) as RepositoryState["evidence"]["resolutionMutations"];
  const meta = db
    .prepare("SELECT import_digest, import_mapping_digest FROM foundation_meta WHERE id=1")
    .get() as {
    import_digest: string | null;
    import_mapping_digest: string | null;
  };
  if (meta.import_digest !== null) state.importDigest = meta.import_digest;
  if (meta.import_mapping_digest !== null) state.importMappingDigest = meta.import_mapping_digest;
  return validateRepositoryState(state, limits);
}
interface SqlRow {
  project: string;
  id: string;
  runtime?: string;
  review?: string;
  credential?: string;
  data: unknown;
}
function rows(state: RepositoryState): Map<string, SqlRow[]> {
  const result = new Map<string, SqlRow[]>();
  for (const kind of RECORD_KINDS)
    result.set(
      `foundation_${kind}`,
      state.records[kind].map((record) => ({
        project: record.projectId,
        id: record.id,
        data: record,
        ...("reviewSessionId" in record && kind === "bindings"
          ? { review: record.reviewSessionId }
          : {}),
        ...("credentialId" in record && kind === "tickets"
          ? { credential: record.credentialId }
          : {}),
      })),
    );
  result.set(
    "foundation_issues",
    state.evidence.issues.map((record) => ({
      project: record.context.scope.projectId,
      runtime: record.context.scope.sessionId,
      id: record.annotation.address,
      data: record,
    })),
  );
  result.set(
    "foundation_timeline",
    state.evidence.timeline.map((record) => ({
      project: record.projectId,
      runtime: record.sessionId,
      id: record.id,
      data: record,
    })),
  );
  result.set(
    "foundation_resolution_mutations",
    state.evidence.resolutionMutations.map((record) => ({
      project: record.projectId,
      runtime: record.sessionId,
      id: JSON.stringify([record.issueId, record.clientMutationId]),
      data: record,
    })),
  );
  return result;
}
export function writeSqliteChanges(
  db: Database.Database,
  before: RepositoryState,
  after: RepositoryState,
): void {
  const oldRows = rows(before);
  const newRows = rows(after);
  const key = (row: SqlRow) => JSON.stringify([row.project, row.runtime, row.id]);
  for (const [table, values] of [...oldRows].reverse())
    for (const row of values)
      if (!newRows.get(table)?.some((next) => key(next) === key(row))) {
        const statement = db.prepare(
          `DELETE FROM ${table} WHERE project_id=? AND id=?${row.runtime === undefined ? "" : " AND runtime_id=?"}`,
        );
        if (row.runtime === undefined) statement.run(row.project, row.id);
        else statement.run(row.project, row.id, row.runtime);
      }
  for (const [table, values] of newRows)
    for (const row of values) {
      if (
        oldRows
          .get(table)
          ?.some((old) => key(old) === key(row) && isDeepStrictEqual(old.data, row.data))
      )
        continue;
      const columns = ["project_id", "id"];
      const parameters: unknown[] = [row.project, row.id];
      if (row.runtime !== undefined) {
        columns.push("runtime_id");
        parameters.push(row.runtime);
      }
      if (row.review !== undefined) {
        columns.push("review_id");
        parameters.push(row.review);
      }
      if (row.credential !== undefined) {
        columns.push("credential_id");
        parameters.push(row.credential);
      }
      columns.push("data");
      parameters.push(JSON.stringify(row.data));
      const conflict = row.runtime === undefined ? "project_id,id" : "project_id,runtime_id,id";
      db.prepare(
        `INSERT INTO ${table}(${columns.join(",")}) VALUES(${parameters.map(() => "?").join(",")}) ON CONFLICT(${table === "foundation_projects" ? "project_id" : conflict}) DO UPDATE SET data=excluded.data`,
      ).run(...parameters);
    }
  if (
    before.importDigest !== after.importDigest ||
    before.importMappingDigest !== after.importMappingDigest
  )
    db.prepare(
      "UPDATE foundation_meta SET import_digest=?, import_mapping_digest=? WHERE id=1",
    ).run(after.importDigest ?? null, after.importMappingDigest ?? null);
}
