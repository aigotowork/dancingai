import type {
  ComponentOperation,
  ComponentOperationsSuccessResult,
  GetComponentOperationsResult,
  GetRecentOperationTracesResult,
  InvokeComponentOperationResult,
  OperationParameterSchema,
  OperationSafety,
  SerializedValue,
} from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsFailure, DevtoolsResource } from "../model.js";
export type DevtoolsParameterValidation = "untouched" | "empty" | "valid" | "invalid";

export interface DevtoolsOperationParameterDraft {
  readonly name: string;
  readonly type: OperationParameterSchema["type"];
  readonly required: boolean;
  readonly text: string;
  readonly validation: DevtoolsParameterValidation;
  readonly parsedValue?: SerializedValue;
  readonly errorMessage?: string;
}

export interface DevtoolsOperationFormState {
  readonly operationId: string;
  readonly fields: readonly DevtoolsOperationParameterDraft[];
  readonly valid: boolean;
}

export interface DevtoolsOperationRisk {
  readonly safety: OperationSafety;
  readonly decision: "allow" | "confirm" | "deny";
  readonly confirmationRequired: boolean;
}

export type DevtoolsOperationExecution =
  | { readonly status: "idle" }
  | {
      readonly status: "confirming";
      readonly attemptId: string;
      readonly operationId: string;
      readonly risk: DevtoolsOperationRisk;
    }
  | {
      readonly status: "pending";
      readonly attemptId: string;
      readonly operationId: string;
      readonly risk: DevtoolsOperationRisk;
      readonly startedAt: number;
    }
  | {
      readonly status: "succeeded" | "rejected" | "runtime-error";
      readonly attemptId: string;
      readonly operationId: string;
      readonly result: InvokeComponentOperationResult;
      readonly finishedAt: number;
    }
  | {
      readonly status: "error" | "unknown";
      readonly attemptId: string;
      readonly operationId: string;
      readonly failure: DevtoolsFailure;
      readonly finishedAt: number;
    };

export interface DevtoolsOperationState {
  readonly discovery: DevtoolsResource<Readonly<GetComponentOperationsResult>>;
  readonly selectedOperationId: string | null;
  readonly forms: Readonly<Record<string, DevtoolsOperationFormState>>;
  readonly execution: DevtoolsOperationExecution;
  readonly traces: DevtoolsResource<Readonly<GetRecentOperationTracesResult>>;
}

/**
 * Narrows the validated discovery union to the only outcomes that expose an
 * operation catalog and revision. Non-success outcomes remain in the state
 * resource for truthful presentation, but never participate in invocation.
 */
export function isOperationDiscoverySuccess(
  result: Readonly<GetComponentOperationsResult>,
): result is Readonly<ComponentOperationsSuccessResult> {
  return result.status === "empty" || result.status === "found" || result.status === "truncated";
}

export type OperationAction =
  | { readonly type: "operations.loading" }
  | {
      readonly type: "operations.resolved";
      readonly result: Readonly<GetComponentOperationsResult>;
    }
  | { readonly type: "operations.failed"; readonly failure: DevtoolsFailure }
  | { readonly type: "operation.selected"; readonly operation: ComponentOperation }
  | {
      readonly type: "operation.parameter.changed";
      readonly operationId: string;
      readonly name: string;
      readonly text: string;
    }
  | {
      readonly type: "operation.execution.confirming";
      readonly attemptId: string;
      readonly operationId: string;
      readonly risk: DevtoolsOperationRisk;
    }
  | {
      readonly type: "operation.execution.pending";
      readonly attemptId: string;
      readonly operationId: string;
      readonly risk: DevtoolsOperationRisk;
      readonly startedAt: number;
    }
  | {
      readonly type: "operation.execution.resolved";
      readonly attemptId: string;
      readonly operationId: string;
      readonly result: InvokeComponentOperationResult;
      readonly finishedAt: number;
    }
  | {
      readonly type: "operation.execution.failed";
      readonly uncertain?: boolean;
      readonly attemptId: string;
      readonly operationId: string;
      readonly failure: DevtoolsFailure;
      readonly finishedAt: number;
    }
  | { readonly type: "operation.execution.cancelled" }
  | { readonly type: "operation.traces.loading" }
  | {
      readonly type: "operation.traces.resolved";
      readonly result: Readonly<GetRecentOperationTracesResult>;
    }
  | { readonly type: "operation.traces.failed"; readonly failure: DevtoolsFailure };
