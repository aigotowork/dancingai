/** @aiPurpose Own only caller-authorized attachment input and explicit export copies, leaving Feedback persistence to public services. */
import { open } from "node:fs/promises";
import { constants } from "node:fs";
import { basename, resolve } from "node:path";

/** @aiPurpose Read a selected ordinary file within the public attachment byte budget. @aiUsage FILE is explicit and relative to process cwd; it may be outside the Feedback workspace. No stdin, URL fetch or resource publication occurs here. */
export async function readAttachmentInput(file: string, maxBytes: number, signal: AbortSignal): Promise<{ name: string; bytes: Uint8Array }> {
  signal.throwIfAborted();
  const path = resolve(file), handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const info = await handle.stat();
    if (!info.isFile()) throw new TypeError("Attachment input must be an ordinary local file");
    if (info.size > maxBytes) throw new RangeError(`Attachment exceeds the ${maxBytes}-byte limit`);
    const chunks: Buffer[] = [];
    let length = 0;
    while (length <= maxBytes) {
      signal.throwIfAborted();
      const buffer = Buffer.alloc(Math.min(65536, maxBytes - length + 1));
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
      if (!bytesRead) break;
      length += bytesRead;
      chunks.push(buffer.subarray(0, bytesRead));
    }
    if (length > maxBytes) throw new RangeError(`Attachment exceeds the ${maxBytes}-byte limit`);
    return { name: basename(path), bytes: Buffer.concat(chunks, length) };
  } finally { await handle.close(); }
}

/** @aiPurpose Preserve knowledge of a host-owned export file without implying a Feedback mutation. @aiUsage Unknown can mean a partial or complete file exists; inspect this exact path and never replay automatically. */
export type AttachmentExportResult =
  | { ok: true; value: { path: string; byteLength: number } }
  | { ok: false; effect: "none" | "unknown"; error: { code: string; message: string; path: string } };

/** @aiPurpose Write verified original bytes once to an explicit new local file. @aiUsage Parent directories must exist; no overwrite, automatic retry or implicit cleanup is performed. */
export async function exportAttachmentFile(file: string, bytes: Uint8Array, signal: AbortSignal): Promise<AttachmentExportResult> {
  const path = resolve(file);
  let created = false;
  try {
    signal.throwIfAborted();
    const handle = await open(path, "wx");
    created = true;
    try { await handle.writeFile(bytes); }
    finally { await handle.close(); }
    return { ok: true, value: { path, byteLength: bytes.byteLength } };
  } catch (error) {
    return { ok: false, effect: created ? "unknown" : "none", error: { path,
      code: error && typeof error === "object" && "code" in error ? String(error.code) : "io_error",
      message: error instanceof Error ? error.message : String(error),
    } };
  }
}
