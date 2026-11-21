import { DEFAULT_COMPONENT_STATE_SNAPSHOT_LIMITS } from "../../core/index.js";
import type { SourceLocation } from "@dancingai/inspection-contracts/values";
import {
  type FiberLike,
  type FiberRootLike,
  findHostRoot,
  isFiberLike,
  isObjectLike,
  resolveCurrentFiberForRoot,
} from "../compatibility/react-19-1-1/FiberLayout.js";
import type { ReactFiberHandle } from "../component/ReactComponentIndexer.js";
import type { RuntimeHookKind, RuntimeHookValue } from "./HookRuntimeReader.js";
import {
  type HookSourceInfo,
  type HookStateMergeResult,
  HookStateMerger,
} from "./HookStateMerger.js";

const DEFAULT_MAX_HOOKS = 100;
const DEFAULT_MAX_DIAGNOSTICS = 100;
const MAX_SOURCE_MAP_TEXT_LENGTH = DEFAULT_COMPONENT_STATE_SNAPSHOT_LIMITS.maxStringLength;
const MAX_SOURCE_MAP_PATH_LENGTH = DEFAULT_COMPONENT_STATE_SNAPSHOT_LIMITS.maxSourcePathLength;

/** Vite-independent shape accepted from a development Hook source-map provider. */
export interface HookSourceMapEntry {
  readonly index: number;
  readonly name?: string;
  readonly kind: RuntimeHookKind;
  readonly source: SourceLocation & { readonly column: number };
}

export interface HookSourceMapDiagnostic {
  readonly code: string;
  readonly hookName?: string;
  readonly source: SourceLocation & { readonly column: number };
}

export interface HookSourceMap {
  readonly displayName: string;
  readonly source: SourceLocation & { readonly column: number };
  readonly hooks: readonly HookSourceMapEntry[];
  readonly diagnostics: readonly HookSourceMapDiagnostic[];
  readonly complete: boolean;
}

export interface HookSourceMapLookupProvider {
  get(component: object): HookSourceMap | undefined;
}

export type HookSourceMapLookup =
  | HookSourceMapLookupProvider
  | ((component: object) => HookSourceMap | undefined);

export interface HookSourceMapResolverOptions {
  readonly lookup: HookSourceMapLookup;
  readonly merger?: HookStateMerger;
  readonly maxHooks?: number;
  readonly maxDiagnostics?: number;
}

export type HookSourceMapCandidateKind =
  | "direct"
  | "memo-wrapper"
  | "memo-inner"
  | "forward-ref-wrapper"
  | "forward-ref-render";

export type HookSourceMapResolution =
  | {
      readonly status: "ok";
      readonly sourceMap: HookSourceMap;
      readonly candidate: HookSourceMapCandidateKind;
    }
  | {
      readonly status: "missing";
      readonly reason: "fiber-not-found" | "unmounted" | "source-map-not-found";
      readonly detail?: string;
    }
  | {
      readonly status: "unsupported";
      readonly reason: "unsupported-fiber-layout";
      readonly detail: string;
    }
  | {
      readonly status: "mismatch";
      readonly reason:
        | "source-map-incomplete"
        | "source-map-invalid"
        | "source-map-wrapper-mismatch";
      readonly diagnostics: readonly HookSourceMapDiagnostic[];
      readonly detail?: string;
    }
  | {
      readonly status: "error";
      readonly reason: "source-map-provider-failure";
    };

export type HookSourceMapMergeResult =
  | {
      readonly status: "ok";
      readonly candidate: HookSourceMapCandidateKind;
      readonly sourceMap: HookSourceMap;
      readonly value: HookStateMergeResult;
    }
  | Exclude<HookSourceMapResolution, { readonly status: "ok" }>;

interface Candidate {
  readonly kind: HookSourceMapCandidateKind;
  readonly value: object;
}

interface NormalizedMap {
  readonly status: "ok";
  readonly sourceMap: HookSourceMap;
}

interface InvalidMap {
  readonly status: "invalid" | "incomplete";
  readonly diagnostics: readonly HookSourceMapDiagnostic[];
  readonly detail?: string;
}

/** Resolves implementation-owned Hook maps without importing the Vite virtual module. */
export class HookSourceMapResolver {
  readonly #lookup: HookSourceMapLookup;
  readonly #merger: HookStateMerger;
  readonly #maxHooks: number;
  readonly #maxDiagnostics: number;

  constructor(options: HookSourceMapResolverOptions) {
    this.#lookup = options.lookup;
    this.#merger = options.merger ?? new HookStateMerger();
    this.#maxHooks = normalizeLimit(options.maxHooks, DEFAULT_MAX_HOOKS);
    this.#maxDiagnostics = normalizeLimit(options.maxDiagnostics, DEFAULT_MAX_DIAGNOSTICS);
  }

