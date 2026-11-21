import type { ComponentIndexRecord, SourceLocation } from "@dancingai/inspection-contracts/values";
import type {
  AdapterCompatibilityEvidence,
  AdapterFailure,
  AdapterLibraryVersions,
} from "../contracts.js";

export interface StyleEvidenceStamp {
  readonly sessionEpoch: number;
  readonly componentId: string;
  readonly indexGeneration: number;
  readonly mountedRevision: number;
  readonly visualRevision: number;
  readonly hintGeneration?: number;
  readonly adapterEpoch: number;
}

export type CopiedRuntimeStyleSource =
  | {
      readonly id: string;
      readonly type: "inline";
      readonly declarations: Readonly<Record<string, string>>;
    }
  | {
      readonly id: string;
      readonly type: "class" | "stylesheet";
      readonly selector: string;
      readonly declarations: Readonly<Record<string, string>>;
    };

export interface CopiedStyleSourceHint {
  readonly id: string;
  readonly useSiteId: string;
  readonly kind: "tailwind" | "css-module";
  readonly className?: string;
  readonly moduleName?: string;
  readonly declarations?: Readonly<Record<string, string>>;
  readonly source?: SourceLocation;
}

export interface CopiedStyleAttributionContext {
  readonly component: ComponentIndexRecord;
  readonly useSiteId: string;
  readonly computedStyle: Readonly<Record<string, string>>;
  readonly runtimeSources: readonly CopiedRuntimeStyleSource[];
  readonly sourceHints: readonly CopiedStyleSourceHint[];
  readonly stamp: StyleEvidenceStamp;
  readonly maxSources: number;
  readonly libraryVersions?: AdapterLibraryVersions;
  readonly signal?: AbortSignal;
}

export interface StyleAttributionSource {
  readonly type: "tailwind" | "css-module" | "library";
  readonly className?: string;
  readonly selector?: string;
  readonly declarations?: Readonly<Record<string, string>>;
  readonly source?: SourceLocation;
}

export interface StyleAttributionClaim {
  /** Adapter-local stable ID; consumers scope it by adapterId. */
  readonly id: string;
  /** Exact request input IDs; at least one must identify a current source hint. */
  readonly inputIds: readonly string[];
  readonly source: StyleAttributionSource;
}

export interface StyleAdapterAttribution {
  readonly claims: readonly StyleAttributionClaim[];
  readonly limitations: readonly string[];
  readonly truncated: boolean;
}

export interface StyleAttributionInputEvidence {
  readonly componentId: string;
  readonly useSiteId: string;
  readonly stamp: StyleEvidenceStamp;
  readonly computedProperties: readonly string[];
  readonly runtimeSourceIds: readonly string[];
  readonly sourceHintIds: readonly string[];
}

interface StyleAttributionOutcomeBase {
  readonly adapterId: string;
  readonly adapterVersion?: string;
  readonly adapterEpoch: number;
  readonly compatibility: readonly AdapterCompatibilityEvidence[];
  readonly inputs?: StyleAttributionInputEvidence;
}

export type StyleAttributionUnsupportedReason =
  | "adapter-version-unavailable"
  | "copied-attribution-unavailable"
  | "version-unsupported";

export type StyleAttributionOutcome =
  | (StyleAttributionOutcomeBase & {
      readonly status: "succeeded";
      readonly adapterVersion: string;
      readonly inputs: StyleAttributionInputEvidence;
      readonly attribution: StyleAdapterAttribution;
    })
  | (StyleAttributionOutcomeBase & {
      readonly status: "unsupported";
      readonly inputs: StyleAttributionInputEvidence;
      readonly reason: StyleAttributionUnsupportedReason;
      readonly limitations: readonly string[];
      readonly truncated: boolean;
    })
  | (StyleAttributionOutcomeBase & {
      readonly status: "failed";
      readonly error: AdapterFailure;
    });
