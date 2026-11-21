import type { ComponentIndexRecord, ComponentOperation } from "@dancingai/inspection-contracts/values";
import { isMountedComponentId } from "../component/mounted-component-id.js";
import {
  type ComponentOperationProviderFailure,
  type ComponentOperationProviderRegistration,
  type ComponentOperationQueryOptions,
  type ComponentOperationQueryResult,
  DEFAULT_COMPONENT_OPERATION_TTL_MS,
  DEFAULT_OPERATION_TRACE_LIMIT,
  DEFAULT_OPERATION_TRACE_QUERY_LIMIT,
  MAX_OPERATION_TRACE_LIMIT,
  MAX_OPERATION_TRACE_QUERY_LIMIT,
  type NormalizedOperationTraceQuery,
  type OperationEvidenceProviderRegistration,
  type OperationInitiator,
  type OperationPolicyDecision,
  type OperationPolicyReason,
  type OperationPolicySafety,
  type OperationTerminalResult,
  type OperationTraceQueryOptions,
} from "./operation-contracts.js";
import { cloneOperation } from "./operation-snapshot.js";

export interface OperationProviderRecord
  extends Omit<ComponentOperationProviderRegistration, "priority" | "tags"> {
  readonly priority: number;
  readonly tags: readonly string[];
  readonly generation: number;
}

export interface ResolvedOperation {
  readonly operation: ComponentOperation;
  readonly providerId: string;
  readonly providerGeneration: number;
}

export interface CachedOperationDiscovery {
  readonly revision: string;
  readonly resolved: readonly ResolvedOperation[];
  readonly providerErrors: readonly ComponentOperationProviderFailure[];
}

export type InternalOperationDiscoveryResult =
  | {
      readonly status: "found";
      readonly componentId: string;
      readonly component: ComponentIndexRecord;
      readonly revision: string;
      readonly resolved: readonly ResolvedOperation[];
      readonly cacheStatus: "hit" | "miss";
      readonly providerErrors: readonly ComponentOperationProviderFailure[];
    }
  | Exclude<ComponentOperationQueryResult, { readonly status: "found" }>;

export interface ValidatedInvocationRequest {
  readonly componentId: string;
  readonly operationId: string;
  readonly discoveryRevision: string;
  readonly args: unknown;
  readonly confirmed: boolean;
  readonly initiator: OperationInitiator;
  readonly signal: AbortSignal;
}

export const MAX_OPERATION_PROVIDERS = 32;
export const MAX_OPERATION_EVIDENCE_PROVIDERS = 16;

const MAX_TTL_MS = 30_000;
const MAX_PRIORITY = 1_000;
const MAX_TAGS = 32;
const MAX_TEXT_LENGTH = 256;

export function readTtl(value: number | undefined): number {
  const ttl = value ?? DEFAULT_COMPONENT_OPERATION_TTL_MS;
  if (!Number.isSafeInteger(ttl) || ttl <= 0 || ttl > MAX_TTL_MS) {
    throw new RangeError(`Operation TTL must be an integer between 1 and ${MAX_TTL_MS}ms`);
  }
  return ttl;
}

export function readTraceLimit(value: number | undefined): number {
  const limit = value ?? DEFAULT_OPERATION_TRACE_LIMIT;
  if (!Number.isSafeInteger(limit) || limit <= 0 || limit > MAX_OPERATION_TRACE_LIMIT) {
    throw new RangeError(
      `Operation trace limit must be between 1 and ${MAX_OPERATION_TRACE_LIMIT}`,
    );
  }
  return limit;
}

export function readPriority(value: number | undefined): number {
  if (value === undefined) return 0;
  if (!Number.isSafeInteger(value) || Math.abs(value) > MAX_PRIORITY) {
    throw new RangeError(
      `Operation provider priority must be between -${MAX_PRIORITY} and ${MAX_PRIORITY}`,
    );
  }
  return value;
}

export function normalizeTags(value: readonly string[] | undefined): readonly string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_TAGS) {
    throw new RangeError("Too many operation provider tags");
  }
  const tags = [...new Set(value)];
  for (const tag of tags) assertText(tag, "Operation provider tag", 128);
  return tags;
}

