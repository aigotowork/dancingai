export const STYLE_ATTRIBUTION_LIMITS = {
  maxRequestedProperties: 32,
  maxSources: 32,
  maxDeclarationsPerSource: 24,
  maxSourceIdsPerProperty: 8,
  maxUnresolvedEntries: 32,
  maxHintsPerUseSite: 64,
  maxLimitations: 16,
  maxLabelLength: 96,
  maxCssValueLength: 512,
} as const;

export interface StyleEvidenceStamp {
  readonly sessionEpoch: number;
  readonly componentId: string;
  readonly indexGeneration: number;
  readonly mountedRevision: number;
  readonly visualRevision: number;
  readonly hintGeneration?: number;
  readonly adapterEpoch?: number;
}

export interface StyleAttributionSourceBase {
  readonly id: string;
  readonly label: string;
  readonly declarations: Readonly<Record<string, string>>;
  readonly corroboratesSourceIds?: readonly string[];
}

export type CopiedRuntimeStyleSource =
  | (StyleAttributionSourceBase & {
      readonly kind: "runtime-inline";
      readonly componentId: string;
      readonly elementId: string;
      readonly visualRevision: number;
    })
  | (StyleAttributionSourceBase & {
      readonly kind: "runtime-stylesheet";
      readonly componentId: string;
      readonly elementId: string;
      readonly visualRevision: number;
      readonly sheetId: string;
      readonly ruleId: string;
      readonly selector: string;
    });

export interface GeneratedStyleSourceHint extends StyleAttributionSourceBase {
  readonly kind: "generated-hint";
  readonly useSiteId: string;
  readonly hintGeneration: number;
  readonly hintId: string;
  readonly sourceLocation?: {
    readonly file: string;
    readonly line: number;
    readonly column: number;
  };
}

export interface CopiedAdapterStyleAttribution extends StyleAttributionSourceBase {
  readonly kind: "adapter-attribution";
  readonly adapterId: string;
  readonly adapterVersion: string;
  readonly adapterEpoch: number;
  readonly componentId: string;
  readonly useSiteId: string;
  readonly inputHintIds: readonly string[];
  readonly inputSourceIds?: readonly string[];
}

export type StyleAttributionSource =
  | CopiedRuntimeStyleSource
  | GeneratedStyleSourceHint
  | CopiedAdapterStyleAttribution;

export type UnresolvedStyleReason =
  | "no-matching-rule"
  | "stylesheet-unavailable"
  | "computed-style-unavailable"
  | "identity-unproven"
  | "adapter-unavailable"
  | "source-conflict"
  | "source-limit";

export interface CopiedUnresolvedStyleEvidence {
  readonly property: string;
  readonly computedValue?: string;
  readonly reason: UnresolvedStyleReason;
}

export interface CopiedAdapterAttributionFailure {
  readonly adapterId: string;
  readonly code: "unsupported" | "timeout" | "error";
  readonly properties: readonly string[];
  readonly message?: string;
}

export interface StylePropertyAttribution {
  readonly property: string;
  readonly computedValue?: string;
  readonly state: "single-source" | "corroborated" | "conflict";
  readonly sourceIds: readonly string[];
}

export interface UnresolvedStyleGroup {
  readonly reason: UnresolvedStyleReason;
  readonly properties: readonly {
    readonly property: string;
    readonly computedValue?: string;
  }[];
}

export interface StyleEvidenceLimitation {
  readonly code:
    | "source-limit"
    | "hint-limit"
    | "declaration-limit"
    | "value-truncated"
    | "label-truncated"
    | "identity-unproven"
    | "adapter-unavailable"
    | "source-conflict"
    | "unresolved-limit";
  readonly detail: string;
}

export interface StyleAttributionResult {
  readonly componentId: string;
  readonly captureId: string;
  readonly capturedAt: number;
  readonly sources: readonly StyleAttributionSource[];
  readonly properties: readonly StylePropertyAttribution[];
  readonly unresolved: readonly UnresolvedStyleGroup[];
  readonly partial: boolean;
  readonly truncated: boolean;
  readonly limitations: readonly StyleEvidenceLimitation[];
}

export type StyleAttributionAssemblyOutcome =
  | { readonly status: "found"; readonly value: StyleAttributionResult }
  | { readonly status: "unavailable"; readonly reason: "evidence-stale" }
  | {
      readonly status: "error";
      readonly code: "source-id-conflict" | "invalid-input";
      readonly message: string;
    };

export interface StyleAttributionAssemblyInput {
  readonly componentId: string;
  readonly useSiteId: string;
  readonly captureId: string;
  readonly capturedAt: number;
  readonly beforeStamp: StyleEvidenceStamp;
  readonly afterStamp: StyleEvidenceStamp;
  readonly requestedProperties: readonly string[];
  readonly computedStyle: Readonly<Record<string, string>>;
  readonly runtimeSources: readonly CopiedRuntimeStyleSource[];
  readonly sourceHints: readonly GeneratedStyleSourceHint[];
  readonly adapterAttributions: readonly CopiedAdapterStyleAttribution[];
  readonly adapterFailures?: readonly CopiedAdapterAttributionFailure[];
  readonly unresolved?: readonly CopiedUnresolvedStyleEvidence[];
  readonly maxSources?: number;
}
