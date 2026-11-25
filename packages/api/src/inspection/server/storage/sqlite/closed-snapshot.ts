import Database from "better-sqlite3";
import { ServerServiceError } from "../../domain/service-failure.js";
import type { FoundationLimits } from "../../domain/service-model.js";
import { readSqliteState } from "./row-mapping.js";
import { upgradeSqliteSchema } from "./migration.js";

interface IssueRow {
  project_id: string;
  runtime_id: string;
  id: string;
}

/** Never open the source with SQLite: even a read-only WAL connection can create sidecars. */
export function readClosedSqliteSnapshot(bytes: Buffer, limits: FoundationLimits, convert: boolean) {
  try {
    if (bytes.length < 100 || bytes.toString("ascii", 0, 16) !== "SQLite format 3\0" ||
        (bytes[18] !== 1 && bytes[18] !== 2) || bytes[18] !== bytes[19])
      throw new Error();
    // SQLite cannot deserialize a WAL-mode header in memory. The closed, checkpointed
    // source has no sidecars; switch the journal flags in this private byte copy only.
    bytes[18] = bytes[19] = 1;
    const db = new Database(bytes);
    try {
      db.pragma("trusted_schema = OFF");
      if (db.prepare("SELECT 1 FROM sqlite_schema WHERE type='trigger' AND tbl_name GLOB 'foundation_*' LIMIT 1").get())
        throw new ServerServiceError("corrupt-storage", "Unsupported trigger on Inspection SQLite storage");
      if (db.pragma("integrity_check(1)", { simple: true }) !== "ok")
        throw new ServerServiceError("corrupt-storage", "SQLite integrity check failed");
      db.pragma("foreign_keys = OFF");
      const { version, state, legacyIssues } = db.transaction(() => {
        const version = upgradeSqliteSchema(db);
        if ((db.pragma("foreign_key_check") as unknown[]).length)
          throw new ServerServiceError("corrupt-storage", "SQLite foreign key check failed");
        const state = readSqliteState(db, undefined, limits);
        const rows = db.prepare(`
          SELECT project_id,runtime_id,id FROM foundation_issues
          WHERE json_extract(data,'$.schema') IS NOT 'inspection-annotation/1'
        `).all() as IssueRow[];
        if (convert && rows.length) {
          const issues = new Map(state.evidence.issues.map(value => [
            JSON.stringify([value.context.scope.projectId, value.context.scope.sessionId, value.annotation.address]), value,
          ]));
          const update = db.prepare("UPDATE foundation_issues SET data=? WHERE project_id=? AND runtime_id=? AND id=?");
          for (const row of rows) {
            const value = issues.get(JSON.stringify([row.project_id, row.runtime_id, row.id]));
            if (!value || update.run(JSON.stringify(value), row.project_id, row.runtime_id, row.id).changes !== 1)
              throw new ServerServiceError("corrupt-storage", "SQLite Issue row changed identity");
          }
          if ((db.pragma("foreign_key_check") as unknown[]).length)
            throw new ServerServiceError("corrupt-storage", "Converted SQLite foreign key check failed");
        }
        return { version, state, legacyIssues: rows.length };
      })();
      return { version, state, legacyIssues, output: convert ? db.serialize() : undefined };
    } finally {
      db.close();
    }
  } catch (error) {
    if (error instanceof ServerServiceError) throw error;
    throw new ServerServiceError("corrupt-storage", "Invalid Inspection SQLite snapshot");
  }
}
