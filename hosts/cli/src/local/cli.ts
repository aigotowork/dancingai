#!/usr/bin/env node
/** @aiPurpose Composes explicit Product commands while keeping help and Packet inspection independent of online state. */
import {sourcePreviewHelp} from "./source-help.js";
import {isHistoryQuery, readHistoryQuery, validateHistoryQuery, historyQueryHelp} from "./history-queries.js";
import { recoveryHelp, recoveryOptions } from "./recovery-arguments.js";
import { parseArgs } from "node:util";
import * as C from "@dancingai/feedback/history-model";
import type { runSourcePreview as sourceRunner } from "@icomment/sources/cli/preview";
import type { ProjectClient, QueryResult } from "@dancingai/feedback/clients";
import type { LocalConfiguration } from "../configuration.js";
import { packetBundleHelp, packetBundleOptions, resolvePacketBundleCommand } from "./packet-bundle.js";
import { packetReviewHelp, resolvePacketReviewCommand } from "./packet-review.js";
import { currentFileOptions } from "../current-files/arguments.js";
import type { ActionPlan } from "@dancingai/feedback/intent-history";

const HELP = `dancingai local: explicit local file review and original history
Usage: dancingai local COMMAND [options] or dancingai local --help
Service commands: dancingai service --help
Original-history selectors: --config FILE --session INIT_PLAN (absolute, no default).
Packet export/inspect settings accept ENV overrides; existing routes retain explicit options.
  file COMMAND [--workspace PATH] (current YAML/Markdown records; no config/session required)
    workspace | list [--directory DIR] [--recursive] | get RECORD | materials RECORD
    discussion RECORD | handoff RECORD | create | edit | reply | status | delete | query
    review create|members|get; share preview|submit|inspect|html|asset|responses-preview|responses-import; handling observe|report|decide|read|compare
    import preview|submit --input NATIVE_FILE --source-root DIR --directory DIR [--expected-version VERSION]
    resource import FILE | get RESOURCE | export RESOURCE --output FILE | attach RECORD RESOURCE | detach RECORD RESOURCE
  packet export --config CONFIG --session INIT_PLAN --packet ID --output NEW_DIR [--allow-partial]
  packet inspect --bundle ABSOLUTE_DIR [--max-bytes N] (offline; no config/session)
  packet review --bundle ABSOLUTE_DIR --output NEW_HTML_FILE [--max-bytes N] (offline)
  project --config /absolute/config.json --session /absolute/init.plan.json
  review get --config /absolute/config.json --session /absolute/init.plan.json [--review ID]
  list --config CONFIG --session INIT_PLAN [--group-by file] [--resource ID] [--review ID] [--workflow STATE] [--page-size N] [--snapshot ID --cursor TOKEN]
  packet read --config CONFIG --session INIT_PLAN --packet ID [--page-size N] [--all | --cursor TOKEN]
  packet evidence --config CONFIG --session INIT_PLAN --packet ID --item ID --evidence ID --revision ID
  annotation get --config CONFIG --session INIT_PLAN --annotation ID [--version N --revision ID]
  thread get --config CONFIG --session INIT_PLAN --thread ID
  recover --config CONFIG --plan ACTION_PLAN [--history-source CLOSED_COPY | --plan-only]
  recover capture --config CONFIG --session INIT_PLAN --journal CLOSED_JOURNAL --reference ID [--history-source CLOSED_COPY | --plan-only]
  recover import --config CONFIG --session INIT_PLAN --journal CLOSED_BATCH --item INDEX [--history-source CLOSED_COPY | --plan-only]
  import --config /absolute/config.json --dry-run <Sources import options>
  inspect --config /absolute/config.json <Sources inspect options>
Help: every current/recovery/source group and Packet export/inspect/review provides --help.
Original reads accept --history-source ABS_CLOSED_COPY; default ICOMMENT_RECOVERY_HISTORY_SOURCE then config.dataDir.
Sources import/inspect are preview-only; import requires --dry-run. Current file import owns new native batches.
Examples:
  dancingai file get 'examples/admin/#c100' --workspace . --format text
  dancingai file list --directory examples/admin --recursive --workspace .
  dancingai local packet inspect --bundle /tmp/packet-bundle
  dancingai local packet export --config /tmp/config.json --session /tmp/init.json --packet PACKET_ID --output /tmp/packet-bundle
Usage: hosts/cli/docs/local-cli.md
All online project/source choices and storage durations come from the explicit config.
Config and Product plan paths are absolute. Backend/dataDir cannot change on recovery.
Product recovery inspects original facts and separate retained receipts without sidecar writes. Sources import history uses its separate JSON reader.
`;

