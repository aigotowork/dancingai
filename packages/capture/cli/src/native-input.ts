import { constants } from "node:fs";
import { open, realpath } from "node:fs/promises";
import { createHash } from "node:crypto";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { asIsoDateTime } from "@dancingai/feedback/history-model";
import type { IsoDateTime } from "@dancingai/feedback/history-model";

/** @aiPurpose Names the one native manifest accepted by this parser. @aiUsage Validate this value before interpreting records; scenario fixture JSON is not accepted. */
export const NATIVE_SCHEMA_VERSION = "icomment.native/1";
/** @aiPurpose Identifies this parser's stable external-import fact mapping. @aiUsage Product must allow this mapping before authoritative import. */
export const CLI_MAPPING_VERSION = "icomment.cli.text/1";
/** @aiPurpose Supplies bounded local input defaults. @aiUsage Hosts may lower limits explicitly; no file content is silently truncated. */
export const INPUT_LIMITS = { manifestBytes: 1_048_576, attachmentBytes: 16_777_216, totalBytes: 67_108_864, records: 10_000, depth: 64 } as const;

/** @aiPurpose Describes CLI-owned input failure without claiming a domain error. @aiUsage The runner converts this into a rejected item or command report. */
export class InputFailure extends Error {
  constructor(readonly code: string, message: string) { super(message); this.name = "InputFailure"; }
}

/** @aiPurpose Describes a validated native input record, not a Source capture contract. @aiUsage Keep paths local; map stable keys and upstream time separately when building public facts. */
export type NativeRecord = {
  readonly externalRecordId: string;
  readonly resource: { readonly externalId: string; readonly label: string };
  readonly revision: { readonly externalId: string; readonly capturedAt: IsoDateTime | null };
  readonly text: { readonly path: string; readonly digest: string; readonly byteLength: number };
  readonly selection?: { readonly start: number; readonly end: number };
  readonly body: string;
};
/** @aiPurpose Represents the validated, CLI-owned manifest. @aiUsage This is an input format only; Sources shared facts remain the capture contract. */
export type NativeManifest = { readonly schemaVersion: typeof NATIVE_SCHEMA_VERSION; readonly provider: string; readonly collection: string; readonly records: readonly NativeRecord[] };
/** @aiPurpose Retains an acquired file's exact bytes and decoded UTF-8 text. @aiUsage BOM and newlines remain present; use digest and byteLength to detect changes. */
export type AcquiredText = { readonly bytes: Uint8Array; readonly text: string; readonly digest: string; readonly byteLength: number; readonly path?: string };

function object(value: unknown, allowed: readonly string[], label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new InputFailure("invalid-schema", `${label} must be an object`);
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) if (!allowed.includes(key)) throw new InputFailure("invalid-schema", `${label}.${key} is not supported`);
  return record;
}

function nonempty(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim().length === 0) throw new InputFailure("invalid-schema", `${label} must be a non-empty string`);
  return value;
}

function integer(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new InputFailure("invalid-schema", `${label} must be a nonnegative safe integer`);
  return value;
}

/** @aiPurpose Validates a portable attachment path before filesystem access. @aiUsage Native attachments are relative slash-separated paths without dot segments or alternate roots. */
export function attachmentPath(value: unknown): string {
  const path = nonempty(value, "text.path");
  if (isAbsolute(path) || /^[a-z]:/i.test(path) || path.includes("\\") || path.includes("\0") || path.split("/").some(part => part === "" || part === "." || part === "..")) {
    throw new InputFailure("unsafe-path", "attachment path must be a relative path without dot segments");
  }
  return path;
}

