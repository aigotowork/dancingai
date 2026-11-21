import { mkdirSync, realpathSync } from "node:fs";
import { dirname, resolve } from "node:path";
import Database from "better-sqlite3";
import { ServerServiceError } from "../../domain/service-failure.js";
import type { FoundationLimits } from "../../domain/service-model.js";
import { foundationLimits } from "../repositories/state.js";
import { createRepositoryTransaction } from "../repositories/transaction.js";
import type { ServerRepositories, ServiceTransaction } from "../repository-ports.js";
import {
  SQLITE_MIGRATE_1_TO_2,
  SQLITE_MIGRATE_2_TO_3,
  SQLITE_MIGRATE_3_TO_4,
  SQLITE_MIGRATION,
  SQLITE_SCHEMA_VERSION,
} from "./migration.js";
import { createSqliteReadTransaction } from "./read-transaction.js";
import { readSqliteState, writeSqliteChanges } from "./row-mapping.js";

export interface SqliteRepositoryOptions {
  filename: string;
  busyTimeoutMs?: number;
  limits?: Partial<FoundationLimits>;
}
const queues = new Map<string, Promise<void>>();
function filePath(options: SqliteRepositoryOptions): string {
  if (!options.filename || options.filename === ":memory:")
    throw new ServerServiceError("invalid-input", "SQLite requires an explicit durable file");
  const path = resolve(options.filename);
  mkdirSync(dirname(path), { recursive: true });
  return resolve(realpathSync(dirname(path)), path.slice(dirname(path).length + 1));
}
function openDatabase(path: string, timeout: number, existing: boolean): Database.Database {
  if (!Number.isSafeInteger(timeout) || timeout < 0 || timeout > 5000)
    throw new ServerServiceError("invalid-input");
  const db = new Database(path, { timeout, fileMustExist: existing });
  try {
    db.pragma("foreign_keys = ON");
    db.pragma("journal_mode = WAL");
    db.pragma("synchronous = FULL");
    db.pragma(`busy_timeout = ${timeout}`);
    if (
      db.pragma("foreign_keys", { simple: true }) !== 1 ||
      db.pragma("journal_mode", { simple: true }) !== "wal" ||
      db.pragma("synchronous", { simple: true }) !== 2 ||
      db.pragma("busy_timeout", { simple: true }) !== timeout
    )
      throw new ServerServiceError("unavailable", "SQLite integrity configuration unavailable");
  } catch (error) {
    db.close();
    throw error;
  }
  return db;
}
function serial<T>(path: string, work: () => Promise<T>): Promise<T> {
  const task = (queues.get(path) ?? Promise.resolve()).then(work);
  const tail = task.then(
    () => undefined,
    () => undefined,
  );
  queues.set(path, tail);
  void tail.then(() => {
    if (queues.get(path) === tail) queues.delete(path);
  });
  return task;
}
/** Explicit forward migration, serialized with local adapter use and SQLite's writer lock. */
export async function migrateSqliteRepositories(options: SqliteRepositoryOptions): Promise<void> {
  const path = filePath(options);
  return serial(path, async () => {
    const db = openDatabase(path, options.busyTimeoutMs ?? 1000, false);
    try {
      db.pragma("foreign_keys = OFF");
      db.exec("BEGIN IMMEDIATE");
      const exists = db
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='foundation_meta'")
        .get();
      if (!exists) db.exec(SQLITE_MIGRATION);
      const row = db.prepare("SELECT version FROM foundation_meta WHERE id=1").get() as {
        version: number;
      };
      if (row.version === 1) {
        db.exec(SQLITE_MIGRATE_1_TO_2);
        row.version = 2;
      }
      if (row.version === 2) {
        db.exec(SQLITE_MIGRATE_2_TO_3);
        row.version = 3;
      }
      if (row.version === 3) {
        db.exec(SQLITE_MIGRATE_3_TO_4);
        row.version = 4;
      }
      if (row.version !== SQLITE_SCHEMA_VERSION)
        throw new ServerServiceError("corrupt-storage", "Unsupported SQLite schema version");
      if ((db.pragma("foreign_key_check") as unknown[]).length)
        throw new ServerServiceError("corrupt-storage");
      db.exec("COMMIT");
      db.pragma("foreign_keys = ON");
    } catch (error) {
      if (db.inTransaction) db.exec("ROLLBACK");
      throw error instanceof ServerServiceError
        ? error
        : new ServerServiceError("unavailable", "SQLite migration failed");
    } finally {
      db.close();
    }
  });
}
/** Online consistent backup uses SQLite backup API, including committed WAL pages. */
export async function backupSqliteRepositories(
  options: SqliteRepositoryOptions,
  destination: string,
): Promise<void> {
  const path = filePath(options);
  if (resolve(destination) === path) throw new ServerServiceError("invalid-input");
  return serial(path, async () => {
    const db = openDatabase(path, options.busyTimeoutMs ?? 1000, true);
    try {
      await db.backup(destination);
    } finally {
      db.close();
    }
  });
}
/** One file owns durable authority; BEGIN IMMEDIATE orders writers across processes. */
export function createSqliteRepositories(options: SqliteRepositoryOptions): ServerRepositories {
  const path = filePath(options);
  const limits = foundationLimits(options.limits);
  let db: Database.Database | undefined;
  let closing = false;
  const run = <T>(
    scope: string | undefined,
    write: boolean,
    work: (tx: ServiceTransaction) => Promise<T>,
  ): Promise<T> => {
    if (!db || closing) return Promise.reject(new ServerServiceError("unavailable"));
    return serial(path, async () => {
      const connection = db;
      if (!connection) throw new ServerServiceError("unavailable");
      let committing = false;
      try {
        // Logical reads reserve the writer too: external revocation cannot bypass the final auth gate.
        connection.exec("BEGIN IMMEDIATE");
        if (!write) {
          const session = createSqliteReadTransaction(connection, limits, scope);
          try {
            const result = await work(session.tx);
            committing = true;
            connection.exec("COMMIT");
            return result;
          } finally {
            await session.close();
          }
        }
        const before = readSqliteState(connection, scope, limits);
        const session = createRepositoryTransaction(before, limits, scope, write);
        try {
          const result = await work(session.tx);
          if (write) {
            const after = await session.finish();
            const count = connection
              .prepare("SELECT count(*) AS count FROM foundation_projects")
              .get() as { count: number };
            if (
              count.count + after.records.projects.length - before.records.projects.length >
              limits.maxProjects
            )
              throw new ServerServiceError("limit-exceeded");
            writeSqliteChanges(connection, before, after);
          }
          committing = true;
          connection.exec("COMMIT");
          return result;
        } finally {
          await session.close();
        }
      } catch (error) {
        if (connection.inTransaction) connection.exec("ROLLBACK");
        if (error instanceof ServerServiceError) throw error;
        throw new ServerServiceError(
          committing ? "commit-unknown" : "unavailable",
          committing
            ? "Commit outcome requires same-mutation replay"
            : "SQLite operation unavailable",
        );
      }
    });
  };
  return {
    kind: "sqlite",
    limits,
    async open() {
      if (db) return;
      if (closing) throw new ServerServiceError("unavailable");
      const connection = openDatabase(path, options.busyTimeoutMs ?? 1000, true);
      try {
        const version = connection
          .prepare("SELECT version FROM foundation_meta WHERE id=1")
          .get() as { version: number };
        if (version.version !== SQLITE_SCHEMA_VERSION) throw new Error();
        db = connection;
      } catch {
        connection.close();
        throw new ServerServiceError(
          "unavailable",
          "Run compatible explicit SQLite migration before open",
        );
      }
    },
    async dispose() {
      closing = true;
      await serial(path, async () => {
        db?.close();
        db = undefined;
      });
    },
    read: (scope, work) => run(scope, false, work),
    transaction: (scope, work) => run(scope, true, work),
  };
}