  resolveFromComponent(component: object): HookSourceMapResolution {
    if (!isLookupKey(component)) {
      return { status: "missing", reason: "source-map-not-found" };
    }
    return this.#resolveCandidate({ kind: "direct", value: component });
  }

  resolveFromFiber(fiber: ReactFiberHandle): HookSourceMapResolution {
    if (!isFiberLike(fiber)) return { status: "missing", reason: "fiber-not-found" };
    const tag = readDataProperty(fiber, "tag");
    if (!tag.ok || typeof tag.value !== "number") {
      return { status: "missing", reason: "fiber-not-found" };
    }

    const hostRoot = findHostRoot(fiber);
    const root = hostRoot?.stateNode;
    if (!isObjectLike(root)) return { status: "missing", reason: "unmounted" };
    const current = resolveCurrentFiberForRoot(fiber, root as FiberRootLike);
    if (current.status === "unmounted") return { status: "missing", reason: "unmounted" };
    if (current.status === "invalid") {
      return {
        status: "unsupported",
        reason: "unsupported-fiber-layout",
        detail: current.detail,
      };
    }
    if (!isSupportedHookFiberTag(current.fiber.tag)) {
      return {
        status: "unsupported",
        reason: "unsupported-fiber-layout",
        detail: "unsupported-hook-fiber-tag",
      };
    }

    const candidates = candidatesForFiber(current.fiber);
    if (candidates.status === "invalid") {
      return {
        status: "unsupported",
        reason: "unsupported-fiber-layout",
        detail: candidates.detail,
      };
    }
    let foundMap = false;
    let firstMismatch: HookSourceMapResolution | undefined;
    for (const candidate of candidates.value) {
      const lookup = this.#lookupMap(candidate.value);
      if (lookup.status === "error") return lookup;
      if (lookup.map === undefined) continue;
      foundMap = true;
      const normalized = this.#normalizeMap(lookup.map);
      if (normalized.status === "ok") {
        return {
          status: "ok",
          sourceMap: normalized.sourceMap,
          candidate: candidate.kind,
        };
      }
      firstMismatch ??= this.#mapMismatch(normalized, candidate.kind);
      if (candidate.kind === "memo-wrapper" || candidate.kind === "forward-ref-wrapper") {
        return firstMismatch;
      }
    }
    if (firstMismatch !== undefined) return firstMismatch;
    if (foundMap) {
      return {
        status: "mismatch",
        reason: "source-map-wrapper-mismatch",
        diagnostics: [],
        detail: "registered-candidates-did-not-match-a-complete-map",
      };
    }
    if (isWrapperFiberTag(current.fiber.tag)) {
      return {
        status: "mismatch",
        reason: "source-map-wrapper-mismatch",
        diagnostics: [],
        detail: "wrapper-candidate-not-registered",
      };
    }
    return { status: "missing", reason: "source-map-not-found" };
  }

  mergeFromFiber(
    fiber: ReactFiberHandle,
    runtimeValues: readonly RuntimeHookValue[],
  ): HookSourceMapMergeResult {
    const resolution = this.resolveFromFiber(fiber);
    if (resolution.status !== "ok") return resolution;
    const sourceMap: readonly HookSourceInfo[] = resolution.sourceMap.hooks.map(
      ({ index, name, kind, source }) => ({
        index,
        kind,
        source: { ...source },
        ...(name === undefined ? {} : { name }),
      }),
    );
    return {
      status: "ok",
      candidate: resolution.candidate,
      sourceMap: resolution.sourceMap,
      value: this.#merger.merge(runtimeValues, sourceMap),
    };
  }