export function assertProviderRegistration(
  value: ComponentOperationProviderRegistration,
): asserts value is ComponentOperationProviderRegistration {
  if (typeof value !== "object" || value === null) {
    throw new TypeError("Operation provider registration must be an object");
  }
  assertText(value.id, "Operation provider id", 128);
  if (typeof value.getOperations !== "function" || typeof value.invoke !== "function") {
    throw new TypeError("Operation provider callbacks must be callable");
  }
}

export function assertEvidenceRegistration(
  value: OperationEvidenceProviderRegistration,
): asserts value is OperationEvidenceProviderRegistration {
  if (typeof value !== "object" || value === null) {
    throw new TypeError("Operation evidence registration must be an object");
  }
  assertText(value.id, "Operation evidence provider id", 128);
  if (typeof value.collect !== "function") {
    throw new TypeError("Operation evidence provider callback must be callable");
  }
}

export function assertQueryOptions(value: ComponentOperationQueryOptions | undefined): void {
  if (value === undefined) return;
  if (!isPlainRecord(value) || !hasOnlyKnownKeys(value, ["signal"])) {
    throw new TypeError("Invalid operation query options");
  }
  if (Object.hasOwn(value, "signal") && value.signal === undefined) {
    throw new TypeError("Invalid operation query signal");
  }
  if (value.signal !== undefined && !isAbortSignal(value.signal)) {
    throw new TypeError("Invalid operation query signal");
  }
}

export function readInvocationRequest(value: unknown): ValidatedInvocationRequest {
  if (
    !isPlainRecord(value) ||
    !hasOnlyKnownKeys(value, [
      "componentId",
      "operationId",
      "discoveryRevision",
      "args",
      "confirmed",
      "initiator",
      "signal",
    ])
  ) {
    throw new TypeError("Invalid operation invocation request");
  }
  assertDataProperties(value);
  assertNoUndefinedOptionalFields(value, ["args", "confirmed", "initiator", "signal"]);
  assertComponentId(value.componentId);
  assertText(value.operationId, "Operation id");
  assertText(value.discoveryRevision, "Operation discovery revision");
  if (value.args !== undefined && !Array.isArray(value.args)) {
    throw new TypeError("Operation arguments must be an array");
  }
  if (value.confirmed !== undefined && typeof value.confirmed !== "boolean") {
    throw new TypeError("Operation confirmation must be a boolean");
  }
  const initiator = value.initiator ?? "ai";
  if (initiator !== "human" && initiator !== "ai" && initiator !== "replay") {
    throw new TypeError("Invalid operation initiator");
  }
  if (value.signal !== undefined && !isAbortSignal(value.signal)) {
    throw new TypeError("Invalid operation abort signal");
  }
  return {
    componentId: value.componentId,
    operationId: value.operationId,
    discoveryRevision: value.discoveryRevision,
    args: value.args ?? [],
    confirmed: value.confirmed ?? false,
    initiator,
    signal: value.signal ?? new AbortController().signal,
  };
}

export function readTraceQuery(
  value: OperationTraceQueryOptions | undefined,
): NormalizedOperationTraceQuery {
  if (value === undefined) {
    return { componentId: undefined, limit: DEFAULT_OPERATION_TRACE_QUERY_LIMIT };
  }
  if (!isPlainRecord(value) || !hasOnlyKnownKeys(value, ["componentId", "limit"])) {
    throw new TypeError("Invalid operation trace query");
  }
  assertNoUndefinedOptionalFields(value, ["componentId", "limit"]);
  const componentId = value.componentId;
  if (componentId !== undefined) assertComponentId(componentId);
  const requestedLimit = value.limit;
  if (requestedLimit !== undefined && typeof requestedLimit !== "number") {
    throw new RangeError("Operation trace query limit must be a number");
  }
  const limit = requestedLimit ?? DEFAULT_OPERATION_TRACE_QUERY_LIMIT;
  if (!Number.isSafeInteger(limit) || limit <= 0 || limit > MAX_OPERATION_TRACE_QUERY_LIMIT) {
    throw new RangeError(
      `Operation trace query limit must be between 1 and ${MAX_OPERATION_TRACE_QUERY_LIMIT}`,
    );
  }
  return { componentId, limit };
}

