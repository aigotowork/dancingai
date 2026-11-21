export type HookSourceKind = "useState" | "useReducer" | "useMemo" | "useRef" | "unknown";

export interface HookSourceEntry {
  readonly index: number;
  readonly name?: string;
  readonly setterName?: string;
  readonly kind: HookSourceKind;
  readonly source: {
    readonly file: string;
    readonly line: number;
    readonly column: number;
  };
}

export type HookSourceMapDiagnosticCode =
  | "custom-hook-call"
  | "dynamic-hook-reference"
  | "conditional-hook-call"
  | "nested-hook-call"
  | "unsupported-hook-binding"
  | "hook-limit-exceeded"
  | "diagnostic-limit-exceeded";

export interface HookSourceMapDiagnostic {
  readonly code: HookSourceMapDiagnosticCode;
  readonly hookName?: string;
  readonly source: {
    readonly file: string;
    readonly line: number;
    readonly column: number;
  };
}

export interface ComponentHookSourceMap {
  readonly displayName: string;
  readonly source: {
    readonly file: string;
    readonly line: number;
    readonly column: number;
  };
  readonly hooks: readonly HookSourceEntry[];
  readonly diagnostics: readonly HookSourceMapDiagnostic[];
  readonly complete: boolean;
}

export interface HookComponentRegistration {
  readonly bindingName: string;
  readonly insertAt: number;
  readonly sourceMap: ComponentHookSourceMap;
}

export interface HookSourceMapRegistry {
  register(component: object, sourceMap: ComponentHookSourceMap): void;
  get(component: object): ComponentHookSourceMap | undefined;
}
