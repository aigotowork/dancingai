/** @aiPurpose Validate original Product plan values without filesystem or writable application imports. */
import { isAbsolute } from "node:path";
import * as C from "../model/index.js";
import { parseClientCommandRequest } from "../clients/index.js";
import type { CommandKey, CommandRequest, CommandResult } from "../clients/index.js";
import type { StorageOptions } from "../storage/options.js";
import type { ProjectScope } from "../scope.js";
import { checkedScope, commandKey, commandPayload } from "./command-values.js";
export const operations = [
  "initializeProject",
  "registerSource",
  "createReview",
  "setReviewMembers",
  "submitReview",
  "createPacket",
  "appendMessage",
  "editBody",
  "transitionAnnotation",
  "recordResolution",
] as const;
export const storageOnlyOperations: ReadonlySet<ProductPlanOperation> = new Set([
  "createReview",
  "editBody",
  "appendMessage",
  "setReviewMembers",
  "submitReview",
  "transitionAnnotation",
  "recordResolution",
]);

/** @aiPurpose Limits persisted plans to implemented Product-owned actions. @aiUsage Sources owns capture/import journals and resume; those are not parsed here. */
export type ProductPlanOperation = (typeof operations)[number];

/** @aiPurpose Pins a local plan to its original backend and store, with a source root for source-bound actions. @aiUsage Review operations and complete Browser registrations accept storage-only locations; non-Browser source actions and CLI consumers retain their source-root requirements. An omitted legacy backend reads as sqlite. */
export type PlanLocation = {
  readonly backend?: StorageOptions["backend"];
  readonly dataDir: string;
  readonly sourceRootDirectory?: string;
};

/** @aiPurpose Keeps one command's original identity and validated input immutable. @aiUsage Write the plan durably before dispatch; marker/outcome files never replace this request. */
export type ActionPlan<K extends ProductPlanOperation> = {
  readonly schema: "icomment/product-plan/1";
  readonly scope: ProjectScope;
  readonly operation: K;
  readonly request: CommandRequest<K>;
  readonly requestSignature: string;
  readonly location?: PlanLocation;
};

/** @aiPurpose Distinguishes authority from local confirmation persistence. @aiUsage A known committed result stays committed when local recording fails; retain the plan for receipt recovery. */
export type LocalActionResult<K extends ProductPlanOperation> = {
  readonly result:
    | CommandResult<K>
    | { readonly status: "unresolved"; readonly key: CommandKey<K>; readonly reason: string };
  readonly planPath: string;
  readonly localRecord: "saved" | "pending" | "failed";
  readonly recordingError?: string;
};

/** @aiPurpose Describes one validated durable intention without invoking it or querying authority. @aiUsage A prepared plan may already have a saved outcome from query-only recovery; outcome and dispatch are independent facts. */
export type ActionPlanInspection<K extends ProductPlanOperation> = {
  readonly plan: ActionPlan<K>;
  readonly dispatch: "prepared" | "dispatched";
  readonly outcome?: Extract<CommandResult<K>, { readonly status: "committed" | "rejected" }>;
};

export function parsePlan<K extends ProductPlanOperation>(operation: K, value: unknown): ActionPlan<K> {
  if (
    !C.isJsonObject(value) ||
    value.schema !== "icomment/product-plan/1" ||
    value.operation !== operation ||
    !C.isJsonObject(value.scope) ||
    Object.keys(value).some(
      (key) => !["schema", "scope", "operation", "request", "requestSignature", "location"].includes(key),
    )
  )
    throw new TypeError("Invalid or mismatched Product action plan");
  const browserRequest =
    operation === "registerSource" ? parseClientCommandRequest("registerSource", value.request) : undefined;
  const browserRegistration =
    browserRequest?.ok === true &&
    browserRequest.value.source.sourceType === "browser" &&
    (!C.isJsonObject(value.location) || value.location.sourceRootDirectory === undefined);
  if (browserRegistration) {
    const source = C.parseContract("sourceRegistration", browserRequest.value.source);
    if (!source.ok) throw new TypeError(source.error.message);
    if (source.value.projectId !== value.scope.projectId)
      throw new TypeError("Browser registration source differs from its original project");
    if (value.location === undefined)
      throw new TypeError("Browser registration requires its explicit original location");
  }
  let location: PlanLocation | undefined;
  if (value.location !== undefined) {
    if (
      !C.isJsonObject(value.location) ||
      Object.keys(value.location).some((key) => !["backend", "dataDir", "sourceRootDirectory"].includes(key)) ||
      typeof value.location.dataDir !== "string"
    )
      throw new TypeError("Invalid plan location");
    const sourceRootDirectory = value.location.sourceRootDirectory;
    if (
      (sourceRootDirectory !== undefined && typeof sourceRootDirectory !== "string") ||
      (!storageOnlyOperations.has(operation) && !browserRegistration && typeof sourceRootDirectory !== "string")
    )
      throw new TypeError("This plan requires an explicit source root");
    if (browserRegistration && value.location.backend === undefined)
      throw new TypeError("Browser registration requires an explicit backend");
    const backend = value.location.backend === undefined ? "sqlite" : value.location.backend;
    if (backend !== "sqlite" && backend !== "filesystem") throw new TypeError("Invalid plan backend");
    absolute(value.location.dataDir);
    if (sourceRootDirectory !== undefined) absolute(sourceRootDirectory);
    location = {
      backend,
      dataDir: value.location.dataDir,
      ...(sourceRootDirectory === undefined ? {} : { sourceRootDirectory }),
    };
  }
  const actor = C.parseContract("actor", value.scope.actor);
  if (!actor.ok) throw new TypeError(actor.error.message);
  if (Object.keys(value.scope).some((key) => !["projectId", "actor"].includes(key)))
    throw new TypeError("Unknown plan scope field");
  const scope = checkedScope({ projectId: C.asProjectId(value.scope.projectId), actor: actor.value });
  const request = parseClientCommandRequest(operation, value.request);
  if (!request.ok) throw new TypeError(request.error.message);
  if (operation === "initializeProject") {
    const initial = parseClientCommandRequest("initializeProject", value.request);
    if (!initial.ok) throw new TypeError(initial.error.message);
    const valid = C.parseContract("initializeProjectInput", {
      key: commandKey(scope, "initializeProject", initial.value.clientMutationId),
      initialization: initial.value.initialization,
    });
    if (!valid.ok) throw new TypeError(valid.error.message);
  }
  const requestSignature = signature(operation, request.value);
  if (value.requestSignature !== requestSignature)
    throw new TypeError("Plan signature differs from its immutable request");
  return {
    schema: "icomment/product-plan/1",
    scope,
    operation,
    request: request.value,
    requestSignature,
    ...(location ? { location } : {}),
  };
}

export function signature<K extends ProductPlanOperation>(operation: K, input: CommandRequest<K>): string {
  const parsed = parseClientCommandRequest(operation, input);
  if (!parsed.ok) throw new TypeError(parsed.error.message);
  if (operation !== "initializeProject") return json(commandPayload(parsed.value));
  const initial = parseClientCommandRequest("initializeProject", input);
  if (!initial.ok) throw new TypeError(initial.error.message);
  return json(initial.value.initialization);
}

function json(value: unknown): string {
  if (!C.isJsonValue(value)) throw new TypeError("Plan/outcome must contain only JSON values");
  return C.canonicalJson(value);
}
function absolute(path: string): void {
  if (!isAbsolute(path)) throw new TypeError("An explicit absolute plan path is required");
}