/** @aiPurpose Runs the Product-owned executable boundary without starting a daemon. @aiUsage Pass explicit config/session paths; source import/inspect argv is delegated to the public Sources runner. */
export async function main(argv: readonly string[]): Promise<number> {
  const controller = new AbortController();
  const interrupt = () => controller.abort(new Error("Interrupted"));
  process.once("SIGINT", interrupt);
  let isPacketBundle = false;
  try {
    if (!argv.length) { process.stdout.write(HELP); return 0; }
    if (argv[0] === "service") {
      const {runServiceCommand} = await import('../contract/command.js');
      return await runServiceCommand(argv.slice(1), controller.signal);
    }
    if (argv[0] === "import" || argv[0] === "inspect") {
      assertSourcePreview(argv);
      if (argv.includes("--help")) { process.stdout.write(sourcePreviewHelp(argv[0])); return 0; }
      return await sourceCommand(argv, controller.signal);
    }
    const parsed = parseArgs({ args: [...argv], allowPositionals: true, tokens: true, options: {
      config: { type: "string" }, plan: { type: "string" }, session: { type: "string" },
      thread: { type: "string" }, annotation: { type: "string" }, resource: { type: "string" }, workflow: { type: "string" },
      snapshot: { type: "string" }, cursor: { type: "string" }, packet: { type: "string" }, item: { type: "string" }, evidence: { type: "string" },
      revision: { type: "string" }, version: { type: "string" }, "page-size": { type: "string" }, "group-by": { type: "string" },
      all: { type: "boolean" }, help: { type: "boolean" }, ...packetBundleOptions, ...currentFileOptions, ...recoveryOptions,
    } });
    if (parsed.positionals[0] === "file") {
      const { runFileCommand } = await import("../current-files/command.js");
      return await runFileCommand(argv, controller.signal);
    }
    if (parsed.tokens.some(token => token.kind === "option" && token.name in currentFileOptions && token.name !== "review")) throw new TypeError("Current-file options require the file command family");
    const command = parsed.positionals.join(" ");
    const bundleKind = command === "packet export" ? "export" : command === "packet inspect" ? "inspect" : undefined;
    if (!bundleKind && command !== "packet review" && command !== "packet read" && command !== "packet evidence" &&
      command !== "recover" && command !== "recover capture" && command !== "recover import" && !isHistoryQuery(command) &&
      !(command === "" && parsed.values.help)) throw new TypeError("Unsupported command; use --help for available capabilities");
    isPacketBundle = bundleKind !== undefined || command === "packet review";
    if (parsed.values.help) {
      if (command === "packet review" || bundleKind || !command) { process.stdout.write(command === "packet review" ? packetReviewHelp : bundleKind ? packetBundleHelp(bundleKind) : HELP); return 0; }
      process.stdout.write(command === "recover" || command === "recover capture" || command === "recover import" ? recoveryHelp(command) : isHistoryQuery(command) ? historyQueryHelp(command) : HELP); return 0;
    }
    const names = parsed.tokens.filter(token => token.kind === "option").map(token => token.name);
    if (command === "packet review") {
      const request = resolvePacketReviewCommand(parsed.values, names, process.env);
      const { createPacketReview } = await import("../packet-review/index.js");
      const result = await createPacketReview(request, { signal: controller.signal });
      output(result.report); return result.exitCode;
    }
    if (bundleKind) {
      const bundle = resolvePacketBundleCommand(bundleKind, parsed.values, names, process.env);
      const {inspectPacketBundle} = await import("@icomment/sources/cli/packet-bundle");
      const {exportPacketBundle} = await import("@icomment/sources/cli/packet-export");
      if (bundle.kind === "inspect") {
        const result = await inspectPacketBundle(bundle.request, { signal: controller.signal });
        output(result.report); return result.exitCode;
      }
      const { checkPlanConfiguration, readLocalConfiguration } = await import("../configuration.js");
      const {readHistorySession} = await import("./recovery.js");
      const config = await readLocalConfiguration(bundle.configPath);
      const session = await readHistorySession(bundle.sessionPath, config);
      checkPlanConfiguration(session, config);
      const {openHistoryPacketClient} = await import('../history-packet/index.js');
      const opened = await openHistoryPacketClient({backend: config.storage.backend ?? 'sqlite', dataDirectory: bundle.historySource ?? config.dataDir, projectId: session.scope.projectId, actor: session.scope.actor, evidenceBytes: Math.max(16 * 1024 * 1024, bundle.request.maxBytes ?? 64 * 1024 * 1024)});
      return withSession(opened, async client => {
        const result = await exportPacketBundle(bundle.request, {client, signal: controller.signal});
        output(result.report); return result.exitCode;
      });
    }
    if (command === "recover" || command === "recover capture" || command === "recover import") {
      const {resolveRecovery} = await import('./recovery-arguments.js');
      const input = resolveRecovery(command, parsed.values, names, process.env);
      const {runRecovery} = await import('./recovery.js');
      const result = await runRecovery(input, controller.signal);
      output(result.output); return result.exitCode;
    }
    if (names.some(name => name in recoveryOptions && name !== 'history-source')) throw new TypeError('Recovery options require recover or recover capture');
    if (names.some(name => name in packetBundleOptions)) throw new TypeError("Packet bundle options require packet export, packet inspect or packet review");
    const { checkPlanConfiguration, readLocalConfiguration } = await import("../configuration.js");
    if (isHistoryQuery(command)) {
      validateHistoryQuery(command, names);
      const config = await readLocalConfiguration(option(parsed.values, 'config'));
      const {readHistorySession} = await import('./recovery.js');
      const session = await readHistorySession(option(parsed.values, 'session'), config);
      const source = parsed.values['history-source'] ?? process.env.ICOMMENT_RECOVERY_HISTORY_SOURCE ?? config.dataDir;
      const {openFeedbackHistory} = await import('@dancingai/feedback/history-reading/node');
      const opened = await openFeedbackHistory({sourceId: source, backend: config.storage.backend ?? 'sqlite', dataDirectory: source, projectId: session.scope.projectId});
      if (opened.status !== 'available') {output(opened); return ['missing', 'io'].includes(opened.reason) ? 2 : 1;}
      try {
        controller.signal.throwIfAborted();
        const result = readHistoryQuery(opened.value, command, parsed.values, session.scope.actor, session.request.initialization.review.reviewId);
        output(result.output); return result.exitCode;
      } finally {await opened.value.close();}
    }
    if (names.includes('history-source') && !["packet read", "packet evidence"].includes(command)) throw new TypeError('--history-source requires a historical read or recover');
    const config = await readLocalConfiguration(option(parsed.values, "config"));
    const {readHistorySession} = await import("./recovery.js");
    const session = await readHistorySession(option(parsed.values, "session"), config);
    checkPlanConfiguration(session, config);
    if (command === "packet read" || command === "packet evidence") {
      const {openHistoryPacketClient} = await import('../history-packet/index.js');
      const {runPacketReadCommand} = await import('../history-packet/command.js');
      const opened = await openHistoryPacketClient({backend: config.storage.backend ?? 'sqlite', dataDirectory: parsed.values['history-source'] ?? process.env.ICOMMENT_RECOVERY_HISTORY_SOURCE ?? config.dataDir, projectId: session.scope.projectId, actor: session.scope.actor});
      return withSession(opened, async client => {const report = await runPacketReadCommand(command, parsed.values, client, controller.signal); output(report.output); return report.exitCode;});
    }
    throw new TypeError("Unsupported command; use --help");
  } catch (error) {
    process.stderr.write(`${JSON.stringify({ error: { message: error instanceof Error ? error.message : String(error) },
      ...(error && typeof error === 'object' && 'completed' in error ? {completed: error.completed} : {}) })}\n`);
    return controller.signal.aborted && !isPacketBundle ? 130 : 1;
  } finally { process.removeListener("SIGINT", interrupt); }
}

