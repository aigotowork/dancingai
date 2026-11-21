import type {
  ComponentOperation,
  OperationParameterSchema,
  SerializedValue,
  SourceLocation,
} from "../../values/index.js";
import {
  hasOnlyArrayDataProperties,
  hasOnlyDataProperties,
  hasOnlyKeys,
  isBoundedNonEmptyString,
  isCanonicalBoundedString,
  isNonNegativeSafeInteger,
  isPlainRecord,
  isPositiveSafeInteger,
} from "../internal/validation.js";

export const DEFAULT_OPERATION_QUERY_LIMIT = 50;
export const MAX_OPERATION_QUERY_LIMIT = 200;
export const MAX_OPERATION_DESCRIPTORS = 128;
export const MAX_OPERATION_PARAMETERS = 16;
export const MAX_OPERATION_ARGUMENTS = 16;
export const MAX_OPERATION_PROVIDER_ERRORS = 32;
export const MAX_OPERATION_PROVIDER_ID_LENGTH = 128;
export const MAX_OPERATION_TRACE_EVIDENCE_REFERENCES = 16;
export const MAX_OPERATION_TRACE_ERRORS = 16;
export const MAX_OPERATION_STRING_LENGTH = 256;
export const MAX_OPERATION_DESCRIPTION_LENGTH = 500;
export const MAX_OPERATION_SOURCE_PATH_LENGTH = 1_024;
export const MAX_OPERATION_JSON_DEPTH = 6;
export const MAX_OPERATION_JSON_VALUES = 500;
export const MAX_OPERATION_JSON_ARRAY_LENGTH = 50;
export const MAX_OPERATION_JSON_OBJECT_KEYS = 50;
export const MAX_OPERATION_JSON_STRING_LENGTH = 2_000;
export const MAX_OPERATION_TRACE_MESSAGE_LENGTH = 500;

const OPERATION_SAFETY_SET: ReadonlySet<string> = new Set([
  "read",
  "local-state",
  "network-read",
  "mutation",
  "dangerous",
]);
const OPERATION_PARAMETER_TYPE_SET: ReadonlySet<string> = new Set([
  "string",
  "number",
  "boolean",
  "object",
  "array",
  "unknown",
]);

export function isOperationSafety(value: unknown): boolean {
  return typeof value === "string" && OPERATION_SAFETY_SET.has(value);
}

export function isCanonicalOperationIdentifier(value: unknown): value is string {
  return isCanonicalBoundedString(value, MAX_OPERATION_STRING_LENGTH);
}

export function isOperationIdentifierInput(value: unknown): value is string {
  return isBoundedNonEmptyString(value, MAX_OPERATION_STRING_LENGTH);
}

export function isOperationParameters(value: unknown): value is OperationParameterSchema[] {
  if (
    !Array.isArray(value) ||
    !hasOnlyArrayDataProperties(value) ||
    value.length > MAX_OPERATION_PARAMETERS
  ) {
    return false;
  }
  const names = new Set<string>();
  for (const parameter of value) {
    if (!isOperationParameter(parameter) || names.has(parameter.name)) return false;
    names.add(parameter.name);
  }
  return true;
}

function isOperationParameter(value: unknown): value is OperationParameterSchema {
  if (
    !isPlainRecord(value) ||
    !hasOnlyDataProperties(value) ||
    !hasOnlyKeys(value, ["name", "type", "required", "description"]) ||
    !isCanonicalBoundedString(value.name, MAX_OPERATION_STRING_LENGTH) ||
    typeof value.type !== "string" ||
    !OPERATION_PARAMETER_TYPE_SET.has(value.type)
  ) {
    return false;
  }
  return (
    (!Object.hasOwn(value, "required") || typeof value.required === "boolean") &&
    (!Object.hasOwn(value, "description") ||
      isCanonicalBoundedString(value.description, MAX_OPERATION_DESCRIPTION_LENGTH))
  );
}

