import type {
  SerializedMarker,
  SerializedRecord,
  SerializedValue,
} from "./contracts/serialized-value.js";

const DEFAULT_REDACT_KEYS = [
  /password/i,
  /passcode/i,
  /secret/i,
  /token/i,
  /api[-_]?key/i,
  /authorization/i,
  /cookie/i,
];

const DEFAULT_MAX_DEPTH = 4;
const DEFAULT_MAX_ARRAY_LENGTH = 50;
const DEFAULT_MAX_OBJECT_KEYS = 50;
const DEFAULT_MAX_STRING_LENGTH = 2_000;
const DEFAULT_MAX_TOTAL_NODES = 500;

export interface SafeSerializeOptions {
  maxDepth?: number;
  maxArrayLength?: number;
  maxObjectKeys?: number;
  maxStringLength?: number;
  maxTotalNodes?: number;
  redactKeys?: readonly RegExp[];
}

interface ResolvedOptions {
  maxDepth: number;
  maxArrayLength: number;
  maxObjectKeys: number;
  maxStringLength: number;
  maxTotalNodes: number;
  redactKeys: readonly RegExp[];
}

function normalizeLimit(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.floor(value));
}

function isDomLike(value: object): boolean {
  try {
    const nodeType = Reflect.get(value, "nodeType");
    const nodeName = Reflect.get(value, "nodeName");
    return typeof nodeType === "number" && typeof nodeName === "string";
  } catch {
    return false;
  }
}

function isPlainObject(value: object): boolean {
  try {
    const prototype = Object.getPrototypeOf(value);
    if (prototype === null || prototype === Object.prototype) return true;
    return Object.getPrototypeOf(prototype) === null;
  } catch {
    return false;
  }
}

function normalizeRedactKeys(input: readonly RegExp[] | undefined): readonly RegExp[] {
  let patterns: readonly RegExp[] = DEFAULT_REDACT_KEYS;
  try {
    if (input !== undefined) patterns = Array.isArray(input) ? input : DEFAULT_REDACT_KEYS;
  } catch {
    patterns = [];
  }

  const normalized: RegExp[] = [];
  for (const pattern of patterns) {
    try {
      normalized.push(new RegExp(pattern.source, pattern.flags.replace(/[gy]/g, "")));
    } catch {
      // Ignore malformed runtime option values without failing serialization.
    }
  }
  return normalized;
}

