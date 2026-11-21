import type {
  ComponentOperation,
  OperationParameterSchema,
  SerializedValue,
  SourceLocation,
} from "@dancingai/inspection-contracts/values";
import { isMountedComponentId } from "../component/mounted-component-id.js";
import {
  cloneAndValidateComponentStateSnapshot,
  cloneAndValidateSerializedValue,
} from "../state/state-snapshot.js";
import type {
  ComponentOperationProviderInvocationResult,
  OperationEvidenceCapture,
  OperationEvidenceFailure,
  OperationEvidenceReference,
  OperationPolicyDecision,
  OperationTerminalResult,
  OperationTerminalTrace,
} from "./operation-contracts.js";

export interface OperationBoundaryLimits {
  readonly maxOperationsPerProvider: number;
  readonly maxTotalOperations: number;
  readonly maxParameters: number;
  readonly maxArgs: number;
  readonly maxStringLength: number;
  readonly maxDescriptionLength: number;
  readonly maxSourcePathLength: number;
  readonly maxEvidenceReferences: number;
}

export const DEFAULT_OPERATION_BOUNDARY_LIMITS: OperationBoundaryLimits = {
  maxOperationsPerProvider: 64,
  maxTotalOperations: 128,
  maxParameters: 16,
  maxArgs: 16,
  maxStringLength: 256,
  maxDescriptionLength: 500,
  maxSourcePathLength: 1_024,
  maxEvidenceReferences: 16,
};

export class OperationBoundaryError extends Error {
  constructor(readonly code: string) {
    super(`Invalid component operation boundary: ${code}`);
    this.name = "OperationBoundaryError";
  }
}

export function cloneAndValidateOperationSet(
  value: unknown,
  componentId: string,
  limits: OperationBoundaryLimits = DEFAULT_OPERATION_BOUNDARY_LIMITS,
): ComponentOperation[] {
  if (!Array.isArray(value) || value.length > limits.maxOperationsPerProvider) {
    throw new OperationBoundaryError("invalid-operation-set");
  }
  const ids = new Set<string>();
  const names = new Set<string>();
  const operations: ComponentOperation[] = [];
  for (const candidate of value) {
    const operation = readOperation(candidate, componentId, limits);
    if (ids.has(operation.id)) throw new OperationBoundaryError("duplicate-operation-id");
    if (names.has(operation.name)) throw new OperationBoundaryError("duplicate-operation-name");
    ids.add(operation.id);
    names.add(operation.name);
    operations.push(operation);
  }
  return operations.sort(compareOperations);
}

export function cloneAndValidateOperationArgs(
  value: unknown,
  operation: ComponentOperation,
  limits: OperationBoundaryLimits = DEFAULT_OPERATION_BOUNDARY_LIMITS,
): SerializedValue[] {
  if (!Array.isArray(value) || value.length > limits.maxArgs) {
    throw new OperationBoundaryError("invalid-arguments");
  }
  const parameters = operation.parameters ?? [];
  if (value.length > parameters.length) throw new OperationBoundaryError("invalid-arguments");
  for (let index = 0; index < parameters.length; index += 1) {
    const parameter = parameters[index];
    if (parameter === undefined) throw new OperationBoundaryError("invalid-arguments");
    if (parameter.required === true && index >= value.length) {
      throw new OperationBoundaryError("missing-required-argument");
    }
  }
  const serialized = cloneAndValidateSerializedValue(value);
  if (!Array.isArray(serialized)) throw new OperationBoundaryError("invalid-arguments");
  for (let index = 0; index < serialized.length; index += 1) {
    const parameter = parameters[index];
    const argument = serialized[index];
    if (
      parameter === undefined ||
      argument === undefined ||
      !matchesParameter(argument, parameter)
    ) {
      throw new OperationBoundaryError("argument-type-mismatch");
    }
  }
  return serialized;
}

