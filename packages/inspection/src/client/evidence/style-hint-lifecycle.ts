import type { StyleSourceHint } from "../../adapters/index.js";
import type { SourceLocation } from "@dancingai/inspection-contracts/values";

const MAX_USE_SITES = 10_000;
const MAX_HINTS_PER_USE_SITE = 64;
const MAX_TOTAL_HINTS = 10_000;
const MAX_DECLARATIONS_PER_HINT = 64;
const MAX_DIAGNOSTIC_MODULES = 10_000;
const MAX_DIAGNOSTICS_PER_MODULE = 64;
const MAX_TOTAL_DIAGNOSTICS = 1_024;
const MAX_TEXT_LENGTH = 256;
const MAX_SOURCE_PATH_LENGTH = 1_024;

export interface ClientStyleHintDiagnostic {
  readonly code: "DYNAMIC_CLASS_NAME" | "UNSUPPORTED_CLASS_EXPRESSION" | "STYLE_HINT_LIMIT";
  readonly message: string;
  readonly source?: SourceLocation;
}

export interface ClientStyleHintSnapshot {
  readonly generation: number;
  readonly hintsByUseSite: Readonly<Record<string, readonly StyleSourceHint[]>>;
  readonly diagnosticsByModule: Readonly<Record<string, readonly ClientStyleHintDiagnostic[]>>;
}

/** Structurally matches the development-only source published by the Vite virtual module. */
export interface ClientStyleHintSource {
  getSnapshot(): ClientStyleHintSnapshot;
  getStyleSourceHints(useSiteId: string): readonly StyleSourceHint[];
  getDiagnostics(moduleId?: string): readonly ClientStyleHintDiagnostic[];
  subscribe(listener: (snapshot: ClientStyleHintSnapshot) => void): () => void;
}

export interface ClientStyleHintLifecycle {
  getSnapshot(): ClientStyleHintSnapshot;
  getStyleSourceHints(useSiteId: string): readonly StyleSourceHint[];
  getDiagnostics(moduleId?: string): readonly ClientStyleHintDiagnostic[];
  subscribe(listener: (snapshot: ClientStyleHintSnapshot) => void): () => void;
  dispose(): unknown;
}

const EMPTY_SNAPSHOT = freezeSnapshot({
  generation: 0,
  hintsByUseSite: {},
  diagnosticsByModule: {},
});

/** Owns one copied, monotonic style-hint view and its HMR subscription. */
export function createClientStyleHintLifecycle(
  source?: ClientStyleHintSource,
): ClientStyleHintLifecycle {
  if (source === undefined) return createDisabledLifecycle();
  assertSource(source);

  let current: NormalizedSnapshot | undefined;
  let disposed = false;
  let unsubscribe: (() => void) | undefined;
  const listeners = new Set<(snapshot: ClientStyleHintSnapshot) => void>();

  try {
    unsubscribe = source.subscribe((snapshot) => {
      if (disposed) return;
      try {
        accept(snapshot, false);
      } catch {
        // A malformed HMR update cannot replace the last validated copied snapshot.
      }
    });
    if (typeof unsubscribe !== "function") {
      throw new TypeError("styleHintSource subscribe must return a function");
    }
    accept(source.getSnapshot(), true);
  } catch (error) {
    try {
      unsubscribe?.();
    } catch {
      // Preserve the source/handshake failure.
    }
    throw error;
  }

  return {
    getSnapshot() {
      return current?.snapshot ?? EMPTY_SNAPSHOT;
    },
    getStyleSourceHints(useSiteId) {
      if (disposed || !isUseSiteId(useSiteId)) return [];
      return current?.snapshot.hintsByUseSite[useSiteId] ?? [];
    },
    getDiagnostics(moduleId) {
      if (disposed) return [];
      const diagnostics = current?.snapshot.diagnosticsByModule ?? {};
      return moduleId === undefined
        ? Object.values(diagnostics).flat()
        : (diagnostics[moduleId] ?? []);
    },
    subscribe(listener) {
      if (disposed) return () => undefined;
      listeners.add(listener);
      let active = true;
      return () => {
        if (!active) return;
        active = false;
        listeners.delete(listener);
      };
    },
    dispose() {
      if (disposed) return undefined;
      disposed = true;
      current = undefined;
      listeners.clear();
      const cleanup = unsubscribe;
      unsubscribe = undefined;
      try {
        cleanup?.();
        return undefined;
      } catch (error) {
        return error;
      }
    },
  };

  function accept(value: unknown, initialRead: boolean): void {
    const candidate = normalizeSnapshot(value);
    if (current !== undefined) {
      if (candidate.snapshot.generation < current.snapshot.generation) {
        if (initialRead) return;
        throw new TypeError("style hint generation regressed");
      }
      if (candidate.snapshot.generation === current.snapshot.generation) {
        if (candidate.fingerprint !== current.fingerprint) {
          throw new TypeError("style hint generation conflicted");
        }
        return;
      }
    }
    current = candidate;
    for (const listener of [...listeners]) listener(candidate.snapshot);
  }
}

