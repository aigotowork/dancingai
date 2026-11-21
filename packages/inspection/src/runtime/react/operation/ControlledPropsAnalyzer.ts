import type {
  ComponentIndexRecord,
  ComponentOperation,
  OperationParameterSchema,
  OperationSafety,
  SourceLocation,
} from "@dancingai/inspection-contracts/values";
import type { ReactCapabilitySupport, ReactInspectionResult } from "../contracts.js";

const CONTROLLED_PROP_ANALYSIS_CAPABILITY = "controlled-prop-analysis" as const;
const MAX_PROTOCOLS = 32;
const MAX_OPERATIONS_PER_PROTOCOL = 8;
const MAX_PARAMETERS = 8;
const MAX_NAME_LENGTH = 100;
const MAX_DESCRIPTION_LENGTH = 500;
const MAX_SOURCE_FILE_LENGTH = 500;
const OPERATION_SAFETY = new Set<OperationSafety>([
  "read",
  "local-state",
  "network-read",
  "mutation",
  "dangerous",
]);
const PARAMETER_TYPES = new Set<OperationParameterSchema["type"]>([
  "string",
  "number",
  "boolean",
  "object",
  "array",
  "unknown",
]);

export interface ControlledPropOperationRule {
  name: string;
  safety: OperationSafety;
  description?: string;
  parameters?: readonly OperationParameterSchema[];
  sourceLocation?: SourceLocation;
}

export interface ControlledPropProtocol {
  id: string;
  valueProp: string;
  changeProp: string;
  valueType: "boolean" | "any";
  operations: readonly ControlledPropOperationRule[];
}

export interface ControlledPropsAnalyzerOptions {
  protocols?: readonly ControlledPropProtocol[];
}

export const defaultControlledPropProtocols: readonly ControlledPropProtocol[] = [
  {
    id: "open",
    valueProp: "open",
    changeProp: "onOpenChange",
    valueType: "boolean",
    operations: [
      { name: "open", safety: "local-state", description: "Open the component." },
      { name: "close", safety: "local-state", description: "Close the component." },
    ],
  },
  {
    id: "checked",
    valueProp: "checked",
    changeProp: "onCheckedChange",
    valueType: "boolean",
    operations: [
      { name: "check", safety: "local-state", description: "Set the checked state." },
      { name: "uncheck", safety: "local-state", description: "Clear the checked state." },
    ],
  },
  {
    id: "value",
    valueProp: "value",
    changeProp: "onChange",
    valueType: "any",
    operations: [
      {
        name: "setValue",
        safety: "local-state",
        description: "Set the public controlled value.",
        parameters: [{ name: "value", type: "unknown", required: true }],
      },
    ],
  },
];

function readOwnProperty(
  props: Record<string, unknown>,
  key: string,
): { present: true; value: unknown } | { present: false } {
  try {
    const descriptor = Object.getOwnPropertyDescriptor(props, key);
    if (descriptor === undefined || !("value" in descriptor)) return { present: false };
    return { present: true, value: descriptor.value };
  } catch {
    return { present: false };
  }
}

function matchesProtocol(
  protocol: ControlledPropProtocol,
  props: Record<string, unknown>,
): boolean {
  const value = readOwnProperty(props, protocol.valueProp);
  const change = readOwnProperty(props, protocol.changeProp);
  if (!value.present || !change.present || typeof change.value !== "function") return false;
  return protocol.valueType === "any" || typeof value.value === protocol.valueType;
}

function toOperation(componentId: string, rule: ControlledPropOperationRule): ComponentOperation {
  return {
    id: `${componentId}:controlled-props:${rule.name}`,
    componentId,
    name: rule.name,
    source: "controlled-props",
    safety: rule.safety,
    ...(rule.description === undefined ? {} : { description: rule.description }),
    ...(rule.parameters === undefined
      ? {}
      : { parameters: rule.parameters.map((parameter) => ({ ...parameter })) }),
    ...(rule.sourceLocation === undefined ? {} : { sourceLocation: { ...rule.sourceLocation } }),
  };
}

/** Discovers semantic operations from a finite list of public controlled-prop protocols. */
export class ControlledPropsAnalyzer {
  readonly #protocols: readonly ControlledPropProtocol[];

  constructor(options: ControlledPropsAnalyzerOptions = {}) {
    this.#protocols = normalizeProtocols(options.protocols ?? defaultControlledPropProtocols);
  }

  get capability(): ReactCapabilitySupport {
    return {
      capability: CONTROLLED_PROP_ANALYSIS_CAPABILITY,
      status: "supported",
      implementation: "explicit-controlled-prop-protocols",
    };
  }

