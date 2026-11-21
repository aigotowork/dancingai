/** @aiPurpose Execute current-file commands through the single public Feedback Node composition and report ordinary file effects. */
import { randomBytes } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { dirname, extname, isAbsolute, relative, resolve, sep } from "node:path";
import {currentRecordLocation} from '@dancingai/feedback/model';
import type { CurrentAnnotationDraft, CurrentDraft, CurrentMetadata, CurrentPatch, CurrentWriteResult, JsonObject } from "@dancingai/feedback/model";
import type { FeedbackInput, FileWorkspaceInput } from "@dancingai/feedback/node";
import { parseFileInvocation } from "./arguments.js";
import type { FileInvocation } from "./arguments.js";
import { createFileFeedbackReadRecipe } from "@dancingai/cli/current-files";
import { formatFileText } from "./presentation.js";
import { resourceDescription, runResourceCommand } from "./resource-command.js";

import {openFileClient, type FileRuntime} from "./client.js";

type Runtime = FileRuntime;
type Write = CurrentWriteResult<{address: string}>;
type Step = { operation: string; address: string; result: Write };
type Execution = { result: unknown; code: number };

/** @aiPurpose Run the finite current-file family without historical initialization or plans. @aiUsage main owns SIGINT; this function awaits its own admitted calls and never retries writes. */
export async function runFileCommand(argv: readonly string[], signal: AbortSignal): Promise<number> {
  let completed: unknown;
  let mode = "current-files";
  try {
    const invocation = parseFileInvocation(argv, process.env);
    if ("help" in invocation) { await writeOutput(invocation.help); return 0; }
    mode = invocation.values.storage === "sqlite" ? "sqlite" : "current-files";
    signal.throwIfAborted();
    if (["share inspect", "share html", "share asset"].includes(invocation.command)) {
      const {runFixedShare} = await import('../fixed-share/command.js');
      const execution = await runFixedShare(invocation, signal);
      completed = {mode: 'fixed-share', command: `file ${invocation.command}`, result: execution.result};
      await writeOutput(invocation.format === 'json' ? `${JSON.stringify(completed)}\n` : formatFileText(invocation.command, 'offline fixed file', execution.result));
      return execution.code;
    }
    const runtime = await openFileClient(invocation, async () => ({feedback: await workspaceInput(invocation)}));
    mode = runtime.storage.kind === 'sqlite' ? 'sqlite' : 'current-files';
    try {
      signal.throwIfAborted();
      const execution = await execute(invocation, runtime, signal);
      completed = { mode, command: `file ${invocation.command}`, workspace: runtime.workspace.root, storage: runtime.storage,
        context: { cwd: process.cwd(), localDirectory: await currentDirectory(runtime) }, result: execution.result };
      await writeOutput(invocation.format === "json" ? `${JSON.stringify(completed)}\n` : formatFileText(invocation.command, runtime.workspace.root, execution.result));
      return execution.code;
    } finally { await runtime.close(); }
  } catch (error) {
    const failure = error instanceof Error ? { message: error.message, ...("code" in error ? { code: error.code } : {}), ...("path" in error ? { path: error.path } : {}) } : { message: String(error) };
    process.stderr.write(`${JSON.stringify(completed === undefined ? { mode, error: failure } : { mode, outputError: failure, completed })}\n`);
    return completed === undefined ? signal.aborted ? 130 : 1 : 3;
  }
}

async function workspaceInput(invocation: FileInvocation): Promise<FeedbackInput> {
  const { values } = invocation, cwd = process.cwd();
  let workspaceRoot: string | undefined;
  const selected = string(values.workspace);
  if (selected !== undefined) {
    const path = resolve(cwd, selected), info = await stat(path);
    if (!info.isDirectory() && !info.isFile()) throw new TypeError("--workspace must be an existing directory or ordinary file");
    workspaceRoot = info.isDirectory() ? path : dirname(path);
  }
  if (values.storage === 'sqlite') return {cwd, workspaceRoot: workspaceRoot ?? cwd, storage: {kind: 'sqlite', database: resolve(cwd, string(values.database)!)} };
  const placement: NonNullable<FileWorkspaceInput["placement"]> = {};
  if (values["placement-base"] !== undefined) placement.base = values["placement-base"] as "target-directory" | "scope-directory";
  if (values["placement-directory"] !== undefined) placement.directory = string(values["placement-directory"])!;
  if (values["filename-prefix"] !== undefined) placement.filename_prefix = string(values["filename-prefix"])!;
  if (values["record-format"] !== undefined) placement.format = values["record-format"] as "auto" | "markdown" | "yaml";
  return { storage: {kind: "files"}, cwd, ...(workspaceRoot ? { workspaceRoot } : {}),
    ...(values.config === undefined ? {} : { configFile: resolve(cwd, string(values.config)!) }),
    ...(Object.keys(placement).length ? { placement } : {}),
    ...(values.scan === undefined ? {} : { scan: { include: values.scan as string[], exclude: [], ignore: "standard" as const } }),
  };
}