async function withSession<T>(opened: C.ApplicationResult<{ readonly client: T; readonly close: () => Promise<C.ApplicationResult<void>> }> | QueryResult<{ readonly client: T; readonly close: () => Promise<C.ApplicationResult<void>> }>, use: (client: T) => Promise<number>): Promise<number> {
  if (!opened.ok) { output(opened); return 1; }
  let code = 1;
  try { code = await use(opened.value.client); }
  finally {
    try {
      const closed = await opened.value.close();
      if (!closed.ok) { process.stderr.write(`${JSON.stringify({ cleanupError: closed.error })}\n`); if (code === 0) code = 3; }
    } catch (error) { process.stderr.write(`${JSON.stringify({ cleanupError: error instanceof Error ? error.message : String(error) })}\n`); if (code === 0) code = 3; }
  }
  return code;
}

async function sourceCommand(argv: readonly string[], signal: AbortSignal): Promise<number> {
  const { checkPlanConfiguration, readLocalConfiguration } = await import("../configuration.js");
  const { createCliSource, runSourcePreview } = await import("@icomment/sources/cli/preview");
  const args: string[] = [];
  const productOptions = new Map<string, string>();
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]!;
    const name = arg.split("=", 1)[0]!;
    if (name !== "--config" && name !== "--session") { args.push(arg); continue; }
    if (productOptions.has(name)) throw new TypeError(`Duplicate ${name}`);
    const value = arg.includes("=") ? arg.slice(arg.indexOf("=") + 1) : argv[++index];
    if (!value || value.startsWith("--")) throw new TypeError(`${name} requires a path`);
    productOptions.set(name, value);
  }
  const configPath = productOptions.get("--config"), sessionPath = productOptions.get("--session");
  if (!configPath) throw new TypeError("--config is required");
  const config = await readLocalConfiguration(configPath);
  if (sessionPath) {
    const {readHistorySession} = await import('./recovery.js');
    const session = await readHistorySession(sessionPath, config);
    checkPlanConfiguration(session, config);
  }
  const source = createCliSource({ externalIdentity: config.source.externalIdentity, rootDirectory: config.source.rootDirectory, ...(config.source.maxFileBytes === undefined ? {} : { maxFileBytes: config.source.maxFileBytes }) });
  const report = await runSourcePreview(args, { source, input: { rootDirectory: config.source.rootDirectory, stdin: process.stdin }, ...(config.capturePolicy ? { policy: config.capturePolicy } : {}), signal });
  output(report); return report.exitCode;
}

