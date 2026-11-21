import type {
  ComponentFlags,
  ComponentIndexRecord,
  ComponentInstanceId,
  ComponentUseSiteId,
  DebugMeta,
  SourceLocation,
} from "@dancingai/inspection-contracts/values";
import { isMountedComponentId } from "./mounted-component-id.js";
import { isComponentLocator } from "@dancingai/inspection-contracts/values";

export const DEFAULT_COMPONENT_SNAPSHOT_RECORD_LIMIT = 10_000;

export interface ComponentIndexSnapshotInput {
  readonly generation: number;
  readonly capturedAt: number;
  readonly records: readonly ComponentIndexRecord[];
}

export type ComponentIndexReplaceResult =
  | {
      readonly status: "committed";
      readonly generation: number;
      readonly previousGeneration: number;
      readonly componentCount: number;
      readonly removedCount: number;
    }
  | {
      readonly status: "stale";
      readonly generation: number;
      readonly currentGeneration: number;
    };

export type ComponentIndexSnapshotErrorCode =
  | "invalid-generation"
  | "invalid-captured-at"
  | "record-limit-exceeded"
  | "invalid-record"
  | "invalid-use-site-id"
  | "identity-collision"
  | "conflicting-use-site-definition"
  | "duplicate-id"
  | "missing-parent"
  | "missing-child"
  | "inconsistent-relation"
  | "cycle";

export class ComponentIndexSnapshotError extends Error {
  readonly code: ComponentIndexSnapshotErrorCode;
  readonly componentId?: string;

  constructor(code: ComponentIndexSnapshotErrorCode, componentId?: string) {
    super(
      componentId === undefined
        ? `Invalid component index snapshot: ${code}`
        : `Invalid component index snapshot: ${code} (${componentId})`,
    );
    this.name = "ComponentIndexSnapshotError";
    this.code = code;
    if (componentId !== undefined) this.componentId = componentId;
  }
}

export interface RegistryState {
  readonly generation: number;
  readonly capturedAt: number;
  readonly recordsById: ReadonlyMap<ComponentInstanceId, ComponentIndexRecord>;
  readonly rootIds: readonly ComponentInstanceId[];
}

interface DefinitionFacts {
  readonly displayName: string;
  readonly source: SourceLocation | undefined;
  readonly meta: DebugMeta | undefined;
}

const FLAG_KEYS = [
  "hasDebugMeta",
  "hasState",
  "hasOperations",
  "hasError",
  "hasNetwork",
  "hasVisualWarning",
] as const;
const META_KEYS = ["name", "role", "domain", "tags"] as const;
const SOURCE_KEYS = ["file", "line", "column"] as const;
const OPTIONAL_RECORD_KEYS = ["meta", "source", "parentId", "locator"] as const;
const USE_SITE_ID_PATTERN = /^dus_[0-9a-f]{32}$/;

export function createInitialRegistryState(): RegistryState {
  return { generation: 0, capturedAt: 0, recordsById: new Map(), rootIds: [] };
}

export function readSnapshotGeneration(snapshot: unknown): number {
  if (
    !isRecord(snapshot) ||
    !hasOwn(snapshot, "generation") ||
    !isPositiveSafeInteger(snapshot.generation)
  ) {
    throw new ComponentIndexSnapshotError("invalid-generation");
  }
  return snapshot.generation;
}