interface NormalizedSnapshot {
  readonly snapshot: ClientStyleHintSnapshot;
  readonly fingerprint: string;
}

function normalizeSnapshot(value: unknown): NormalizedSnapshot {
  if (
    !isRecord(value) ||
    !hasOnlyKeys(value, ["generation", "hintsByUseSite", "diagnosticsByModule"]) ||
    !isNonNegativeSafeInteger(value.generation) ||
    !isRecord(value.hintsByUseSite) ||
    !isRecord(value.diagnosticsByModule)
  ) {
    throw new TypeError("style hint snapshot is invalid");
  }
  const hintEntries = Object.entries(value.hintsByUseSite);
  const diagnosticEntries = Object.entries(value.diagnosticsByModule);
  if (hintEntries.length > MAX_USE_SITES || diagnosticEntries.length > MAX_DIAGNOSTIC_MODULES) {
    throw new RangeError("style hint snapshot exceeds Client bounds");
  }

  const hintsByUseSite: Record<string, readonly StyleSourceHint[]> = {};
  let totalHints = 0;
  for (const [useSiteId, hints] of hintEntries) {
    if (!isUseSiteId(useSiteId) || !Array.isArray(hints) || hints.length > MAX_HINTS_PER_USE_SITE) {
      throw new TypeError("style hint use-site entry is invalid");
    }
    totalHints += hints.length;
    if (totalHints > MAX_TOTAL_HINTS) {
      throw new RangeError("style hint snapshot contains too many hints");
    }
    hintsByUseSite[useSiteId] = Object.freeze(hints.map(normalizeHint));
  }

  const diagnosticsByModule: Record<string, readonly ClientStyleHintDiagnostic[]> = {};
  let totalDiagnostics = 0;
  for (const [moduleId, diagnostics] of diagnosticEntries) {
    if (
      !isBoundedText(moduleId, MAX_SOURCE_PATH_LENGTH) ||
      !Array.isArray(diagnostics) ||
      diagnostics.length > MAX_DIAGNOSTICS_PER_MODULE
    ) {
      throw new TypeError("style hint diagnostics entry is invalid");
    }
    totalDiagnostics += diagnostics.length;
    if (totalDiagnostics > MAX_TOTAL_DIAGNOSTICS) {
      throw new RangeError("style hint snapshot contains too many diagnostics");
    }
    diagnosticsByModule[moduleId] = Object.freeze(diagnostics.map(normalizeDiagnostic));
  }

  const snapshot = freezeSnapshot({
    generation: value.generation,
    hintsByUseSite,
    diagnosticsByModule,
  });
  return { snapshot, fingerprint: JSON.stringify(snapshot) };
}