/** @aiPurpose Run the borrowed source preview API. @aiUsage The supplied Client remains borrowed; only original read-only preview methods are passed through. */
export async function runBoundSourceCommand(argv: readonly string[], config: LocalConfiguration, session: ActionPlan<"initializeProject">, client: ProjectClient, signal?: AbortSignal): Promise<Awaited<ReturnType<typeof sourceRunner>>> {
  assertSourcePreview(argv);
  const {checkPlanConfiguration} = await import('../configuration.js');
  checkPlanConfiguration(session, config);
  if (client.projectId !== session.scope.projectId || C.canonicalJson(C.asJsonObject(client.actor)) !== C.canonicalJson(C.asJsonObject(session.scope.actor))) throw new TypeError('Source Client differs from the original session');
  const {createCliSource, runSourcePreview} = await import('@icomment/sources/cli/preview');
  const registered = session.request.initialization.source;
  if (registered.externalIdentity !== config.source.externalIdentity) throw new TypeError('Configured source identity differs from the initialized connection');
  const source = createCliSource({externalIdentity: config.source.externalIdentity, rootDirectory: config.source.rootDirectory, ...(config.source.maxFileBytes === undefined ? {} : {maxFileBytes: config.source.maxFileBytes})});
  const descriptor = await source.profile();
  if (descriptor.sourceVersion !== registered.sourceVersion || C.canonicalJson(C.asJsonObject(descriptor.profile)) !== C.canonicalJson(C.asJsonObject(registered.profile))) throw new TypeError('Current source version/profile differs from the original registered source');
  return runSourcePreview(argv, {source, client, sourceBinding: {sourceId: registered.sourceId}, input: {rootDirectory: config.source.rootDirectory, stdin: process.stdin}, ...(config.capturePolicy ? {policy: config.capturePolicy} : {}), ...(signal ? {signal} : {})});
}

/** Both executable and borrowed entry points accept only the public preview lane. */
function assertSourcePreview(argv: readonly string[]): void {
  if (argv[0] !== 'import' && argv[0] !== 'inspect') throw new TypeError('Unsupported Sources command; use import --dry-run or inspect');
  if (argv.some(arg => ['--prepare', '--apply-plan', '--resume'].includes(arg.split('=', 1)[0]!))) throw new TypeError('Sources commands are preview-only; write flags are unsupported');
  if (argv[0] === 'import' && !argv.includes('--help') && !argv.includes('--dry-run')) throw new TypeError('Sources import is preview-only; --dry-run is required');
}

function option(values: Record<string, unknown>, key: string): string { const value = values[key]; if (typeof value !== "string" || !value) throw new TypeError(`--${key} is required`); return value; }
function output(value: unknown): void { process.stdout.write(`${JSON.stringify(value)}\n`); }

if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
