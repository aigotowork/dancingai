import type { SourceLocation } from "@dancingai/inspection-contracts/values";

export type StyleHintKind = "tailwind" | "css-module";

export interface StyleSourceHint {
  readonly kind: StyleHintKind;
  readonly className?: string;
  readonly moduleName?: string;
  readonly declarations?: Readonly<Record<string, string>>;
  readonly source?: SourceLocation;
}

export interface StyleHintDiagnostic {
  readonly code: "DYNAMIC_CLASS_NAME" | "UNSUPPORTED_CLASS_EXPRESSION" | "STYLE_HINT_LIMIT";
  readonly message: string;
  readonly source?: SourceLocation;
}

export interface StyleHintUseSitePayload {
  readonly useSiteId: string;
  readonly hints: readonly StyleSourceHint[];
}

export interface StyleHintModulePayload {
  readonly moduleId: string;
  readonly moduleRevision: string;
  readonly useSites: readonly StyleHintUseSitePayload[];
  readonly diagnostics?: readonly StyleHintDiagnostic[];
}

export interface StyleHintSnapshot {
  readonly generation: number;
  readonly hintsByUseSite: Readonly<Record<string, readonly StyleSourceHint[]>>;
  readonly diagnosticsByModule: Readonly<Record<string, readonly StyleHintDiagnostic[]>>;
}

export interface StyleHintSource {
  readonly getSnapshot: () => StyleHintSnapshot;
  readonly getStyleSourceHints: (useSiteId: string) => readonly StyleSourceHint[];
  readonly getDiagnostics: (moduleId?: string) => readonly StyleHintDiagnostic[];
  readonly subscribe: (listener: (snapshot: StyleHintSnapshot) => void) => () => void;
}

export interface StyleHintRegistry {
  register(payload: StyleHintModulePayload): void;
  remove(moduleId: string): void;
  getSnapshot(): StyleHintSnapshot;
  getStyleSourceHints(useSiteId: string): readonly StyleSourceHint[];
  getDiagnostics(moduleId?: string): readonly StyleHintDiagnostic[];
  subscribe(listener: (snapshot: StyleHintSnapshot) => void): () => void;
}
