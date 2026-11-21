import type { DebugDefinitionSnapshot, DebugMeta, DebugUseSiteDefinition } from "@dancingai/inspection-contracts/values";

const MAX_DEFINITIONS = 10_000;

export interface NormalizedDefinitionSnapshot {
  readonly generation: number;
  readonly definitions: readonly DebugUseSiteDefinition[];
  readonly fingerprint: string;
}

export function normalizeDefinitionSnapshot(value: unknown): NormalizedDefinitionSnapshot {
  if (
    !isObject(value) ||
    !hasOnlyKnownKeys(value, ["generation", "definitions"]) ||
    !isNonNegativeSafeInteger(value.generation)
  ) {
    throw new TypeError("definition snapshot generation is invalid");
  }
  if (!Array.isArray(value.definitions) || value.definitions.length > MAX_DEFINITIONS) {
    throw new TypeError("definition snapshot definitions are invalid");
  }
  const definitions: DebugUseSiteDefinition[] = [];
  const ids = new Set<string>();
  for (const definition of value.definitions) {
    const normalized = normalizeDefinition(definition);
    if (ids.has(normalized.useSiteId)) throw new TypeError("duplicate definition use-site id");
    ids.add(normalized.useSiteId);
    definitions.push(normalized);
  }
  const frozenDefinitions = definitions.map(freezeDefinition);
  return {
    generation: value.generation,
    definitions: Object.freeze(frozenDefinitions),
    fingerprint: JSON.stringify(frozenDefinitions),
  };
}

export function toReactDefinitionSnapshot(
  snapshot: NormalizedDefinitionSnapshot,
): DebugDefinitionSnapshot {
  return { generation: snapshot.generation, definitions: snapshot.definitions };
}

function normalizeDefinition(value: unknown): DebugUseSiteDefinition {
  if (!isObject(value)) throw new TypeError("definition is invalid");
  if (
    !hasOnlyKnownKeys(value, ["useSiteId", "displayName", "source", "meta"]) ||
    !isUseSiteId(value.useSiteId) ||
    !isBoundedString(value.displayName, 256) ||
    !isObject(value.source) ||
    !hasOnlyKnownKeys(value.source, ["file", "line", "column"]) ||
    !isBoundedString(value.source.file, 2_048) ||
    !isPositiveSafeInteger(value.source.line) ||
    !isNonNegativeSafeInteger(value.source.column) ||
    !isNormalizedSourcePath(value.source.file) ||
    (Object.hasOwn(value, "meta") && value.meta === undefined)
  ) {
    throw new TypeError("definition is invalid");
  }
  const normalizedMeta = value.meta === undefined ? undefined : normalizeMeta(value.meta);
  return {
    useSiteId: value.useSiteId,
    displayName: value.displayName,
    source: {
      file: value.source.file,
      line: value.source.line,
      column: value.source.column,
    },
    ...(normalizedMeta === undefined ? {} : { meta: normalizedMeta }),
  };
}

function normalizeMeta(value: unknown): DebugMeta {
  if (!isObject(value) || !hasOnlyKnownKeys(value, ["name", "role", "domain", "tags"])) {
    throw new TypeError("definition metadata is invalid");
  }
  const meta: DebugMeta = {};
  for (const key of ["name", "role", "domain"] as const) {
    if (Object.hasOwn(value, key) && value[key] === undefined) {
      throw new TypeError("definition metadata is invalid");
    }
    if (value[key] !== undefined) {
      if (!isBoundedString(value[key], 256)) throw new TypeError("definition metadata is invalid");
      meta[key] = value[key];
    }
  }
  if (value.tags !== undefined) {
    if (
      !Array.isArray(value.tags) ||
      value.tags.length > 32 ||
      value.tags.some((tag) => !isBoundedString(tag, 64)) ||
      new Set(value.tags).size !== value.tags.length
    ) {
      throw new TypeError("definition metadata is invalid");
    }
    meta.tags = [...value.tags];
  } else if (Object.hasOwn(value, "tags")) {
    throw new TypeError("definition metadata is invalid");
  }
  return meta;
}

function freezeDefinition(definition: DebugUseSiteDefinition): DebugUseSiteDefinition {
  const source = Object.freeze({ ...definition.source });
  const tags =
    definition.meta?.tags === undefined
      ? undefined
      : (Object.freeze([...definition.meta.tags]) as unknown as string[]);
  const meta =
    definition.meta === undefined
      ? undefined
      : Object.freeze({
          ...definition.meta,
          ...(tags === undefined ? {} : { tags }),
        });
  return Object.freeze({
    useSiteId: definition.useSiteId,
    displayName: definition.displayName,
    source,
    ...(meta === undefined ? {} : { meta }),
  });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUseSiteId(value: unknown): value is string {
  return typeof value === "string" && /^dus_[0-9a-f]{32}$/.test(value);
}

function isNormalizedSourcePath(value: string): boolean {
  return (
    !value.includes("\\") &&
    !value.startsWith("/") &&
    !/^[A-Za-z]:/.test(value) &&
    value.split("/").every((part) => part.length > 0 && part !== "." && part !== "..")
  );
}

function hasOnlyKnownKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const known = new Set(keys);
  return Object.keys(value).every((key) => known.has(key));
}

function isBoundedString(value: unknown, max: number): value is string {
  return (
    typeof value === "string" && value.length > 0 && value.length <= max && value.trim() === value
  );
}

function isPositiveSafeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) > 0;
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}
