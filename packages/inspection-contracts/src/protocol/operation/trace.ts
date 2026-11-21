import {OperationPolicyDecisionSchema, OperationTraceSchema, OperationTerminalSchema} from "../schema/operation.js";
import type { OperationSafety, SerializedValue } from "../../values/index.js";
import {
  hasOnlyArrayDataProperties,
  hasOnlyDataProperties,
  hasOnlyKeys,
  isCanonicalBoundedString,
  isNonNegativeFiniteNumber,
  isPlainRecord,
  isRuntimeComponentId,
} from "../internal/validation.js";
import {
  isBoundedOperationSerializedValue,
  isCanonicalOperationIdentifier,
  isOperationArguments,
  isOperationSafety,
  MAX_OPERATION_PROVIDER_ID_LENGTH,
  MAX_OPERATION_STRING_LENGTH,
  MAX_OPERATION_TRACE_ERRORS,
  MAX_OPERATION_TRACE_EVIDENCE_REFERENCES,
  MAX_OPERATION_TRACE_MESSAGE_LENGTH,
} from "./values.js";

export type OperationInitiator = import("zod").infer<typeof import("../schema/operation.js").OperationInitiatorSchema>;
export type OperationPolicySafety = import("zod").infer<typeof import("../schema/operation.js").OperationPolicySafetySchema>;
export type OperationPolicyOutcome = import("zod").infer<typeof import("../schema/operation.js").OperationPolicyOutcomeSchema>;
export type OperationPolicyReason = import("zod").infer<typeof import("../schema/operation.js").OperationPolicyReasonSchema>;

export type OperationPolicyDecision = import("zod").infer<typeof import("../schema/operation.js").OperationPolicyDecisionSchema>;

export type OperationProviderFailureCode = import("zod").infer<typeof import("../schema/operation.js").OperationProviderFailureCodeSchema>;

export type OperationRejectionCode = import("zod").infer<typeof import("../schema/operation.js").OperationRejectionCodeSchema>;

export type OperationRejectionCategory = import("zod").infer<typeof import("../schema/operation.js").OperationRejectionCategorySchema>;

export type OperationExecutionErrorCode = import("zod").infer<typeof import("../schema/operation.js").OperationExecutionErrorCodeSchema>;

export type OperationTerminal = import("zod").infer<typeof import("../schema/operation.js").OperationTerminalSchema>;

export type OperationEvidenceState = import("zod").infer<typeof import("../schema/operation.js").OperationEvidenceStateSchema>;

export type OperationEvidenceReference = import("zod").infer<typeof import("../schema/operation.js").OperationEvidenceReferenceSchema>;

export type OperationEvidenceFailure = import("zod").infer<typeof import("../schema/operation.js").OperationEvidenceFailureSchema>;

export type OperationVisualEvidence = import("zod").infer<typeof import("../schema/operation.js").OperationVisualEvidenceSchema>;

export type OperationEvidence = import("zod").infer<typeof import("../schema/operation.js").OperationEvidenceSchema>;

export type OperationTrace = import("zod").infer<typeof import("../schema/operation.js").OperationTraceSchema>;

const OPERATION_POLICY_REASON_SET: ReadonlySet<string> = new Set([
  "allowed-by-default",
  "confirmed",
  "confirmation-required",
  "dangerous-denied",
  "unclassified-denied",
  "invalid-request",
  "component-not-found",
  "operations-unavailable",
  "discovery-failed",
  "operation-not-found",
  "stale-discovery",
  "invalid-arguments",
  "aborted",
]);
const OPERATION_REJECTION_CODE_SET: ReadonlySet<string> = new Set([
  "invalid-request",
  "component-not-found",
  "operations-unavailable",
  "discovery-failed",
  "operation-not-found",
  "stale-discovery",
  "invalid-arguments",
  "confirmation-required",
  "dangerous-denied",
  "unclassified-denied",
  "provider-unsupported",
  "aborted",
]);
const OPERATION_REJECTION_CATEGORY_SET: ReadonlySet<string> = new Set([
  "policy",
  "stale",
  "unsupported",
  "unavailable",
  "invalid",
  "aborted",
]);
const OPERATION_EXECUTION_ERROR_CODE_SET: ReadonlySet<string> = new Set([
  "provider-failed",
  "invalid-provider-result",
  "settle-failed",
  "internal-error",
]);