export function buildRegistryState(
  snapshot: unknown,
  recordLimit = DEFAULT_COMPONENT_SNAPSHOT_RECORD_LIMIT,
): RegistryState {
  const generation = readSnapshotGeneration(snapshot);
  if (!isPositiveSafeInteger(recordLimit)) {
    throw new RangeError("Component snapshot record limit must be a positive safe integer");
  }
  if (!isRecord(snapshot)) {
    throw new ComponentIndexSnapshotError("invalid-record");
  }
  if (!hasOwn(snapshot, "capturedAt") || !isNonNegativeSafeInteger(snapshot.capturedAt)) {
    throw new ComponentIndexSnapshotError("invalid-captured-at");
  }
  if (!hasOwn(snapshot, "records") || !Array.isArray(snapshot.records)) {
    throw new ComponentIndexSnapshotError("invalid-record");
  }
  if (snapshot.records.length > recordLimit) {
    throw new ComponentIndexSnapshotError("record-limit-exceeded");
  }

  const recordsById = new Map<ComponentInstanceId, ComponentIndexRecord>();
  const definitionsByUseSite = new Map<ComponentUseSiteId, DefinitionFacts>();

  for (const value of snapshot.records) {
    const record = normalizeRecord(value);
    if (recordsById.has(record.id)) {
      throw new ComponentIndexSnapshotError("duplicate-id", record.id);
    }

    const facts: DefinitionFacts = {
      displayName: record.displayName,
      source: record.source,
      meta: record.meta,
    };
    const existingFacts = definitionsByUseSite.get(record.useSiteId);
    if (existingFacts === undefined) {
      definitionsByUseSite.set(record.useSiteId, facts);
    } else if (!sameDefinitionFacts(existingFacts, facts)) {
      throw new ComponentIndexSnapshotError("conflicting-use-site-definition", record.id);
    }
    recordsById.set(record.id, record);
  }

  validateRelations(recordsById);
  validateAcyclic(recordsById);

  const orderedIds = [...recordsById.keys()];
  for (const id of orderedIds) {
    const record = recordsById.get(id);
    if (record === undefined) continue;
    const childRecords = record.childrenIds
      .map((childId) => recordsById.get(childId))
      .filter((child): child is ComponentIndexRecord => child !== undefined)
      .sort(compareRecords);
    record.childrenIds = childRecords.map((child) => child.id);
  }

  const rootIds = [...recordsById.values()]
    .filter((record) => record.parentId === undefined)
    .sort(compareRecords)
    .map((record) => record.id);

  return {
    generation,
    capturedAt: snapshot.capturedAt,
    recordsById,
    rootIds,
  };
}

export function cloneComponentIndexRecord(record: ComponentIndexRecord): ComponentIndexRecord {
  const clone: ComponentIndexRecord = {
    id: record.id,
    useSiteId: record.useSiteId,
    displayName: record.displayName,
    childrenIds: [...record.childrenIds],
    flags: copyFlags(record.flags),
    lastSeenAt: record.lastSeenAt,
  };
  if (record.meta !== undefined) clone.meta = copyMeta(record.meta);
  if (record.locator !== undefined) clone.locator = { version: 1, path: [...record.locator.path] };
  if (record.source !== undefined) clone.source = copySource(record.source);
  if (record.parentId !== undefined) clone.parentId = record.parentId;
  return clone;
}

export function cloneSourceLocation(source: SourceLocation): SourceLocation {
  return copySource(source);
}

export function compareComponentRecords(
  left: ComponentIndexRecord,
  right: ComponentIndexRecord,
): number {
  return compareRecords(left, right);
}

function normalizeRecord(value: unknown): ComponentIndexRecord {
  if (!isRecord(value)) throw new ComponentIndexSnapshotError("invalid-record");
  assertNoUndefinedOptionalFields(value, OPTIONAL_RECORD_KEYS);

  const id = readRecordId(value.id);
  const useSiteId = readUseSiteId(value.useSiteId, id);
  if (id === useSiteId) {
    throw new ComponentIndexSnapshotError("identity-collision", id);
  }
  const displayName = readCanonicalString(value.displayName, 256, "invalid-record", id);
  const childrenIds = normalizeChildren(value.childrenIds, id);
  const flags = normalizeFlags(value.flags, id);
  const meta = normalizeMeta(value.meta, id);
  const source = normalizeSource(value.source, id);
  const parentId = value.parentId === undefined ? undefined : readReferenceId(value.parentId, id);

  if (!isNonNegativeSafeInteger(value.lastSeenAt)) {
    throw new ComponentIndexSnapshotError("invalid-record", id);
  }

  const record: ComponentIndexRecord = {
    id,
    useSiteId,
    displayName,
    childrenIds,
    flags,
    lastSeenAt: value.lastSeenAt,
  };
  if (meta !== undefined) record.meta = meta;
  if (value.locator !== undefined) {
    if (!isComponentLocator(value.locator)) throw new ComponentIndexSnapshotError("invalid-record", id);
    record.locator = { version: 1, path: [...value.locator.path] };
  }
  if (source !== undefined) record.source = source;
  if (parentId !== undefined) record.parentId = parentId;
  return record;
}

function normalizeChildren(
  value: unknown,
  componentId: ComponentInstanceId,
): ComponentInstanceId[] {
  if (!Array.isArray(value)) throw new ComponentIndexSnapshotError("invalid-record", componentId);
  const ids = new Set<ComponentInstanceId>();
  for (const child of value) {
    const childId = readReferenceId(child, componentId);
    if (childId === componentId) {
      throw new ComponentIndexSnapshotError("inconsistent-relation", componentId);
    }
    if (ids.has(childId)) {
      throw new ComponentIndexSnapshotError("inconsistent-relation", componentId);
    }
    ids.add(childId);
  }
  return [...ids];
}

