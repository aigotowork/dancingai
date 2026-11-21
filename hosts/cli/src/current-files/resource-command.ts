/** @aiPurpose Compose CLI attachment import, verified export and association commands through public Feedback resources. */
import { resolve } from "node:path";
import type { CurrentResourceDescription } from "@dancingai/feedback/node";
import type {FileRuntime} from "./client.js";
import type { FileInvocation } from "./arguments.js";
import { exportAttachmentFile, readAttachmentInput } from "./resource-io.js";

/** @aiPurpose Add a host-local path to a public canonical Resource description. @aiUsage Paths are descriptive output only; reading/verification remains with readResource, and a URI never authorizes downloading. */
export function resourceDescription(value: CurrentResourceDescription, workspace?: string) {
  return { ...value, ...(workspace && value.location.kind === "file" ? { localPath: resolve(workspace, value.location.file) } : {}) };
}

/** @aiPurpose Execute one validated resource route without owning Feedback storage. @aiUsage Caller supplies canonical selected addresses and workspace; this operation writes only explicitly selected external export copies itself. */
export async function runResourceCommand(invocation: FileInvocation, resources: Pick<FileRuntime, 'importResource' | 'describeResource' | 'readResource' | 'attachResource' | 'detachResource'>,
  selection: { workspace?: string; directory: string; address?: string; resource?: string }, signal: AbortSignal): Promise<{ result: unknown; code: number }> {
  const { command, operands, values } = invocation, { workspace, directory, address } = selection;
  const { CURRENT_RESOURCE_MAX_BYTES } = await import("@dancingai/feedback/node");
  const maxBytes = invocation.maxBytes ?? CURRENT_RESOURCE_MAX_BYTES;
  if (command === "resource import") {
    const input = await readAttachmentInput(operands[0]!, maxBytes, signal);
    signal.throwIfAborted();
    const result = await resources.importResource({ directory, bytes: input.bytes, name: typeof values.name === "string" ? values.name : input.name,
      mediaType: typeof values["media-type"] === "string" ? values["media-type"] : "application/octet-stream", maxBytes });
    return { result: result.ok ? { ...result, value: resourceDescription(result.value, workspace) } : result,
      code: result.ok ? 0 : result.effect === "unknown" ? 3 : result.effect === "partial" ? 2 : 1 };
  }
  if (command === "resource attach" || command === "resource detach") {
    signal.throwIfAborted();
    const result = await (command === "resource attach" ? resources.attachResource(address!, selection.resource!) : resources.detachResource(address!, selection.resource!));
    return { result: { operation: command, address, resource: selection.resource, result }, code: result.ok ? 0 : result.effect === "unknown" ? 3 : 1 };
  }
  const description = await resources.describeResource(address!);
  if (!description.ok) return { result: description, code: 1 };
  const read = await resources.readResource(address!, { maxBytes });
  if (!read.ok) return { result: { ...read, resource: resourceDescription(description.value, workspace) }, code: 1 };
  const resource = resourceDescription(read.value.resource, workspace);
  if (read.value.state === "external") return command === "resource export"
    ? { result: { ok: false, resource, error: { code: "external_resource", message: "External URI resources are not downloaded or exported." } }, code: 1 }
    : { result: { ok: true, value: { ...read.value, resource } }, code: 0 };
  const { bytes, ...facts } = read.value;
  const value = { ...facts, resource, ...('file' in facts && workspace ? {localPath: resolve(workspace, facts.file)} : {}) };
  if (command === "resource get") return { result: { ok: true, value }, code: 0 };
  if (command !== "resource export") throw new TypeError(`Unsupported resource route: ${command}`);
  signal.throwIfAborted();
  const output = await exportAttachmentFile(String(values.output), bytes, signal);
  return { result: { resource: value, output }, code: output.ok ? 0 : output.effect === "unknown" ? 3 : 1 };
}