export function checkOperationPolicyDecisionConstraints(value: unknown): value is OperationPolicyDecision {
  try {
    if (
      !isPlainRecord(value) ||
      !hasOnlyDataProperties(value) ||
      !hasOnlyKeys(value, ["outcome", "safety", "reason", "confirmed"]) ||
      (value.outcome !== "allowed" && value.outcome !== "denied") ||
      !isOperationPolicySafety(value.safety) ||
      typeof value.reason !== "string" ||
      !OPERATION_POLICY_REASON_SET.has(value.reason) ||
      typeof value.confirmed !== "boolean"
    ) {
      return false;
    }
    if (value.outcome === "allowed") {
      if (value.safety === "dangerous" || value.safety === "unclassified") return false;
      return (
        (value.reason === "allowed-by-default" &&
          (value.safety === "read" || value.safety === "local-state")) ||
        (value.reason === "confirmed" &&
          value.confirmed === true &&
          (value.safety === "network-read" || value.safety === "mutation"))
      );
    }
    if (value.reason === "invalid-arguments") return value.safety !== "unclassified";
    if (
      value.reason === "confirmation-required" ||
      value.reason === "dangerous-denied" ||
      value.reason === "unclassified-denied"
    ) {
      return isDeniedPolicyReason(value.safety, value.reason, value.confirmed);
    }
    if (value.reason === "invalid-request") {
      return value.safety === "unclassified" && value.confirmed === false;
    }
    return (
      value.safety === "unclassified" &&
      (value.reason === "component-not-found" ||
        value.reason === "operations-unavailable" ||
        value.reason === "discovery-failed" ||
        value.reason === "operation-not-found" ||
        value.reason === "stale-discovery" ||
        value.reason === "aborted")
    );
  } catch {
    return false;
  }
}

export function checkOperationTerminalConstraints(value: unknown): value is OperationTerminal {
  try {
    if (!isPlainRecord(value) || !hasOnlyDataProperties(value)) return false;
    if (value.status === "succeeded") {
      return (
        hasOnlyKeys(value, ["status", "value"]) &&
        Object.hasOwn(value, "value") &&
        isBoundedOperationSerializedValue(value.value)
      );
    }
    if (value.status === "rejected") {
      return (
        hasOnlyKeys(value, ["status", "category", "code", "message"]) &&
        typeof value.category === "string" &&
        OPERATION_REJECTION_CATEGORY_SET.has(value.category) &&
        typeof value.code === "string" &&
        OPERATION_REJECTION_CODE_SET.has(value.code) &&
        isOperationRejectionCategoryForCode(value.category, value.code) &&
        isCanonicalBoundedString(value.message, MAX_OPERATION_TRACE_MESSAGE_LENGTH)
      );
    }
    return (
      value.status === "error" &&
      hasOnlyKeys(value, ["status", "code", "message"]) &&
      typeof value.code === "string" &&
      OPERATION_EXECUTION_ERROR_CODE_SET.has(value.code) &&
      isCanonicalBoundedString(value.message, MAX_OPERATION_TRACE_MESSAGE_LENGTH)
    );
  } catch {
    return false;
  }
}

export function isOperationEvidence(
  value: unknown,
  phase?: "before" | "after",
): value is OperationEvidence {
  try {
    return (
      isPlainRecord(value) &&
      hasOnlyDataProperties(value) &&
      hasOnlyKeys(value, ["state", "visual", "errors", "capturedAt"]) &&
      isOperationEvidenceState(value.state) &&
      isOperationEvidenceFailures(value.errors, phase) &&
      isOperationVisualEvidence(value.visual, value.errors) &&
      isNonNegativeFiniteNumber(value.capturedAt)
    );
  } catch {
    return false;
  }
}