function normalizeFlags(value: unknown, componentId: string): ComponentFlags {
  if (!isRecord(value) || !hasOnlyKnownKeys(value, FLAG_KEYS)) {
    throw new ComponentIndexSnapshotError("invalid-record", componentId);
  }
  const flags: ComponentFlags = {};
  for (const key of FLAG_KEYS) {
    if (!hasOwn(value, key)) continue;
    if (typeof value[key] !== "boolean") {
      throw new ComponentIndexSnapshotError("invalid-record", componentId);
    }
    flags[key] = value[key] as boolean;
  }
  return flags;
}

function normalizeMeta(value: unknown, componentId: string): DebugMeta | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value) || !hasOnlyKnownKeys(value, META_KEYS)) {
    throw new ComponentIndexSnapshotError("invalid-record", componentId);
  }
  assertNoUndefinedOptionalFields(value, META_KEYS, componentId);

  const meta: DebugMeta = {};
  for (const key of ["name", "role", "domain"] as const) {
    if (!hasOwn(value, key)) continue;
    meta[key] = readCanonicalString(value[key], 256, "invalid-record", componentId);
  }
  if (hasOwn(value, "tags")) {
    if (!Array.isArray(value.tags) || value.tags.length > 32) {
      throw new ComponentIndexSnapshotError("invalid-record", componentId);
    }
    const tags = value.tags.map((tag) =>
      readCanonicalString(tag, 64, "invalid-record", componentId),
    );
    if (new Set(tags).size !== tags.length) {
      throw new ComponentIndexSnapshotError("invalid-record", componentId);
    }
    meta.tags = tags;
  }
  return meta;
}

function normalizeSource(value: unknown, componentId: string): SourceLocation | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value) || !hasOnlyKnownKeys(value, SOURCE_KEYS)) {
    throw new ComponentIndexSnapshotError("invalid-record", componentId);
  }
  assertNoUndefinedOptionalFields(value, SOURCE_KEYS, componentId);
  if (!hasOwn(value, "file") || !hasOwn(value, "line")) {
    throw new ComponentIndexSnapshotError("invalid-record", componentId);
  }

  const file = readSourceFile(value.file, componentId);
  if (!isPositiveSafeInteger(value.line)) {
    throw new ComponentIndexSnapshotError("invalid-record", componentId);
  }
  const source: SourceLocation = { file, line: value.line };
  if (hasOwn(value, "column")) {
    if (!isNonNegativeSafeInteger(value.column)) {
      throw new ComponentIndexSnapshotError("invalid-record", componentId);
    }
    source.column = value.column;
  }
  return source;
}

function validateRelations(
  recordsById: ReadonlyMap<ComponentInstanceId, ComponentIndexRecord>,
): void {
  for (const record of recordsById.values()) {
    if (record.parentId !== undefined) {
      const parent = recordsById.get(record.parentId);
      if (parent === undefined) {
        throw new ComponentIndexSnapshotError("missing-parent", record.id);
      }
      if (!parent.childrenIds.includes(record.id)) {
        throw new ComponentIndexSnapshotError("inconsistent-relation", record.id);
      }
    }
    for (const childId of record.childrenIds) {
      const child = recordsById.get(childId);
      if (child === undefined) {
        throw new ComponentIndexSnapshotError("missing-child", record.id);
      }
      if (child.parentId !== record.id) {
        throw new ComponentIndexSnapshotError("inconsistent-relation", child.id);
      }
    }
  }
}

function validateAcyclic(
  recordsById: ReadonlyMap<ComponentInstanceId, ComponentIndexRecord>,
): void {
  const completed = new Set<ComponentInstanceId>();
  for (const record of recordsById.values()) {
    if (completed.has(record.id)) continue;
    const path = new Set<ComponentInstanceId>();
    let current: ComponentIndexRecord | undefined = record;
    while (current !== undefined) {
      if (path.has(current.id)) {
        throw new ComponentIndexSnapshotError("cycle", current.id);
      }
      if (completed.has(current.id)) break;
      path.add(current.id);
      current = current.parentId === undefined ? undefined : recordsById.get(current.parentId);
    }
    for (const id of path) completed.add(id);
  }
}

