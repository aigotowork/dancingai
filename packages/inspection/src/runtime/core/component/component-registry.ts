import type { ComponentIndexRecord, ComponentUseSiteId, SourceLocation } from "@dancingai/inspection-contracts/values";
import {
  buildRegistryState,
  type ComponentIndexReplaceResult,
  type ComponentIndexSnapshotInput,
  cloneComponentIndexRecord,
  cloneSourceLocation,
  compareComponentRecords,
  createInitialRegistryState,
  DEFAULT_COMPONENT_SNAPSHOT_RECORD_LIMIT,
  type RegistryState,
  readSnapshotGeneration,
} from "./component-index-snapshot.js";
import { isMountedComponentId } from "./mounted-component-id.js";

export const DEFAULT_COMPONENT_QUERY_LIMIT = 50;
export const MAX_COMPONENT_QUERY_LIMIT = 200;

export interface ComponentRegistryOptions {
  /** Narrow test-only hook for validating record-limit failures without large fixtures. */
  readonly recordLimit?: number;
}

export interface ComponentSearchQuery {
  readonly cursor?: string | null;
  readonly text?: string;
  readonly hasState?: boolean;
  readonly hasOperations?: boolean;
  readonly hasVisualWarning?: boolean;
  readonly limit?: number;
}

export interface PageSnapshotOptions {
  readonly cursor?: string | null;
  readonly depth?: 1;
  readonly limit?: number;
}

export interface PageSnapshot {
  readonly nextCursor?: string | null;
  readonly components: ComponentIndexRecord[];
  readonly capturedAt: number;
  readonly truncated: boolean;
}

export interface ComponentDiveOptions {
  readonly cursor?: string | null;
  readonly limit?: number;
}

export type ComponentDiveResult =
  | {
      readonly status: "found";
      readonly nextCursor?: string | null;
      readonly componentId: string;
      readonly children: ComponentIndexRecord[];
      readonly truncated: boolean;
    }
  | { readonly status: "not-found"; readonly componentId: string };

export interface ComponentSearchResult {
  readonly nextCursor?: string | null;
  readonly components: ComponentIndexRecord[];
  readonly truncated: boolean;
}

export type ComponentSummaryResult =
  | { readonly status: "found"; readonly component: ComponentIndexRecord }
  | { readonly status: "not-found"; readonly componentId: string };

export type ComponentSourceResult =
  | {
      readonly status: "with-source";
      readonly componentId: string;
      readonly useSiteId: ComponentUseSiteId;
      readonly source: SourceLocation;
    }
  | {
      readonly status: "without-source";
      readonly componentId: string;
      readonly useSiteId: ComponentUseSiteId;
    }
  | { readonly status: "not-found"; readonly componentId: string };

export type ComponentQueryInputErrorCode =
  | "invalid-cursor"
  | "stale-cursor"
  | "invalid-component-id"
  | "invalid-depth"
  | "invalid-limit"
  | "invalid-search-query"
  | "invalid-search-text";

export class ComponentQueryInputError extends Error {
  readonly code: ComponentQueryInputErrorCode;

  constructor(code: ComponentQueryInputErrorCode) {
    super(`Invalid component query input: ${code}`);
    this.name = "ComponentQueryInputError";
    this.code = code;
  }
}

export class ComponentRegistry {
  #state: RegistryState = createInitialRegistryState();
  readonly #recordLimit: number;

  constructor(options: ComponentRegistryOptions = {}) {
    const recordLimit = options.recordLimit ?? DEFAULT_COMPONENT_SNAPSHOT_RECORD_LIMIT;
    if (
      !isPositiveSafeInteger(recordLimit) ||
      recordLimit > DEFAULT_COMPONENT_SNAPSHOT_RECORD_LIMIT
    ) {
      throw new RangeError("Component registry recordLimit must be a positive safe integer");
    }
    this.#recordLimit = recordLimit;
  }

  get generation(): number {
    return this.#state.generation;
  }

  get size(): number {
    return this.#state.recordsById.size;
  }