export function checkOperationTraceConstraints(value: unknown): value is OperationTrace {
  try {
    if (
      !isPlainRecord(value) ||
      !hasOnlyDataProperties(value) ||
      !hasOnlyKeys(value, [
        "traceId",
        "componentId",
        "operationId",
        "operationName",
        "providerId",
        "discoveryRevision",
        "initiator",
        "args",
        "policy",
        "terminal",
        "before",
        "after",
        "startedAt",
        "completedAt",
        "durationMs",
      ]) ||
      !isCanonicalOperationIdentifier(value.traceId) ||
      !isOperationInitiator(value.initiator) ||
      !isOperationArguments(value.args) ||
      !checkOperationPolicyDecisionConstraints(value.policy) ||
      !checkOperationTerminalConstraints(value.terminal) ||
      !isCoherentOperationTiming(value.startedAt, value.completedAt, value.durationMs) ||
      !isOperationTerminalCompatibleWithPolicy(value.policy, value.terminal)
    ) {
      return false;
    }
    if (
      (Object.hasOwn(value, "componentId") && !isRuntimeComponentId(value.componentId)) ||
      (Object.hasOwn(value, "operationId") && !isCanonicalOperationIdentifier(value.operationId)) ||
      (Object.hasOwn(value, "operationName") &&
        !isCanonicalBoundedString(value.operationName, MAX_OPERATION_STRING_LENGTH)) ||
      (Object.hasOwn(value, "providerId") &&
        !isCanonicalBoundedString(value.providerId, MAX_OPERATION_PROVIDER_ID_LENGTH)) ||
      (Object.hasOwn(value, "discoveryRevision") &&
        !isCanonicalOperationIdentifier(value.discoveryRevision)) ||
      (Object.hasOwn(value, "before") && !isOperationEvidence(value.before, "before")) ||
      (Object.hasOwn(value, "after") && !isOperationEvidence(value.after, "after"))
    ) {
      return false;
    }
    const trace = value as unknown as OperationTrace;
    return isOperationTraceIdentityForPolicy(trace) && isOperationEvidenceShapeForTerminal(trace);
  } catch {
    return false;
  }
}

function isDeniedPolicyReason(
  safety: OperationPolicySafety,
  reason: OperationPolicyReason,
  confirmed: boolean,
): boolean {
  if (reason === "confirmation-required") {
    return (safety === "network-read" || safety === "mutation") && confirmed === false;
  }
  if (reason === "dangerous-denied") return safety === "dangerous";
  return reason === "unclassified-denied" && safety === "unclassified";
}

function isOperationPolicySafety(value: unknown): value is OperationPolicySafety {
  return value === "unclassified" || isOperationSafety(value);
}

function isOperationInitiator(value: unknown): value is OperationInitiator {
  return value === "human" || value === "ai" || value === "replay";
}

function isCoherentOperationTiming(
  startedAt: unknown,
  completedAt: unknown,
  durationMs: unknown,
): boolean {
  return (
    isNonNegativeFiniteNumber(startedAt) &&
    isNonNegativeFiniteNumber(completedAt) &&
    isNonNegativeFiniteNumber(durationMs) &&
    completedAt >= startedAt &&
    durationMs === completedAt - startedAt
  );
}

function isOperationTerminalCompatibleWithPolicy(
  policy: OperationPolicyDecision,
  terminal: OperationTerminal,
): boolean {
  if (policy.outcome === "denied") {
    return (
      terminal.status === "rejected" &&
      OPERATION_REJECTION_CODE_SET.has(policy.reason) &&
      terminal.code === policy.reason
    );
  }
  if (terminal.status === "succeeded" || terminal.status === "error") return true;
  return (
    terminal.code === "aborted" ||
    terminal.code === "stale-discovery" ||
    terminal.code === "provider-unsupported"
  );
}

function hasResolvedOperationIdentity(trace: OperationTrace): boolean {
  return (
    Object.hasOwn(trace, "componentId") &&
    Object.hasOwn(trace, "operationId") &&
    Object.hasOwn(trace, "operationName") &&
    Object.hasOwn(trace, "providerId") &&
    Object.hasOwn(trace, "discoveryRevision") &&
    isRuntimeComponentId(trace.componentId) &&
    isCanonicalOperationIdentifier(trace.operationId) &&
    isCanonicalBoundedString(trace.operationName, MAX_OPERATION_STRING_LENGTH) &&
    isCanonicalBoundedString(trace.providerId, MAX_OPERATION_PROVIDER_ID_LENGTH) &&
    isCanonicalOperationIdentifier(trace.discoveryRevision)
  );
}