async function execute(invocation: FileInvocation, runtime: Runtime, signal: AbortSignal): Promise<Execution> {
  const { command, values, operands, limit } = invocation, { service } = runtime;
  if (command.startsWith('import ')) {
    const {readCurrentNativeImport} = await import('@icomment/sources/cli/current-import');
    const batch = await readCurrentNativeImport({rootDirectory: resolve(string(values['source-root'])!), input: string(values.input)!, signal});
    const input = {directory: await selectedDirectory(invocation, runtime), batch};
    signal.throwIfAborted();
    if (command === 'import preview') {
      const result = await runtime.importing.preview(input);
      return {result, code: !result.ok ? 1 : result.value.canSubmit ? 0 : 2};
    }
    const result = await runtime.importing.submit({...input, expectedVersion: string(values['expected-version'])!});
    return {result, code: result.ok ? 0 : result.effect === 'unknown' ? 3 : result.effect === 'partial' ? 2 : 1};
  }
  if (["review ", "share ", "handling "].some(prefix => command.startsWith(prefix))) {
    const {runReviewHandling} = await import('./review-handling.js');
    return runReviewHandling(invocation, runtime, value => resolveRecord(runtime, value), signal);
  }
  if (command.startsWith("resource ")) {
    return runResourceCommand(invocation, runtime, { workspace: runtime.connectionMode === 'remote' ? undefined : runtime.workspace.root, directory: await selectedDirectory(invocation, runtime),
      ...(command === "resource import" ? {} : { address: await resolveRecord(runtime, operands[0]!) }),
      ...(operands[1] === undefined ? {} : { resource: await resolveRecord(runtime, operands[1]) }),
    }, signal);
  }
  const address = operands[0] === undefined ? undefined : command === "query for-file" || command === "query file-context"
    ? await recordPath(runtime, operands[0]) : await resolveRecord(runtime, operands[0]);
  const options = limit === undefined ? {} : { limit };
  switch (command) {
    case "workspace": return { result: { ...runtime.workspace, cwd: process.cwd(), localDirectory: await currentDirectory(runtime) }, code: 0 };
    case "get": {
      const result = await service.queries.read(address!);
      const valid = !("error" in result) && result.items.length === 1 && result.items[0]?.state === "valid";
      return { result, code: valid ? queryExit(result) : 1 };
    }
    case "discussion": {
      const result = await service.queries.discussion(address!, options);
      const valid = !("error" in result.record) && result.record.items.some(item => item.state === "valid");
      return { result, code: valid ? combinedQueryExit(result.record, result.responses) : 1 };
    }
    case "materials": {
      const result = await runtime.materials(address!, { ...options, ...(invocation.maxChars === undefined ? {} : { maxChars: invocation.maxChars }) });
      const valid = !("error" in result.record) && result.record.items.some(item => item.state === "valid");
      const selected = "error" in result.record ? undefined : result.record.items.find(item => item.state === "valid");
      const schema = selected?.state === "valid" ? selected.record.metadata.schema : undefined;
      if (schema !== "feedback-annotation" && schema !== "feedback-response") return { result, code: valid ? result.complete ? queryExit(result.record) : 2 : 1 };
      const attached = await runtime.resources(address!);
      const attachments = attached.ok ? { ...attached, value: { ...attached.value,
        items: attached.value.items.map(item => ({ ...item, ...(item.resource ? { resource: resourceDescription(item.resource, runtime.connectionMode === 'remote' ? undefined : runtime.workspace.root) } : {}) })),
      } } : attached;
      return { result: { ...result, attachments }, code: valid ? result.complete && attached.ok && attached.value.complete ? queryExit(result.record) : 2 : 1 };
    }
    case "handoff": {
      const result = await service.queries.read(address!);
      const selected = "error" in result ? undefined : result.items.find(item => item.state === "valid");
      if ("error" in result || !selected || selected.state !== "valid") return { result, code: 1 };
      const { items: _items, ...observation } = result;
      return { result: { ...createFileFeedbackReadRecipe({...await runtime.handoff(selected.record.address),
        ...(runtime.recipeConnection ? {connection: runtime.recipeConnection} : {})}), observation }, code: queryExit(result) };
    }
    case "list": {
      const schema = values.kind === undefined ? undefined : `feedback-${values.kind}` as CurrentMetadata["schema"];
      const selection = { directory: await selectedDirectory(invocation, runtime), recursive: values.recursive === true };
      const result = await runtime.listDirectory({ ...options, ...selection, ...(schema ? { schema } : {}) });
      return { result: { ...result, selection }, code: queryExit(result) || (!("error" in result) && result.items.some(item => item.model !== "supported") ? 2 : 0) };
    }
    case "query for-file": return queryExecution(await service.queries.forFile(address!, options));
    case "query for-project": return queryExecution(await service.queries.forProject(options));
    case "query file-context": return queryExecution(await service.queries.fileContext(address!, options));
    case "query review-members": return queryExecution(await service.queries.reviewMembers(address!, options));
    case "query review-responses": return queryExecution(await service.queries.responses(address!, { ...options, includeMembers: true }));
    case "query responses-to": return queryExecution(await service.queries.responses(address!, options));
    case "create": {
      const input = object(await inputJson(string(values.input)!, signal), "--input", ["metadata", "content"]);
      const metadata = object(input.metadata, "input.metadata");
      const content = await contentValue(input.content, values["body-file"], signal);
      const attachments = await attachmentAddresses(invocation, runtime);
      if (attachments.length) {
        const field = metadata.schema === "feedback-annotation" ? "resources" : metadata.schema === "feedback-response" ? "outputs" : undefined;
        if (!field) throw new TypeError("--attach applies only to Annotation or Response creation");
        if (metadata[field] !== undefined && !Array.isArray(metadata[field])) throw new TypeError(`input.metadata.${field} must be an array`);
        metadata[field] = [...new Set([...(metadata[field] as unknown[] | undefined ?? []), ...attachments])];
      }
      const destination = await newAddress(invocation, runtime, typeof metadata.schema === "string" ? metadata.schema.replace(/^feedback-/, "") : "record");
      const { checkCurrentRecord } = await import("@dancingai/feedback/model");
      const checked = checkCurrentRecord({ address: destination, metadata: metadata as JsonObject, content });
      if (!checked.valid) return { result: { ok: false, effect: "none", error: { code: "invalid_input", address: destination, message: "Invalid new feedback record", diagnostics: checked.diagnostics } }, code: 1 };
      if (values.path === undefined && checked.record.metadata.schema === "feedback-annotation") {
        signal.throwIfAborted();
        const result = await runtime.createAnnotation({ directory: await selectedDirectory(invocation, runtime),
          draft: { metadata: checked.record.metadata, content } as CurrentAnnotationDraft,
          ...(values["record-format"] === undefined ? {} : { format: values["record-format"] as "auto" | "markdown" | "yaml" }),
        });
        return allocatedWrite("create", result);
      }
      return singleWrite("create", destination, () => service.create(destination, { metadata: checked.record.metadata, content: checked.record.content }), signal);
    }
    case "edit": {
      const raw = values.patch === undefined ? {} : object(await inputJson(string(values.patch)!, signal), "--patch", ["metadata", "content"]);
      if (raw.content !== undefined && values["body-file"] !== undefined) throw new TypeError("Specify content in --patch or --body-file, not both");
      const patch = { ...raw, ...(values["body-file"] === undefined ? {} : { content: await inputText(string(values["body-file"])!, signal) }) } as CurrentPatch;
      return singleWrite("edit", address!, () => service.edit(address!, patch), signal);
    }
    case "status": return singleWrite("status", address!, () => service.setStatus(address!, operands[1]!), signal);
    case "delete": return singleWrite("delete", address!, () => service.remove(address!), signal);
    case "reply": return reply(invocation, runtime, address!, signal);
  }
  throw new TypeError(`Unsupported current-file route: ${command}`);
}

