import {
  type ComponentOperationProviderContext,
  type ComponentOperationProviderInvocation,
  cloneAndValidateSerializedValue,
} from "../../core/index.js";
import type {
  ComponentIndexRecord,
  ComponentOperation,
  OperationParameterSchema,
  SerializedValue,
} from "@dancingai/inspection-contracts/values";

const MAX_ARGUMENTS = 16;
const MAX_PARAMETERS = 16;
const MAX_TEXT_LENGTH = 256;

export function validateContext(
  context: ComponentOperationProviderContext,
): ComponentOperationProviderContext | undefined {
  if (!isPlainRecord(context) || !hasOnlyDataProperties(context)) return undefined;
  if (
    !isComponentRecord(context.component) ||
    !Number.isSafeInteger(context.componentRevision) ||
    context.componentRevision < 0 ||
    !Number.isSafeInteger(context.registryGeneration) ||
    context.registryGeneration < 0 ||
    !isAbortSignal(context.signal)
  ) {
    return undefined;
  }
  return context;
}

export function validateInvocation(
  invocation: ComponentOperationProviderInvocation,
): ComponentOperationProviderInvocation | undefined {
  if (!isPlainRecord(invocation) || !hasOnlyDataProperties(invocation)) return undefined;
  if (
    !isBoundedText(invocation.componentId) ||
    !isBoundedText(invocation.discoveryRevision) ||
    !isOperation(invocation.operation) ||
    invocation.operation.componentId !== invocation.componentId ||
    !Array.isArray(invocation.args) ||
    invocation.args.length > MAX_ARGUMENTS
  ) {
    return undefined;
  }
  return invocation;
}

export function validateArgs(
  value: readonly SerializedValue[],
  operation: ComponentOperation,
): SerializedValue[] | undefined {
  try {
    const cloned = cloneAndValidateSerializedValue(value);
    if (!Array.isArray(cloned) || cloned.length > MAX_ARGUMENTS) return undefined;
    const parameters = operation.parameters ?? [];
    if (cloned.length > parameters.length) return undefined;
    for (let index = 0; index < parameters.length; index += 1) {
      const parameter = parameters[index];
      if (parameter === undefined) return undefined;
      if (parameter.required === true && index >= cloned.length) return undefined;
    }
    for (let index = 0; index < cloned.length; index += 1) {
      const parameter = parameters[index];
      const argument = cloned[index];
      if (
        parameter === undefined ||
        argument === undefined ||
        !matchesParameter(argument, parameter)
      ) {
        return undefined;
      }
    }
    return cloned;
  } catch {
    return undefined;
  }
}

export function cloneOperation(operation: ComponentOperation): ComponentOperation {
  return {
    id: operation.id,
    componentId: operation.componentId,
    name: operation.name,
    source: operation.source,
    safety: operation.safety,
    ...(operation.description === undefined ? {} : { description: operation.description }),
    ...(operation.parameters === undefined
      ? {}
      : { parameters: operation.parameters.map((parameter) => ({ ...parameter })) }),
    ...(operation.sourceLocation === undefined
      ? {}
      : { sourceLocation: { ...operation.sourceLocation } }),
  };
}

export function cloneComponent(component: ComponentIndexRecord): ComponentIndexRecord {
  return {
    id: component.id,
    useSiteId: component.useSiteId,
    displayName: component.displayName,
    childrenIds: [...component.childrenIds],
    flags: { ...component.flags },
    lastSeenAt: component.lastSeenAt,
    ...(component.meta === undefined
      ? {}
      : {
          meta: {
            ...component.meta,
            ...(component.meta.tags === undefined ? {} : { tags: [...component.meta.tags] }),
          },
        }),
    ...(component.source === undefined ? {} : { source: { ...component.source } }),
    ...(component.parentId === undefined ? {} : { parentId: component.parentId }),
  };
}

export function sameComponentIdentity(
  left: ComponentIndexRecord,
  right: ComponentIndexRecord,
): boolean {
  return (
    left.id === right.id &&
    left.useSiteId === right.useSiteId &&
    left.displayName === right.displayName &&
    left.parentId === right.parentId
  );
}

