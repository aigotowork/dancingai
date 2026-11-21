import type {
  ComponentIndexRecord,
  ComponentOperation,
  ComponentStateSnapshot,
  OperationSafety,
  SerializedValue,
} from "@dancingai/inspection-contracts/values";

export const DEFAULT_COMPONENT_OPERATION_TTL_MS = 1_000;
export const DEFAULT_OPERATION_TRACE_LIMIT = 100;
export const MAX_OPERATION_TRACE_LIMIT = 1_000;
export const DEFAULT_OPERATION_TRACE_QUERY_LIMIT = 50;
export const MAX_OPERATION_TRACE_QUERY_LIMIT = 200;

export type OperationInitiator = "human" | "ai" | "replay";

export interface ComponentOperationProviderContext {
  readonly component: ComponentIndexRecord;
  readonly componentRevision: number;
  readonly registryGeneration: number;
  readonly signal: AbortSignal;
}

export interface ComponentOperationProviderInvocation {
  readonly componentId: string;
  readonly operation: ComponentOperation;
  readonly discoveryRevision: string;
  readonly args: readonly SerializedValue[];
}

export type ComponentOperationProviderInvocationResult =
  | { readonly status: "succeeded"; readonly value: SerializedValue }
  | {
      readonly status: "unsupported" | "error";
      readonly code: string;
      readonly message: string;
    };

/**
 * @aiPurpose Type operation discovery output without trusting received runtime values.
 * @aiUsage Return descriptors or an explicit unsupported/error outcome from getOperations.
 */
export type ComponentOperationProviderDiscoveryResult =
  | readonly ComponentOperation[]
  | Exclude<ComponentOperationProviderInvocationResult, { readonly status: "succeeded" }>;

export interface ComponentOperationProviderRegistration {
  readonly id: string;
  readonly priority?: number;
  readonly tags?: readonly string[];
  readonly getOperations: (
    context: ComponentOperationProviderContext,
  ) =>
    | ComponentOperationProviderDiscoveryResult
    | PromiseLike<ComponentOperationProviderDiscoveryResult>;
  readonly invoke: (
    invocation: ComponentOperationProviderInvocation,
    context: ComponentOperationProviderContext,
  ) =>
    | ComponentOperationProviderInvocationResult
    | PromiseLike<ComponentOperationProviderInvocationResult>;
}

export interface ComponentOperationProviderDescriptor {
  readonly id: string;
  readonly priority: number;
  readonly tags: readonly string[];
}

export interface ComponentOperationProviderFailure {
  readonly providerId: string;
  readonly code: "provider-failed" | "invalid-result" | "aborted";
  readonly message: string;
}

export type ComponentOperationQueryResult =
  | {
      readonly status: "found";
      readonly componentId: string;
      readonly revision: string;
      readonly operations: readonly ComponentOperation[];
      readonly cacheStatus: "hit" | "miss";
      readonly providerErrors: readonly ComponentOperationProviderFailure[];
    }
  | { readonly status: "not-found"; readonly componentId: string }
  | {
      readonly status: "unavailable";
      readonly componentId: string;
      readonly reason: "provider-not-registered";
    }
  | {
      readonly status: "error";
      readonly componentId: string;
      readonly error: {
        readonly code: "invalid-component-id" | "discovery-failed" | "collection-invalidated";
        readonly message: string;
      };
      readonly providerErrors: readonly ComponentOperationProviderFailure[];
    };

export interface ComponentOperationQueryOptions {
  readonly signal?: AbortSignal;
}

export interface OperationEvidenceReference {
  readonly kind: "visual-snapshot";
  readonly id: string;
  readonly capturedAt: number;
}

export type OperationEvidencePhase = "before" | "after";

export interface OperationEvidenceCollectionContext {
  readonly phase: OperationEvidencePhase;
  readonly invocationId: string;
  readonly component: ComponentIndexRecord;
  readonly operation: ComponentOperation;
  readonly signal: AbortSignal;
}

export interface OperationEvidenceProviderRegistration {
  readonly id: string;
  readonly collect: (context: OperationEvidenceCollectionContext) => unknown | PromiseLike<unknown>;
}

export interface OperationEvidenceProviderDescriptor {
  readonly id: string;
}