export function cloneAndValidateProviderInvocationResult(
  value: unknown,
): ComponentOperationProviderInvocationResult {
  if (!isPlainRecord(value)) throw new OperationBoundaryError("invalid-provider-result");
  assertDataProperties(value);
  if (value.status === "succeeded") {
    if (!hasOnlyKnownKeys(value, ["status", "value"]) || !hasOwn(value, "value")) {
      throw new OperationBoundaryError("invalid-provider-result");
    }
    return { status: "succeeded", value: cloneAndValidateSerializedValue(value.value) };
  }
  if (value.status === "unsupported" || value.status === "error") {
    if (
      !hasOnlyKnownKeys(value, ["status", "code", "message"]) ||
      !hasOwn(value, "code") ||
      !hasOwn(value, "message")
    ) {
      throw new OperationBoundaryError("invalid-provider-result");
    }
    return {
      status: value.status,
      code: readText(value.code, 128, "invalid-provider-result"),
      message: readText(value.message, 500, "invalid-provider-result"),
    };
  }
  throw new OperationBoundaryError("invalid-provider-result");
}

export function cloneAndValidateEvidenceReferences(
  value: unknown,
  limits: OperationBoundaryLimits = DEFAULT_OPERATION_BOUNDARY_LIMITS,
): OperationEvidenceReference[] {
  if (value === undefined) return [];
  const values = Array.isArray(value) ? value : [value];
  if (values.length > limits.maxEvidenceReferences) {
    throw new OperationBoundaryError("too-many-evidence-references");
  }
  const seen = new Set<string>();
  return values.map((candidate) => {
    if (!isPlainRecord(candidate) || !hasOnlyKnownKeys(candidate, ["kind", "id", "capturedAt"])) {
      throw new OperationBoundaryError("invalid-evidence-reference");
    }
    assertDataProperties(candidate);
    if (candidate.kind !== "visual-snapshot") {
      throw new OperationBoundaryError("invalid-evidence-reference");
    }
    const reference: OperationEvidenceReference = {
      kind: "visual-snapshot",
      id: readText(candidate.id, limits.maxStringLength, "invalid-evidence-reference"),
      capturedAt: readTimestamp(candidate.capturedAt, "invalid-evidence-reference"),
    };
    const key = `${reference.kind}:${reference.id}`;
    if (seen.has(key)) throw new OperationBoundaryError("duplicate-evidence-reference");
    seen.add(key);
    return reference;
  });
}

export function cloneOperation(operation: ComponentOperation): ComponentOperation {
  const result = cloneAndValidateOperationSet([operation], operation.componentId);
  const cloned = result[0];
  if (cloned === undefined) throw new OperationBoundaryError("invalid-operation");
  return cloned;
}

export function cloneOperationTrace(trace: OperationTerminalTrace): OperationTerminalTrace {
  const componentId = trace.componentId;
  return {
    id: readText(trace.id, 256, "invalid-trace"),
    ...(componentId === undefined ? {} : { componentId: readTraceComponentId(componentId) }),
    ...(trace.operationId === undefined
      ? {}
      : { operationId: readText(trace.operationId, 256, "invalid-trace") }),
    ...(trace.operationName === undefined
      ? {}
      : { operationName: readText(trace.operationName, 256, "invalid-trace") }),
    ...(trace.providerId === undefined
      ? {}
      : { providerId: readText(trace.providerId, 128, "invalid-trace") }),
    ...(trace.discoveryRevision === undefined
      ? {}
      : { discoveryRevision: readText(trace.discoveryRevision, 256, "invalid-trace") }),
    initiator: trace.initiator,
    args: cloneSerializedArray(trace.args),
    policy: clonePolicy(trace.policy),
    terminal: cloneTerminal(trace.terminal),
    ...(trace.before === undefined ? {} : { before: cloneEvidence(trace.before, componentId) }),
    ...(trace.after === undefined ? {} : { after: cloneEvidence(trace.after, componentId) }),
    startedAt: readTimestamp(trace.startedAt, "invalid-trace"),
    completedAt: readTimestamp(trace.completedAt, "invalid-trace"),
    durationMs: readTimestamp(trace.durationMs, "invalid-trace"),
  };
}