export function safeSerialize(value: unknown, options: SafeSerializeOptions = {}): SerializedValue {
  const resolved: ResolvedOptions = {
    maxDepth: normalizeLimit(options.maxDepth, DEFAULT_MAX_DEPTH),
    maxArrayLength: normalizeLimit(options.maxArrayLength, DEFAULT_MAX_ARRAY_LENGTH),
    maxObjectKeys: normalizeLimit(options.maxObjectKeys, DEFAULT_MAX_OBJECT_KEYS),
    maxStringLength: normalizeLimit(options.maxStringLength, DEFAULT_MAX_STRING_LENGTH),
    maxTotalNodes: normalizeLimit(options.maxTotalNodes, DEFAULT_MAX_TOTAL_NODES),
    redactKeys: normalizeRedactKeys(options.redactKeys),
  };
  const ancestors = new WeakSet<object>();
  let remainingNodes = resolved.maxTotalNodes;

  function truncateString(current: string): string {
    return current.length > resolved.maxStringLength
      ? `${current.slice(0, resolved.maxStringLength)}...[truncated]`
      : current;
  }

  function special(
    type: Exclude<SerializedMarker["$type"], "error" | "record">,
    current?: string,
  ): SerializedMarker {
    return current === undefined
      ? ({ $type: type } as SerializedMarker)
      : ({ $type: type, value: truncateString(current) } as SerializedMarker);
  }

  function shouldRedact(key: string): boolean {
    for (const pattern of resolved.redactKeys) {
      if (pattern.test(key)) return true;
    }
    return false;
  }

  function readProperty(current: object, key: PropertyKey, depth: number): SerializedValue {
    try {
      return visit(Reflect.get(current, key), depth);
    } catch {
      return special("unreadable");
    }
  }

  function setResultProperty(
    result: Record<string, SerializedValue>,
    key: string,
    current: SerializedValue,
  ): void {
    Object.defineProperty(result, key, {
      configurable: true,
      enumerable: true,
      value: current,
      writable: true,
    });
  }

  function isSpecial(value: SerializedValue, type: SerializedMarker["$type"]): boolean {
    return (
      typeof value === "object" && value !== null && !Array.isArray(value) && value.$type === type
    );
  }

  function visitValue(current: unknown, depth: number): SerializedValue {
    if (current === null || typeof current === "boolean" || typeof current === "number") {
      if (typeof current === "number" && !Number.isFinite(current)) {
        return special("number", String(current));
      }
      if (typeof current === "number" && Object.is(current, -0)) return 0;
      return current;
    }
    if (typeof current === "string") {
      return truncateString(current);
    }
    if (typeof current === "undefined") return special("undefined");
    if (typeof current === "bigint") return special("bigint", current.toString());
    if (typeof current === "symbol") return special("symbol", current.description);
    if (typeof current === "function") {
      const name: unknown = Object.getOwnPropertyDescriptor(current, "name")?.value;
      return special("function", typeof name === "string" && name ? name : "anonymous");
    }
    if (typeof current !== "object") return special("unsupported");
    if (isDomLike(current)) return special("dom-node");
    if (current instanceof Date) {
      return special(
        "date",
        Number.isNaN(current.getTime()) ? "Invalid Date" : current.toISOString(),
      );
    }
    if (current instanceof RegExp) return special("regexp", current.toString());
    if (current instanceof Error) {
      return {
        $type: "error",
        message: readProperty(current, "message", depth + 1),
        name: readProperty(current, "name", depth + 1),
      };
    }
    if (!Array.isArray(current) && !isPlainObject(current)) return special("unsupported");
    if (depth >= resolved.maxDepth) return special("max-depth");
    if (ancestors.has(current)) return special("circular");

    ancestors.add(current);
    try {
      if (Array.isArray(current)) {
        const length = Reflect.get(current, "length");
        if (typeof length !== "number" || !Number.isSafeInteger(length) || length < 0) {
          return special("unreadable");
        }

        const result: SerializedValue[] = [];
        const itemCount = Math.min(length, resolved.maxArrayLength);
        for (let index = 0; index < itemCount; index += 1) {
          if (remainingNodes <= 0) {
            result.push(special("max-total"));
            break;
          }
          const serialized = readProperty(current, index, depth + 1);
          result.push(serialized);
          if (remainingNodes <= 0 && index + 1 < itemCount && !isSpecial(serialized, "max-total")) {
            result.push(special("max-total"));
            break;
          }
        }
        if (remainingNodes > 0 && result.length === itemCount && length > itemCount) {
          result.push(special("truncated", `${length - resolved.maxArrayLength} items`));
        }
        return result;
      }

      const keys = Object.keys(current).sort();
      const keyLimit = Math.min(keys.length, resolved.maxObjectKeys);
      const usesReservedKey = keys.includes("$type") || keys.includes("$truncated");
      if (usesReservedKey) {
        const entries: { key: string; value: SerializedValue }[] = [];
        for (const key of keys.slice(0, keyLimit)) {
          if (remainingNodes <= 0) break;
          const serialized = shouldRedact(key)
            ? special("redacted")
            : readProperty(current, key, depth + 1);
          entries.push({ key, value: serialized });
          if (remainingNodes <= 0) break;
        }
        return {
          $type: "record",
          entries,
          ...(entries.length < keys.length
            ? {
                truncated:
                  remainingNodes <= 0
                    ? ({ $type: "max-total" } as const)
                    : `${keys.length - entries.length} keys`,
              }
            : {}),
        };
      }

      const result: Record<string, SerializedValue> = {};
      let processed = 0;
      for (const key of keys.slice(0, keyLimit)) {
        if (remainingNodes <= 0) break;
        const serialized = shouldRedact(key)
          ? special("redacted")
          : readProperty(current, key, depth + 1);
        setResultProperty(result, key, serialized);
        processed += 1;
        if (remainingNodes <= 0) break;
      }
      if (processed < keys.length) {
        setResultProperty(
          result,
          "$truncated",
          remainingNodes <= 0 ? special("max-total") : `${keys.length - processed} keys`,
        );
      }
      return result as SerializedRecord;
    } finally {
      ancestors.delete(current);
    }
  }

  function visit(current: unknown, depth: number): SerializedValue {
    if (remainingNodes <= 0) return special("max-total");
    remainingNodes -= 1;
    try {
      return visitValue(current, depth);
    } catch {
      return special("unreadable");
    }
  }

  return visit(value, 0);
}
