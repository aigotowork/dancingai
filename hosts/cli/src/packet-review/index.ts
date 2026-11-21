/** @aiPurpose Composes public bundle verification, inert review rendering and bounded create-only HTML publication. */
import { constants } from "node:fs";
import { link, lstat, open, realpath, unlink } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import { randomUUID } from "node:crypto";
import { inspectPacketBundle } from "@icomment/sources/cli/packet-bundle";
import type { InspectPacketBundleRequest, PacketInspectionReport } from "@icomment/sources/cli/packet-bundle";
import { renderPacketReviewHtml } from "./view.js";

/** @aiPurpose Selects a bounded bundle and a new local HTML destination. @aiUsage Use absolute paths and an existing output parent outside the bundle. */
export type PacketReviewRequest = InspectPacketBundleRequest & { readonly outputFile: string };
/** @aiPurpose Reports publication separately from bundle integrity. @aiUsage Never treat refused or publication-unconfirmed as a completed review publication. */
export type PacketReviewResult = {
  readonly exitCode: 0 | 1 | 2 | 130;
  readonly report: {
    readonly schemaVersion: "icomment.packet-review-report/1";
    readonly status: "published" | "refused" | "cancelled" | "publication-unconfirmed";
    readonly outputFile: string;
    readonly domainWrites: 0;
    readonly bytesWritten: number;
    readonly inspection?: Pick<PacketInspectionReport, "status" | "integrity" | "bytesRead">;
    readonly problem?: { readonly code: string; readonly message: string };
    readonly cleanupPending?: readonly string[];
  };
};

/** @aiPurpose Creates one trusted offline review only after public inspection verifies the bundle. @aiUsage Forward cancellation; preserve input and existing outputs; no provider, browser, network or configuration is acquired. */
export async function createPacketReview(request: PacketReviewRequest, context: { readonly signal?: AbortSignal } = {}): Promise<PacketReviewResult> {
  const base = { schemaVersion: "icomment.packet-review-report/1" as const, outputFile: request.outputFile, domainWrites: 0 as const };
  let temporary: string | undefined, published = false, bytesWritten = 0;
  let inspection: PacketReviewResult["report"]["inspection"];
  try {
    context.signal?.throwIfAborted();
    if (typeof request.outputFile !== "string" || !isAbsolute(request.outputFile) || /[\u0000-\u001f]/.test(request.outputFile)) throw new TypeError("outputFile requires an absolute new file");
    const checked = await inspectPacketBundle({ bundleDirectory: request.bundleDirectory, ...(request.maxBytes === undefined ? {} : { maxBytes: request.maxBytes }) }, context);
    inspection = { status: checked.report.status, integrity: checked.report.integrity, bytesRead: checked.report.bytesRead };
    if (checked.report.integrity !== "verified") return { exitCode: checked.exitCode, report: { ...base, status: checked.report.status === "cancelled" ? "cancelled" : "refused", bytesWritten, inspection, problem: checked.report.problem } };
    const bundle = await realpath(request.bundleDirectory), parent = await realpath(dirname(request.outputFile));
    const within = relative(bundle, parent);
    if (!within || within !== ".." && !within.startsWith(".." + sep) && !isAbsolute(within)) throw new TypeError("Output must be outside the input bundle");
    const destination = join(parent, basename(request.outputFile));
    try { await lstat(destination); throw new Error("Output already exists"); }
    catch (error) { if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error; }
    context.signal?.throwIfAborted();
    const html = renderPacketReviewHtml(checked.report);
    bytesWritten = Buffer.byteLength(html);
    if (bytesWritten > 128 * 1024 * 1024) throw new RangeError("Review output exceeds 128 MiB; no output published");
    const candidate = join(parent, ".icomment-review-" + randomUUID() + ".tmp");
    const file = await open(candidate, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW, 0o600);
    temporary = candidate;
    try { await file.writeFile(html, { encoding: "utf8", signal: context.signal }); await file.sync(); }
    finally { await file.close(); }
    context.signal?.throwIfAborted();
    await link(temporary, destination);
    published = true;
    await unlink(temporary); temporary = undefined;
    const directory = await open(parent, constants.O_RDONLY);
    try { await directory.sync(); } finally { await directory.close(); }
    return { exitCode: checked.exitCode, report: { ...base, status: "published", bytesWritten, inspection } };
  } catch (error) {
    const cleanupPending: string[] = [];
    if (temporary) { try { await unlink(temporary); } catch { cleanupPending.push(temporary); } }
    const cancelled = !published && context.signal?.aborted;
    return { exitCode: cancelled ? 130 : 1, report: {
      ...base, status: published ? "publication-unconfirmed" : cancelled ? "cancelled" : "refused", bytesWritten: published ? bytesWritten : 0,
      ...(inspection ? { inspection } : {}), ...(cleanupPending.length ? { cleanupPending } : {}),
      problem: { code: cancelled ? "cancelled" : error instanceof Error && "code" in error ? String(error.code) : "review-failed", message: error instanceof Error ? error.message : String(error) },
    } };
  }
}
