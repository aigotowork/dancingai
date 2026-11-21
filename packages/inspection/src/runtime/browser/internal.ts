import type { SerializedValue, TimelineRecord, TimelineRecordType } from "@dancingai/inspection-contracts/values";
import type { CollectorSink } from "./contracts.js";

export const DEFAULT_LIMITS = {
  message: 512,
  name: 128,
  stack: 4096,
  url: 2048,
  method: 32,
  statusText: 256,
  errorMessage: 512,
  text: 256,
  key: 32,
  targetId: 128,
  detailDepth: 3,
  detailEntries: 24,
  detailArray: 16,
} as const;

export interface CollectorLimits {
  readonly message?: number;
  readonly name?: number;
  readonly stack?: number;
  readonly url?: number;
  readonly method?: number;
  readonly statusText?: number;
  readonly errorMessage?: number;
  readonly text?: number;
  readonly key?: number;
  readonly targetId?: number;
  readonly detailDepth?: number;
  readonly detailEntries?: number;
  readonly detailArray?: number;
}

export type RecordIdFactory = (kind: string) => string;
export type Clock = () => number;
export type DiagnosticSink = (error: unknown, context: string) => void;

let sequence = 0;

export function defaultIdFactory(kind: string): string {
  sequence += 1;
  return `${kind}_${sequence.toString(36)}`;
}

export function bounded(value: string, max: number): string {
  if (value.length <= max) return value;
  return `${value.slice(0, Math.max(0, max - 1))}…`;
}

export function redactText(value: string): string {
  return value
    .replace(/\b(Bearer)\s+[^\s,;]+/gi, "$1 [Redacted]")
    .replace(
      /\b(authorization|cookie|password|secret|token|api[-_]?key)=([^&\s,;]+)/gi,
      "$1=[Redacted]",
    );
}

export function normalizeLimits(limits?: CollectorLimits): Required<CollectorLimits> {
  return {
    message: positiveLimit(limits?.message, DEFAULT_LIMITS.message),
    name: positiveLimit(limits?.name, DEFAULT_LIMITS.name),
    stack: positiveLimit(limits?.stack, DEFAULT_LIMITS.stack),
    url: positiveLimit(limits?.url, DEFAULT_LIMITS.url),
    method: positiveLimit(limits?.method, DEFAULT_LIMITS.method),
    statusText: positiveLimit(limits?.statusText, DEFAULT_LIMITS.statusText),
    errorMessage: positiveLimit(limits?.errorMessage, DEFAULT_LIMITS.errorMessage),
    text: positiveLimit(limits?.text, DEFAULT_LIMITS.text),
    key: positiveLimit(limits?.key, DEFAULT_LIMITS.key),
    targetId: positiveLimit(limits?.targetId, DEFAULT_LIMITS.targetId),
    detailDepth: positiveLimit(limits?.detailDepth, DEFAULT_LIMITS.detailDepth),
    detailEntries: positiveLimit(limits?.detailEntries, DEFAULT_LIMITS.detailEntries),
    detailArray: positiveLimit(limits?.detailArray, DEFAULT_LIMITS.detailArray),
  };
}

function positiveLimit(value: number | undefined, fallback: number): number {
  return value === undefined || !Number.isFinite(value) || value < 1 ? fallback : Math.floor(value);
}

const REDACTED_KEYS =
  /(^|[-_])(authorization|cookie|password|secret|token|api[-_]?key|body|value)([-_]|$)/i;