  replaceAll(snapshot: ComponentIndexSnapshotInput): ComponentIndexReplaceResult {
    const state = this.#state;
    const generation = readSnapshotGeneration(snapshot);
    if (generation <= state.generation) {
      return { status: "stale", generation, currentGeneration: state.generation };
    }

    const candidate = buildRegistryState(snapshot, this.#recordLimit);
    let removedCount = 0;
    for (const id of state.recordsById.keys()) {
      if (!candidate.recordsById.has(id)) removedCount += 1;
    }
    this.#state = candidate;
    return {
      status: "committed",
      generation: candidate.generation,
      previousGeneration: state.generation,
      componentCount: candidate.recordsById.size,
      removedCount,
    };
  }

  getPageSnapshot(options?: PageSnapshotOptions): PageSnapshot {
    const limit = readPageOptions(options);
    const state = this.#state;
    const result = boundedRecords(state.rootIds.map((id) => state.recordsById.get(id)), limit,
      pageRequest(options?.cursor, state.generation, ["roots"]));
    return { components: result.records, capturedAt: state.capturedAt, truncated: result.truncated,
      ...pageCursor(result) };
  }

  diveIntoComponent(componentId: string, options?: ComponentDiveOptions): ComponentDiveResult {
    assertComponentId(componentId);
    const limit = readDiveOptions(options);
    const state = this.#state;
    const record = state.recordsById.get(componentId);
    if (record === undefined) return { status: "not-found", componentId };
    const result = boundedRecords(
      record.childrenIds.map((childId) => state.recordsById.get(childId)),
      limit, pageRequest(options?.cursor, state.generation, ["children", componentId]),
    );
    return { status: "found", componentId, children: result.records, truncated: result.truncated, ...pageCursor(result) };
  }

  searchComponents(query?: ComponentSearchQuery): ComponentSearchResult {
    const normalizedQuery = readSearchQuery(query);
    const state = this.#state;
    const eligible = [...state.recordsById.values()]
      .filter((record) => matchesSearch(record, normalizedQuery))
      .sort(compareComponentRecords);
    const result = boundedRecords(eligible, normalizedQuery.limit, pageRequest(query?.cursor, state.generation, ["search", normalizedQuery.text, normalizedQuery.hasState, normalizedQuery.hasOperations, normalizedQuery.hasVisualWarning]));
    return { components: result.records, truncated: result.truncated, ...pageCursor(result) };
  }

  getComponentSummary(componentId: string): ComponentSummaryResult {
    assertComponentId(componentId);
    const state = this.#state;
    const component = state.recordsById.get(componentId);
    return component === undefined
      ? { status: "not-found", componentId }
      : { status: "found", component: cloneComponentIndexRecord(component) };
  }

  getComponentSource(componentId: string): ComponentSourceResult {
    assertComponentId(componentId);
    const state = this.#state;
    const component = state.recordsById.get(componentId);
    if (component === undefined) return { status: "not-found", componentId };
    if (component.source === undefined) {
      return { status: "without-source", componentId, useSiteId: component.useSiteId };
    }
    return {
      status: "with-source",
      componentId,
      useSiteId: component.useSiteId,
      source: cloneSourceLocation(component.source),
    };
  }
}

interface QueryPage { offset: number; prefix: string }
function pageRequest(cursor: string | null | undefined, generation: number, scope: unknown[]): QueryPage | undefined {
  if (cursor === undefined) return undefined;
  const prefix = `${generation}:${encodeURIComponent(JSON.stringify(scope))}:`;
  if (cursor === null) return { offset: 0, prefix };
  if (typeof cursor !== "string" || cursor.length > 2048) throw new ComponentQueryInputError("invalid-cursor");
  if (!cursor.startsWith(prefix)) throw new ComponentQueryInputError("stale-cursor");
  const tail = cursor.slice(prefix.length), offset = Number(tail);
  if (!/^[1-9][0-9]*$/.test(tail) || !Number.isSafeInteger(offset) || offset > 10_000)
    throw new ComponentQueryInputError("invalid-cursor");
  return { offset, prefix };
}
function pageCursor(result: { nextCursor?: string | null }): { nextCursor?: string | null } {
  return result.nextCursor === undefined ? {} : { nextCursor: result.nextCursor };
}
function boundedRecords(
  values: Iterable<ComponentIndexRecord | undefined>,
  limit: number,
  page?: QueryPage,
): { records: ComponentIndexRecord[]; truncated: boolean; nextCursor?: string | null } {
  const records = [...values].filter((record): record is ComponentIndexRecord => record !== undefined);
  const offset = page?.offset ?? 0;
  if (offset > records.length) throw new ComponentQueryInputError("invalid-cursor");
  const end = offset + limit, truncated = end < records.length;
  return {
    records: records.slice(offset, end).map(cloneComponentIndexRecord), truncated,
    ...(page ? { nextCursor: truncated ? `${page.prefix}${end}` : null } : {}),
  };
}

function readPageOptions(value: PageSnapshotOptions | undefined): number {
  if (value === undefined) return DEFAULT_COMPONENT_QUERY_LIMIT;
  if (!isRecord(value) || !hasOnlyKnownKeys(value, ["depth", "limit", "cursor"])) {
    throw new ComponentQueryInputError("invalid-depth");
  }
  if (hasOwn(value, "depth") && (value.depth === undefined || value.depth !== 1)) {
    throw new ComponentQueryInputError("invalid-depth");
  }
  if (hasOwn(value, "limit") && value.limit === undefined) {
    throw new ComponentQueryInputError("invalid-limit");
  }
  return readLimit(value.limit);
}

function readDiveOptions(value: ComponentDiveOptions | undefined): number {
  if (value === undefined) return DEFAULT_COMPONENT_QUERY_LIMIT;
  if (!isRecord(value) || !hasOnlyKnownKeys(value, ["limit", "cursor"])) {
    throw new ComponentQueryInputError("invalid-limit");
  }
  if (hasOwn(value, "limit") && value.limit === undefined) {
    throw new ComponentQueryInputError("invalid-limit");
  }
  return readLimit(value.limit);
}

interface NormalizedSearchQuery {
  readonly text: string;
  readonly hasState: boolean | undefined;
  readonly hasOperations: boolean | undefined;
  readonly hasVisualWarning: boolean | undefined;
  readonly limit: number;
}

function readSearchQuery(value: ComponentSearchQuery | undefined): NormalizedSearchQuery {
  if (value === undefined) {
    return {
      text: "",
      hasState: undefined,
      hasOperations: undefined,
      hasVisualWarning: undefined,
      limit: 50,
    };
  }
  if (
    !isRecord(value) ||
    !hasOnlyKnownKeys(value, ["text", "hasState", "hasOperations", "hasVisualWarning", "limit", "cursor"])
  ) {
    throw new ComponentQueryInputError("invalid-search-query");
  }
  let text = "";
  if (hasOwn(value, "text")) {
    if (typeof value.text !== "string") throw new ComponentQueryInputError("invalid-search-text");
    text = value.text.trim();
    if (text.length === 0 || text.length > 256) {
      throw new ComponentQueryInputError("invalid-search-text");
    }
  }
  for (const key of ["hasState", "hasOperations", "hasVisualWarning"] as const) {
    if (hasOwn(value, key) && typeof value[key] !== "boolean") {
      throw new ComponentQueryInputError("invalid-search-query");
    }
  }
  if (hasOwn(value, "limit") && value.limit === undefined) {
    throw new ComponentQueryInputError("invalid-limit");
  }
  return {
    text: text.toLowerCase(),
    hasState: value.hasState as boolean | undefined,
    hasOperations: value.hasOperations as boolean | undefined,
    hasVisualWarning: value.hasVisualWarning as boolean | undefined,
    limit: readLimit(value.limit),
  };
}

function matchesSearch(record: ComponentIndexRecord, query: NormalizedSearchQuery): boolean {
  if (query.hasState !== undefined && Boolean(record.flags.hasState) !== query.hasState)
    return false;
  if (
    query.hasOperations !== undefined &&
    Boolean(record.flags.hasOperations) !== query.hasOperations
  )
    return false;
  if (
    query.hasVisualWarning !== undefined &&
    Boolean(record.flags.hasVisualWarning) !== query.hasVisualWarning
  )
    return false;
  if (query.text.length === 0) return true;
  return [record.displayName, record.meta?.name, record.meta?.role, record.meta?.domain]
    .filter((value): value is string => value !== undefined)
    .some((value) => value.toLowerCase().includes(query.text));
}

function readLimit(value: unknown): number {
  if (value === undefined) return DEFAULT_COMPONENT_QUERY_LIMIT;
  if (!isPositiveSafeInteger(value) || value > MAX_COMPONENT_QUERY_LIMIT) {
    throw new ComponentQueryInputError("invalid-limit");
  }
  return value;
}

function assertComponentId(value: unknown): asserts value is string {
  if (!isMountedComponentId(value)) {
    throw new ComponentQueryInputError("invalid-component-id");
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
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

function isPositiveSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}
