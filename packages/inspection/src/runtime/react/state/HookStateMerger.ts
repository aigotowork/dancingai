import type { NamedHookState, SourceLocation } from "@dancingai/inspection-contracts/values";
import type { RuntimeHookKind, RuntimeHookValue } from "./HookRuntimeReader.js";

export interface HookSourceInfo {
  index: number;
  name?: string;
  kind?: RuntimeHookKind;
  source?: SourceLocation;
}

export type HookStateMergeDiagnosticCode =
  | "invalid-runtime-index"
  | "duplicate-runtime-index"
  | "invalid-source-index"
  | "duplicate-source-index"
  | "runtime-limit-exceeded"
  | "source-limit-exceeded"
  | "missing-source-info"
  | "missing-runtime-value";

export interface HookStateMergeDiagnostic {
  code: HookStateMergeDiagnosticCode;
  index?: number;
}

export interface HookStateMergeResult {
  hooks: readonly NamedHookState[];
  diagnostics: readonly HookStateMergeDiagnostic[];
  complete: boolean;
}

export interface HookStateMergerOptions {
  maxHooks?: number;
}

function isValidIndex(index: number): boolean {
  return Number.isSafeInteger(index) && index >= 0;
}

function normalizeLimit(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return 100;
  return Math.max(0, Math.floor(value));
}

/** Version-independent merge of lazy runtime values and build-time Hook metadata. */
export class HookStateMerger {
  readonly #maxHooks: number;

  constructor(options: HookStateMergerOptions = {}) {
    this.#maxHooks = normalizeLimit(options.maxHooks);
  }

  merge(
    runtimeValues: readonly RuntimeHookValue[],
    sourceMap: readonly HookSourceInfo[],
  ): HookStateMergeResult {
    const diagnostics: HookStateMergeDiagnostic[] = [];
    const runtimeByIndex = new Map<number, RuntimeHookValue>();
    const sourceByIndex = new Map<number, HookSourceInfo>();

    if (runtimeValues.length > this.#maxHooks) {
      diagnostics.push({ code: "runtime-limit-exceeded" });
    }
    if (sourceMap.length > this.#maxHooks) {
      diagnostics.push({ code: "source-limit-exceeded" });
    }

    for (const runtime of runtimeValues.slice(0, this.#maxHooks)) {
      if (!isValidIndex(runtime.index)) {
        diagnostics.push({ code: "invalid-runtime-index" });
      } else if (runtimeByIndex.has(runtime.index)) {
        diagnostics.push({ code: "duplicate-runtime-index", index: runtime.index });
      } else {
        runtimeByIndex.set(runtime.index, runtime);
      }
    }

    for (const source of sourceMap.slice(0, this.#maxHooks)) {
      if (!isValidIndex(source.index)) {
        diagnostics.push({ code: "invalid-source-index" });
      } else if (sourceByIndex.has(source.index)) {
        diagnostics.push({ code: "duplicate-source-index", index: source.index });
      } else {
        sourceByIndex.set(source.index, source);
      }
    }

    const hooks = [...runtimeByIndex.entries()]
      .sort(([left], [right]) => left - right)
      .map(([index, runtime]): NamedHookState => {
        const source = sourceByIndex.get(index);
        if (!source) diagnostics.push({ code: "missing-source-info", index });
        return {
          index,
          value: runtime.preview,
          kind: source?.kind ?? runtime.kind ?? "unknown",
          ...(source?.name === undefined ? {} : { name: source.name }),
          ...(source?.source === undefined ? {} : { source: { ...source.source } }),
        };
      });

    for (const index of [...sourceByIndex.keys()].sort((left, right) => left - right)) {
      if (!runtimeByIndex.has(index)) {
        diagnostics.push({ code: "missing-runtime-value", index });
      }
    }

    return { hooks, diagnostics, complete: diagnostics.length === 0 };
  }
}