function isOperationTraceIdentityForPolicy(trace: OperationTrace): boolean {
  if (trace.policy.outcome === "allowed") return hasResolvedOperationIdentity(trace);
  switch (trace.policy.reason) {
    case "invalid-request":
      return (
        !Object.hasOwn(trace, "operationName") &&
        !Object.hasOwn(trace, "providerId") &&
        (!Object.hasOwn(trace, "componentId") || isRuntimeComponentId(trace.componentId)) &&
        (!Object.hasOwn(trace, "operationId") ||
          isCanonicalOperationIdentifier(trace.operationId)) &&
        (!Object.hasOwn(trace, "discoveryRevision") ||
          isCanonicalOperationIdentifier(trace.discoveryRevision))
      );
    case "aborted":
      return (
        Object.hasOwn(trace, "componentId") &&
        Object.hasOwn(trace, "discoveryRevision") &&
        !Object.hasOwn(trace, "operationName") &&
        !Object.hasOwn(trace, "providerId") &&
        isRuntimeComponentId(trace.componentId) &&
        (!Object.hasOwn(trace, "operationId") ||
          isCanonicalOperationIdentifier(trace.operationId)) &&
        isCanonicalOperationIdentifier(trace.discoveryRevision)
      );
    case "invalid-arguments":
    case "confirmation-required":
    case "dangerous-denied":
    case "unclassified-denied":
      return hasResolvedOperationIdentity(trace);
    default:
      return (
        Object.hasOwn(trace, "componentId") &&
        Object.hasOwn(trace, "operationId") &&
        Object.hasOwn(trace, "discoveryRevision") &&
        !Object.hasOwn(trace, "operationName") &&
        !Object.hasOwn(trace, "providerId") &&
        isRuntimeComponentId(trace.componentId) &&
        isCanonicalOperationIdentifier(trace.operationId) &&
        isCanonicalOperationIdentifier(trace.discoveryRevision)
      );
  }
}

function isOperationEvidenceShapeForTerminal(trace: OperationTrace): boolean {
  if (trace.policy.outcome === "denied") {
    return !Object.hasOwn(trace, "before") && !Object.hasOwn(trace, "after");
  }
  if (
    trace.terminal.status === "rejected" &&
    (trace.terminal.code === "aborted" || trace.terminal.code === "stale-discovery")
  ) {
    return Object.hasOwn(trace, "before") && !Object.hasOwn(trace, "after");
  }
  return Object.hasOwn(trace, "before") && Object.hasOwn(trace, "after");
}

function isOperationRejectionCategoryForCode(category: string, code: string): boolean {
  switch (category) {
    case "policy":
      return (
        code === "confirmation-required" ||
        code === "dangerous-denied" ||
        code === "unclassified-denied"
      );
    case "stale":
      return code === "stale-discovery";
    case "unsupported":
      return code === "provider-unsupported";
    case "unavailable":
      return (
        code === "component-not-found" ||
        code === "operations-unavailable" ||
        code === "discovery-failed" ||
        code === "operation-not-found"
      );
    case "invalid":
      return code === "invalid-request" || code === "invalid-arguments";
    case "aborted":
      return code === "aborted";
    default:
      return false;
  }
}

function isOperationEvidenceState(value: unknown): value is OperationEvidenceState {
  if (!isPlainRecord(value) || !hasOnlyDataProperties(value)) return false;
  if (value.status === "captured") return hasOnlyKeys(value, ["status"]);
  if (value.status === "missing") {
    return (
      hasOnlyKeys(value, ["status", "reason"]) &&
      (value.reason === "collector-not-registered" || value.reason === "component-not-found")
    );
  }
  return (
    value.status === "failed" &&
    hasOnlyKeys(value, ["status", "message"]) &&
    isCanonicalBoundedString(value.message, MAX_OPERATION_TRACE_MESSAGE_LENGTH)
  );
}

function isOperationVisualEvidence(
  value: unknown,
  errors: OperationEvidenceFailure[],
): value is OperationVisualEvidence {
  if (
    !isPlainRecord(value) ||
    !hasOnlyDataProperties(value) ||
    !hasOnlyKeys(value, ["status", "references"]) ||
    !isOperationEvidenceReferences(value.references)
  ) {
    return false;
  }
  if (value.status === "captured") return value.references.length > 0;
  if (value.status === "missing") return value.references.length === 0 && errors.length === 0;
  return value.status === "failed" && value.references.length === 0 && errors.length > 0;
}