export function deniedPolicy(
  safety: OperationPolicySafety,
  reason: OperationPolicyReason,
  confirmed: boolean,
): OperationPolicyDecision {
  return { outcome: "denied", safety, reason, confirmed };
}

export function rejected(
  code: Extract<OperationTerminalResult, { readonly status: "rejected" }>["code"],
  message: string,
): OperationTerminalResult {
  return { status: "rejected", code, message: message.slice(0, 500) };
}

export function discoveryError(
  componentId: string,
  code: Extract<ComponentOperationQueryResult, { readonly status: "error" }>["error"]["code"],
  message: string,
  providerErrors: readonly ComponentOperationProviderFailure[],
): InternalOperationDiscoveryResult {
  return {
    status: "error",
    componentId,
    error: { code, message: message.slice(0, 500) },
    providerErrors: cloneProviderFailures(providerErrors),
  };
}

export function policyMessage(policy: OperationPolicyDecision): string {
  if (policy.reason === "confirmation-required") {
    return `Operation safety ${policy.safety} requires explicit confirmation`;
  }
  if (policy.reason === "dangerous-denied") return "Dangerous operations are denied by default";
  return "Unclassified operations are denied by default";
}

export function cloneResolved(values: readonly ResolvedOperation[]): ResolvedOperation[] {
  return values.map((value) => ({
    operation: cloneOperation(value.operation),
    providerId: value.providerId,
    providerGeneration: value.providerGeneration,
  }));
}

export function cloneProviderFailures(
  values: readonly ComponentOperationProviderFailure[],
): ComponentOperationProviderFailure[] {
  return values.map((value) => ({ ...value }));
}

export function readBestEffortInitiator(value: unknown): OperationInitiator {
  if (isPlainRecord(value)) {
    const candidate = value.initiator;
    if (candidate === "human" || candidate === "ai" || candidate === "replay") return candidate;
  }
  return "ai";
}

export function bestEffortInvocationIdentity(value: unknown): {
  readonly componentId?: string;
  readonly operationId?: string;
  readonly discoveryRevision?: string;
} {
  if (!isPlainRecord(value)) return {};
  return {
    ...(isBoundedText(value.componentId) ? { componentId: value.componentId } : {}),
    ...(isBoundedText(value.operationId) ? { operationId: value.operationId } : {}),
    ...(isBoundedText(value.discoveryRevision)
      ? { discoveryRevision: value.discoveryRevision }
      : {}),
  };
}

export function componentTag(componentId: string): string {
  return `component:${componentId}`;
}

export function providerTag(providerId: string): string {
  return `operation-provider:${providerId}`;
}

export function registryTag(generation: number): string {
  return `registry:${generation}`;
}

export function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export function messageFor(error: unknown): string {
  return (error instanceof Error ? error.message || error.name : "Operation request failed").slice(
    0,
    500,
  );
}

export function assertComponentId(value: unknown): asserts value is string {
  if (!isMountedComponentId(value)) {
    throw new TypeError("Component id must be a bounded mounted-instance id");
  }
}

export function assertText(
  value: unknown,
  label: string,
  max = MAX_TEXT_LENGTH,
): asserts value is string {
  if (!isBoundedText(value, max))
    throw new TypeError(`${label} must be a bounded non-empty string`);
}

export function isBoundedText(value: unknown, max = MAX_TEXT_LENGTH): value is string {
  return (
    typeof value === "string" && value.length > 0 && value.length <= max && value.trim() === value
  );
}

export function isAbortSignal(value: unknown): value is AbortSignal {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof Reflect.get(value, "aborted") === "boolean" &&
    typeof Reflect.get(value, "addEventListener") === "function"
  );
}

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function hasOnlyKnownKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

export function assertNoUndefinedOptionalFields(
  value: Record<string, unknown>,
  keys: readonly string[],
): void {
  for (const key of keys) {
    if (Object.hasOwn(value, key) && value[key] === undefined) {
      throw new TypeError(`Optional field ${key} cannot be undefined`);
    }
  }
}

export function assertDataProperties(value: Record<string, unknown>): void {
  for (const key of Object.keys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor === undefined || !("value" in descriptor)) {
      throw new TypeError("Accessors are not valid operation inputs");
    }
  }
}
