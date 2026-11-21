import { randomUUID } from "node:crypto";
import { isAbsolute } from "node:path";
import { asIsoDateTime } from "@dancingai/feedback/history-model";
import { SOURCE_SDK_CONTRACT_VERSION } from "../../src/index.js";
import type { SourceAdapter, SourceDescriptor, SourceFailure } from "../../src/index.js";
import { captureFrozenTextNode, SOURCE_PACKAGE_VERSION } from "../../src/node.js";
import { confinedPath, decodeBytes, INPUT_LIMITS, InputFailure, readTextFile, verifyAttachment } from "./native-input.js";

/** @aiPurpose Supplies explicit CLI host scope before any project exists. @aiUsage Product freezes externalIdentity/rootDirectory with the returned descriptor; neither defaults to cwd. */
export type CliHostOptions = { readonly externalIdentity: string; readonly rootDirectory: string; readonly maxFileBytes?: number };

/** @aiPurpose Selects an actual file or caller-owned stdin bytes for CLI capture. @aiUsage Stable resource identity must be explicit; local paths only locate permitted input. */
export type CliSelection = {
  readonly input: { readonly kind: "file"; readonly path: string; readonly baseDirectory?: string } | { readonly kind: "bytes"; readonly bytes: Uint8Array };
  readonly resource: { readonly externalId: string; readonly label: string };
  readonly range?: { readonly start: number; readonly end: number };
  readonly expected?: { readonly digest: string; readonly byteLength: number };
};

/** @aiPurpose Maps local acquisition errors into the shared host-failure vocabulary. @aiUsage Keep the original explanatory message without inventing Core application errors. */
export function sourceFailure(error: unknown): SourceFailure {
  if (error instanceof Error && error.name === "AbortError") return { code: "cancelled", message: "Input capture was cancelled." };
  if (error instanceof InputFailure) return { code: error.code === "input-changed" ? "context-changed" : "invalid-input", message: error.message };
  return { code: "unavailable", message: error instanceof Error ? error.message : "Input could not be read." };
}

/** @aiPurpose Creates the actual project-free CLI source adapter. @aiUsage Call profile before explicit Product initialization, then reuse this instance for capture; no Client or source registration is performed. */
export function createCliSource(options: CliHostOptions): SourceAdapter<CliSelection> {
  if (!options.externalIdentity?.trim() || !isAbsolute(options.rootDirectory)) throw new InputFailure("explicit-scope-required", "externalIdentity and an absolute rootDirectory are required");
  const maximum = options.maxFileBytes ?? INPUT_LIMITS.attachmentBytes;
  if (!Number.isSafeInteger(maximum) || maximum < 1) throw new InputFailure("invalid-budget", "maxFileBytes must be a positive safe integer");
  const rootDirectory = options.rootDirectory;
  const descriptor: SourceDescriptor = {
    profile: { sourceType: "cli.bundle", version: "cli-profile/1", targetKinds: ["whole-resource", "text"], selectorTypes: ["text-quote", "text-position", "line-range"], evidenceKinds: ["inline-text", "blob"], canResolve: false, canCaptureFullRevision: true, limits: { maxInlineBytes: 262_144, maxAttachmentBytes: maximum } },
    sourceVersion: SOURCE_PACKAGE_VERSION,
    sdkContractVersion: SOURCE_SDK_CONTRACT_VERSION,
    operations: {
      capture: { status: "conditional", description: "Explicitly scoped readable UTF-8 file or supplied bytes; input budgets apply." },
      resolve: { status: "unsupported", description: "CLI-C01 previews captured selectors; historical/current resolution is not implemented." },
      open: { status: "unsupported", description: "CLI-C01 does not launch viewers or navigate targets; inspect returns a local report." },
    },
  };
  return {
    async profile() { return structuredClone(descriptor); },
    async capture(request) {
      try {
        request.signal?.throwIfAborted();
        const selection = structuredClone(request.selection);
        const policy = { ...request.policy };
        if (!selection.resource.externalId.trim() || !selection.resource.label.trim()) throw new InputFailure("invalid-input", "explicit resource key and label are required");
        const range = selection.range ? { ...selection.range } : undefined;
        const resourceHint = { kind: "file" as const, label: selection.resource.label, stableSourceIdentity: selection.resource.externalId, addresses: [] };
        let acquired;
        if (selection.input.kind === "file") {
          const base = selection.input.baseDirectory ? await confinedPath(rootDirectory, selection.input.baseDirectory) : rootDirectory;
          acquired = await readTextFile(base, selection.input.path, maximum, request.signal);
        } else acquired = decodeBytes(selection.input.bytes, maximum);
        if (selection.expected) verifyAttachment(acquired, { path: "local-input", ...selection.expected });
        if (range && (!Number.isSafeInteger(range.start) || !Number.isSafeInteger(range.end) || range.start < 0 || range.end <= range.start)) throw new InputFailure("invalid-selection", "CLI range must be a non-empty forward UTF-16 range");
        return await captureFrozenTextNode({ descriptor, captureId: randomUUID(), capturedAt: asIsoDateTime(new Date().toISOString()), text: acquired.text, mediaType: "text/plain; charset=utf-8", resourceHint, identity: { kind: "snapshot", mediaType: "text/plain; charset=utf-8" }, selection: range ? { kind: "range", anchor: range.start, active: range.end } : { kind: "whole" }, policy, ...(request.signal ? { signal: request.signal } : {}) });
      } catch (error) { return { ok: false, error: sourceFailure(error) }; }
    },
    async resolve() { return { ok: false, error: { code: "unsupported", message: descriptor.operations.resolve.description } }; },
    async open() { return { ok: true, value: { status: "unsupported", description: descriptor.operations.open.description } }; },
  };
}