function readTraceComponentId(value: unknown): string {
  if (!isMountedComponentId(value)) throw new OperationBoundaryError("invalid-trace");
  return value;
}

function readOperation(
  value: unknown,
  componentId: string,
  limits: OperationBoundaryLimits,
): ComponentOperation {
  if (
    !isPlainRecord(value) ||
    !hasOnlyKnownKeys(value, [
      "id",
      "componentId",
      "name",
      "source",
      "safety",
      "description",
      "parameters",
      "sourceLocation",
    ])
  ) {
    throw new OperationBoundaryError("invalid-operation");
  }
  assertDataProperties(value);
  assertNoUndefinedOptionalFields(value, ["description", "parameters", "sourceLocation"]);
  if (value.componentId !== componentId) throw new OperationBoundaryError("component-mismatch");
  const source = readOperationSource(value.source);
  const safety = readOperationSafety(value.safety);
  return {
    id: readText(value.id, limits.maxStringLength, "invalid-operation"),
    componentId,
    name: readText(value.name, limits.maxStringLength, "invalid-operation"),
    source,
    safety,
    ...(value.description === undefined
      ? {}
      : {
          description: readText(
            value.description,
            limits.maxDescriptionLength,
            "invalid-operation",
          ),
        }),
    ...(value.parameters === undefined
      ? {}
      : { parameters: readParameters(value.parameters, limits) }),
    ...(value.sourceLocation === undefined
      ? {}
      : { sourceLocation: readSource(value.sourceLocation, limits) }),
  };
}

function readParameters(
  value: unknown,
  limits: OperationBoundaryLimits,
): OperationParameterSchema[] {
  if (!Array.isArray(value) || value.length > limits.maxParameters) {
    throw new OperationBoundaryError("invalid-parameters");
  }
  const names = new Set<string>();
  return value.map((candidate) => {
    if (
      !isPlainRecord(candidate) ||
      !hasOnlyKnownKeys(candidate, ["name", "type", "required", "description"])
    ) {
      throw new OperationBoundaryError("invalid-parameter");
    }
    assertDataProperties(candidate);
    assertNoUndefinedOptionalFields(candidate, ["required", "description"]);
    const name = readText(candidate.name, limits.maxStringLength, "invalid-parameter");
    if (names.has(name)) throw new OperationBoundaryError("duplicate-parameter-name");
    names.add(name);
    const type = readParameterType(candidate.type);
    if (candidate.required !== undefined && typeof candidate.required !== "boolean") {
      throw new OperationBoundaryError("invalid-parameter");
    }
    return {
      name,
      type,
      ...(candidate.required === undefined ? {} : { required: candidate.required }),
      ...(candidate.description === undefined
        ? {}
        : {
            description: readText(
              candidate.description,
              limits.maxDescriptionLength,
              "invalid-parameter",
            ),
          }),
    };
  });
}

function readSource(value: unknown, limits: OperationBoundaryLimits): SourceLocation {
  if (!isPlainRecord(value) || !hasOnlyKnownKeys(value, ["file", "line", "column"])) {
    throw new OperationBoundaryError("invalid-source");
  }
  assertDataProperties(value);
  assertNoUndefinedOptionalFields(value, ["column"]);
  if (!isPositiveSafeInteger(value.line)) throw new OperationBoundaryError("invalid-source");
  if (value.column !== undefined && !isNonNegativeSafeInteger(value.column)) {
    throw new OperationBoundaryError("invalid-source");
  }
  return {
    file: readText(value.file, limits.maxSourcePathLength, "invalid-source"),
    line: value.line,
    ...(value.column === undefined ? {} : { column: value.column }),
  };
}

