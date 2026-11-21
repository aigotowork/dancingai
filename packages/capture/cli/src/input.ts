import { dirname, isAbsolute } from "node:path";
import { asIsoDateTime } from "@dancingai/feedback/history-model";
import type { IsoDateTime } from "@dancingai/feedback/history-model";
import type { CaptureFacts } from "../../src/index.js";
import type { CliSelection } from "./source.js";
import type { SourcePreviewContext, CliExternalFacts } from "./preview.js";
import { CLI_MAPPING_VERSION, INPUT_LIMITS, InputFailure, decodeBytes, parseNativeManifest, readTextFile } from "./native-input.js";

/** @aiPurpose Normalizes one explicit upstream input without canonical identities. @aiUsage Both preview and prepare use this mapping before source capture. */
export type Row = { readonly provider: string; readonly collection: string; readonly externalRecordId: string; readonly revisionExternalId: string; readonly upstreamTime: IsoDateTime | null; readonly body: string; readonly selection: CliSelection };

function required(values: Map<string, string>, key: string): string {
  const value = values.get(key);
  if (value === undefined || !value.trim()) throw new InputFailure("invalid-arguments", `${key} is required`);
  return value;
}

/** @aiPurpose Identifies value-taking input options shared by preview and prepare. @aiUsage Control routing skips their next token even when that literal resembles an import flag. */
export const INPUT_VALUE_OPTIONS = ["--input", "--format", "--report", "--bundle-root", "--provider", "--collection", "--record-id", "--resource-key", "--label", "--revision-key", "--captured-at", "--body", "--start", "--end", "--expect-digest", "--expect-bytes"];

/** @aiPurpose Parses the shared input options after delivery flags are separated. @aiUsage Prepare passes its input as a local dry-run acquisition; apply/resume never call this parser. */
export function parseArgs(argv: readonly string[]) {
  const command = argv[0];
  if (command !== "import" && command !== "inspect") throw new InputFailure("unsupported-command", "Expected import or inspect");
  const flags = new Set<string>(), values = new Map<string, string>();
  const switches = ["--dry-run", "--offline"];
  for (let index = 1; index < argv.length; index++) {
    const flag = argv[index]!;
    if (flags.has(flag) || values.has(flag)) throw new InputFailure("invalid-arguments", `duplicate option ${flag}`);
    if (switches.includes(flag)) flags.add(flag);
    else if (INPUT_VALUE_OPTIONS.includes(flag)) { const value = argv[++index]; if (value === undefined) throw new InputFailure("invalid-arguments", `missing value for ${flag}`); values.set(flag, value); }
    else throw new InputFailure("invalid-arguments", `unsupported option ${flag}`);
  }
  if (command === "import" && !flags.has("--dry-run")) throw new InputFailure("unsupported-command", "Choose import --dry-run, --prepare, --apply-plan or --resume");
  const format = values.get("--format") ?? "native";
  if (format !== "native" && format !== "text") throw new InputFailure("unsupported-format", "format must be native or text");
  if (command === "inspect" && format !== "native") throw new InputFailure("unsupported-format", "inspect accepts a native manifest");
  return { command, format, flags, values, input: required(values, "--input") } as const;
}

async function stdinBytes(context: SourcePreviewContext, maximum: number): Promise<Uint8Array> {
  const stream = context.input.stdin;
  if (!stream) throw new InputFailure("stdin-unavailable", "stdin was requested but no input stream was supplied");
  const chunks: Uint8Array[] = [];
  let length = 0;
  const iterator = stream[Symbol.asyncIterator]();
  let abort: (() => void) | undefined;
  let complete = false;
  const cancelled = new Promise<never>((_resolve, reject) => {
    if (context.signal) {
      abort = () => reject(context.signal!.reason);
      context.signal.addEventListener("abort", abort, { once: true });
      if (context.signal.aborted) abort();
    }
  });
  try {
    while (true) {
      const next = await Promise.race([iterator.next(), cancelled]);
      if (next.done) { complete = true; break; }
      const chunk = next.value;
      if (!(chunk instanceof Uint8Array)) throw new InputFailure("invalid-input", "stdin must supply byte chunks");
      length += chunk.byteLength;
      if (length > maximum) throw new InputFailure("budget-exceeded", "stdin exceeds the configured byte limit");
      chunks.push(Uint8Array.from(chunk));
    }
  } finally {
    if (abort) context.signal?.removeEventListener("abort", abort);
    if (!complete && iterator.return) void Promise.resolve(iterator.return()).catch(() => {});
  }
  return Buffer.concat(chunks);
}

