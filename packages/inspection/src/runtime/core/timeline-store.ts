/** @aiPurpose Retain bounded immutable timeline records and serve summary and append-order reads. */
import { createId, type SerializedValue, type TimelineRecord, type TimelineRecordType } from "@dancingai/inspection-contracts/values";
import type { TimelineReadRequest, TimelineReadResult } from "./timeline-read.js";
import { cloneAndValidateSerializedValue, DEFAULT_COMPONENT_STATE_SNAPSHOT_LIMITS } from "./state/state-snapshot.js";

export const DEFAULT_TIMELINE_LIMIT = 100;
export const MAX_TIMELINE_LIMIT = 1_000;
export const DEFAULT_TIMELINE_QUERY_LIMIT = 50;
export const MAX_TIMELINE_QUERY_LIMIT = 200;
const MAX_TIMELINE_TEXT_LENGTH = 256;
// Inline network evidence uses a finite payload budget; other Timeline values keep state-preview limits.
const MAX_NETWORK_PAYLOAD_BYTES = 65_536;

const TIMELINE_TYPES: readonly TimelineRecordType[] = [
  "interaction",
  "operation",
  "state_snapshot",
  "visual_snapshot",
  "network",
  "error",
  "issue_created",
];

export interface TimelineFilter {
  readonly componentId?: string;
  readonly type?: TimelineRecordType;
  readonly since?: number;
  readonly until?: number;
  readonly limit?: number;
}

export interface TimelineQueryResult {
  readonly records: readonly TimelineRecord[];
  readonly truncated: boolean;
  readonly partial: boolean;
  readonly evicted: number;
  readonly disposed: boolean;
}

export type TimelineAppendResult =
  | { readonly status: "appended"; readonly record: TimelineRecord; readonly evicted: number }
  | { readonly status: "disposed"; readonly recordId: string };

export type TimelineStoreResult =
  | { readonly status: "found"; readonly record: TimelineRecord }
  | { readonly status: "not-found"; readonly recordId: string }
  | { readonly status: "disposed"; readonly recordId: string };

export interface TimelineStoreOptions {
  readonly limit?: number;
}

export type TimelineInputErrorCode =
  | "invalid-record"
  | "invalid-id"
  | "invalid-type"
  | "invalid-component-id"
  | "invalid-timestamp"
  | "invalid-payload"
  | "invalid-filter"
  | "invalid-limit"
  | "invalid-time-range"
  | "duplicate-id";

export class TimelineInputError extends Error {
  readonly code: TimelineInputErrorCode;

  constructor(code: TimelineInputErrorCode) {
    super(`Invalid timeline input: ${code}`);
    this.name = "TimelineInputError";
    this.code = code;
  }
}

interface TimelineEntry {
  readonly sequence: number;
  readonly record: TimelineRecord;
}

/** Bounded immutable retention for producer-owned Shared timeline records. */
export class TimelineStore {
  readonly #limit: number;
  readonly #entries: TimelineEntry[] = [];
  #sequence = 0;
  #sourceId = createId("timeline");
  #evicted = 0;
  #disposed = false;

  constructor(options: TimelineStoreOptions = {}) {
    this.#limit = readStoreLimit(options.limit);
  }

  get limit(): number {
    return this.#limit;
  }

  get size(): number {
    return this.#entries.length;
  }

  get disposed(): boolean {
    return this.#disposed;
  }