function sameDefinitionFacts(left: DefinitionFacts, right: DefinitionFacts): boolean {
  return (
    left.displayName === right.displayName &&
    sameSource(left.source, right.source) &&
    sameMeta(left.meta, right.meta)
  );
}

function sameSource(left: SourceLocation | undefined, right: SourceLocation | undefined): boolean {
  return (
    left === right ||
    (left !== undefined &&
      right !== undefined &&
      left.file === right.file &&
      left.line === right.line &&
      left.column === right.column &&
      hasOwn(left, "column") === hasOwn(right, "column"))
  );
}

function sameMeta(left: DebugMeta | undefined, right: DebugMeta | undefined): boolean {
  if (left === right) return true;
  if (left === undefined || right === undefined) return false;
  for (const key of ["name", "role", "domain"] as const) {
    if (hasOwn(left, key) !== hasOwn(right, key) || left[key] !== right[key]) return false;
  }
  if (hasOwn(left, "tags") !== hasOwn(right, "tags")) return false;
  const leftTags = left.tags;
  const rightTags = right.tags;
  if (leftTags === undefined || rightTags === undefined) return leftTags === rightTags;
  return (
    leftTags.length === rightTags.length && leftTags.every((tag, index) => tag === rightTags[index])
  );
}

function readUseSiteId(value: unknown, componentId: string): ComponentUseSiteId {
  if (typeof value !== "string" || !USE_SITE_ID_PATTERN.test(value)) {
    throw new ComponentIndexSnapshotError("invalid-use-site-id", componentId);
  }
  return value;
}

function readInstanceId(
  value: unknown,
  code: "invalid-record" | "inconsistent-relation",
  componentId?: string,
): ComponentInstanceId {
  if (!isMountedComponentId(value)) {
    throw new ComponentIndexSnapshotError(code, componentId);
  }
  return value;
}

function readRecordId(value: unknown): ComponentInstanceId {
  if (typeof value === "string" && value.startsWith("dus_")) {
    throw new ComponentIndexSnapshotError("identity-collision", value);
  }
  return readInstanceId(value, "invalid-record");
}

function readReferenceId(value: unknown, componentId: string): ComponentInstanceId {
  return readInstanceId(value, "invalid-record", componentId);
}

function readSourceFile(value: unknown, componentId: string): string {
  const file = readCanonicalString(value, 2_048, "invalid-record", componentId);
  if (
    file.includes("\0") ||
    file.includes("\\") ||
    file.startsWith("/") ||
    /^[a-zA-Z]:/.test(file) ||
    file.split("/").some((segment) => segment.length === 0 || segment === "." || segment === "..")
  ) {
    throw new ComponentIndexSnapshotError("invalid-record", componentId);
  }
  return file;
}

function readCanonicalString(
  value: unknown,
  maxLength: number,
  code: "invalid-record" | "inconsistent-relation",
  componentId?: string,
): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > maxLength ||
    value.trim() !== value
  ) {
    throw new ComponentIndexSnapshotError(code, componentId);
  }
  return value;
}

function copyFlags(flags: ComponentFlags): ComponentFlags {
  const copy: ComponentFlags = {};
  for (const key of FLAG_KEYS) {
    if (flags[key] !== undefined) copy[key] = flags[key];
  }
  return copy;
}

function copyMeta(meta: DebugMeta): DebugMeta {
  const copy: DebugMeta = {};
  for (const key of ["name", "role", "domain"] as const) {
    if (meta[key] !== undefined) copy[key] = meta[key];
  }
  if (meta.tags !== undefined) copy.tags = [...meta.tags];
  return copy;
}

function copySource(source: SourceLocation): SourceLocation {
  const copy: SourceLocation = { file: source.file, line: source.line };
  if (source.column !== undefined) copy.column = source.column;
  return copy;
}

function compareRecords(left: ComponentIndexRecord, right: ComponentIndexRecord): number {
  return compareStrings(left.displayName, right.displayName) || compareStrings(left.id, right.id);
}

function compareStrings(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

function assertNoUndefinedOptionalFields(
  value: Record<string, unknown>,
  keys: readonly string[],
  componentId?: string,
): void {
  for (const key of keys) {
    if (hasOwn(value, key) && value[key] === undefined) {
      throw new ComponentIndexSnapshotError("invalid-record", componentId);
    }
  }
}

function hasOnlyKnownKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function hasOwn(value: object, key: PropertyKey): boolean {
  return Object.hasOwn(value, key);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function isPositiveSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