async function reply(invocation: FileInvocation, runtime: Runtime, target: string, signal: AbortSignal): Promise<Execution> {
  const { values } = invocation, { service } = runtime;
  const content = await contentValue(values.body, values["body-file"], signal);
  const outputs = await attachmentAddresses(invocation, runtime);
  if (!content.trim() && !outputs.length) throw new TypeError("Reply requires text or at least one Resource");
  const read = await service.queries.read(target), selected = "error" in read ? undefined : read.items.find(item => item.state === "valid" && item.record.address === target);
  if (!selected || selected.state !== "valid") return { result: { operation: "reply", address: target, read, error: { message: "Reply requires a valid discussion message" } }, code: 1 };
  const schema = selected.record.metadata.schema;
  if (schema !== "feedback-annotation" && schema !== "feedback-review" && schema !== "feedback-response") throw new TypeError("Reply target must be an Annotation, Response or Review");
  if (values.status !== undefined && schema !== "feedback-annotation") throw new TypeError("--status is only applicable when replying to an Annotation");
  signal.throwIfAborted();
  let created: Write;
  if (values.path === undefined && values.directory === undefined) {
    created = await runtime.createReply({ to: target, content, ...(outputs.length ? { outputs } : {}),
      ...(values["record-format"] === undefined ? {} : { format: values["record-format"] as "auto" | "markdown" | "yaml" }),
    });
  } else {
    const destination = await newAddress(invocation, runtime, "response", target);
    const draft: CurrentDraft = { metadata: { schema: "feedback-response", reply_to: target, ...(outputs.length ? { outputs } : {}) }, content };
    created = await attempt(() => service.create(destination, draft), destination);
  }
  const destination = created.ok ? created.value.address : created.error.address ?? target;
  const steps: Step[] = [{ operation: "reply", address: destination, result: created }];
  if (!created.ok || values.status === undefined) return { result: { steps }, code: writeExit(created) };
  if (signal.aborted) return { result: { steps, remaining: { operation: "status", address: target, state: "not-started", reason: "cancelled" } }, code: 130 };
  const updated = await attempt(() => service.setStatus(target, string(values.status)!), target);
  steps.push({ operation: "status", address: target, result: updated });
  return { result: { steps }, code: updated.ok ? 0 : updated.effect === "unknown" ? 3 : 2 };
}