export function toSerialized(
  value: unknown,
  limits: Required<CollectorLimits>,
  depth = 0,
  seen = new WeakSet<object>(),
): SerializedValue {
  if (value === null) return null;
  if (typeof value === "string") return bounded(redactText(value), limits.text);
  if (typeof value === "boolean" || typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "bigint") return bounded(`${value.toString()}n`, limits.text);
  if (typeof value === "function" || typeof value === "symbol" || typeof value === "undefined") {
    return { unavailable: "unsupported-value" };
  }
  if (depth >= limits.detailDepth) return { unavailable: "depth-limit" };
  if (typeof value !== "object") return { unavailable: "unsupported-value" };
  if (seen.has(value)) return { unavailable: "circular-value" };
  seen.add(value);

  if (Array.isArray(value)) {
    const items: SerializedValue[] = [];
    for (const item of value.slice(0, limits.detailArray)) {
      items.push(toSerialized(item, limits, depth + 1, seen));
    }
    if (value.length > limits.detailArray) items.push({ unavailable: "array-truncated" });
    seen.delete(value);
    return items;
  }

  const output: { [key: string]: SerializedValue } = {};
  let count = 0;
  for (const key of Object.keys(value)) {
    if (count >= limits.detailEntries) {
      output.unavailable = "object-truncated";
      break;
    }
    if (REDACTED_KEYS.test(key)) {
      output[key] = "[Redacted]";
      count += 1;
      continue;
    }
    let property: unknown;
    try {
      property = (value as Record<string, unknown>)[key];
    } catch {
      output[key] = { unavailable: "property-unavailable" };
      count += 1;
      continue;
    }
    output[key] = toSerialized(property, limits, depth + 1, seen);
    count += 1;
  }
  seen.delete(value);
  return output;
}

export function cloneAndFreeze<T>(value: T): T {
  if (value === null || typeof value !== "object") return value;
  const object = value as object;
  for (const key of Reflect.ownKeys(object)) {
    const descriptor = Object.getOwnPropertyDescriptor(object, key);
    if (descriptor?.value !== null && typeof descriptor?.value === "object") {
      cloneAndFreeze(descriptor.value);
    }
  }
  return Object.freeze(value);
}

export function emitSafely<T>(
  sink: CollectorSink<T> | undefined,
  value: T,
  diagnostics: DiagnosticReporter,
): void {
  if (sink === undefined) return;
  try {
    sink.emit(value);
  } catch (error) {
    diagnostics.report(error, "sink.emit");
  }
}

export class DiagnosticReporter {
  #sink: DiagnosticSink | undefined;
  #reporting = false;

  constructor(sink?: DiagnosticSink) {
    this.#sink = sink;
  }

  report(error: unknown, context: string): void {
    if (this.#reporting || this.#sink === undefined) return;
    this.#reporting = true;
    try {
      this.#sink(error, context);
    } catch {
      // Diagnostics are intentionally non-recursive and cannot affect the host path.
    } finally {
      this.#reporting = false;
    }
  }
}

export function emitTimeline(
  sink: CollectorSink<Readonly<TimelineRecord>> | undefined,
  record: {
    readonly id: string;
    readonly type: TimelineRecordType;
    readonly componentId?: string;
    readonly timestamp: number;
  },
  payload: SerializedValue,
  diagnostics: DiagnosticReporter,
): void {
  emitSafely(
    sink,
    cloneAndFreeze({
      id: record.id,
      type: record.type,
      ...(record.componentId === undefined ? {} : { componentId: record.componentId }),
      timestamp: record.timestamp,
      payload,
    }),
    diagnostics,
  );
}

export function sanitizeUrl(input: unknown, max: number, base?: string): string {
  if (input === undefined || input === null) return "[unavailable]";
  let raw: string;
  try {
    if (typeof input === "string") raw = input;
    else if (input instanceof URL) raw = input.href;
    else if (typeof input === "object" && input !== null && "url" in input)
      raw = String((input as { url: unknown }).url);
    else raw = String(input);
  } catch {
    return "[unavailable]";
  }
  try {
    const url = new URL(raw, base);
    for (const key of [...url.searchParams.keys()]) {
      if (REDACTED_KEYS.test(key)) url.searchParams.set(key, "[Redacted]");
    }
    return bounded(url.href, max);
  } catch {
    return bounded(redactText(raw), max);
  }
}

export function sanitizeMethod(input: unknown, max: number): string {
  const value = typeof input === "string" ? input : "GET";
  return bounded(value.trim().toUpperCase() || "GET", max);
}

export function errorMessage(error: unknown, max: number): string {
  if (error instanceof Error)
    return bounded(redactText(error.message || error.name || "Error"), max);
  if (typeof error === "object" && error !== null) {
    try {
      const message = (error as { message?: unknown }).message;
      if (typeof message === "string") return bounded(redactText(message), max);
    } catch {
      return "[unavailable]";
    }
  }
  try {
    return bounded(redactText(String(error)), max);
  } catch {
    return "[unavailable]";
  }
}

export function safeComponentId(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length === 0) return undefined;
  return bounded(value, 256);
}
