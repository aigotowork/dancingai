import { constants } from "node:fs";
import { lstat, mkdir, open, realpath, rename, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import type { BlobMetadata, BlobStore } from "../application/operations-contracts.js";
import { digestBytes } from "../application/screenshot-bytes.js";
import { ServerServiceError } from "../domain/service-failure.js";

export function assertBlobKey(key: string): void {
  if (!/^assets\/[a-f0-9]{64}\/[a-f0-9]{64}$/.test(key))
    throw new ServerServiceError("invalid-input", "Invalid generated asset key");
}
const absent = (error: unknown) =>
  Boolean(error && typeof error === "object" && "code" in error && error.code === "ENOENT");
/** Private bytes only; the selected repository owns metadata and authorization. */
export function createFilesystemBlobStore(options: { directory: string }): BlobStore {
  if (!options.directory) throw new ServerServiceError("invalid-input");
  const root = resolve(options.directory);
  const path = async (key: string, create: boolean) => {
    assertBlobKey(key);
    if (create) await mkdir(root, { recursive: true, mode: 0o700 });
    const base = await realpath(root);
    const parts = key.split("/");
    let current = base;
    for (const part of parts.slice(0, -1)) {
      current = join(current, part);
      if (create)
        await mkdir(current, { mode: 0o700 }).catch((error) => {
          if (!(error && error.code === "EEXIST")) throw error;
        });
      const entry = await lstat(current);
      if (!entry.isDirectory() || entry.isSymbolicLink())
        throw new ServerServiceError("unavailable");
    }
    return join(current, parts[parts.length - 1] as string);
  };
  const read = async (
    key: string,
    maxBytes: number,
    signal: AbortSignal,
  ): Promise<Uint8Array | undefined> => {
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 196608)
      throw new ServerServiceError("invalid-input");
    signal.throwIfAborted();
    try {
      const handle = await open(await path(key, false), constants.O_RDONLY | constants.O_NOFOLLOW);
      try {
        const info = await handle.stat();
        if (!info.isFile() || info.size > maxBytes) throw new ServerServiceError("unavailable");
        const buffer = Buffer.alloc(maxBytes + 1);
        let offset = 0;
        while (offset < buffer.length) {
          signal.throwIfAborted();
          const result = await handle.read(buffer, offset, buffer.length - offset, null);
          if (!result.bytesRead) break;
          offset += result.bytesRead;
        }
        signal.throwIfAborted();
        if (offset > maxBytes) throw new ServerServiceError("unavailable");
        return buffer.subarray(0, offset);
      } finally {
        await handle.close();
      }
    } catch (error) {
      if (absent(error)) return;
      throw error;
    }
  };
  return {
    async put(key, input, metadata, signal) {
      signal.throwIfAborted();
      const bytes = Buffer.from(input);
      if (
        bytes.length > 196608 ||
        bytes.length !== metadata.byteLength ||
        digestBytes(bytes) !== metadata.sha256
      )
        throw new ServerServiceError("invalid-input");
      const destination = await path(key, true);
      const temporary = `${destination}.upload`;
      const handle = await open(temporary, "wx", 0o600);
      try {
        await handle.writeFile(bytes, { signal });
        await handle.sync();
        signal.throwIfAborted();
        await handle.close();
        await rename(temporary, destination);
        const parent = await open(dirname(destination), "r");
        try {
          await parent.sync();
        } finally {
          await parent.close();
        }
      } finally {
        await handle.close();
        await rm(temporary, { force: true });
      }
    },
    async head(key, signal) {
      const bytes = await read(key, 196608, signal);
      if (!bytes) return;
      const header = Buffer.from(bytes.subarray(0, 12));
      const mimeType =
        header.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
          ? "image/png"
          : header.toString("ascii", 0, 4) === "RIFF" && header.toString("ascii", 8, 12) === "WEBP"
            ? "image/webp"
            : undefined;
      if (!mimeType) throw new ServerServiceError("unavailable");
      return {
        byteLength: bytes.length,
        sha256: digestBytes(bytes),
        mimeType,
      } satisfies BlobMetadata;
    },
    read,
    async delete(key, signal) {
      signal.throwIfAborted();
      try {
        const target = await path(key, false);
        await rm(target, { force: true });
        await rm(`${target}.upload`, { force: true });
      } catch (error) {
        if (!absent(error)) throw error;
      }
    },
  };
}
