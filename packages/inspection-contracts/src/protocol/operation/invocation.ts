import {checkOperationPolicyDecisionConstraints, checkOperationTraceConstraints} from "./trace.js";
import {InvokeComponentOperationParamsSchema} from "../schema/operation.js";
import type { SerializedValue } from "../../values/index.js";
import {
  hasOnlyDataProperties,
  hasOnlyKeys,
  isComponentIdInput,
  isPlainRecord,
} from "../internal/validation.js";
import {
  isOperationExecutionError,
  isOperationPolicyDecision,
  isOperationRejectionSummary,
  isOperationTrace,
  type OperationExecutionErrorCode,
  type OperationInitiator,
  type OperationPolicyDecision,
  type OperationRejectionCategory,
  type OperationRejectionCode,
  type OperationTerminal,
  type OperationTrace,
  sameOperationPolicy,
} from "./trace.js";
import {
  isBoundedOperationSerializedValue,
  isCanonicalOperationIdentifier,
  isOperationArguments,
  isOperationIdentifierInput,
  sameOperationSerializedValue,
} from "./values.js";

export type InvokeComponentOperationParams = import("zod").infer<typeof import("../schema/operation.js").InvokeComponentOperationParamsSchema>;

export interface InvokeComponentOperationResultBase {
  invocationId: string;
  traceId: string;
  policy: OperationPolicyDecision;
  trace: OperationTrace;
}

export type InvokeComponentOperationResult = import("zod").infer<typeof import("../schema/operation.js").InvokeComponentOperationResultSchema>;

export function checkInvokeComponentOperationParamsConstraints(
  value: unknown,
): value is InvokeComponentOperationParams {
  try {
    return (
      isPlainRecord(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, [
        "componentId",
        "operationId",
        "discoveryRevision",
        "args",
        "confirmed",
        "initiator",
      ]) &&
      Object.hasOwn(value, "args") &&
      Object.hasOwn(value, "confirmed") &&
      isComponentIdInput(value.componentId) &&
      isOperationIdentifierInput(value.operationId) &&
      isCanonicalOperationIdentifier(value.discoveryRevision) &&
      isOperationArguments(value.args) &&
      typeof value.confirmed === "boolean" &&
      (!Object.hasOwn(value, "initiator") || isOperationInitiator(value.initiator))
    );
  } catch {
    return false;
  }
}

export function isInvokeComponentOperationResult(
  value: unknown,
  params: InvokeComponentOperationParams,
): value is InvokeComponentOperationResult {
  try {
    if (
      !checkInvokeComponentOperationParamsConstraints(params) ||
      !isPlainRecord(value) ||
      !hasOnlyDataProperties(value) ||
      !isCanonicalOperationIdentifier(value.invocationId) ||
      !checkOperationPolicyDecisionConstraints(value.policy) ||
      value.policy.confirmed !== params.confirmed
    ) {
      return false;
    }
    if (
      !hasOnlyKeys(value, [
        "status",
        "invocationId",
        "traceId",
        "policy",
        "trace",
        "value",
        "rejection",
        "error",
      ])
    )
      return false;
    if (
      !Object.hasOwn(value, "traceId") ||
      !isCanonicalOperationIdentifier(value.traceId) ||
      value.traceId !== value.invocationId ||
      !Object.hasOwn(value, "trace") ||
      !checkOperationTraceConstraints(value.trace)
    ) {
      return false;
    }
    const trace = value.trace;
    if (
      trace.traceId !== value.traceId ||
      !sameOperationPolicy(value.policy, trace.policy) ||
      trace.initiator !== (params.initiator ?? "ai") ||
      !isInvocationTraceCorrelation(trace, params)
    ) {
      return false;
    }
    if (value.status === "succeeded") {
      if (
        !Object.hasOwn(value, "value") ||
        Object.hasOwn(value, "rejection") ||
        Object.hasOwn(value, "error") ||
        !isBoundedOperationSerializedValue(value.value)
      ) {
        return false;
      }
      return (
        trace.terminal.status === "succeeded" &&
        sameOperationSerializedValue(value.value, trace.terminal.value)
      );
    }
    if (value.status === "rejected") {
      if (
        Object.hasOwn(value, "value") ||
        !Object.hasOwn(value, "rejection") ||
        Object.hasOwn(value, "error") ||
        !isOperationRejectionSummary(value.rejection)
      ) {
        return false;
      }
      return sameOperationRejection(value.rejection, trace.terminal);
    }
    if (
      value.status !== "error" ||
      Object.hasOwn(value, "value") ||
      Object.hasOwn(value, "rejection") ||
      !Object.hasOwn(value, "error") ||
      !isOperationExecutionError(value.error)
    ) {
      return false;
    }
    return sameOperationExecutionError(value.error, trace.terminal);
  } catch {
    return false;
  }
}

function isOperationInitiator(value: unknown): value is OperationInitiator {
  return value === "human" || value === "ai" || value === "replay";
}

function isInvocationTraceCorrelation(
  trace: OperationTrace,
  params: InvokeComponentOperationParams,
): boolean {
  const expectedArgs = isEarlyInvocationTrace(trace) ? [] : params.args;
  if (!sameOperationSerializedValue(trace.args, expectedArgs)) return false;
  if (Object.hasOwn(trace, "componentId") && trace.componentId !== params.componentId.trim())
    return false;
  if (Object.hasOwn(trace, "operationId") && trace.operationId !== params.operationId.trim())
    return false;
  if (
    Object.hasOwn(trace, "discoveryRevision") &&
    trace.discoveryRevision !== params.discoveryRevision
  )
    return false;
  return true;
}

function isEarlyInvocationTrace(trace: OperationTrace): boolean {
  return (
    trace.policy.outcome === "denied" &&
    (trace.policy.reason === "invalid-request" ||
      trace.policy.reason === "aborted" ||
      trace.policy.reason === "component-not-found" ||
      trace.policy.reason === "operations-unavailable" ||
      trace.policy.reason === "discovery-failed" ||
      trace.policy.reason === "operation-not-found" ||
      trace.policy.reason === "stale-discovery" ||
      trace.policy.reason === "invalid-arguments")
  );
}

function sameOperationRejection(value: unknown, terminal: OperationTerminal): boolean {
  return (
    isOperationRejectionSummary(value) &&
    terminal.status === "rejected" &&
    value.category === terminal.category &&
    value.code === terminal.code &&
    value.message === terminal.message
  );
}

function sameOperationExecutionError(value: unknown, terminal: OperationTerminal): boolean {
  return (
    isOperationExecutionError(value) &&
    terminal.status === "error" &&
    value.code === terminal.code &&
    value.message === terminal.message
  );
}

export type { SerializedValue };

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isInvokeComponentOperationParams(value: unknown): value is InvokeComponentOperationParams {
  try {return checkInvokeComponentOperationParamsConstraints(value) && InvokeComponentOperationParamsSchema.safeParse(value).success;} catch {return false;}
}
