/** @aiPurpose Retain the original human workflow and Packet response family admission without execution dependencies. */
import { isAbsolute } from "node:path";
import * as C from "../model/index.js";
import { parseClientCommandRequest } from "../clients/index.js";
import type { ProjectClient, PacketAgentClient } from "../clients/index.js";
import type { ProjectScope } from "../scope.js";
import type { ActionPlan, PlanLocation, ProductPlanOperation } from "./plan-codec.js";
import { checkedScope } from "./command-values.js";
type WorkflowContext = { readonly scope: ProjectScope; readonly location: PlanLocation };
type PacketResponseContext = WorkflowContext;
const maxEvidence = 1000;
export function checkWorkflowContext(
  context: WorkflowContext,
  client?: Pick<ProjectClient, "projectId" | "actor">,
): WorkflowContext {
  fields(context, ["scope", "location"]);
  fields(context.scope, ["projectId", "actor"]);
  fields(context.location, ["backend", "dataDir"], ["sourceRootDirectory"]);
  const scope = checkedScope(context.scope);
  if (scope.actor.kind !== "user") throw new TypeError("An explicit user scope is required for human workflow");
  const location = { ...context.location };
  if (location.backend !== "sqlite" && location.backend !== "filesystem")
    throw new TypeError("Human workflow requires an explicit backend");
  absolute(location.dataDir);
  if (location.sourceRootDirectory !== undefined) absolute(location.sourceRootDirectory);
  if (client && (client.projectId !== scope.projectId || !same(client.actor, scope.actor)))
    throw new TypeError("Workflow Client differs from the full user scope");
  return { scope, location };
}
export function checkPacketResponseContext(
  context: PacketResponseContext,
  client?: Pick<PacketAgentClient, "projectId" | "actor">,
): PacketResponseContext {
  const scope = record(context.scope, ["projectId", "actor"]);
  const actor = unwrap(C.parseContract("actor", scope.actor));
  if (actor.kind !== "user") throw new TypeError("Packet response import requires the current user actor");
  const projectId = C.asProjectId(scope.projectId);
  const location = record(context.location, ["backend", "dataDir"], ["sourceRootDirectory"]);
  if (location.backend !== "sqlite" && location.backend !== "filesystem")
    throw new TypeError("An explicit backend is required");
  if (typeof location.dataDir !== "string") throw new TypeError("An absolute dataDir is required");
  absolute(location.dataDir);
  if (location.sourceRootDirectory !== undefined) {
    if (typeof location.sourceRootDirectory !== "string") throw new TypeError("Invalid source root");
    absolute(location.sourceRootDirectory);
  }
  if (client && (client.projectId !== projectId || C.canonicalJson(client.actor) !== C.canonicalJson(actor)))
    throw new TypeError("Client differs from the complete confirmed user scope");
  return {
    scope: { projectId, actor },
    location: {
      backend: location.backend,
      dataDir: location.dataDir,
      ...(location.sourceRootDirectory === undefined ? {} : { sourceRootDirectory: location.sourceRootDirectory }),
    },
  };
}

export function checkPacketResponsePlan(plan: ActionPlan<"appendMessage">, context: PacketResponseContext): void {
  if (
    C.canonicalJson(plan.scope) !== C.canonicalJson(context.scope) ||
    !plan.location ||
    C.canonicalJson(plan.location) !== C.canonicalJson(context.location)
  )
    throw new TypeError("Response plan differs from the original actor or physical target");
  const request = plan.request;
  if (
    request.kind !== "processing-note" ||
    !request.basis ||
    request.inReplyTo !== undefined ||
    !request.evidenceIds ||
    request.evidenceIds.length > maxEvidence ||
    new Set(request.evidenceIds).size !== request.evidenceIds.length
  )
    throw new TypeError("Expected a single basis-bound processing-note plan");
}

export function checkWorkflowPlan(plan: ActionPlan<ProductPlanOperation>, context: WorkflowContext): void {
  const checked = checkWorkflowContext(context),
    operation = plan.operation;
  if (operation !== "transitionAnnotation" && operation !== "recordResolution")
    throw new TypeError("Expected a human workflow plan");
  if (!same(plan.scope, checked.scope) || !same(plan.location, checked.location))
    throw new TypeError("Workflow plan differs from the original full actor or storage target");
  if (operation === "transitionAnnotation") {
    const request = unwrap(parseClientCommandRequest(operation, plan.request));
    if (!["start-processing", "processing-succeeded", "processing-failed"].includes(request.action))
      throw new TypeError("Only explicit processing actions are supported");
  }
}
export type ProductPlanCategory = "workflow" | "packet-response" | "action";
export function checkPlanFamily(plan: ActionPlan<ProductPlanOperation>): ProductPlanCategory {
  if (plan.operation === "transitionAnnotation" || plan.operation === "recordResolution") {
    if (!plan.location) throw new TypeError("Human workflow original location required");
    checkWorkflowPlan(plan, { scope: plan.scope, location: plan.location });
    return "workflow";
  }
  if (plan.operation === "appendMessage" && "kind" in plan.request && plan.request.kind === "processing-note") {
    if (!plan.location) throw new TypeError("Packet response original location required");
    checkPacketResponsePlan(
      plan as ActionPlan<"appendMessage">,
      checkPacketResponseContext({ scope: plan.scope, location: plan.location }),
    );
    return "packet-response";
  }
  return "action";
}
function fields(input: unknown, required: readonly string[], optional: readonly string[] = []): void {
  if (
    !C.isJsonObject(input) ||
    required.some((key) => !Object.hasOwn(input, key)) ||
    Object.keys(input).some((key) => !required.includes(key) && !optional.includes(key))
  )
    throw new TypeError("Missing or unknown workflow input field");
}
function same(left: unknown, right: unknown): boolean {
  return C.isJsonValue(left) && C.isJsonValue(right) && C.canonicalJson(left) === C.canonicalJson(right);
}
function unwrap<T>(result: C.DomainResult<T>): T {
  if (!result.ok) throw new TypeError(result.error.message);
  return result.value;
}
function record(
  input: unknown,
  required: readonly string[],
  optional: readonly string[] = [],
): Record<string, unknown> {
  if (
    !C.isJsonObject(input) ||
    required.some((key) => !Object.hasOwn(input, key)) ||
    Object.keys(input).some((key) => !required.includes(key) && !optional.includes(key))
  )
    throw new TypeError("Missing or unknown response field");
  return input;
}
function absolute(path: string): void {
  if (typeof path !== "string" || !isAbsolute(path)) throw new TypeError("An explicit absolute path is required");
}
