import type {
  ComponentIndexRecord,
  ComponentOperation,
  SerializedValue,
  SourceLocation,
  StateAdapterSnapshot,
  StyleSource,
} from "@dancingai/inspection-contracts/values";
import type {
  CopiedStyleAttributionContext,
  StyleAdapterAttribution,
} from "./style/style-attribution.js";

export type MaybePromise<T> = T | PromiseLike<T>;

export type AdapterKind = "state" | "component" | "style";

export interface AdapterCompatibility {
  readonly packageName: string;
  readonly versionRange: string;
  readonly notes?: string;
  /** A package version is required when this entry is marked required. */
  readonly required?: boolean;
}

export interface AdapterContextRequirement {
  readonly kind: string;
  readonly description: string;
  readonly required?: boolean;
}

export interface AdapterManifest<K extends AdapterKind = AdapterKind> {
  readonly id: string;
  readonly name: string;
  readonly kind: K;
  /** Adapter implementation version; required when publishing copied attribution claims. */
  readonly version?: string;
  readonly description?: string;
  readonly compatibility?: readonly AdapterCompatibility[];
  readonly limitations?: readonly string[];
  readonly requiredContext?: readonly AdapterContextRequirement[];
}

export interface AdapterCallContext {
  readonly signal?: AbortSignal;
}

export type AdapterLibraryVersions = Readonly<Record<string, string>>;

/** A handle explicitly injected by the owning runtime from a documented public API. */
export interface AdapterPublicContext {
  /** Opaque runtime/application-owned identity; adapters must not require a fixed value. */
  readonly id: string;
  /** Semantic ecosystem kind used to associate the handle with an adapter. */
  readonly kind: string;
  readonly handle: object;
  readonly label?: string;
  readonly version?: string;
}

export type StyleSourceHintKind = "tailwind" | "css-module";

export interface StyleSourceHint {
  readonly kind: StyleSourceHintKind;
  readonly className?: string;
  readonly moduleName?: string;
  readonly declarations?: Readonly<Record<string, string>>;
  readonly source?: SourceLocation;
}

export interface AdapterDetectionContext extends AdapterCallContext {
  readonly publicApis?: readonly AdapterPublicContext[];
  readonly libraryVersions?: AdapterLibraryVersions;
  readonly styleHints?: readonly StyleSourceHint[];
}

export interface StateSnapshotOptions extends AdapterCallContext {
  readonly maxEntries?: number;
  readonly publicApis?: readonly AdapterPublicContext[];
  readonly libraryVersions?: AdapterLibraryVersions;
}

export interface GlobalStateOptions extends StateSnapshotOptions {
  readonly storeIds?: readonly string[];
}

export interface StateAdapter extends AdapterManifest<"state"> {
  detect(context: AdapterDetectionContext): MaybePromise<boolean>;
  getGlobalState(options?: GlobalStateOptions): MaybePromise<StateAdapterSnapshot>;
  getComponentRelatedState?(
    component: ComponentIndexRecord,
    options?: StateSnapshotOptions,
  ): MaybePromise<StateAdapterSnapshot>;
}

export interface ComponentAdapterContext extends AdapterCallContext {
  readonly component: ComponentIndexRecord;
  readonly lifecycle: ComponentAdapterLifecycle;
  /** Only handles explicitly exposed as public refs, instances, or official APIs. */
  readonly publicApis: readonly ComponentPublicApi[];
  /** Copied installation evidence; it does not create or associate component handles. */
  readonly libraryVersions?: AdapterLibraryVersions;
}

export type ComponentPublicApiKind = "ref" | "class-instance" | "official-api";

export interface ComponentPublicApi {
  /** Opaque runtime/application-owned identity; adapters return it but never assign it. */
  readonly id: string;
  /** Semantic public exposure category, distinct from the handle's unique identity. */
  readonly kind: ComponentPublicApiKind;
  /** The public object itself; props, closures, handlers, Fiber, and selectors are excluded. */
  readonly handle: object;
  readonly label?: string;
  /** Optional ecosystem version evidence attached to this public handle. */
  readonly version?: string;
}

export type ComponentLifecycleState = "mounted" | "unmounted";

export interface ComponentAdapterLifecycle {
  /** Monotonic revision allocated by the owning runtime when a public handle changes. */
  readonly revision: number;
  readonly state: ComponentLifecycleState;
}

export interface BoundComponentAdapterContext extends AdapterCallContext {
  readonly component: ComponentIndexRecord;
  readonly lifecycle: ComponentAdapterLifecycle;
  readonly publicApi: ComponentPublicApi;
  readonly libraryVersions?: AdapterLibraryVersions;
}

export type ComponentAdapterUnsupportedCode =
  | "COMPONENT_NOT_SUPPORTED"
  | "COMPONENT_UNMOUNTED"
  | "PUBLIC_API_UNAVAILABLE"
  | "PUBLIC_API_INCOMPATIBLE"
  | "PUBLIC_API_AMBIGUOUS"
  | "COMPONENT_CONTEXT_STALE"
  | "OPERATION_CHANGED"
  | "OPERATION_UNAVAILABLE";

export interface ComponentAdapterUnsupportedDiagnostic {
  readonly code: ComponentAdapterUnsupportedCode;
  readonly message: string;
}

export type ComponentAdapterMatchResult =
  | { readonly status: "matched"; readonly publicApiId: string }
  | {
      readonly status: "unsupported";
      readonly diagnostic: ComponentAdapterUnsupportedDiagnostic;
    };

export interface ComponentOperationInvocation {
  readonly componentId: string;
  readonly operation: ComponentOperation;
  readonly expectedRevision: number;
  readonly args?: readonly SerializedValue[];
}

