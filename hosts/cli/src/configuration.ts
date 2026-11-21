/** Reads the shared local command launch document before acquiring any provider. */
import { readFile, realpath, stat } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import * as C from "@dancingai/feedback/history-model";
import type { StorageOptions } from "@dancingai/feedback/storage";
import type { ActionPlan, ProductPlanOperation } from "@dancingai/feedback/intent-history";

/** @aiPurpose Defines the explicit non-secret launch configuration for the local CLI. @aiUsage Supply real absolute locations, actor/member facts and deployment-owned durations; no project or TTL is inferred. */
export type LocalConfiguration = {
  readonly schemaVersion: "icomment.local/1";
  readonly dataDir: string;
  readonly actor: C.ActorRef;
  readonly project: { readonly name: string; readonly description?: string; readonly members: ReadonlyArray<C.ProjectMember> };
  readonly source: { readonly label: string; readonly externalIdentity: string; readonly rootDirectory: string; readonly maxFileBytes?: number };
  readonly reviewTitle: string;
  readonly capturePolicy?: { readonly context: "full" | "selection"; readonly maxInlineBytes: number; readonly maxCaptureBytes: number };
  readonly storage: Omit<StorageOptions, "dataDir" | "stageRetentionMs"> & { readonly stageRetentionMs?: number };
};

/** @aiPurpose Loads a checked configuration before any provider effect. @aiUsage Unknown fields, missing durations and nonexistent source roots fail explicitly without creating a project. */
export async function readLocalConfiguration(path: string): Promise<LocalConfiguration> {
  absolute(path, "config path");
  const value = object(JSON.parse(await readFile(path, "utf8")), "configuration", ["schemaVersion", "dataDir", "actor", "project", "source", "reviewTitle", "storage", "capturePolicy"]);
  if (value.schemaVersion !== "icomment.local/1") throw new TypeError("Unsupported local configuration schemaVersion");
  const dataDir = absolute(value.dataDir, "dataDir");
  const actor = C.parseContract("actor", value.actor);
  if (!actor.ok) throw new TypeError(actor.error.message);
  const project = object(value.project, "project", ["name", "description", "members"]);
  const source = object(value.source, "source", ["label", "externalIdentity", "rootDirectory", "maxFileBytes"]);
  const storage = object(value.storage, "storage", ["backend", "receiptRetentionMs", "querySnapshotRetentionMs", "busyTimeoutMs", "stageRetentionMs"]);
  const backend = storage.backend === undefined ? "sqlite" : storage.backend;
  if (backend !== "sqlite" && backend !== "filesystem") throw new TypeError("storage.backend must be sqlite or filesystem");
  let capturePolicy: LocalConfiguration["capturePolicy"];
  if (value.capturePolicy !== undefined) {
    const policy = object(value.capturePolicy, "capturePolicy", ["context", "maxInlineBytes", "maxCaptureBytes"]);
    if (policy.context !== "full" && policy.context !== "selection") throw new TypeError("capturePolicy.context must be full or selection");
    capturePolicy = { context: policy.context, maxInlineBytes: positive(policy.maxInlineBytes, "maxInlineBytes"), maxCaptureBytes: positive(policy.maxCaptureBytes, "maxCaptureBytes") };
  }
  if (!Array.isArray(project.members)) throw new TypeError("Explicit project.members are required");
  const members = project.members.map(value => {
    const member = object(value, "member", ["actor", "role"]);
    const parsed = C.parseContract("actor", member.actor);
    if (!parsed.ok) throw new TypeError(parsed.error.message);
    return { actor: parsed.value, role: text(member.role, "member role") };
  });
  if (project.description !== undefined && typeof project.description !== "string") throw new TypeError("Project description must be text");
  const rootDirectory = await realpath(absolute(source.rootDirectory, "source.rootDirectory"));
  if (!(await stat(rootDirectory)).isDirectory()) throw new TypeError("Source root must be a directory");
  return {
    schemaVersion: "icomment.local/1", dataDir, actor: actor.value,
    project: { name: text(project.name, "project name"), members, ...(typeof project.description === "string" ? { description: project.description } : {}) },
    source: { label: text(source.label, "source label"), externalIdentity: text(source.externalIdentity, "source externalIdentity"), rootDirectory, ...(source.maxFileBytes !== undefined ? { maxFileBytes: positive(source.maxFileBytes, "maxFileBytes") } : {}) },
    reviewTitle: text(value.reviewTitle, "reviewTitle"),
    ...(capturePolicy ? { capturePolicy } : {}),
    storage: { backend, receiptRetentionMs: positive(storage.receiptRetentionMs, "receiptRetentionMs"), querySnapshotRetentionMs: positive(storage.querySnapshotRetentionMs, "querySnapshotRetentionMs"), busyTimeoutMs: positive(storage.busyTimeoutMs, "busyTimeoutMs"), ...(storage.stageRetentionMs !== undefined ? { stageRetentionMs: positive(storage.stageRetentionMs, "stageRetentionMs") } : {}) },
  };
}

/** @aiPurpose Prevents a saved plan from being silently routed to another backend, store, source root or actor. @aiUsage Validate before opening storage or asking an authoritative receipt query; legacy plans stay bound to SQLite. */
export function checkPlanConfiguration<K extends ProductPlanOperation>(plan: ActionPlan<K>, config: LocalConfiguration): void {
  if (!plan.location || (plan.location.backend ?? "sqlite") !== config.storage.backend || plan.location.dataDir !== config.dataDir || plan.location.sourceRootDirectory !== config.source.rootDirectory || C.canonicalJson(C.asJsonObject(plan.scope.actor)) !== C.canonicalJson(C.asJsonObject(config.actor))) throw new TypeError("Configuration differs from the plan's original local store, backend, source root or actor");
}

function object(value: unknown, label: string, keys: readonly string[]): C.JsonObject {
  if (!C.isJsonObject(value) || Object.keys(value).some(key => !keys.includes(key))) throw new TypeError(`${label} must have only the documented fields`);
  return value;
}
function text(value: unknown, label: string): string { if (typeof value !== "string" || !value.trim() || /[\u0000-\u001f]/.test(value)) throw new TypeError(`${label} must be nonempty text`); return value; }
function absolute(value: unknown, label: string): string { if (typeof value !== "string" || !isAbsolute(value)) throw new TypeError(`${label} must be an explicit absolute path`); return resolve(value); }
function positive(value: unknown, label: string): number { if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) throw new TypeError(`${label} must be an explicit positive integer`); return value; }