export function sameOperation(left: ComponentOperation, right: ComponentOperation): boolean {
  return (
    left.id === right.id &&
    left.componentId === right.componentId &&
    left.name === right.name &&
    left.source === right.source &&
    left.safety === right.safety &&
    left.description === right.description &&
    sameParameters(left.parameters, right.parameters) &&
    left.sourceLocation?.file === right.sourceLocation?.file &&
    left.sourceLocation?.line === right.sourceLocation?.line &&
    left.sourceLocation?.column === right.sourceLocation?.column
  );
}

function sameParameters(
  left: readonly OperationParameterSchema[] | undefined,
  right: readonly OperationParameterSchema[] | undefined,
): boolean {
  if (left === undefined || right === undefined) return left === right;
  if (left.length !== right.length) return false;
  return left.every((parameter, index) => {
    const candidate = right[index];
    return (
      candidate !== undefined &&
      parameter.name === candidate.name &&
      parameter.type === candidate.type &&
      parameter.required === candidate.required &&
      parameter.description === candidate.description
    );
  });
}

function matchesParameter(value: SerializedValue, parameter: OperationParameterSchema): boolean {
  switch (parameter.type) {
    case "string":
      return typeof value === "string";
    case "number":
      return typeof value === "number";
    case "boolean":
      return typeof value === "boolean";
    case "array":
      return Array.isArray(value);
    case "object":
      return typeof value === "object" && value !== null && !Array.isArray(value);
    case "unknown":
      return true;
  }
}

function isOperation(value: unknown): value is ComponentOperation {
  if (!isPlainRecord(value) || !hasOnlyDataProperties(value)) return false;
  if (
    !isBoundedText(value.id) ||
    !isBoundedText(value.componentId) ||
    !isBoundedText(value.name) ||
    !["ref", "class-instance", "controlled-props", "adapter", "ui"].includes(
      value.source as string,
    ) ||
    !["read", "local-state", "network-read", "mutation", "dangerous"].includes(
      value.safety as string,
    )
  ) {
    return false;
  }
  if (value.parameters !== undefined) {
    if (!Array.isArray(value.parameters) || value.parameters.length > MAX_PARAMETERS) return false;
    for (const parameter of value.parameters) {
      if (!isParameter(parameter)) return false;
    }
  }
  return true;
}

function isParameter(value: unknown): value is OperationParameterSchema {
  return (
    isPlainRecord(value) &&
    hasOnlyDataProperties(value) &&
    isBoundedText(value.name) &&
    ["string", "number", "boolean", "object", "array", "unknown"].includes(value.type as string) &&
    (value.required === undefined || typeof value.required === "boolean") &&
    (value.description === undefined || isBoundedText(value.description, 500))
  );
}

function isComponentRecord(value: unknown): value is ComponentIndexRecord {
  return (
    isPlainRecord(value) &&
    hasOnlyDataProperties(value) &&
    isBoundedText(value.id) &&
    isBoundedText(value.useSiteId) &&
    isBoundedText(value.displayName) &&
    Array.isArray(value.childrenIds) &&
    isPlainRecord(value.flags) &&
    typeof value.lastSeenAt === "number" &&
    Number.isFinite(value.lastSeenAt)
  );
}

function isAbortSignal(value: unknown): value is AbortSignal {
  try {
    return (
      typeof value === "object" &&
      value !== null &&
      typeof (value as AbortSignal).aborted === "boolean" &&
      typeof (value as AbortSignal).addEventListener === "function"
    );
  } catch {
    return false;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  try {
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
  } catch {
    return false;
  }
}

function hasOnlyDataProperties(value: object): boolean {
  try {
    return Object.keys(value).every((key) => {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      return descriptor !== undefined && "value" in descriptor;
    });
  } catch {
    return false;
  }
}

function isBoundedText(value: unknown, max = MAX_TEXT_LENGTH): value is string {
  return (
    typeof value === "string" && value.length > 0 && value.length <= max && value.trim() === value
  );
}