export function isOperationSourceLocation(value: unknown): value is SourceLocation {
  return (
    isPlainRecord(value) &&
    hasOnlyDataProperties(value) &&
    hasOnlyKeys(value, ["file", "line", "column"]) &&
    isCanonicalBoundedString(value.file, MAX_OPERATION_SOURCE_PATH_LENGTH) &&
    isPositiveSafeInteger(value.line) &&
    (!Object.hasOwn(value, "column") || isNonNegativeSafeInteger(value.column))
  );
}

export function isOperationArguments(value: unknown): value is SerializedValue[] {
  return (
    Array.isArray(value) &&
    hasOnlyArrayDataProperties(value) &&
    value.length <= MAX_OPERATION_ARGUMENTS &&
    isBoundedOperationSerializedValue(value)
  );
}

export function isBoundedOperationSerializedValue(value: unknown): value is SerializedValue {
  interface Frame {
    readonly value: unknown;
    readonly depth: number;
  }

  const stack: Frame[] = [{ value, depth: 0 }];
  let nodes = 0;
  try {
    while (stack.length > 0) {
      const frame = stack.pop();
      if (frame === undefined) break;
      nodes += 1;
      if (nodes > MAX_OPERATION_JSON_VALUES || frame.depth > MAX_OPERATION_JSON_DEPTH) {
        return false;
      }
      if (frame.value === null || typeof frame.value === "boolean") continue;
      if (typeof frame.value === "number") {
        if (!Number.isFinite(frame.value)) return false;
        continue;
      }
      if (typeof frame.value === "string") {
        if (frame.value.length > MAX_OPERATION_JSON_STRING_LENGTH) return false;
        continue;
      }
      if (Array.isArray(frame.value)) {
        if (
          !hasOnlyArrayDataProperties(frame.value) ||
          frame.value.length > MAX_OPERATION_JSON_ARRAY_LENGTH
        ) {
          return false;
        }
        for (let index = frame.value.length - 1; index >= 0; index -= 1) {
          const descriptor = Object.getOwnPropertyDescriptor(frame.value, String(index));
          if (descriptor === undefined || !("value" in descriptor)) return false;
          stack.push({ value: descriptor.value, depth: frame.depth + 1 });
        }
        continue;
      }
      if (!isPlainRecord(frame.value) || !hasOnlyDataProperties(frame.value)) return false;
      const keys = Object.keys(frame.value);
      if (keys.length > MAX_OPERATION_JSON_OBJECT_KEYS) return false;
      for (const key of keys) {
        if (
          key.length > MAX_OPERATION_JSON_STRING_LENGTH ||
          key === "__proto__" ||
          key === "constructor" ||
          key === "prototype"
        ) {
          return false;
        }
        const descriptor = Object.getOwnPropertyDescriptor(frame.value, key);
        if (descriptor === undefined || !("value" in descriptor)) return false;
        stack.push({ value: descriptor.value, depth: frame.depth + 1 });
      }
    }
  } catch {
    return false;
  }
  return true;
}

export function sameOperationSerializedValue(
  left: SerializedValue,
  right: SerializedValue,
): boolean {
  if (left === right) return true;
  if (Array.isArray(left) || Array.isArray(right)) {
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((item, index) => {
        const other = right[index];
        return other !== undefined && sameOperationSerializedValue(item, other);
      })
    );
  }
  if (!isPlainRecord(left) || !isPlainRecord(right)) return false;
  const leftKeys = Object.keys(left).sort();
  const rightKeys = Object.keys(right).sort();
  return (
    leftKeys.length === rightKeys.length &&
    leftKeys.every((key, index) => {
      const rightKey = rightKeys[index];
      return (
        key === rightKey &&
        Object.hasOwn(right, key) &&
        sameOperationSerializedValue(left[key] as SerializedValue, right[key] as SerializedValue)
      );
    })
  );
}

export type { ComponentOperation, OperationParameterSchema, SerializedValue, SourceLocation };