export type ComponentAdapterInvocationResult =
  | { readonly status: "succeeded"; readonly value: SerializedValue }
  | {
      readonly status: "unsupported";
      readonly diagnostic: ComponentAdapterUnsupportedDiagnostic;
    };

export interface ComponentAdapter extends AdapterManifest<"component"> {
  match(context: ComponentAdapterContext): MaybePromise<ComponentAdapterMatchResult>;
  getOperations(context: BoundComponentAdapterContext): MaybePromise<readonly ComponentOperation[]>;
  invokeOperation(
    invocation: ComponentOperationInvocation,
    context: BoundComponentAdapterContext,
  ): MaybePromise<ComponentAdapterInvocationResult>;
}

export interface StyleResolveContext extends AdapterCallContext {
  readonly component?: ComponentIndexRecord;
  readonly sourceHints?: readonly StyleSourceHint[];
  readonly maxSources?: number;
  readonly libraryVersions?: AdapterLibraryVersions;
}

export interface DesignToken {
  readonly id: string;
  readonly name: string;
  readonly value: SerializedValue;
  readonly category?: string;
  readonly cssVariable?: string;
  readonly source?: SourceLocation;
}

export interface DesignTokenOptions extends AdapterCallContext {
  readonly maxTokens?: number;
  readonly libraryVersions?: AdapterLibraryVersions;
}

export interface StyleAdapter extends AdapterManifest<"style"> {
  detect(context: AdapterDetectionContext): MaybePromise<boolean>;
  resolveStyleSources(
    element: Element,
    context: StyleResolveContext,
  ): MaybePromise<readonly StyleSource[]>;
  resolveStyleAttribution?(
    context: CopiedStyleAttributionContext,
  ): MaybePromise<StyleAdapterAttribution>;
  getDesignTokens?(options?: DesignTokenOptions): MaybePromise<readonly DesignToken[]>;
}

export interface AdapterMap {
  readonly state: StateAdapter;
  readonly component: ComponentAdapter;
  readonly style: StyleAdapter;
}

export type AdapterFor<K extends AdapterKind> = AdapterMap[K];

export interface AdapterRegistration<K extends AdapterKind = AdapterKind> {
  readonly manifest: AdapterManifest<K>;
  readonly load: () => MaybePromise<AdapterFor<K>>;
}

export type AdapterDiscoveryRequest =
  | {
      readonly kind: "state";
      readonly context: AdapterDetectionContext;
    }
  | {
      readonly kind: "component";
      readonly context: ComponentAdapterContext;
    }
  | {
      readonly kind: "style";
      readonly context: AdapterDetectionContext;
    };

export type AdapterFailureStage = "lookup" | "load" | "detect" | "execute";

export type AdapterFailureCode =
  | "ADAPTER_NOT_FOUND"
  | "ADAPTER_KIND_MISMATCH"
  | "ADAPTER_LOAD_FAILED"
  | "INVALID_ADAPTER"
  | "ADAPTER_DETECTION_FAILED"
  | "ADAPTER_EXECUTION_FAILED"
  | "ADAPTER_INVALID_CONTEXT"
  | "ADAPTER_ABORTED"
  | "ADAPTER_TIMED_OUT"
  | "ADAPTER_DISPOSED"
  | "ADAPTER_VERSION_UNSUPPORTED"
  | "ADAPTER_INVALID_RESULT";

export interface AdapterFailure {
  readonly adapterId: string;
  readonly kind: AdapterKind;
  readonly stage: AdapterFailureStage;
  readonly code: AdapterFailureCode;
  readonly message: string;
  readonly durationMs?: number;
  /** Invocation was dispatched but no valid receipt arrived; effects may have occurred. */
  readonly execution?: "unknown";
}

export type AdapterCompatibilityStatus = "supported" | "unknown" | "incompatible";

export interface AdapterCompatibilityEvidence {
  readonly packageName: string;
  readonly declaredRange: string;
  readonly detectedVersion?: string;
  readonly status: AdapterCompatibilityStatus;
}

export type AdapterHealthStatus =
  | "healthy"
  | "degraded"
  | "failed"
  | "timed-out"
  | "aborted"
  | "disposed";

export interface AdapterHealthEvidence {
  readonly adapterId: string;
  readonly kind: AdapterKind;
  readonly status: AdapterHealthStatus;
  readonly calls: number;
  readonly successes: number;
  readonly failures: number;
  readonly consecutiveFailures: number;
  readonly lastStage?: AdapterFailureStage;
  readonly lastCode?: AdapterFailureCode;
  readonly lastMessage?: string;
  readonly lastDurationMs?: number;
  readonly lastCheckedAt?: number;
}

export interface AdapterRegistryTimeouts {
  readonly loadMs?: number;
  readonly detectMs?: number;
  readonly executeMs?: number;
}

export interface AdapterRegistryOptions {
  readonly timeouts?: AdapterRegistryTimeouts;
  readonly now?: () => number;
}

export type AdapterResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: AdapterFailure };

export type AdapterDiscoveryResult =
  | {
      readonly manifest: AdapterManifest;
      readonly status: "matched" | "not-matched";
      readonly compatibility?: readonly AdapterCompatibilityEvidence[];
    }
  | {
      readonly manifest: AdapterManifest<"component">;
      readonly status: "unsupported";
      readonly diagnostic: ComponentAdapterUnsupportedDiagnostic;
      readonly compatibility?: readonly AdapterCompatibilityEvidence[];
    }
  | {
      readonly manifest: AdapterManifest;
      readonly status: "failed";
      readonly error: AdapterFailure;
      readonly compatibility?: readonly AdapterCompatibilityEvidence[];
    };

export interface ComponentOperationDiscovery {
  readonly status: "supported";
  readonly adapterId: string;
  readonly componentId: string;
  readonly revision: number;
  readonly operations: readonly ComponentOperation[];
}