function isOperationEvidenceReferences(value: unknown): value is OperationEvidenceReference[] {
  if (!Array.isArray(value) || value.length > MAX_OPERATION_TRACE_EVIDENCE_REFERENCES) {
    return false;
  }
  if (!hasOnlyArrayDataProperties(value)) return false;
  const ids = new Set<string>();
  for (const reference of value) {
    if (
      !isPlainRecord(reference) ||
      !hasOnlyDataProperties(reference) ||
      !hasOnlyKeys(reference, ["kind", "id", "capturedAt"]) ||
      reference.kind !== "visual-snapshot" ||
      !isCanonicalOperationIdentifier(reference.id) ||
      !isNonNegativeFiniteNumber(reference.capturedAt) ||
      ids.has(reference.id)
    ) {
      return false;
    }
    ids.add(reference.id);
  }
  return true;
}

function isOperationEvidenceFailures(
  value: unknown,
  phase?: "before" | "after",
): value is OperationEvidenceFailure[] {
  if (
    !Array.isArray(value) ||
    !hasOnlyArrayDataProperties(value) ||
    value.length > MAX_OPERATION_TRACE_ERRORS
  ) {
    return false;
  }
  const failures = new Set<string>();
  for (const failure of value) {
    if (
      !isPlainRecord(failure) ||
      !hasOnlyDataProperties(failure) ||
      !hasOnlyKeys(failure, ["providerId", "phase", "code", "message"]) ||
      !isCanonicalBoundedString(failure.providerId, MAX_OPERATION_PROVIDER_ID_LENGTH) ||
      (failure.phase !== "before" && failure.phase !== "after") ||
      (phase !== undefined && failure.phase !== phase) ||
      (failure.code !== "provider-failed" &&
        failure.code !== "invalid-result" &&
        failure.code !== "aborted") ||
      !isCanonicalBoundedString(failure.message, MAX_OPERATION_TRACE_MESSAGE_LENGTH)
    ) {
      return false;
    }
    const key = `${failure.providerId}:${failure.phase}:${failure.code}`;
    if (failures.has(key)) return false;
    failures.add(key);
  }
  return true;
}

export function isOperationRejectionSummary(value: unknown): value is {
  category: OperationRejectionCategory;
  code: OperationRejectionCode;
  message: string;
} {
  return (
    isPlainRecord(value) &&
    hasOnlyDataProperties(value) &&
    hasOnlyKeys(value, ["category", "code", "message"]) &&
    typeof value.category === "string" &&
    OPERATION_REJECTION_CATEGORY_SET.has(value.category) &&
    typeof value.code === "string" &&
    OPERATION_REJECTION_CODE_SET.has(value.code) &&
    isOperationRejectionCategoryForCode(value.category, value.code) &&
    isCanonicalBoundedString(value.message, MAX_OPERATION_TRACE_MESSAGE_LENGTH)
  );
}

export function isOperationExecutionError(value: unknown): value is {
  code: OperationExecutionErrorCode;
  message: string;
} {
  return (
    isPlainRecord(value) &&
    hasOnlyDataProperties(value) &&
    hasOnlyKeys(value, ["code", "message"]) &&
    typeof value.code === "string" &&
    OPERATION_EXECUTION_ERROR_CODE_SET.has(value.code) &&
    isCanonicalBoundedString(value.message, MAX_OPERATION_TRACE_MESSAGE_LENGTH)
  );
}

export function sameOperationPolicy(
  left: OperationPolicyDecision,
  right: OperationPolicyDecision,
): boolean {
  return (
    left.outcome === right.outcome &&
    left.safety === right.safety &&
    left.reason === right.reason &&
    left.confirmed === right.confirmed
  );
}

export function operationTraceCollection(
  value: unknown,
  limit: number,
  componentId?: string,
): value is OperationTrace[] {
  if (!Array.isArray(value) || !hasOnlyArrayDataProperties(value) || value.length > limit) {
    return false;
  }
  const ids = new Set<string>();
  for (const trace of value) {
    if (
      !checkOperationTraceConstraints(trace) ||
      ids.has(trace.traceId) ||
      (componentId !== undefined && trace.componentId !== componentId)
    ) {
      return false;
    }
    ids.add(trace.traceId);
  }
  return true;
}

export type { OperationSafety, SerializedValue };

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isOperationPolicyDecision(value: unknown): value is OperationPolicyDecision {
  try {return checkOperationPolicyDecisionConstraints(value) && OperationPolicyDecisionSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isOperationTrace(value: unknown): value is OperationTrace {
  try {return checkOperationTraceConstraints(value) && OperationTraceSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isOperationTerminal(value: unknown): value is OperationTerminal {
  try {return checkOperationTerminalConstraints(value) && OperationTerminalSchema.safeParse(value).success;} catch {return false;}
}
