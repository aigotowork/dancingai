import type {
  ComponentOperation,
  GetComponentOperationsResult,
  GetRecentOperationTracesResult,
} from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsResource, IssueCapabilityView } from "../model.js";
import {
  type DevtoolsOperationExecution,
  type DevtoolsOperationFormState,
  type DevtoolsOperationRisk,
  type DevtoolsOperationState,
  isOperationDiscoverySuccess,
} from "./model.js";
export interface DevtoolsOperationViewModel {
  readonly id: string;
  readonly operation: ComponentOperation;
  readonly risk: DevtoolsOperationRisk;
  readonly form: DevtoolsOperationFormState | null;
  readonly selected: boolean;
}

export interface DevtoolsOperationsViewModel {
  readonly discovery: DevtoolsResource<Readonly<GetComponentOperationsResult>>;
  readonly items: readonly DevtoolsOperationViewModel[];
  readonly selected: DevtoolsOperationViewModel | null;
  readonly execution: DevtoolsOperationExecution;
  readonly traces: DevtoolsResource<Readonly<GetRecentOperationTracesResult>>;
}

export function operationRisk(safety: ComponentOperation["safety"]): DevtoolsOperationRisk {
  if (safety === "read" || safety === "local-state") {
    return { safety, decision: "allow", confirmationRequired: false };
  }
  if (safety === "network-read" || safety === "mutation") {
    return { safety, decision: "confirm", confirmationRequired: true };
  }
  return { safety, decision: "deny", confirmationRequired: false };
}

export interface OperationView {
  readonly operations: DevtoolsOperationsViewModel;
  readonly capabilities: readonly IssueCapabilityView[];
}
export function projectOperations(operations: DevtoolsOperationState): DevtoolsOperationsViewModel {
  const operationCatalog =
    (operations.discovery.status === "ready" || operations.discovery.status === "empty") &&
    isOperationDiscoverySuccess(operations.discovery.data)
      ? operations.discovery.data
      : null;
  const operationItems = Object.freeze(
    (operationCatalog?.operations ?? []).map((operation) => ({
      id: operation.id,
      operation,
      risk: operationRisk(operation.safety),
      form: operations.forms[operation.id] ?? null,
      selected: operations.selectedOperationId === operation.id,
    })),
  );

  return {
    discovery: operations.discovery,
    items: operationItems,
    selected: operationItems.find((item) => item.selected) ?? null,
    execution: operations.execution,
    traces: operations.traces,
  };
}
