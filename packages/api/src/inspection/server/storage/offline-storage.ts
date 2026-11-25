import { createHash } from "node:crypto";
import { link, lstat, mkdir, mkdtemp, open, realpath, rm, rmdir } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { ServerServiceError } from "../domain/service-failure.js";
import type { FoundationLimits } from "../domain/service-model.js";
import { FILE_STORAGE_VERSION, INSPECTION_STORAGE_FILE, parseInspectionJson, readRetainedFile } from "./file-format.js";
import { assertNoSqliteSidecars, readClosedSource, type InspectionStorageKind } from "./offline-source.js";
import { FOUNDATION_FILE_VERSION, readFoundationFile } from "./repositories/file-snapshot.js";
import { foundationLimits } from "./repositories/state.js";
import { readClosedSqliteSnapshot } from "./sqlite/closed-snapshot.js";
import { SQLITE_SCHEMA_VERSION } from "./sqlite/migration.js";
import { normalizeStorageOptions } from "./types.js";

export interface InspectionStorageSource {
  kind: InspectionStorageKind;
  /** Existing independent file storage directory or SQLite database file. */
  source: string;
  /** Caller confirms the original writer was stopped before this copy was made. */
  closedCopy: true;
  limits?: Partial<FoundationLimits>;
  /** Maximum input file size; defaults to 512 MiB. */
  maxSourceBytes?: number;
}

export interface InspectionStorageConversion extends InspectionStorageSource {
  /** New destination of the same kind, under an existing parent. */
  destination: string;
}

export interface InspectionStorageReport {
  format: "retained-file" | "foundation-file" | "foundation-sqlite";
  sourceVersion: number;
  canonicalVersion: number;
  sourceDigest: string;
  issues: number;
  legacyIssues: number;
  timeline: number;
  resolutionReceipts: number;
  embeddedAttachments: number;
  assetRecords: number;
}

export async function inspectInspectionStorage(input: InspectionStorageSource): Promise<InspectionStorageReport> {
  const result = await prepare(input, false);
  await result.source.assertUnchanged();
  return result.report;
}

export async function convertInspectionStorage(input: InspectionStorageConversion): Promise<InspectionStorageReport & { destination: string }> {
  if (!input.destination?.trim()) throw new ServerServiceError("invalid-input", "Explicit new destination required");
  const target = resolve(input.destination);
  const parent = await realpath(dirname(target));
  const destination = join(parent, basename(target));
  await assertNewDestination(input.kind, destination);
  const { source, report, output } = await prepare(input, true);
  if (input.kind === "file") {
    const child = relative(source.root, destination);
    if (!child || !isAbsolute(child) && child !== ".." && !child.startsWith(".." + sep))
      throw new ServerServiceError("invalid-input", "Destination must be outside the source directory");
  }
  if (output === undefined) throw new Error("Missing conversion output");
  const staging = await mkdtemp(join(parent, ".inspection-convert-"));
  try {
    const payload = join(staging, "snapshot");
    const file = await open(payload, "wx", 0o600);
    try {
      await file.writeFile(output);
      await file.sync();
    } finally {
      await file.close();
    }
    await source.assertUnchanged();
    await assertNewDestination(input.kind, destination);
    if (input.kind === "sqlite") {
      await link(payload, destination);
    } else {
      await mkdir(destination, { mode: 0o700 });
      try {
        await link(payload, join(destination, INSPECTION_STORAGE_FILE));
      } catch (error) {
        await rmdir(destination).catch(() => undefined);
        throw error;
      }
    }
    return { ...report, destination };
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

async function assertNewDestination(kind: InspectionStorageKind, destination: string): Promise<void> {
  try {
    await lstat(destination);
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
    if (kind === "sqlite") await assertNoSqliteSidecars(destination);
    return;
  }
  throw new ServerServiceError("conflict", "Destination already exists");
}

async function prepare(input: InspectionStorageSource, convert: boolean) {
  if (input.closedCopy !== true)
    throw new ServerServiceError("invalid-input", "Confirm that the source is a closed copy");
  if ((input.kind !== "file" && input.kind !== "sqlite") || !input.source?.trim())
    throw new ServerServiceError("invalid-input", "Select file or sqlite and an explicit source path");
  const maxBytes = input.maxSourceBytes ?? 512 * 1024 * 1024;
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1)
    throw new ServerServiceError("invalid-input", "Invalid source byte bound");
  const limits = foundationLimits(input.limits);
  const source = await readClosedSource(input.kind, input.source, maxBytes);
  const sourceDigest = "sha256:" + createHash("sha256").update(source.bytes).digest("hex");
  const summarize = (report: Omit<InspectionStorageReport, "sourceDigest">, output?: string | Buffer) =>
    ({ source, report: { ...report, sourceDigest }, output });
  if (input.kind === "sqlite") {
    const { version, state, legacyIssues, output } = readClosedSqliteSnapshot(source.bytes, limits, convert);
    return summarize({ format: "foundation-sqlite", sourceVersion: version, canonicalVersion: SQLITE_SCHEMA_VERSION,
      issues: state.evidence.issues.length, legacyIssues, timeline: state.evidence.timeline.length,
      resolutionReceipts: state.evidence.resolutionMutations.length, embeddedAttachments: 0, assetRecords: state.records.assets.length,
    }, output);
  }
  let raw: string;
  try {
    raw = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(source.bytes);
  } catch {
    throw new ServerServiceError("corrupt-storage", "Inspection storage must be valid UTF-8");
  }
  const snapshot = parseInspectionJson(raw, true);
  if (snapshot.version >= 3 || Object.hasOwn(snapshot.state, "records") || Object.hasOwn(snapshot.state, "evidence")) {
    if (source.bytes.length > limits.maxSnapshotBytes)
      throw new ServerServiceError("limit-exceeded", "Foundation file snapshot exceeds configured bounds");
    const { state, legacyIssues } = readFoundationFile(snapshot, limits, 2);
    const output = convert ? JSON.stringify({ version: FOUNDATION_FILE_VERSION, state }) : undefined;
    if (output !== undefined && Buffer.byteLength(output) > limits.maxSnapshotBytes)
      throw new ServerServiceError("limit-exceeded", "Canonical foundation file snapshot exceeds configured bounds");
    return summarize({ format: "foundation-file", sourceVersion: snapshot.version, canonicalVersion: FOUNDATION_FILE_VERSION,
      issues: state.evidence.issues.length, legacyIssues, timeline: state.evidence.timeline.length,
      resolutionReceipts: state.evidence.resolutionMutations.length, embeddedAttachments: 0, assetRecords: state.records.assets.length,
    }, output);
  }
  const { state, legacyIssues } = readRetainedFile(snapshot, normalizeStorageOptions(input.limits), true);
  return summarize({ format: "retained-file", sourceVersion: snapshot.version, canonicalVersion: FILE_STORAGE_VERSION,
    issues: state.issues.length, legacyIssues, timeline: state.timeline.length,
    resolutionReceipts: state.resolutionMutations.length, embeddedAttachments: (state.screenshots?.length ?? 0) + (state.referenceImages?.length ?? 0),
    assetRecords: 0,
  }, convert ? JSON.stringify({ version: FILE_STORAGE_VERSION, state }) : undefined);
}
