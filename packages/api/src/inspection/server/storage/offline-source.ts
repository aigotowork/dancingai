import { constants, type BigIntStats } from "node:fs";
import { lstat, open, readdir, realpath } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { ServerServiceError } from "../domain/service-failure.js";
import { INSPECTION_STORAGE_FILE } from "./file-format.js";

export type InspectionStorageKind = "file" | "sqlite";

export async function assertNoSqliteSidecars(path: string): Promise<void> {
  const name = basename(path);
  const entries = await readdir(dirname(path));
  if (entries.some(entry => ["-wal", "-shm", "-journal"].some(suffix => entry === name + suffix) ||
      entry.startsWith(name + "-mj")))
    throw new ServerServiceError("conflict", "SQLite journal files present; use a closed, checkpointed copy");
}

export async function readClosedSource(kind: InspectionStorageKind, source: string, maxBytes: number) {
  const requested = resolve(source);
  if (kind === "file" ? !(await lstat(requested)).isDirectory() : !(await lstat(requested)).isFile())
    throw new ServerServiceError("invalid-input", "Source must be a directory for file or a regular file for sqlite");
  const root = await realpath(requested);
  const path = kind === "file" ? join(root, INSPECTION_STORAGE_FILE) : root;
  const assertNoWriterFiles = async () => {
    if (kind === "sqlite") return assertNoSqliteSidecars(path);
    const entries = await readdir(root);
    if (entries.some(entry => entry === INSPECTION_STORAGE_FILE + ".lock" ||
        entry.startsWith(INSPECTION_STORAGE_FILE + ".") && entry.endsWith(".tmp")))
      throw new ServerServiceError("conflict", "Inspection file lock or pending write present; use a closed copy");
  };

  await assertNoWriterFiles();
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const before = await file.stat({ bigint: true });
    if (!before.isFile() || before.nlink !== 1n)
      throw new ServerServiceError("invalid-input", "Source must be an independent regular file");
    if (before.size < 1n)
      throw new ServerServiceError("corrupt-storage", "Empty Inspection storage source");
    if (before.size > BigInt(maxBytes))
      throw new ServerServiceError("limit-exceeded", "Inspection storage source exceeds the byte limit");
    const bytes = Buffer.alloc(Number(before.size));
    for (let offset = 0; offset < bytes.length;) {
      const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) throw new ServerServiceError("conflict", "Inspection storage source changed while reading");
      offset += bytesRead;
    }
    const assertUnchanged = async () => {
      await assertNoWriterFiles();
      if (!sameFile(before, await lstat(path, { bigint: true })))
        throw new ServerServiceError("conflict", "Inspection storage source changed while reading");
    };
    await assertUnchanged();
    return { root, bytes, assertUnchanged };
  } finally {
    await file.close();
  }
}

function sameFile(a: BigIntStats, b: BigIntStats): boolean {
  return a.dev === b.dev && a.ino === b.ino && a.size === b.size &&
    a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;
}
