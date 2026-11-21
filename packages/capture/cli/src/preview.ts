/** @aiPurpose Own the single pure source preview implementation, without loading legacy import delivery. */
import { dirname, isAbsolute, resolve } from "node:path";
import { link, mkdtemp, rm, writeFile } from "node:fs/promises";
import type { ContextGap } from "@dancingai/feedback/history-model";
import type { ExternalImportFacts, ProjectClient, ResourceMatch, ExternalRecordLookup } from "@dancingai/feedback/clients";
import { bindCaptureFacts } from "../../src/index.js";
import type { CaptureFacts, CapturePolicy, SourceAdapter, SourceBinding, SourceDescriptor } from "../../src/index.js";
import type { CliSelection } from "./source.js";
import { CLI_MAPPING_VERSION, NATIVE_SCHEMA_VERSION, INPUT_LIMITS, InputFailure } from "./native-input.js";
import { parseArgs, rowsFromInput, externalFacts } from "./input.js";
import type { Row } from "./input.js";

/** @aiPurpose Supplies CLI IO and optional read-only application checks. @aiUsage Preview requires no Client; this context grants no mutation or receipt verification. */
export type SourcePreviewContext = {
  readonly source: SourceAdapter<CliSelection>;
  readonly input: { readonly rootDirectory: string; readonly stdin?: AsyncIterable<Uint8Array> };
  readonly output?: { readonly stdout?: (text: string) => void | Promise<void>; readonly stderr?: (text: string) => void | Promise<void> };
  readonly client?: Pick<ProjectClient, "projectId" | "getProject" | "previewCapture" | "lookupExternalRecord">;
  readonly sourceBinding?: SourceBinding;
  readonly policy?: CapturePolicy;
  readonly signal?: AbortSignal;
};

/** @aiPurpose Retains stable upstream import facts before a project is selected. @aiUsage CLI-C02 adds projectId from the bound Client; Product recomputes the external-import/1 projection. */
export type CliExternalFacts = Omit<ExternalImportFacts, "key"> & { readonly key: Omit<ExternalImportFacts["key"], "projectId"> };
/** @aiPurpose Reports application checks without claiming a future write is safe. @aiUsage Unavailable checks never erase a successful local capture or prove external absence. */
export type CliApplicationChecks = { readonly status: "not-performed" | "unavailable"; readonly reason: string } | { readonly status: "checked"; readonly resource: ResourceMatch; readonly external: ExternalRecordLookup; readonly gaps: readonly ContextGap[] };
/** @aiPurpose Exposes one preview result without serializing acquired byte buffers. @aiUsage Facts retain exact manifests and selectors; raw bytes remain available through SourceAdapter.capture. */
export type CliPreviewItem = {
  readonly externalRecordId: string;
  readonly status: "captured" | "rejected";
  readonly body?: string;
  readonly capture?: Omit<CaptureFacts, "attachments"> & { readonly attachments: ReadonlyArray<Omit<CaptureFacts["attachments"][number], "bytes">> };
  readonly external?: CliExternalFacts;
  readonly applicationChecks: CliApplicationChecks;
  readonly error?: { readonly code: string; readonly message: string };
};
/** @aiPurpose Returns a zero-write import/inspect result to the executable owner. @aiUsage Exit 0 is local preview completion, not an applied import; 2 is partial/gapped/unconfirmed online checks, 1 is rejected input, and 130 is cancelled. */
export type CliCommandReport = {
  readonly reportVersion: "icomment.cli-preview/1";
  readonly command: "import" | "inspect" | "invalid";
  readonly mode: "dry-run" | "offline-inspect";
  readonly exitCode: 0 | 1 | 2 | 130;
  readonly domainWrites: 0;
  readonly schemaVersion: string;
  readonly mappingVersion: typeof CLI_MAPPING_VERSION;
  readonly descriptor?: SourceDescriptor;
  readonly items: readonly CliPreviewItem[];
  readonly notices: readonly string[];
  readonly error?: { readonly code: string; readonly message: string };
};

const OFFLINE: Extract<CliApplicationChecks, { readonly status: "not-performed" | "unavailable" }> = { status: "not-performed", reason: "Local checks only: project, resource identity and duplicate records remain unconfirmed." };
const DEFAULT_POLICY: CapturePolicy = { context: "full", maxInlineBytes: 262_144, maxCaptureBytes: INPUT_LIMITS.attachmentBytes };

async function applicationChecks(row: Row, facts: CaptureFacts, context: SourcePreviewContext): Promise<CliApplicationChecks> {
  const { client, sourceBinding } = context;
  if (!client || !sourceBinding) return OFFLINE;
  try {
    const options = context.signal ? { signal: context.signal } : undefined;
    const project = await client.getProject(options);
    if (!project.ok || project.value.projectId !== client.projectId || !project.value.sourceIds.includes(sourceBinding.sourceId)) return { status: "unavailable", reason: "Project/source binding could not be confirmed; identity and duplicate checks remain unconfirmed." };
    const bound = bindCaptureFacts(facts, sourceBinding);
    if (!bound.ok) return { status: "unavailable", reason: bound.error.message };
    const preview = await client.previewCapture(bound.value, options);
    const lookup = await client.lookupExternalRecord({ projectId: client.projectId, provider: row.provider, collection: row.collection, externalRecordId: row.externalRecordId }, options);
    if (!preview.ok || !lookup.ok || lookup.value.status === "unavailable") return { status: "unavailable", reason: "An application read failed; local capture is available but identity/duplicate checks are unconfirmed." };
    return { status: "checked", resource: preview.value.resource, external: lookup.value, gaps: preview.value.gaps };
  } catch { return { status: "unavailable", reason: "Application reads could not complete; local capture is available but identity/duplicate checks are unconfirmed." }; }
}