/** @aiPurpose Acquires bounded native/text rows with explicit upstream facts. @aiUsage Only preview/prepare read original files or stdin; resume uses persisted plan bytes. */
export async function rowsFromInput(args: ReturnType<typeof parseArgs>, context: SourcePreviewContext): Promise<Row[]> {
  const maximum = args.format === "native" ? INPUT_LIMITS.manifestBytes : INPUT_LIMITS.attachmentBytes;
  const acquired = args.input === "-" ? decodeBytes(await stdinBytes(context, maximum), maximum) : await readTextFile(context.input.rootDirectory, args.input, maximum, context.signal);
  if (args.format === "native") {
    const manifest = parseNativeManifest(acquired.text);
    const baseDirectory = acquired.path ? dirname(acquired.path) : required(args.values, "--bundle-root");
    if (!isAbsolute(baseDirectory)) throw new InputFailure("explicit-root-required", "--bundle-root must be an absolute directory");
    if (manifest.records.reduce((sum, row) => sum + row.text.byteLength, 0) > INPUT_LIMITS.totalBytes) throw new InputFailure("budget-exceeded", "declared total attachment bytes exceed the batch budget");
    return manifest.records.map(row => ({ provider: manifest.provider, collection: manifest.collection, externalRecordId: row.externalRecordId, revisionExternalId: row.revision.externalId, upstreamTime: row.revision.capturedAt, body: row.body, selection: { input: { kind: "file", path: row.text.path, baseDirectory }, resource: row.resource, ...(row.selection ? { range: row.selection } : {}), expected: { digest: row.text.digest, byteLength: row.text.byteLength } } }));
  }
  const { values } = args;
  const start = values.get("--start"), end = values.get("--end");
  if ((start === undefined) !== (end === undefined)) throw new InputFailure("invalid-arguments", "--start and --end must be supplied together");
  const expectedDigest = values.get("--expect-digest"), expectedBytes = values.get("--expect-bytes");
  if ((expectedDigest === undefined) !== (expectedBytes === undefined)) throw new InputFailure("invalid-arguments", "--expect-digest and --expect-bytes must be supplied together");
  return [{ provider: required(values, "--provider"), collection: required(values, "--collection"), externalRecordId: required(values, "--record-id"), revisionExternalId: required(values, "--revision-key"), upstreamTime: values.has("--captured-at") ? asIsoDateTime(values.get("--captured-at")) : null, body: required(values, "--body"), selection: { input: { kind: "bytes", bytes: acquired.bytes }, resource: { externalId: required(values, "--resource-key"), label: required(values, "--label") }, ...(start !== undefined ? { range: { start: Number(start), end: Number(end) } } : {}), ...(expectedDigest !== undefined ? { expected: { digest: expectedDigest, byteLength: Number(expectedBytes) } } : {}) } }];
}

/** @aiPurpose Maps the accepted native allowlist into external-import facts. @aiUsage Product owns signatures; paths and observation timestamps never substitute for upstream identity/time. */
export function externalFacts(row: Row, facts: CaptureFacts): CliExternalFacts {
  return { key: { provider: row.provider, collection: row.collection, externalRecordId: row.externalRecordId }, signatureProfile: "external-import/1", mappingVersion: CLI_MAPPING_VERSION, provenance: { provider: row.provider, collection: row.collection, revisionExternalId: row.revisionExternalId }, resourceIdentity: { externalResourceId: row.selection.resource.externalId }, upstreamCaptureTimes: { revisions: Object.fromEntries(facts.revisionFacts.map(revision => [revision.revisionKey, row.upstreamTime])), evidence: Object.fromEntries(facts.evidenceFacts.map(evidence => [evidence.evidenceKey, row.upstreamTime])) } };
}