/** @aiPurpose Parses only the documented native version with explicit keys and timestamps. @aiUsage No filename, cwd or import clock is used to manufacture identity or source time. */
export function parseNativeManifest(text: string, limits: { readonly records: number; readonly depth: number } = INPUT_LIMITS): NativeManifest {
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new InputFailure("invalid-json", "native input is not valid JSON"); }
  const stack: { value: unknown; depth: number }[] = [{ value, depth: 0 }];
  while (stack.length) {
    const current = stack.pop()!;
    if (current.depth > limits.depth) throw new InputFailure("budget-exceeded", "JSON nesting exceeds the configured limit");
    if (current.value && typeof current.value === "object") for (const child of Object.values(current.value)) stack.push({ value: child, depth: current.depth + 1 });
  }
  const input = object(value, ["schemaVersion", "provider", "collection", "records"], "manifest");
  if (input.schemaVersion !== NATIVE_SCHEMA_VERSION) throw new InputFailure("unsupported-schema", `expected ${NATIVE_SCHEMA_VERSION}`);
  const provider = nonempty(input.provider, "provider"), collection = nonempty(input.collection, "collection");
  if (!Array.isArray(input.records) || input.records.length === 0) throw new InputFailure("invalid-schema", "records must be a non-empty array");
  if (input.records.length > limits.records) throw new InputFailure("budget-exceeded", "record count exceeds the configured limit");
  const recordIds = new Set<string>();
  const paths = new Map<string, string>();
  const records = input.records.map((value, index): NativeRecord => {
    const row = object(value, ["externalRecordId", "resource", "revision", "text", "selection", "body"], `record ${index + 1}`);
    const externalRecordId = nonempty(row.externalRecordId, "externalRecordId");
    if (recordIds.has(externalRecordId)) throw new InputFailure("duplicate-external-id", `duplicate external record: ${externalRecordId}`);
    recordIds.add(externalRecordId);
    const resource = object(row.resource, ["externalId", "label"], "resource");
    const revision = object(row.revision, ["externalId", "capturedAt"], "revision");
    let capturedAt: IsoDateTime | null;
    try { capturedAt = revision.capturedAt === null ? null : asIsoDateTime(revision.capturedAt); }
    catch { throw new InputFailure("invalid-schema", "revision.capturedAt must be a UTC timestamp or explicit null"); }
    const content = object(row.text, ["path", "digest", "byteLength"], "text");
    const path = attachmentPath(content.path), digest = nonempty(content.digest, "text.digest");
    if (!/^sha256:[0-9a-f]{64}$/.test(digest)) throw new InputFailure("invalid-schema", "text.digest must be tagged lowercase SHA-256");
    const byteLength = integer(content.byteLength, "text.byteLength");
    const collisionKey = path.toLocaleLowerCase("en-US");
    const previous = paths.get(collisionKey);
    if (previous !== undefined && previous !== path) throw new InputFailure("path-collision", "attachment names collide on a case-insensitive filesystem");
    paths.set(collisionKey, path);
    let selection: NativeRecord["selection"];
    if (row.selection !== undefined) {
      const range = object(row.selection, ["start", "end"], "selection");
      selection = { start: integer(range.start, "selection.start"), end: integer(range.end, "selection.end") };
      if (selection.end <= selection.start) throw new InputFailure("invalid-selection", "selection must be a non-empty forward UTF-16 range");
    }
    return { externalRecordId, resource: { externalId: nonempty(resource.externalId, "resource.externalId"), label: nonempty(resource.label, "resource.label") }, revision: { externalId: nonempty(revision.externalId, "revision.externalId"), capturedAt }, text: { path, digest, byteLength }, ...(selection ? { selection } : {}), body: nonempty(row.body, "body") };
  });
  return { schemaVersion: NATIVE_SCHEMA_VERSION, provider, collection, records };
}

/** @aiPurpose Decodes exact permitted UTF-8 bytes and computes their digest. @aiUsage Fatal decoding rejects malformed input; ignoreBOM preserves the BOM character rather than removing it. */
export function decodeBytes(input: Uint8Array, maximum: number): AcquiredText {
  if (input.byteLength > maximum) throw new InputFailure("budget-exceeded", "input exceeds the configured byte limit");
  const bytes = Uint8Array.from(input);
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes); }
  catch { throw new InputFailure("invalid-utf8", "input is not valid UTF-8"); }
  return { bytes, text, byteLength: bytes.byteLength, digest: `sha256:${createHash("sha256").update(bytes).digest("hex")}` };
}

/** @aiPurpose Confines a resolved file to the explicitly supplied local root. @aiUsage Both lexical and real paths are checked so symlink escapes are rejected. */
export async function confinedPath(rootDirectory: string, filename: string): Promise<string> {
  if (!isAbsolute(rootDirectory)) throw new InputFailure("explicit-root-required", "rootDirectory must be an explicit absolute path");
  const configuredRoot = resolve(rootDirectory);
  const root = await realpath(configuredRoot);
  const requested = resolve(configuredRoot, filename);
  const within = (base: string, path: string) => { const delta = relative(base, path); return delta !== ".." && !delta.startsWith(`..${sep}`) && !isAbsolute(delta); };
  if (!within(configuredRoot, requested) && !within(root, requested)) throw new InputFailure("unsafe-path", "input is outside the configured root");
  const actual = await realpath(requested);
  if (!within(root, actual)) throw new InputFailure("unsafe-path", "input symlink resolves outside the configured root");
  return actual;
}

/** @aiPurpose Acquires a bounded regular file without silently following an escaping link or changed file. @aiUsage Call with the bundle root for attachments; handles always close, including cancellation. */
export async function readTextFile(rootDirectory: string, filename: string, maximum: number, signal?: AbortSignal): Promise<AcquiredText> {
  signal?.throwIfAborted();
  const path = await confinedPath(rootDirectory, filename);
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const before = await file.stat({ bigint: true });
    if (!before.isFile()) throw new InputFailure("unreadable-input", "input must be a regular file");
    if (before.size > BigInt(maximum)) throw new InputFailure("budget-exceeded", "file exceeds the configured byte limit");
    const chunks: Uint8Array[] = [];
    let length = 0;
    while (true) {
      signal?.throwIfAborted();
      const buffer = new Uint8Array(Math.min(65_536, maximum - length + 1));
      const { bytesRead } = await file.read(buffer);
      if (!bytesRead) break;
      length += bytesRead;
      if (length > maximum) throw new InputFailure("budget-exceeded", "file grew beyond the byte limit");
      chunks.push(buffer.subarray(0, bytesRead));
    }
    const after = await file.stat({ bigint: true });
    if (before.size !== after.size || before.mtimeNs !== after.mtimeNs || before.ctimeNs !== after.ctimeNs) throw new InputFailure("input-changed", "file changed while it was being read");
    return { ...decodeBytes(Buffer.concat(chunks), maximum), path };
  } finally { await file.close(); }
}

/** @aiPurpose Checks declared attachment bytes before source capture. @aiUsage Changed bytes fail explicitly instead of generating a fresh silently different plan. */
export function verifyAttachment(content: AcquiredText, expected: NativeRecord["text"]): void {
  if (content.digest !== expected.digest || content.byteLength !== expected.byteLength) throw new InputFailure("input-changed", "attachment bytes do not match the declared digest and length");
}