export interface OperationEvidenceFailure {
  readonly providerId: string;
  readonly phase: OperationEvidencePhase;
  readonly code: "provider-failed" | "invalid-result" | "aborted";
  readonly message: string;
}

export type OperationStateEvidence =
  | { readonly status: "captured"; readonly snapshot: ComponentStateSnapshot }
  | {
      readonly status: "unavailable";
      readonly reason: "collector-not-registered" | "component-not-found";
    }
  | { readonly status: "error"; readonly message: string };

export interface OperationEvidenceCapture {
  readonly state: OperationStateEvidence;
  readonly references: readonly OperationEvidenceReference[];
  readonly errors: readonly OperationEvidenceFailure[];
  readonly capturedAt: number;
}

export type OperationPolicySafety = OperationSafety | "unclassified";

export type OperationPolicyReason =
  | "allowed-by-default"
  | "confirmed"
  | "confirmation-required"
  | "dangerous-denied"
  | "unclassified-denied"
  | "invalid-request"
  | "component-not-found"
  | "operations-unavailable"
  | "discovery-failed"
  | "operation-not-found"
  | "stale-discovery"
  | "invalid-arguments"
  | "aborted";

export interface OperationPolicyDecision {
  readonly outcome: "allowed" | "denied";
  readonly safety: OperationPolicySafety;
  readonly reason: OperationPolicyReason;
  readonly confirmed: boolean;
}

export type OperationTerminalResult =
  | { readonly status: "succeeded"; readonly value: SerializedValue }
  | {
      readonly status: "rejected";
      readonly code:
        | "invalid-request"
        | "component-not-found"
        | "operations-unavailable"
        | "discovery-failed"
        | "operation-not-found"
        | "stale-discovery"
        | "invalid-arguments"
        | "confirmation-required"
        | "dangerous-denied"
        | "unclassified-denied"
        | "provider-unsupported"
        | "aborted";
      readonly message: string;
    }
  | {
      readonly status: "error";
      readonly code:
        | "provider-failed"
        | "invalid-provider-result"
        | "settle-failed"
        | "internal-error";
      readonly message: string;
    };

export interface OperationTerminalTrace {
  readonly id: string;
  readonly componentId?: string;
  readonly operationId?: string;
  readonly operationName?: string;
  readonly providerId?: string;
  readonly discoveryRevision?: string;
  readonly initiator: OperationInitiator;
  readonly args: readonly SerializedValue[];
  readonly policy: OperationPolicyDecision;
  readonly terminal: OperationTerminalResult;
  readonly before?: OperationEvidenceCapture;
  readonly after?: OperationEvidenceCapture;
  readonly startedAt: number;
  readonly completedAt: number;
  readonly durationMs: number;
}

export interface ComponentOperationInvocationRequest {
  readonly componentId: string;
  readonly operationId: string;
  readonly discoveryRevision: string;
  readonly args?: readonly SerializedValue[];
  readonly confirmed?: boolean;
  readonly initiator?: OperationInitiator;
  readonly signal?: AbortSignal;
}

export type ComponentOperationInvokeResult =
  | {
      readonly status: "succeeded";
      readonly invocationId: string;
      readonly trace: OperationTerminalTrace;
    }
  | {
      readonly status: "rejected";
      readonly invocationId: string;
      readonly trace: OperationTerminalTrace;
    }
  | {
      readonly status: "error";
      readonly invocationId: string;
      readonly trace: OperationTerminalTrace;
    };

export interface OperationTraceQueryOptions {
  readonly componentId?: string;
  readonly limit?: number;
}

export interface RecentOperationTraceResult {
  readonly traces: readonly OperationTerminalTrace[];
  readonly truncated: boolean;
}

export type OperationTraceResult =
  | { readonly status: "found"; readonly trace: OperationTerminalTrace }
  | { readonly status: "not-found"; readonly traceId: string };

export interface OperationSettleContext {
  readonly invocationId: string;
  readonly componentId: string;
  readonly operation: ComponentOperation;
  readonly signal: AbortSignal;
}

export interface ComponentOperationServiceOptions {
  readonly ttlMs?: number;
  readonly traceLimit?: number;
  readonly clock?: () => number;
  readonly settle?: (context: OperationSettleContext) => void | PromiseLike<void>;
}

export interface NormalizedOperationTraceQuery {
  readonly componentId: string | undefined;
  readonly limit: number;
}