  append(record: TimelineRecord): TimelineAppendResult {
    const normalized = cloneTimelineRecord(record);
    if (this.#disposed) return { status: "disposed", recordId: normalized.id };
    if (this.#entries.some(({ record: current }) => current.id === normalized.id)) {
      throw new TimelineInputError("duplicate-id");
    }
    const entry: TimelineEntry = { sequence: ++this.#sequence, record: normalized };
    this.#entries.push(entry);
    let evicted = 0;
    while (this.#entries.length > this.#limit) {
      this.#entries.shift();
      evicted += 1;
    }
    this.#evicted += evicted;
    return { status: "appended", record: cloneTimelineRecord(normalized), evicted };
  }

  /** Alias used by injected collector sinks. */
  emit(record: TimelineRecord): TimelineAppendResult {
    return this.append(record);
  }

  recent(filter?: TimelineFilter): TimelineQueryResult {
    const normalized = readFilter(filter);
    const matching = this.#entries
      .filter(({ record }) => matches(record, normalized))
      .sort((left, right) =>
        right.record.timestamp === left.record.timestamp
          ? right.sequence - left.sequence
          : right.record.timestamp - left.record.timestamp,
      );
    return {
      records: matching.slice(0, normalized.limit).map(({ record }) => cloneTimelineRecord(record)),
      truncated: matching.length > normalized.limit,
      partial: this.#evicted > 0,
      evicted: this.#evicted,
      disposed: this.#disposed,
    };
  }

  getRecent(filter?: TimelineFilter): TimelineQueryResult {
    return this.recent(filter);
  }

  /** Read one fixed prefix in append order; no provider is invoked. */
  read(request: TimelineReadRequest = {}): TimelineReadResult {
    if (!isPlainRecord(request) || !hasOnlyKnownKeys(request, ["cursor", "type", "componentId", "limit"]))
      throw new TimelineInputError("invalid-filter");
    assertDataProperties(request);
    assertNoUndefinedOptionalFields(request, ["cursor", "type", "componentId", "limit"]);
    const { cursor, ...filter } = request;
    const normalized = readFilter(filter);
    if (this.#disposed) return { status: "unavailable", reason: "disposed" };
    if (cursor !== undefined) {
      if (!isPlainRecord(cursor) || !hasOnlyKnownKeys(cursor, ["sourceId", "afterSequence", "throughSequence"]))
        return { status: "unavailable", reason: "invalid-cursor" };
      assertDataProperties(cursor);
      assertNoUndefinedOptionalFields(cursor, ["throughSequence"]);
    }
    if (cursor !== undefined && cursor.sourceId !== this.#sourceId)
      return { status: "unavailable", reason: "source-changed" };
    const after = cursor?.afterSequence ?? 0;
    const through = cursor?.throughSequence ?? this.#sequence;
    if (!isTimestamp(after) || !isTimestamp(through) || after > through || through > this.#sequence)
      return { status: "unavailable", reason: "invalid-cursor" };
    const matching = this.#entries.filter(({ sequence, record }) =>
      sequence > after && sequence <= through && matches(record, normalized));
    const entries = matching.slice(0, normalized.limit).map(({ sequence, record }) =>
      ({ sequence, record: cloneTimelineRecord(record) }));
    return {
      status: "read", sourceId: this.#sourceId, afterSequence: after, throughSequence: through,
      oldestRetainedSequence: this.#entries[0]?.sequence ?? this.#sequence + 1,
      evicted: this.#evicted, entries,
      nextCursor: matching.length > entries.length
        ? { sourceId: this.#sourceId, afterSequence: entries[entries.length - 1]!.sequence, throughSequence: through }
        : null,
    };
  }

  get(recordId: string): TimelineStoreResult {
    const id = readText(recordId, "invalid-id");
    if (this.#disposed) return { status: "disposed", recordId: id };
    const entry = this.#entries.find(({ record }) => record.id === id);
    if (entry === undefined) return { status: "not-found", recordId: id };
    return { status: "found", record: cloneTimelineRecord(entry.record) };
  }

  clear(): number {
    const removed = this.#entries.length;
    this.#entries.length = 0;
    this.#evicted = 0;
    this.#sequence = 0;
    this.#sourceId = createId("timeline");
    return removed;
  }

  dispose(): void {
    this.clear();
    this.#disposed = true;
  }
}

export function cloneTimelineRecord(value: unknown): TimelineRecord {
  if (
    !isPlainRecord(value) ||
    !hasOnlyKnownKeys(value, ["id", "type", "componentId", "timestamp", "payload"])
  ) {
    throw new TimelineInputError("invalid-record");
  }
  assertDataProperties(value);
  assertNoUndefinedOptionalFields(value, ["componentId"]);
  const id = readText(value.id, "invalid-id");
  if (
    typeof value.type !== "string" ||
    !TIMELINE_TYPES.includes(value.type as TimelineRecordType)
  ) {
    throw new TimelineInputError("invalid-type");
  }
  const componentId =
    value.componentId === undefined
      ? undefined
      : readText(value.componentId, "invalid-component-id");
  let payload: SerializedValue;
  try {
    payload = cloneAndValidateSerializedValue(value.payload, value.type === "network"
      ? { ...DEFAULT_COMPONENT_STATE_SNAPSHOT_LIMITS, maxStringLength: MAX_NETWORK_PAYLOAD_BYTES }
      : DEFAULT_COMPONENT_STATE_SNAPSHOT_LIMITS);
    if (value.type === "network" && new TextEncoder().encode(JSON.stringify(payload)).length > MAX_NETWORK_PAYLOAD_BYTES)
      throw new TimelineInputError("invalid-payload");
  } catch {
    throw new TimelineInputError("invalid-payload");
  }
  if (!isTimestamp(value.timestamp)) throw new TimelineInputError("invalid-timestamp");
  return {
    id,
    type: value.type as TimelineRecordType,
    ...(componentId === undefined ? {} : { componentId }),
    timestamp: value.timestamp,
    payload,
  };
}

function readStoreLimit(value: unknown): number {
  if (value === undefined) return DEFAULT_TIMELINE_LIMIT;
  if (!isPositiveSafeInteger(value) || value > MAX_TIMELINE_LIMIT) {
    throw new RangeError(`Timeline limit must be between 1 and ${MAX_TIMELINE_LIMIT}`);
  }
  return value;
}

interface NormalizedTimelineFilter {
  readonly componentId?: string;
  readonly type?: TimelineRecordType;
  readonly since?: number;
  readonly until?: number;
  readonly limit: number;
}

function readFilter(value: TimelineFilter | undefined): NormalizedTimelineFilter {
  if (value !== undefined) {
    if (
      !isPlainRecord(value) ||
      !hasOnlyKnownKeys(value, ["componentId", "type", "since", "until", "limit"])
    ) {
      throw new TimelineInputError("invalid-filter");
    }
    assertDataProperties(value);
    assertNoUndefinedOptionalFields(value, ["componentId", "type", "since", "until", "limit"]);
  }
  const filter: TimelineFilter = value ?? {};
  const componentId =
    filter.componentId === undefined
      ? undefined
      : readText(filter.componentId, "invalid-component-id");
  const type = filter.type;
  if (type !== undefined && !TIMELINE_TYPES.includes(type as TimelineRecordType)) {
    throw new TimelineInputError("invalid-type");
  }
  const since = filter.since;
  const until = filter.until;
  if (since !== undefined && !isTimestamp(since)) throw new TimelineInputError("invalid-filter");
  if (until !== undefined && !isTimestamp(until)) throw new TimelineInputError("invalid-filter");
  if (since !== undefined && until !== undefined && since > until) {
    throw new TimelineInputError("invalid-time-range");
  }
  const limit = readQueryLimit(filter.limit);
  return {
    ...(componentId === undefined ? {} : { componentId }),
    ...(type === undefined ? {} : { type }),
    ...(since === undefined ? {} : { since }),
    ...(until === undefined ? {} : { until }),
    limit,
  };
}

function readQueryLimit(value: unknown): number {
  if (value === undefined) return DEFAULT_TIMELINE_QUERY_LIMIT;
  if (!isPositiveSafeInteger(value) || value > MAX_TIMELINE_QUERY_LIMIT) {
    throw new TimelineInputError("invalid-limit");
  }
  return value;
}

function matches(record: TimelineRecord, filter: TimelineFilter): boolean {
  return (
    (filter.componentId === undefined || record.componentId === filter.componentId) &&
    (filter.type === undefined || record.type === filter.type) &&
    (filter.since === undefined || record.timestamp >= filter.since) &&
    (filter.until === undefined || record.timestamp <= filter.until)
  );
}

function readText(value: unknown, code: "invalid-id" | "invalid-component-id"): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_TIMELINE_TEXT_LENGTH ||
    value.trim() !== value ||
    value.includes("\0")
  ) {
    throw new TimelineInputError(code);
  }
  return value;
}

function isTimestamp(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isPositiveSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function hasOnlyKnownKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function assertNoUndefinedOptionalFields(
  value: Record<string, unknown>,
  keys: readonly string[],
): void {
  for (const key of keys)
    if (Object.hasOwn(value, key) && value[key] === undefined)
      throw new TimelineInputError("invalid-record");
}

function assertDataProperties(value: Record<string, unknown>): void {
  for (const key of Object.keys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor === undefined || !("value" in descriptor)) {
      throw new TimelineInputError("invalid-record");
    }
  }
}