async function attachmentAddresses(invocation: FileInvocation, runtime: Runtime): Promise<string[]> {
  const addresses = new Set<string>();
  for (const value of invocation.values.attach as string[] | undefined ?? []) {
    const address = await resolveRecord(runtime, value);
    const description = await runtime.describeResource(address);
    if (!description.ok) throw new TypeError(`Cannot attach ${address}: ${description.error.message}`);
    addresses.add(description.value.address);
  }
  return [...addresses];
}

async function recordPath(runtime: Runtime, value: string): Promise<string> {
  if (runtime.storage.kind === "sqlite") return runtime.paths.resolve(value, ".");
  const {file, field} = currentRecordLocation(value);
  return await runtime.paths.relative(isAbsolute(file) ? file : resolve(runtime.workspace.root, file)) + (field.length ? '#' + field.join('/') : '');
}

async function resolveRecord(runtime: Runtime, value: string): Promise<string> {
  if (runtime.storage.kind === "sqlite") return runtime.paths.resolve(value, ".");
  // Full file addresses retain the CLI's absolute/relative normalization. Shorthand
  // fragments are understood only by the public resolver, never a tree search here.
  try { currentRecordLocation(value); }
  catch { return runtime.paths.resolve(value, await currentDirectory(runtime)); }
  return runtime.paths.resolve(await recordPath(runtime, value), await currentDirectory(runtime));
}

async function currentDirectory(runtime: Runtime): Promise<string> {
  if (runtime.storage.kind === "sqlite" || runtime.connectionMode === 'remote') return ".";
  const selected = relative(runtime.workspace.root, process.cwd());
  if (selected === '..' || selected.startsWith('..' + sep) || isAbsolute(selected)) return '.';
  try { return await runtime.paths.relative(process.cwd()); }
  catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "outside_workspace") return ".";
    throw error;
  }
}

async function selectedDirectory(invocation: FileInvocation, runtime: Runtime): Promise<string> {
  return invocation.values.directory === undefined ? currentDirectory(runtime) : recordPath(runtime, string(invocation.values.directory)!);
}

