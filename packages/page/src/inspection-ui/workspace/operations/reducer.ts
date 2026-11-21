import { createOperationForm, updateOperationForm } from "./forms.js";
import { emptyOperationState } from "./initial.js";
import {
  type DevtoolsOperationState,
  isOperationDiscoverySuccess,
  type OperationAction,
} from "./model.js";

export function reduceOperationState(
  operations: DevtoolsOperationState,
  action: OperationAction,
): DevtoolsOperationState {
  return reduce({ operations }, action).operations;
}
function reduce(
  state: { operations: DevtoolsOperationState },
  action: OperationAction,
): { operations: DevtoolsOperationState } {
  switch (action.type) {
    case "operations.loading":
      return {
        ...state,
        operations: { ...emptyOperationState("idle"), discovery: { status: "loading" } },
      };
    case "operations.resolved":
      return {
        ...state,
        operations: {
          ...emptyOperationState("idle"),
          discovery: {
            status:
              isOperationDiscoverySuccess(action.result) && action.result.operations.length === 0
                ? "empty"
                : "ready",
            data: action.result,
          },
        },
      };
    case "operations.failed":
      return {
        ...state,
        operations: {
          ...emptyOperationState("idle"),
          discovery: { status: "error", failure: action.failure },
        },
      };
    case "operation.selected": {
      if (state.operations.execution.status === "pending") return state;
      if (action.operation.id === state.operations.selectedOperationId) return state;
      const form =
        state.operations.forms[action.operation.id] ?? createOperationForm(action.operation);
      return {
        ...state,
        operations: {
          ...state.operations,
          selectedOperationId: action.operation.id,
          forms: Object.freeze({ ...state.operations.forms, [action.operation.id]: form }),
          execution: { status: "idle" },
        },
      };
    }
    case "operation.parameter.changed": {
      if (state.operations.execution.status === "pending") return state;
      const form = state.operations.forms[action.operationId];
      if (form === undefined) return state;
      return {
        ...state,
        operations: {
          ...state.operations,
          forms: Object.freeze({
            ...state.operations.forms,
            [action.operationId]: updateOperationForm(form, action.name, action.text),
          }),
          execution:
            state.operations.execution.status === "unknown"
              ? state.operations.execution
              : { status: "idle" },
        },
      };
    }
    case "operation.execution.confirming":
      return {
        ...state,
        operations: {
          ...state.operations,
          execution: {
            status: "confirming",
            attemptId: action.attemptId,
            operationId: action.operationId,
            risk: action.risk,
          },
        },
      };
    case "operation.execution.pending":
      return {
        ...state,
        operations: {
          ...state.operations,
          execution: { status: "pending", ...action },
        },
      };
    case "operation.execution.resolved":
      return {
        ...state,
        operations: {
          ...state.operations,
          execution: {
            status: action.result.status === "error" ? "runtime-error" : action.result.status,
            attemptId: action.attemptId,
            operationId: action.operationId,
            result: action.result,
            finishedAt: action.finishedAt,
          },
        },
      };
    case "operation.execution.failed":
      return {
        ...state,
        operations: {
          ...state.operations,
          execution: { ...action, status: action.uncertain ? "unknown" : "error" },
        },
      };
    case "operation.execution.cancelled":
      return {
        ...state,
        operations: { ...state.operations, execution: { status: "idle" } },
      };
    case "operation.traces.loading":
      return {
        ...state,
        operations: { ...state.operations, traces: { status: "loading" } },
      };
    case "operation.traces.resolved":
      return {
        ...state,
        operations: {
          ...state.operations,
          traces: {
            status: action.result.traces.length === 0 ? "empty" : "ready",
            data: action.result,
          },
        },
      };
    case "operation.traces.failed":
      return {
        ...state,
        operations: {
          ...state.operations,
          traces: { status: "error", failure: action.failure },
        },
      };
    default:
      return state;
  }
}
