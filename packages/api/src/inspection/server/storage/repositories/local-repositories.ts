import { mkdir, open, readFile, rename, rm, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { ServerServiceError } from "../../domain/service-failure.js";
import type { FoundationLimits } from "../../domain/service-model.js";
import type { ServerRepositories, ServiceTransaction } from "../repository-ports.js";
import { emptyRepositoryState, foundationLimits, validateRepositoryState } from "./state.js";
import { createRepositoryTransaction } from "./transaction.js";

export interface LocalRepositoryOptions {
  directory?: string;
  limits?: Partial<FoundationLimits>;
  /** Explicit opt-in to read a version-2 snapshot and upgrade its next committed snapshot. */
  migrateVersion2?: boolean;
  /** Explicit opt-in to add the empty operations families to a version-3 snapshot. */
  migrateVersion3?: boolean;
  /** Explicit opt-in to add the empty retention journal family to a version-4 snapshot. */
  migrateVersion4?: boolean;
}
/** One snapshot authority. File mode requires an explicit directory; older versions need opt-in. */
export function createLocalRepositories(options: LocalRepositoryOptions = {}): ServerRepositories {
  const limits = foundationLimits(options.limits);
  const directory = options.directory === undefined ? undefined : resolve(options.directory);
  const path = directory === undefined ? undefined : join(directory, "dancingai-storage.json");
  let state = emptyRepositoryState();
  let opened = false;
  let opening: Promise<void> | undefined;
  let ownsLock = false;
  const lockPath = path ? `${path}.lock` : undefined;
  const releaseLock = async () => {
    if (ownsLock && lockPath) {
      await rm(lockPath, { force: true });
      ownsLock = false;
    }
  };
  let closing = false;
  let queue = Promise.resolve();
  const assertOpen = () => {
    if (!opened || closing) throw new ServerServiceError("unavailable", "Repository is not open");
  };
  const run = <T>(
    scope: string | undefined,
    writable: boolean,
    work: (tx: ServiceTransaction) => Promise<T>,
  ): Promise<T> => {
    assertOpen();
    const task = queue.then(async () => {
      if (!opened) throw new ServerServiceError("unavailable");
      const session = createRepositoryTransaction(state, limits, scope, writable);
      try {
        const result = await work(session.tx);
        if (writable) {
          const next = await session.finish();
          if (path) {
            const temporary = `${path}.${process.pid}.tmp`;
            let owned = false;
            try {
              const handle = await open(temporary, "wx", 0o600);
              owned = true;
              try {
                await handle.writeFile(JSON.stringify({ version: 5, state: next }));
              } finally {
                await handle.close();
              }
              await rename(temporary, path);
            } catch {
              if (owned) await rm(temporary, { force: true }).catch(() => undefined);
              throw new ServerServiceError("unavailable", "Atomic file commit failed");
            }
          }
          state = next;
        }
        return result;
      } finally {
        await session.close();
      }
    });
    queue = task.then(
      () => undefined,
      () => undefined,
    );
    return task;
  };
  return {
    kind: path ? "file" : "volatile",
    limits,
    async open() {
      if (opened) return;
      if (opening) return opening;
      opening = (async () => {
        try {
          if (directory && path && lockPath) {
            await mkdir(directory, { recursive: true });
            try {
              const lock = await open(lockPath, "wx", 0o600);
              ownsLock = true;
              try {
                await lock.writeFile(String(process.pid));
              } finally {
                await lock.close();
              }
            } catch {
              throw new ServerServiceError(
                "unavailable",
                "File repository requires exclusive writer ownership",
              );
            }
            try {
              if ((await stat(path)).size > limits.maxSnapshotBytes)
                throw new ServerServiceError("corrupt-storage");
              const data = JSON.parse(await readFile(path, "utf8")) as {
                version?: number;
                state?: unknown;
              };
              if (data.version === 2 && options.migrateVersion2) {
                const old = data.state as { records: { tickets: Record<string, unknown>[] } };
                for (const ticket of old.records.tickets) ticket.profile = "durable-v1";
                data.version = 3;
              }
              if (data.version === 3 && (options.migrateVersion3 || options.migrateVersion2)) {
                const old = data.state as { records: Record<string, unknown> };
                if (["assets", "destinations", "deliveries"].some((kind) => kind in old.records))
                  throw new ServerServiceError("corrupt-storage");
                Object.assign(old.records, { assets: [], destinations: [], deliveries: [] });
                data.version = 4;
              }
              if (
                data.version === 4 &&
                (options.migrateVersion4 || options.migrateVersion3 || options.migrateVersion2)
              ) {
                const old = data.state as { records: Record<string, unknown> };
                if ("retention" in old.records) throw new ServerServiceError("corrupt-storage");
                old.records.retention = [];
                data.version = 5;
              }
              if (data.version !== 5)
                throw new ServerServiceError("corrupt-storage", "Explicit legacy import required");
              state = validateRepositoryState(data.state, limits);
            } catch (error) {
              if (
                !(error && typeof error === "object" && "code" in error && error.code === "ENOENT")
              )
                throw error instanceof ServerServiceError
                  ? error
                  : new ServerServiceError("corrupt-storage");
            }
          }
          closing = false;
          opened = true;
        } catch (error) {
          await releaseLock();
          throw error;
        }
      })();
      try {
        await opening;
      } finally {
        opening = undefined;
      }
    },
    async dispose() {
      await opening?.catch(() => undefined);
      closing = true;
      await queue;
      opened = false;
      state = emptyRepositoryState();
      await releaseLock();
    },
    read: (scope, work) => run(scope, false, work),
    transaction: (scope, work) => run(scope, true, work),
  };
}
