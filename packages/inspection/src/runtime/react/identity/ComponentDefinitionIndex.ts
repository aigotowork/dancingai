import type { DebugMeta, DebugUseSiteDefinition, SourceLocation } from "@dancingai/inspection-contracts/values";

const USE_SITE_ID_PATTERN = /^dus_[0-9a-f]{32}$/;
const MAX_DEFINITIONS = 10_000;

export interface DefinitionFacts {
  readonly useSiteId: string;
  readonly displayName: string;
  readonly source: SourceLocation;
  readonly meta?: DebugMeta;
}

export type DefinitionValidationCode =
  | "invalid-generation"
  | "invalid-definition"
  | "duplicate-definition"
  | "conflicting-definition"
  | "definition-limit-exceeded";

export class DefinitionValidationError extends Error {
  readonly code: DefinitionValidationCode;

  constructor(code: DefinitionValidationCode) {
    super(`Invalid React definition snapshot: ${code}`);
    this.name = "DefinitionValidationError";
    this.code = code;
  }
}

export class ComponentDefinitionIndex {
  readonly generation: number;
  readonly #definitions: Map<string, DefinitionFacts>;

  constructor(generation: number, definitions: readonly DebugUseSiteDefinition[]) {
    if (!isNonNegativeSafeInteger(generation)) {
      throw new DefinitionValidationError("invalid-generation");
    }
    if (definitions.length > MAX_DEFINITIONS) {
      throw new DefinitionValidationError("definition-limit-exceeded");
    }
    const indexed = new Map<string, DefinitionFacts>();
    for (const definition of definitions) {
      const normalized = normalizeDefinition(definition);
      if (indexed.has(normalized.useSiteId)) {
        const previous = indexed.get(normalized.useSiteId);
        throw new DefinitionValidationError(
          previous !== undefined && sameFacts(previous, normalized)
            ? "duplicate-definition"
            : "conflicting-definition",
        );
      }
      indexed.set(normalized.useSiteId, normalized);
    }
    this.generation = generation;
    this.#definitions = indexed;
  }

  get size(): number {
    return this.#definitions.size;
  }

  get(useSiteId: string): DefinitionFacts | undefined {
    const definition = this.#definitions.get(useSiteId);
    return definition === undefined ? undefined : cloneFacts(definition);
  }

  has(useSiteId: string): boolean {
    return this.#definitions.has(useSiteId);
  }

  clear(): void {
    this.#definitions.clear();
  }
}

export function isUseSiteId(value: unknown): value is string {
  return typeof value === "string" && USE_SITE_ID_PATTERN.test(value);
}

function normalizeDefinition(value: unknown): DefinitionFacts {
  if (!isRecord(value)) throw new DefinitionValidationError("invalid-definition");
  if (
    !hasOnlyKnownKeys(value, ["useSiteId", "displayName", "source", "meta"]) ||
    !isUseSiteId(value.useSiteId) ||
    !isBoundedString(value.displayName, 256)
  ) {
    throw new DefinitionValidationError("invalid-definition");
  }
  if (Object.hasOwn(value, "meta") && value.meta === undefined) {
    throw new DefinitionValidationError("invalid-definition");
  }
  const source = normalizeSource(value.source);
  const meta = normalizeMeta(value.meta);
  return {
    useSiteId: value.useSiteId,
    displayName: value.displayName,
    source,
    ...(meta === undefined ? {} : { meta }),
  };
}

function normalizeSource(value: unknown): SourceLocation {
  if (!isRecord(value) || !hasOnlyKnownKeys(value, ["file", "line", "column"])) {
    throw new DefinitionValidationError("invalid-definition");
  }
  if (
    !isBoundedString(value.file, 2_048) ||
    !isSafePositiveInteger(value.line) ||
    !isSafeNonNegativeInteger(value.column) ||
    value.file.includes("\\") ||
    value.file.startsWith("/") ||
    /^[A-Za-z]:/.test(value.file) ||
    value.file.split("/").some((part) => part.length === 0 || part === "." || part === "..")
  ) {
    throw new DefinitionValidationError("invalid-definition");
  }
  return { file: value.file, line: value.line, column: value.column };
}

function normalizeMeta(value: unknown): DebugMeta | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value) || !hasOnlyKnownKeys(value, ["name", "role", "domain", "tags"])) {
    throw new DefinitionValidationError("invalid-definition");
  }
  for (const key of ["name", "role", "domain", "tags"] as const) {
    if (Object.hasOwn(value, key) && value[key] === undefined) {
      throw new DefinitionValidationError("invalid-definition");
    }
  }
  const meta: DebugMeta = {};
  for (const key of ["name", "role", "domain"] as const) {
    if (value[key] !== undefined && !isBoundedString(value[key], 256)) {
      throw new DefinitionValidationError("invalid-definition");
    }
    if (value[key] !== undefined) meta[key] = value[key];
  }
  if (value.tags !== undefined) {
    if (!Array.isArray(value.tags) || value.tags.length > 32) {
      throw new DefinitionValidationError("invalid-definition");
    }
    const tags = value.tags.map((tag) => {
      if (!isBoundedString(tag, 64)) throw new DefinitionValidationError("invalid-definition");
      return tag;
    });
    if (new Set(tags).size !== tags.length) {
      throw new DefinitionValidationError("invalid-definition");
    }
    meta.tags = tags;
  }
  return Object.keys(meta).length === 0 ? undefined : meta;
}

function cloneFacts(value: DefinitionFacts): DefinitionFacts {
  return {
    useSiteId: value.useSiteId,
    displayName: value.displayName,
    source: { ...value.source },
    ...(value.meta === undefined ? {} : { meta: cloneMeta(value.meta) }),
  };
}

function cloneMeta(value: DebugMeta): DebugMeta {
  return { ...value, ...(value.tags === undefined ? {} : { tags: [...value.tags] }) };
}

function sameFacts(left: DefinitionFacts, right: DefinitionFacts): boolean {
  return (
    left.displayName === right.displayName &&
    left.source.file === right.source.file &&
    left.source.line === right.source.line &&
    left.source.column === right.source.column &&
    JSON.stringify(left.meta) === JSON.stringify(right.meta)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnlyKnownKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const known = new Set(keys);
  return Object.keys(value).every((key) => known.has(key));
}

function isBoundedString(value: unknown, max: number): value is string {
  return (
    typeof value === "string" && value.trim() === value && value.length > 0 && value.length <= max
  );
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function isSafePositiveInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) > 0;
}

function isSafeNonNegativeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}
