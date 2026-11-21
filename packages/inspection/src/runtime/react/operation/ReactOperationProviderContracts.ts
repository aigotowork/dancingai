import type {
  ComponentOperationProviderContext,
  ComponentOperationProviderInvocation,
} from "../../core/index.js";
import type { ComponentIndexRecord, ComponentOperation, SerializedValue } from "@dancingai/inspection-contracts/values";
import type { ReactInspectionResult } from "../contracts.js";
import type {
  ReactOperationDiscoveryDiagnostic,
  ReactOperationDiscoverySnapshot,
} from "./ReactOperationDiscovery.js";

export const COMPONENT_OPERATION_PROVIDER_CAPABILITY = "component-operation-provider" as const;

export interface ReactComponentPublicApi {
  readonly id: string;
  readonly kind: "ref" | "class-instance" | "official-api";
  readonly handle: object;
  readonly label?: string;
  readonly version?: string;
}

/** Structurally compatible with Adapters' request-scoped ComponentAdapterContext. */
export interface ReactComponentPublicContext {
  readonly component: ComponentIndexRecord;
  readonly lifecycle: {
    readonly revision: number;
    readonly state: "mounted";
  };
  readonly publicApis: readonly ReactComponentPublicApi[];
  readonly signal: AbortSignal;
}

export interface ReactOperationDiscoveryPortSnapshot {
  readonly operations: readonly ComponentOperation[];
  readonly diagnostics: readonly ReactOperationDiscoveryDiagnostic[];
}

export interface ReactOperationInvocationValue {
  readonly value: SerializedValue;
}

export type ReactOperationProviderResult<T> =
  | {
      readonly capability: typeof COMPONENT_OPERATION_PROVIDER_CAPABILITY;
      readonly status: "ok";
      readonly value: T;
      readonly producerEpoch: number;
      readonly mountedRevision: number;
    }
  | {
      readonly capability: typeof COMPONENT_OPERATION_PROVIDER_CAPABILITY;
      readonly status: "not-found";
      readonly reason: "component-not-found" | "fiber-not-found";
    }
  | {
      readonly capability: typeof COMPONENT_OPERATION_PROVIDER_CAPABILITY;
      readonly status: "unmounted";
      readonly reason: "component-unmounted";
    }
  | {
      readonly capability: typeof COMPONENT_OPERATION_PROVIDER_CAPABILITY;
      readonly status: "unsupported";
      readonly reason:
        | "unsupported-react-version"
        | "unsupported-fiber-layout"
        | "capability-disabled"
        | "operation-source-unsupported"
        | "public-api-unavailable"
        | "native-ui-execution-unavailable";
      readonly detail?: string;
    }
  | {
      readonly capability: typeof COMPONENT_OPERATION_PROVIDER_CAPABILITY;
      readonly status: "stale";
      readonly reason:
        | "producer-invalidated"
        | "mounted-revision-changed"
        | "core-context-stale"
        | "discovery-revision-stale"
        | "operation-changed";
    }
  | {
      readonly capability: typeof COMPONENT_OPERATION_PROVIDER_CAPABILITY;
      readonly status: "denied";
      readonly reason:
        | "invalid-request"
        | "invalid-arguments"
        | "operation-not-discovered"
        | "operation-source-mismatch";
    }
  | {
      readonly capability: typeof COMPONENT_OPERATION_PROVIDER_CAPABILITY;
      readonly status: "aborted";
      readonly reason: "request-aborted";
    }
  | {
      readonly capability: typeof COMPONENT_OPERATION_PROVIDER_CAPABILITY;
      readonly status: "released";
      readonly reason: "lease-released";
    }
  | {
      readonly capability: typeof COMPONENT_OPERATION_PROVIDER_CAPABILITY;
      readonly status: "disposed";
      readonly reason: "producer-disposed";
    }
  | {
      readonly capability: typeof COMPONENT_OPERATION_PROVIDER_CAPABILITY;
      readonly status: "error";
      readonly reason: "driver-failure" | "execution-failed" | "invalid-driver-result";
    };

export interface ReactOperationDiscoveryPort {
  discover(
    context: ComponentOperationProviderContext,
  ): ReactOperationProviderResult<ReactOperationDiscoveryPortSnapshot>;
}

export interface ReactOperationInvocationPort {
  invoke(
    invocation: ComponentOperationProviderInvocation,
    context: ComponentOperationProviderContext,
  ): Promise<ReactOperationProviderResult<ReactOperationInvocationValue>>;
}

export interface ReactComponentPublicContextPort {
  resolve(
    context: ComponentOperationProviderContext,
  ): ReactOperationProviderResult<ReactComponentPublicContext>;
}

export type ReactOperationExecutionBlock = Extract<
  ReactOperationProviderResult<never>,
  { readonly status: "aborted" | "disposed" | "released" | "stale" }
>;

export type ReactOperationExecutionOutcome =
  | { readonly status: "succeeded"; readonly value: SerializedValue }
  | Exclude<
      ReactOperationProviderResult<never>,
      { readonly status: "ok" | "aborted" | "disposed" | "released" | "stale" }
    >
  | ReactOperationExecutionBlock;

export type ReactOperationFailureOutcome = Exclude<
  ReactOperationExecutionOutcome,
  { readonly status: "succeeded" }
>;

export type ReactPublicApiResolution =
  | {
      readonly status: "found";
      readonly publicApis: readonly ReactComponentPublicApi[];
      readonly identityToken: string;
    }
  | ReactOperationFailureOutcome;

export type ReactOperationCapabilityResolution =
  | {
      readonly status: "found";
      readonly tokens: ReadonlyArray<{
        readonly operationId: string;
        readonly token: string;
      }>;
    }
  | ReactOperationFailureOutcome;

export interface ReactOperationProviderOwner {
  readonly getEpoch: () => number;
  readonly getMountedRevision: () => number;
  readonly isDisposed: () => boolean;
  readonly getComponent: (componentId: string) => ComponentIndexRecord | undefined;
  readonly discoverOperations: (
    component: ComponentIndexRecord,
  ) => ReactInspectionResult<ReactOperationDiscoverySnapshot>;
  readonly executeOperation: (input: {
    readonly component: ComponentIndexRecord;
    readonly operation: ComponentOperation;
    readonly args: readonly SerializedValue[];
    readonly expectedCapabilityToken: string;
    readonly signal: AbortSignal;
    readonly authorize: () => ReactOperationExecutionBlock | undefined;
  }) => Promise<ReactOperationExecutionOutcome>;
  readonly resolveOperationCapabilities: (
    component: ComponentIndexRecord,
    operations: readonly ComponentOperation[],
  ) => ReactOperationCapabilityResolution;
  readonly resolvePublicApis: (component: ComponentIndexRecord) => ReactPublicApiResolution;
}

export interface ReactOperationLeaseState {
  readonly isReleased: () => boolean;
}

export interface ReactOperationPortSet {
  readonly operationDiscovery: ReactOperationDiscoveryPort;
  readonly invocation: ReactOperationInvocationPort;
  readonly publicContext: ReactComponentPublicContextPort;
  release(): void;
}