function cloneEvidence(
  evidence: OperationEvidenceCapture,
  componentId: string | undefined,
): OperationEvidenceCapture {
  return {
    state:
      evidence.state.status === "captured"
        ? {
            status: "captured",
            snapshot: cloneAndValidateComponentStateSnapshot(
              evidence.state.snapshot,
              componentId ?? evidence.state.snapshot.componentId,
            ),
          }
        : evidence.state.status === "unavailable"
          ? { status: "unavailable", reason: evidence.state.reason }
          : { status: "error", message: readText(evidence.state.message, 500, "invalid-trace") },
    references: cloneAndValidateEvidenceReferences(evidence.references),
    errors: evidence.errors.map(cloneEvidenceFailure),
    capturedAt: readTimestamp(evidence.capturedAt, "invalid-trace"),
  };
}

function cloneEvidenceFailure(failure: OperationEvidenceFailure): OperationEvidenceFailure {
  return {
    providerId: readText(failure.providerId, 128, "invalid-trace"),
    phase: failure.phase,
    code: failure.code,
    message: readText(failure.message, 500, "invalid-trace"),
  };
}

function clonePolicy(policy: OperationPolicyDecision): OperationPolicyDecision {
  return { ...policy };
}

function cloneTerminal(terminal: OperationTerminalResult): OperationTerminalResult {
  return terminal.status === "succeeded"
    ? { status: "succeeded", value: cloneAndValidateSerializedValue(terminal.value) }
    : { ...terminal, message: readText(terminal.message, 500, "invalid-trace") };
}

function cloneSerializedArray(value: readonly SerializedValue[]): SerializedValue[] {
  const cloned = cloneAndValidateSerializedValue(value);
  if (!Array.isArray(cloned)) throw new OperationBoundaryError("invalid-trace");
  return cloned;
}

function matchesParameter(value: SerializedValue, parameter: OperationParameterSchema): boolean {
  if (parameter.type === "unknown") return true;
  if (parameter.type === "array") return Array.isArray(value);
  if (parameter.type === "object") {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }
  return typeof value === parameter.type;
}

function readOperationSource(value: unknown): ComponentOperation["source"] {
  if (
    value === "ref" ||
    value === "class-instance" ||
    value === "controlled-props" ||
    value === "adapter" ||
    value === "ui"
  ) {
    return value;
  }
  throw new OperationBoundaryError("invalid-operation-source");
}

function readOperationSafety(value: unknown): ComponentOperation["safety"] {
  if (
    value === "read" ||
    value === "local-state" ||
    value === "network-read" ||
    value === "mutation" ||
    value === "dangerous"
  ) {
    return value;
  }
  throw new OperationBoundaryError("invalid-operation-safety");
}

function readParameterType(value: unknown): OperationParameterSchema["type"] {
  if (
    value === "string" ||
    value === "number" ||
    value === "boolean" ||
    value === "object" ||
    value === "array" ||
    value === "unknown"
  ) {
    return value;
  }
  throw new OperationBoundaryError("invalid-parameter-type");
}

function compareOperations(left: ComponentOperation, right: ComponentOperation): number {
  return left.name < right.name
    ? -1
    : left.name > right.name
      ? 1
      : left.id < right.id
        ? -1
        : left.id > right.id
          ? 1
          : 0;
}

function readText(value: unknown, max: number, code: string): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > max ||
    value.trim() !== value
  ) {
    throw new OperationBoundaryError(code);
  }
  return value;
}

function readTimestamp(value: unknown, code: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new OperationBoundaryError(code);
  }
  return Object.is(value, -0) ? 0 : value;
}

function isPositiveSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function hasOnlyKnownKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.hasOwn(value, key);
}

function assertNoUndefinedOptionalFields(
  value: Record<string, unknown>,
  keys: readonly string[],
): void {
  for (const key of keys) {
    if (hasOwn(value, key) && value[key] === undefined) {
      throw new OperationBoundaryError("invalid-optional-field");
    }
  }
}

function assertDataProperties(value: Record<string, unknown>): void {
  for (const key of Object.getOwnPropertyNames(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor === undefined || !("value" in descriptor)) {
      throw new OperationBoundaryError("accessor-not-allowed");
    }
  }
}
