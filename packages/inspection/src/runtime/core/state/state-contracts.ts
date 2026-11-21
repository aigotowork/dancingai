import type {
  ComponentIndexRecord,
  ComponentStateSnapshot,
  StateAdapterSnapshot,
} from "@dancingai/inspection-contracts/values";
import type { ComponentStateSnapshotLimits } from "./state-snapshot.js";

/**
 * @aiPurpose Set the default lifetime of cached State evidence.
 * @aiUsage Override through ComponentStateServiceOptions.ttlMs.
 */
export const DEFAULT_COMPONENT_STATE_TTL_MS = 250;
/**
 * @aiPurpose Bound one complete State request.
 * @aiUsage Override with state.timeoutMs.
 */
export const DEFAULT_COMPONENT_STATE_TIMEOUT_MS = 5_000;

/**
 * @aiPurpose Bind State collection to a mounted component and request lifetime.
 * @aiUsage Read the copied component and stop work when signal aborts.
 */
export interface ComponentStateCollectionContext {
  readonly component: ComponentIndexRecord;
  readonly signal: AbortSignal;
}

/**
 * @aiPurpose Describe ordinary provider absence or failure without throwing.
 * @aiUsage Return instead of a snapshot; keep provider diagnostics bounded and non-sensitive.
 */
export interface ComponentStateProviderFailure {
  readonly status: "unavailable" | "error";
  readonly message: string;
  readonly providerStatus?: string;
  readonly providerReason?: string;
  readonly providerDetail?: string;
}

/**
 * @aiPurpose Collect one typed primary State outcome on demand.
 * @aiUsage Register through the Bus and return a snapshot or explicit provider failure.
 */
export type ComponentStateCollector = (
  componentId: string,
  context: ComponentStateCollectionContext,
) =>
  | ComponentStateSnapshot
  | ComponentStateProviderFailure
  | PromiseLike<ComponentStateSnapshot | ComponentStateProviderFailure>;

/**
 * @aiPurpose Describe the single primary State collector registration.
 * @aiUsage Supply collect and optional identity/cache tags to the Bus.
 */
export interface ComponentStateCollectorRegistration {
  readonly id?: string;
  readonly collect: ComponentStateCollector;
  readonly tags?: readonly string[];
}

/**
 * @aiPurpose Describe an additional bounded State adapter collector.
 * @aiUsage Register a unique slot; return adapter snapshots or an explicit provider failure.
 */
export interface ComponentStateAdapterSlotRegistration {
  readonly id: string;
  readonly collect: (
    componentId: string,
    context: ComponentStateCollectionContext,
  ) =>
    | StateAdapterSnapshot
    | readonly StateAdapterSnapshot[]
    | ComponentStateProviderFailure
    | PromiseLike<
        StateAdapterSnapshot | readonly StateAdapterSnapshot[] | ComponentStateProviderFailure
      >;
  readonly tags?: readonly string[];
}

/**
 * @aiPurpose Expose copied State adapter registration metadata.
 * @aiUsage Read descriptors returned by listStateAdapterSlots without invoking collectors.
 */
export interface StateAdapterSlotDescriptor {
  readonly id: string;
  readonly tags: readonly string[];
}

/**
 * @aiPurpose Configure State cache lifetime and request bounds.
 * @aiUsage Pass scalar options when constructing ComponentDebugBus.
 */
export interface ComponentStateServiceOptions {
  readonly ttlMs?: number;
  readonly timeoutMs?: number;
  readonly clock?: () => number;
  readonly limits?: Partial<ComponentStateSnapshotLimits>;
}

/**
 * @aiPurpose Report an isolated adapter collection failure.
 * @aiUsage Inspect adapterErrors without discarding a valid primary snapshot.
 */
export interface ComponentStateAdapterFailure {
  readonly adapterId: string;
  readonly code: "collector-failed" | "invalid-snapshot" | "aborted";
  readonly message: string;
}

/**
 * @aiPurpose Describe a bounded primary State query failure.
 * @aiUsage Inspect the error branch of ComponentStateQueryResult.
 */
export interface ComponentStateFailure {
  readonly code:
    | "invalid-component-id"
    | "collector-failed"
    | "invalid-snapshot"
    | "collection-invalidated";
  readonly message: string;
  readonly providerStatus?: string;
  readonly providerReason?: string;
  readonly providerDetail?: string;
}

/**
 * @aiPurpose Distinguish State evidence from absence and collection failure.
 * @aiUsage Narrow status before reading a snapshot or diagnostic.
 */
export type ComponentStateQueryResult =
  | {
      readonly status: "found";
      readonly componentId: string;
      readonly snapshot: ComponentStateSnapshot;
      readonly cacheStatus: "hit" | "miss";
      readonly adapterErrors: readonly ComponentStateAdapterFailure[];
    }
  | { readonly status: "not-found"; readonly componentId: string }
  | {
      readonly status: "unavailable";
      readonly componentId: string;
      readonly reason: "collector-not-registered";
    }
  | {
      readonly status: "error";
      readonly componentId: string;
      readonly error: ComponentStateFailure;
    };