function normalizeHint(value: unknown): StyleSourceHint {
  if (
    !isRecord(value) ||
    !hasOnlyKeys(value, ["kind", "className", "moduleName", "declarations", "source"]) ||
    (value.kind !== "tailwind" && value.kind !== "css-module") ||
    (value.className !== undefined && !isBoundedText(value.className, MAX_TEXT_LENGTH)) ||
    (value.moduleName !== undefined && !isBoundedText(value.moduleName, MAX_TEXT_LENGTH))
  ) {
    throw new TypeError("style hint is invalid");
  }
  const declarations = normalizeDeclarations(value.declarations);
  const source = value.source === undefined ? undefined : normalizeSource(value.source);
  return Object.freeze({
    kind: value.kind,
    ...(value.className === undefined ? {} : { className: value.className }),
    ...(value.moduleName === undefined ? {} : { moduleName: value.moduleName }),
    ...(declarations === undefined ? {} : { declarations }),
    ...(source === undefined ? {} : { source }),
  });
}

function normalizeDiagnostic(value: unknown): ClientStyleHintDiagnostic {
  if (
    !isRecord(value) ||
    !hasOnlyKeys(value, ["code", "message", "source"]) ||
    (value.code !== "DYNAMIC_CLASS_NAME" &&
      value.code !== "UNSUPPORTED_CLASS_EXPRESSION" &&
      value.code !== "STYLE_HINT_LIMIT") ||
    !isBoundedText(value.message, 1_024)
  ) {
    throw new TypeError("style hint diagnostic is invalid");
  }
  const source = value.source === undefined ? undefined : normalizeSource(value.source);
  return Object.freeze({
    code: value.code,
    message: value.message,
    ...(source === undefined ? {} : { source }),
  });
}

function normalizeDeclarations(value: unknown): Readonly<Record<string, string>> | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value) || Object.keys(value).length > MAX_DECLARATIONS_PER_HINT) {
    throw new TypeError("style hint declarations are invalid");
  }
  const declarations: Record<string, string> = {};
  for (const [name, declaration] of Object.entries(value)) {
    if (!isBoundedText(name, MAX_TEXT_LENGTH) || !isBoundedText(declaration, MAX_TEXT_LENGTH)) {
      throw new TypeError("style hint declaration is invalid");
    }
    declarations[name] = declaration;
  }
  return Object.freeze(declarations);
}

function normalizeSource(value: unknown): SourceLocation {
  if (
    !isRecord(value) ||
    !hasOnlyKeys(value, ["file", "line", "column"]) ||
    !isBoundedText(value.file, MAX_SOURCE_PATH_LENGTH) ||
    !isPositiveSafeInteger(value.line) ||
    (value.column !== undefined && !isNonNegativeSafeInteger(value.column))
  ) {
    throw new TypeError("style hint source is invalid");
  }
  return Object.freeze({
    file: value.file,
    line: value.line,
    ...(value.column === undefined ? {} : { column: value.column }),
  });
}

function freezeSnapshot(snapshot: ClientStyleHintSnapshot): ClientStyleHintSnapshot {
  return Object.freeze({
    generation: snapshot.generation,
    hintsByUseSite: Object.freeze({ ...snapshot.hintsByUseSite }),
    diagnosticsByModule: Object.freeze({ ...snapshot.diagnosticsByModule }),
  });
}

function createDisabledLifecycle(): ClientStyleHintLifecycle {
  return {
    getSnapshot: () => EMPTY_SNAPSHOT,
    getStyleSourceHints: () => [],
    getDiagnostics: () => [],
    subscribe: () => () => undefined,
    dispose: () => undefined,
  };
}

function assertSource(value: unknown): asserts value is ClientStyleHintSource {
  if (!isRecord(value)) throw new TypeError("styleHintSource must be an object");
  for (const name of ["getSnapshot", "getStyleSourceHints", "getDiagnostics", "subscribe"]) {
    if (typeof value[name] !== "function") {
      throw new TypeError(`styleHintSource ${name} must be callable`);
    }
  }
}

function isUseSiteId(value: string): boolean {
  return /^dus_[0-9a-f]{32}$/.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const allowed = new Set(keys);
  return Object.keys(value).every((key) => allowed.has(key));
}

function isBoundedText(value: unknown, maximum: number): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= maximum &&
    value.trim() === value &&
    !value.includes("\0")
  );
}

function isPositiveSafeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) > 0;
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}