  #resolveCandidate(candidate: Candidate): HookSourceMapResolution {
    const lookup = this.#lookupMap(candidate.value);
    if (lookup.status === "error") return lookup;
    if (lookup.map === undefined) return { status: "missing", reason: "source-map-not-found" };
    const normalized = this.#normalizeMap(lookup.map);
    if (normalized.status === "ok") {
      return { status: "ok", sourceMap: normalized.sourceMap, candidate: candidate.kind };
    }
    return this.#mapMismatch(normalized, candidate.kind);
  }

  #lookupMap(
    component: object,
  ):
    | { readonly status: "ok"; readonly map: HookSourceMap | undefined }
    | { readonly status: "error"; readonly reason: "source-map-provider-failure" } {
    try {
      const map =
        typeof this.#lookup === "function" ? this.#lookup(component) : this.#lookup.get(component);
      return { status: "ok", map };
    } catch {
      return { status: "error", reason: "source-map-provider-failure" };
    }
  }

  #normalizeMap(value: HookSourceMap): NormalizedMap | InvalidMap {
    if (!isObjectLike(value))
      return { status: "invalid", diagnostics: [], detail: "map-not-object" };
    const displayName = readDataProperty(value, "displayName");
    const source = readDataProperty(value, "source");
    const hooks = readDataProperty(value, "hooks");
    const diagnostics = readDataProperty(value, "diagnostics");
    const complete = readDataProperty(value, "complete");
    if (
      !displayName.ok ||
      typeof displayName.value !== "string" ||
      !source.ok ||
      !hooks.ok ||
      !diagnostics.ok ||
      !complete.ok ||
      typeof complete.value !== "boolean" ||
      !Array.isArray(hooks.value) ||
      !Array.isArray(diagnostics.value)
    ) {
      return { status: "invalid", diagnostics: [], detail: "map-shape-invalid" };
    }
    if (!isBoundedText(displayName.value, MAX_SOURCE_MAP_TEXT_LENGTH)) {
      return { status: "invalid", diagnostics: [], detail: "map-display-name-invalid" };
    }
    const normalizedSource = normalizeSource(source.value);
    if (normalizedSource === undefined) {
      return { status: "invalid", diagnostics: [], detail: "map-source-invalid" };
    }
    if (hooks.value.length > this.#maxHooks) {
      return { status: "invalid", diagnostics: [], detail: "hook-limit-exceeded" };
    }
    const normalizedDiagnostics = normalizeDiagnostics(diagnostics.value, this.#maxDiagnostics);
    if (normalizedDiagnostics === undefined) {
      return { status: "invalid", diagnostics: [], detail: "map-diagnostics-invalid" };
    }
    const normalizedHooks: HookSourceMapEntry[] = [];
    for (let position = 0; position < hooks.value.length; position += 1) {
      const normalizedHook = normalizeHook(hooks.value[position]);
      if (normalizedHook === undefined || normalizedHook.index !== position) {
        return {
          status: "invalid",
          diagnostics: normalizedDiagnostics,
          detail: "hook-index-order-invalid",
        };
      }
      normalizedHooks.push(normalizedHook);
    }
    const normalizedMap: HookSourceMap = {
      displayName: displayName.value,
      source: normalizedSource,
      hooks: normalizedHooks,
      diagnostics: normalizedDiagnostics,
      complete: complete.value,
    };
    if (complete.value && normalizedDiagnostics.length === 0) {
      return { status: "ok", sourceMap: normalizedMap };
    }
    return {
      status: "incomplete",
      diagnostics: normalizedDiagnostics,
      detail: complete.value ? "map-has-diagnostics" : "map-marked-incomplete",
    };
  }

  #mapMismatch(value: InvalidMap, candidate: HookSourceMapCandidateKind): HookSourceMapResolution {
    if (value.status === "incomplete") {
      return {
        status: "mismatch",
        reason: "source-map-incomplete",
        diagnostics: value.diagnostics,
        ...(value.detail === undefined ? {} : { detail: value.detail }),
      };
    }
    return {
      status: "mismatch",
      reason:
        candidate === "memo-wrapper" || candidate === "forward-ref-wrapper"
          ? "source-map-wrapper-mismatch"
          : "source-map-invalid",
      diagnostics: value.diagnostics,
      ...(value.detail === undefined ? {} : { detail: value.detail }),
    };
  }
}

function candidatesForFiber(
  fiber: FiberLike,
):
  | { readonly status: "ok"; readonly value: readonly Candidate[] }
  | { readonly status: "invalid"; readonly detail: string } {
  const tag = readDataProperty(fiber, "tag");
  const type = readDataProperty(fiber, "type");
  const elementType = readDataProperty(fiber, "elementType");
  if (!tag.ok || !type.ok || !elementType.ok) {
    return { status: "invalid", detail: "component-type-fields-unreadable" };
  }
  const candidates: Candidate[] = [];
  const add = (kind: HookSourceMapCandidateKind, value: unknown): void => {
    if (!isLookupKey(value)) return;
    if (candidates.some((candidate) => candidate.value === value)) return;
    candidates.push({ kind, value });
  };
  if (tag.value === 14) {
    add("memo-wrapper", elementType.value);
    add("memo-inner", readDataPropertyValue(elementType.value, "type"));
    add("memo-inner", type.value);
  } else if (tag.value === 11) {
    add("forward-ref-wrapper", elementType.value);
    add("forward-ref-render", readDataPropertyValue(elementType.value, "render"));
    add("forward-ref-render", type.value);
  } else {
    add("direct", type.value);
    add("direct", elementType.value);
  }
  return candidates.length === 0
    ? { status: "invalid", detail: "component-type-candidate-missing" }
    : { status: "ok", value: candidates };
}

function readDataPropertyValue(value: unknown, key: PropertyKey): unknown {
  if (!isLookupKey(value)) return undefined;
  const property = readDataProperty(value, key);
  return property.ok ? property.value : undefined;
}