  inferOperations(
    component: ComponentIndexRecord,
    props: Record<string, unknown>,
  ): ReactInspectionResult<readonly ComponentOperation[]> {
    const operations = new Map<string, ComponentOperation>();

    for (const protocol of this.#protocols) {
      if (!matchesProtocol(protocol, props)) continue;
      for (const rule of protocol.operations.slice(0, MAX_OPERATIONS_PER_PROTOCOL)) {
        if (!rule.name || rule.name.length > 100 || operations.has(rule.name)) continue;
        operations.set(rule.name, toOperation(component.id, rule));
      }
    }

    return {
      capability: CONTROLLED_PROP_ANALYSIS_CAPABILITY,
      status: "ok",
      value: [...operations.values()],
    };
  }
}

function normalizeProtocols(values: readonly ControlledPropProtocol[]): ControlledPropProtocol[] {
  const protocols: ControlledPropProtocol[] = [];
  for (const value of values.slice(0, MAX_PROTOCOLS)) {
    const protocol = normalizeProtocol(value);
    if (protocol !== undefined) protocols.push(protocol);
  }
  return protocols;
}

function normalizeProtocol(value: unknown): ControlledPropProtocol | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const candidate = value as Record<string, unknown>;
  if (
    !isIdentifier(candidate.id) ||
    !isIdentifier(candidate.valueProp) ||
    !isIdentifier(candidate.changeProp) ||
    (candidate.valueType !== "boolean" && candidate.valueType !== "any") ||
    !Array.isArray(candidate.operations)
  ) {
    return undefined;
  }
  const operations: ControlledPropOperationRule[] = [];
  for (const rule of candidate.operations.slice(0, MAX_OPERATIONS_PER_PROTOCOL)) {
    const normalized = normalizeRule(rule);
    if (normalized !== undefined) operations.push(normalized);
  }
  if (operations.length === 0) return undefined;
  return {
    id: candidate.id,
    valueProp: candidate.valueProp,
    changeProp: candidate.changeProp,
    valueType: candidate.valueType,
    operations,
  };
}

function normalizeRule(value: unknown): ControlledPropOperationRule | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const candidate = value as Record<string, unknown>;
  if (!isIdentifier(candidate.name) || !OPERATION_SAFETY.has(candidate.safety as OperationSafety)) {
    return undefined;
  }
  if (
    candidate.description !== undefined &&
    (typeof candidate.description !== "string" ||
      candidate.description.length > MAX_DESCRIPTION_LENGTH)
  ) {
    return undefined;
  }
  const parameters = normalizeParameters(candidate.parameters);
  if (parameters === undefined && candidate.parameters !== undefined) return undefined;
  const sourceLocation = normalizeSourceLocation(candidate.sourceLocation);
  if (sourceLocation === undefined && candidate.sourceLocation !== undefined) return undefined;
  return {
    name: candidate.name,
    safety: candidate.safety as OperationSafety,
    ...(candidate.description === undefined ? {} : { description: candidate.description }),
    ...(parameters === undefined ? {} : { parameters }),
    ...(sourceLocation === undefined ? {} : { sourceLocation }),
  };
}

function normalizeParameters(value: unknown): OperationParameterSchema[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > MAX_PARAMETERS) return undefined;
  const names = new Set<string>();
  const parameters: OperationParameterSchema[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) return undefined;
    const candidate = item as Record<string, unknown>;
    if (
      !isIdentifier(candidate.name) ||
      names.has(candidate.name) ||
      !PARAMETER_TYPES.has(candidate.type as OperationParameterSchema["type"]) ||
      (candidate.required !== undefined && typeof candidate.required !== "boolean") ||
      (candidate.description !== undefined &&
        (typeof candidate.description !== "string" ||
          candidate.description.length > MAX_DESCRIPTION_LENGTH))
    ) {
      return undefined;
    }
    names.add(candidate.name);
    parameters.push({
      name: candidate.name,
      type: candidate.type as OperationParameterSchema["type"],
      ...(candidate.required === undefined ? {} : { required: candidate.required }),
      ...(candidate.description === undefined ? {} : { description: candidate.description }),
    });
  }
  return parameters;
}

function normalizeSourceLocation(value: unknown): SourceLocation | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "object" || value === null) return undefined;
  const candidate = value as Record<string, unknown>;
  if (
    typeof candidate.file !== "string" ||
    candidate.file.length === 0 ||
    candidate.file.length > MAX_SOURCE_FILE_LENGTH ||
    !Number.isSafeInteger(candidate.line) ||
    (candidate.line as number) < 1 ||
    (candidate.column !== undefined &&
      (!Number.isSafeInteger(candidate.column) || (candidate.column as number) < 0))
  ) {
    return undefined;
  }
  return {
    file: candidate.file,
    line: candidate.line as number,
    ...(candidate.column === undefined ? {} : { column: candidate.column as number }),
  };
}

function isIdentifier(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= MAX_NAME_LENGTH &&
    /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(value)
  );
}