async function writeReport(filename: string, text: string, signal?: AbortSignal): Promise<void> {
  const target = resolve(filename);
  const temporary = await mkdtemp(resolve(dirname(target), ".icomment-preview-"));
  try {
    signal?.throwIfAborted();
    const staged = resolve(temporary, "report.json");
    await writeFile(staged, text, { flag: "wx", mode: 0o600, ...(signal ? { signal } : {}) });
    signal?.throwIfAborted();
    await link(staged, target);
  } finally { await rm(temporary, { recursive: true, force: true }); }
}

/** @aiPurpose Run only native/text dry-run and native inspect using the original source parser and diagnostics. @aiUsage Delivery flags reject before acquisition; a report is not a domain write or approval. */
export async function runSourcePreview(argv: readonly string[], context: SourcePreviewContext): Promise<CliCommandReport> {
  const items: CliPreviewItem[] = [];
  const notices: string[] = [];
  let command: CliCommandReport["command"] = "invalid", schemaVersion = NATIVE_SCHEMA_VERSION;
  let descriptor: SourceDescriptor | undefined;
  let reportFile: string | undefined;
  let report: CliCommandReport;
  try {
    context.signal?.throwIfAborted();
    if (!isAbsolute(context.input.rootDirectory)) throw new InputFailure("explicit-root-required", "input.rootDirectory must be an explicit absolute path");
    const args = parseArgs(argv);
    command = args.command; schemaVersion = args.format === "native" ? NATIVE_SCHEMA_VERSION : "utf8-text/1";
    reportFile = args.values.get("--report");
    descriptor = await context.source.profile();
    const rows = await rowsFromInput(args, context);
    const offline = command === "inspect" || args.flags.has("--offline") || !context.client || !context.sourceBinding;
    if (offline) notices.push(OFFLINE.reason);
    for (const row of rows) {
      context.signal?.throwIfAborted();
      const result = await context.source.capture({ selection: row.selection, policy: context.policy ?? DEFAULT_POLICY, ...(context.signal ? { signal: context.signal } : {}) });
      if (!result.ok) { items.push({ externalRecordId: row.externalRecordId, status: "rejected", applicationChecks: OFFLINE, error: result.error }); continue; }
      const facts = result.value;
      const checks = offline ? OFFLINE : await applicationChecks(row, facts, context);
      items.push({ externalRecordId: row.externalRecordId, status: "captured", body: row.body, capture: { ...facts, attachments: facts.attachments.map(({ evidenceKey, manifest }) => ({ evidenceKey, manifest })) }, external: externalFacts(row, facts), applicationChecks: checks });
    }
    context.signal?.throwIfAborted();
    const rejected = items.filter(item => item.status === "rejected").length;
    const warnings = items.some(item => (item.capture?.gaps.length ?? 0) > 0 || item.applicationChecks.status === "unavailable" || (item.applicationChecks.status === "checked" && (item.applicationChecks.gaps.length > 0 || ["ambiguous", "conflict", "insufficient"].includes(item.applicationChecks.resource.status))));
    report = { reportVersion: "icomment.cli-preview/1", command, mode: command === "inspect" ? "offline-inspect" : "dry-run", exitCode: rejected === items.length ? 1 : rejected || warnings ? 2 : 0, domainWrites: 0, schemaVersion, mappingVersion: CLI_MAPPING_VERSION, descriptor, items, notices };
  } catch (error) {
    const cancelled = context.signal?.aborted || (error instanceof Error && error.name === "AbortError");
    report = { reportVersion: "icomment.cli-preview/1", command, mode: command === "inspect" ? "offline-inspect" : "dry-run", exitCode: cancelled ? 130 : 1, domainWrites: 0, schemaVersion, mappingVersion: CLI_MAPPING_VERSION, ...(descriptor ? { descriptor } : {}), items, notices, error: { code: cancelled ? "cancelled" : error instanceof InputFailure ? error.code : "unavailable", message: error instanceof Error ? error.message : "Input could not be inspected." } };
  }
  if (reportFile && report.exitCode !== 130) {
    try { await writeReport(reportFile, `${JSON.stringify(report, null, 2)}\n`, context.signal); }
    catch (error) { report = { ...report, exitCode: context.signal?.aborted ? 130 : 1, error: { code: "report-unavailable", message: error instanceof Error ? error.message : "Preview report could not be written." } }; }
  }
  const output = `${JSON.stringify(report)}\n`;
  await context.output?.stdout?.(output);
  if (report.error) await context.output?.stderr?.(`${report.error.code}: ${report.error.message}\n`);
  return report;
}

/** Public project-free source factory and supported input versions for preview-only consumers. */
export {createCliSource} from './source.js';
export type {CliHostOptions, CliSelection} from './source.js';
export {NATIVE_SCHEMA_VERSION, CLI_MAPPING_VERSION} from './native-input.js';