function normalizeHook(value: unknown): HookSourceMapEntry | undefined {
  if (!isObjectLike(value)) return undefined;
  const index = readDataProperty(value, "index");
  const name = readOptionalDataProperty(value, "name");
  const setterName = readOptionalDataProperty(value, "setterName");
  const kind = readDataProperty(value, "kind");
  const source = readDataProperty(value, "source");
  if (
    !index.ok ||
    typeof index.value !== "number" ||
    !Number.isSafeInteger(index.value) ||
    index.value < 0 ||
    !name.ok ||
    (name.value !== undefined && !isBoundedText(name.value, MAX_SOURCE_MAP_TEXT_LENGTH)) ||
    !setterName.ok ||
    (setterName.value !== undefined &&
      !isBoundedText(setterName.value, MAX_SOURCE_MAP_TEXT_LENGTH)) ||
    !kind.ok ||
    !isRuntimeHookKind(kind.value) ||
    !source.ok
  ) {
    return undefined;
  }
  const normalizedSource = normalizeSource(source.value);
  if (normalizedSource === undefined) return undefined;
  const indexValue = index.value;
  const kindValue = kind.value;
  if (typeof indexValue !== "number" || !isRuntimeHookKind(kindValue)) return undefined;
  return {
    index: indexValue,
    kind: kindValue,
    source: normalizedSource,
    ...(name.value === undefined ? {} : { name: name.value }),
  };
}

function normalizeSource(
  value: unknown,
): (SourceLocation & { readonly column: number }) | undefined {
  if (!isObjectLike(value)) return undefined;
  const file = readDataProperty(value, "file");
  const line = readDataProperty(value, "line");
  const column = readDataProperty(value, "column");
  if (
    !file.ok ||
    !isBoundedText(file.value, MAX_SOURCE_MAP_PATH_LENGTH) ||
    !line.ok ||
    typeof line.value !== "number" ||
    !Number.isSafeInteger(line.value) ||
    line.value < 1 ||
    !column.ok ||
    typeof column.value !== "number" ||
    !Number.isSafeInteger(column.value) ||
    column.value < 0
  ) {
    return undefined;
  }
  return { file: file.value, line: line.value, column: column.value };
}

function normalizeDiagnostics(
  value: readonly unknown[],
  maxDiagnostics: number,
): readonly HookSourceMapDiagnostic[] | undefined {
  if (value.length > maxDiagnostics) return undefined;
  const result: HookSourceMapDiagnostic[] = [];
  for (const item of value) {
    if (!isObjectLike(item)) return undefined;
    const code = readDataProperty(item, "code");
    const hookName = readOptionalDataProperty(item, "hookName");
    const source = readDataProperty(item, "source");
    if (
      !code.ok ||
      !isBoundedText(code.value, MAX_SOURCE_MAP_TEXT_LENGTH) ||
      !hookName.ok ||
      (hookName.value !== undefined &&
        !isBoundedText(hookName.value, MAX_SOURCE_MAP_TEXT_LENGTH)) ||
      !source.ok
    ) {
      return undefined;
    }
    const normalizedSource = normalizeSource(source.value);
    if (normalizedSource === undefined) return undefined;
    result.push({
      code: code.value,
      source: normalizedSource,
      ...(hookName.value === undefined ? {} : { hookName: hookName.value }),
    });
  }
  return result;
}

function isRuntimeHookKind(value: unknown): value is RuntimeHookKind {
  return (
    value === "useState" ||
    value === "useReducer" ||
    value === "useMemo" ||
    value === "useRef" ||
    value === "unknown"
  );
}

function isBoundedText(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= maxLength;
}

function isSupportedHookFiberTag(tag: unknown): boolean {
  return tag === 0 || tag === 11 || tag === 14 || tag === 15;
}

function isWrapperFiberTag(tag: unknown): boolean {
  return tag === 11 || tag === 14;
}

function isLookupKey(value: unknown): value is object {
  return (typeof value === "object" && value !== null) || typeof value === "function";
}

function readDataProperty(
  value: object,
  key: PropertyKey,
): { readonly ok: true; readonly value: unknown } | { readonly ok: false } {
  try {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return descriptor !== undefined && "value" in descriptor
      ? { ok: true, value: descriptor.value }
      : { ok: false };
  } catch {
    return { ok: false };
  }
}

function readOptionalDataProperty(
  value: object,
  key: PropertyKey,
): { readonly ok: true; readonly value: unknown } | { readonly ok: false } {
  try {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor === undefined) return { ok: true, value: undefined };
    return "value" in descriptor ? { ok: true, value: descriptor.value } : { ok: false };
  } catch {
    return { ok: false };
  }
}

function normalizeLimit(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.floor(value));
}