async function newAddress(invocation: FileInvocation, runtime: Runtime, kind: string, sibling?: string): Promise<string> {
  const { values } = invocation, format = values["record-format"] as "auto" | "markdown" | "yaml" | undefined;
  if (values.path !== undefined) {
    const result = await recordPath(runtime, string(values.path)!);
    if (format && format !== "auto" && !(format === "markdown" ? [".md", ".markdown"] : [".yaml", ".yml"]).includes(extname(currentRecordLocation(result).file))) throw new TypeError("--record-format conflicts with --path extension");
    return result;
  }
  const name = `${kind}-${randomBytes(5).toString("hex")}`;
  if (sibling && values.directory === undefined) return runtime.paths.sibling({ sibling, name, ...(format ? { format } : {}) });
  const directory = await selectedDirectory(invocation, runtime);
  return runtime.paths.place({ directory, name, ...(format ? { format } : {}) });
}

function allocatedWrite(operation: string, result: Write): Execution {
  return { result: { operation, address: result.ok ? result.value.address : result.error.address, result }, code: writeExit(result) };
}

async function singleWrite(operation: string, address: string, call: () => Promise<Write>, signal: AbortSignal): Promise<Execution> {
  signal.throwIfAborted();
  const result = await attempt(call, address);
  return { result: { operation, address, result }, code: writeExit(result) };
}

async function attempt(call: () => Promise<Write>, address: string): Promise<Write> {
  try { return await call(); }
  catch (error) { return { ok: false, effect: "unknown", error: { code: "io_error", address, message: error instanceof Error ? error.message : String(error) } }; }
}
function writeExit(result: Write): number { return result.ok ? 0 : result.effect === "unknown" ? 3 : 1; }
function queryExit(result: QueryResult): number { return "error" in result ? 1 : !result.coverage.complete || result.coverage.truncated ? 2 : 0; }
function queryExecution(result: QueryResult): Execution { return { result, code: queryExit(result) }; }
type QueryResult = {error: unknown} | {coverage: {complete: boolean; truncated: boolean}};
function combinedQueryExit(...results: QueryResult[]): number {
  const codes = results.map(queryExit);
  return codes.includes(1) ? 1 : codes.includes(2) ? 2 : 0;
}
function string(value: FileInvocation["values"][string]): string | undefined { return typeof value === "string" ? value : undefined; }

function object(value: unknown, label: string, keys?: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || keys && Object.keys(value).some(key => !keys.includes(key))) throw new TypeError(`${label} must be an object${keys ? ` with only ${keys.join(", ")}` : ""}`);
  return value as Record<string, unknown>;
}
async function inputJson(path: string, signal: AbortSignal): Promise<unknown> {
  try { return JSON.parse(await inputText(path, signal)); }
  catch (error) { if (error instanceof SyntaxError) throw new TypeError(`Invalid JSON in ${path}: ${error.message}`); throw error; }
}
async function inputText(path: string, signal: AbortSignal): Promise<string> {
  signal.throwIfAborted();
  if (path !== "-") return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await readFile(resolve(path), { signal }));
  const chunks: Buffer[] = [];
  const abort = () => process.stdin.destroy(signal.reason instanceof Error ? signal.reason : new Error("Interrupted"));
  signal.addEventListener("abort", abort, { once: true });
  try {
    for await (const chunk of process.stdin) { signal.throwIfAborted(); chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)); }
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(Buffer.concat(chunks));
  } finally { signal.removeEventListener("abort", abort); }
}
async function contentValue(inline: unknown, file: FileInvocation["values"][string], signal: AbortSignal): Promise<string> {
  if (inline !== undefined && file !== undefined) throw new TypeError("Specify content inline or with --body-file, not both");
  if (file !== undefined) return inputText(string(file)!, signal);
  if (inline !== undefined && typeof inline !== "string") throw new TypeError("content must be a string");
  return inline ?? "";
}

async function writeOutput(text: string): Promise<void> {
  let failed: (error: Error) => void = () => {};
  try {
    await new Promise<void>((resolveWrite, reject) => {
      failed = reject; process.stdout.once("error", failed);
      process.stdout.write(text, error => error ? reject(error) : resolveWrite());
    });
  } finally { process.stdout.removeListener("error", failed); }
}
