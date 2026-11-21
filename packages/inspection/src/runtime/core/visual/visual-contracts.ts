import type {
  ComponentVisualBoxValue,
  ComponentVisualComputedStyleValue,
  ComponentVisualContextValue,
  ComponentVisualProviderValue,
  ComponentVisualRequestKind,
  ComponentVisualStyleSourcesValue,
} from "./component-visual-value.js";
import type { ComponentVisualSnapshotStoreResult } from "./visual-snapshot-store.js";

export type {
  ComponentVisualBox,
  ComponentVisualBoxValue,
  ComponentVisualComputedStyle,
  ComponentVisualComputedStyleValue,
  ComponentVisualContextValue,
  ComponentVisualProviderValue,
  ComponentVisualRequestKind,
  ComponentVisualStyleSource,
  ComponentVisualStyleSourceReason,
  ComponentVisualStyleSourcesValue,
  ComponentVisualValueValidationCode,
  ComponentVisualViewport,
} from "./component-visual-value.js";
export {
  COMPONENT_VISUAL_LIMITS,
  ComponentVisualValueValidationError,
} from "./component-visual-value.js";

export const DEFAULT_COMPONENT_VISUAL_TTL_MS = 250;
export const MAX_COMPONENT_VISUAL_TTL_MS = 30_000;
export const DEFAULT_COMPONENT_VISUAL_SNAPSHOT_LIMIT = 100;
export const MAX_COMPONENT_VISUAL_SNAPSHOT_LIMIT = 1_000;
export const DEFAULT_COMPONENT_VISUAL_CACHE_LIMIT = 256;
export const MAX_PROVIDER_TAGS = 32;
export const MAX_PROVIDER_ID_LENGTH = 128;
export const MAX_ERROR_MESSAGE_LENGTH = 512;

export interface ComponentVisualContextOptions {
  readonly includeChildren?: boolean;
  readonly includeDom?: boolean;
  readonly includeComputedStyle?: boolean;
  readonly includeStyleSources?: boolean;
  readonly maxBoxes?: number;
  readonly maxCssProperties?: number;
}

export interface ComponentVisualComputedStyleOptions {
  readonly properties?: readonly string[];
  readonly includeCustomProperties?: boolean;
  readonly maxProperties?: number;
}

export interface ComponentVisualStyleSourceOptions {
  readonly properties?: readonly string[];
  readonly maxSources?: number;
}

export interface ComponentVisualProviderContext {
  readonly componentId: string;
  readonly componentRevision: number;
  readonly registryGeneration: number;
  readonly signal: AbortSignal;
}

export type ComponentVisualProviderRequest =
  | { readonly kind: "box"; readonly componentId: string }
  | {
      readonly kind: "context";
      readonly componentId: string;
      readonly options: ComponentVisualContextOptions;
    }
  | {
      readonly kind: "computed-style";
      readonly componentId: string;
      readonly options: ComponentVisualComputedStyleOptions;
    }
  | {
      readonly kind: "style-sources";
      readonly componentId: string;
      readonly options: ComponentVisualStyleSourceOptions;
    };

export type ComponentVisualProviderResult =
  | { readonly status: "found"; readonly value: ComponentVisualProviderValue }
  | {
      readonly status: "unavailable";
      readonly reason: "environment-unavailable" | "target-unavailable";
    };

export interface ComponentVisualProviderRegistration {
  readonly id: string;
  readonly tags?: readonly string[];
  readonly capabilities: readonly ComponentVisualRequestKind[];
  readonly collect: (
    request: ComponentVisualProviderRequest,
    context: ComponentVisualProviderContext,
  ) => unknown | PromiseLike<unknown>;
}

export interface ComponentVisualProviderDescriptor {
  readonly id: string;
  readonly tags: readonly string[];
  readonly capabilities: readonly ComponentVisualRequestKind[];
}

export interface ComponentVisualServiceOptions {
  readonly ttlMs?: number;
  readonly snapshotLimit?: number;
  readonly clock?: () => number;
}

export type ComponentVisualUnavailableReason =
  | "provider-not-registered"
  | "capability-not-supported"
  | "environment-unavailable"
  | "target-unavailable";

export interface ComponentVisualFailure {
  readonly code: "provider-failed" | "invalid-result" | "collection-invalidated";
  readonly message: string;
}

type ComponentVisualFound<T extends ComponentVisualProviderValue> = {
  readonly status: "found";
  readonly componentId: string;
  readonly value: T;
  readonly cacheStatus: "hit" | "miss";
};

export type ComponentVisualNotFound = {
  readonly status: "not-found";
  readonly componentId: string;
};

export type ComponentVisualUnavailable = {
  readonly status: "unavailable";
  readonly componentId: string;
  readonly reason: ComponentVisualUnavailableReason;
};

export type ComponentVisualError = {
  readonly status: "error";
  readonly componentId: string;
  readonly error: ComponentVisualFailure;
};

export type ComponentVisualBoxQueryResult =
  | ComponentVisualFound<ComponentVisualBoxValue>
  | ComponentVisualNotFound
  | ComponentVisualUnavailable
  | ComponentVisualError;

export type ComponentVisualContextQueryResult =
  | (ComponentVisualFound<ComponentVisualContextValue> & { readonly snapshotId: string })
  | ComponentVisualNotFound
  | ComponentVisualUnavailable
  | ComponentVisualError;

export type ComponentVisualComputedStyleQueryResult =
  | ComponentVisualFound<ComponentVisualComputedStyleValue>
  | ComponentVisualNotFound
  | ComponentVisualUnavailable
  | ComponentVisualError;

export type ComponentVisualStyleSourceQueryResult =
  | ComponentVisualFound<ComponentVisualStyleSourcesValue>
  | ComponentVisualNotFound
  | ComponentVisualUnavailable
  | ComponentVisualError;

export type ComponentVisualSnapshotQueryResult = ComponentVisualSnapshotStoreResult;

export type ComponentVisualInputErrorCode =
  | "invalid-component-id"
  | "invalid-options"
  | "invalid-property"
  | "invalid-limit"
  | "invalid-snapshot-id"
  | "invalid-cache-tag";

export class ComponentVisualInputError extends Error {
  readonly code: ComponentVisualInputErrorCode;

  constructor(code: ComponentVisualInputErrorCode) {
    super(`Invalid component visual input: ${code}`);
    this.name = "ComponentVisualInputError";
    this.code = code;
  }
}
