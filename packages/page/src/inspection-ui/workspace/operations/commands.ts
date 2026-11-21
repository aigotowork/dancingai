import {
  type ComponentOperation,
  type GetComponentOperationsParams,
  type GetRecentOperationTracesParams,
  type InvokeComponentOperationParams,
  isGetComponentOperationsResult,
  isGetRecentOperationTracesResult,
  isInvokeComponentOperationParams,
  isInvokeComponentOperationResult,
  RPC_METHODS,
  type SerializedValue,
} from "@dancingai/inspection-contracts/protocol";
import { applicationValidationError, normalizeApplicationFailure } from "../failure.js";
import type { OperationCommands, OperationContext, OperationHostState } from "./contracts.js";
import { createOperationForm } from "./forms.js";
import {
  type DevtoolsOperationFormState,
  type DevtoolsOperationRisk,
  isOperationDiscoverySuccess,
} from "./model.js";
import { operationRisk } from "./projection.js";

export function createOperationsFeature<Token, S extends OperationHostState>(
  context: OperationContext<Token, S>,
): OperationCommands {
  const isCurrent = (token: Token): boolean =>
    !context.isDisposed() && context.freshness.isCurrent(token, context.store.getState());

  // Resource identity prevents capability withdrawal/re-admission from reviving old intent.
  const admission = () => {
    const admitted = context.store.getState();
    return () => {
      const current = context.store.getState();
      return (
        !context.isDisposed() &&
        current.connection === admitted.connection &&
        current.connection.status === "connected" &&
        current.selectedSessionId === admitted.selectedSessionId &&
        current.selectedComponentId === admitted.selectedComponentId &&
        current.runtimeInfo === admitted.runtimeInfo &&
        current.runtimeInfo.status === "ready" &&
        current.runtimeInfo.data.capabilities.includes("component-operations")
      );
    };
  };
  let catalogCurrent: (() => boolean) | undefined;
  const requireCatalog = () => {
    if (!catalogCurrent?.())
      throw new RangeError("Operation discovery is stale; explicitly discover again");
    context.requireRuntimeCapability("component-operations");
  };

  const refreshOperationTraces = async (limit = 20): Promise<void> => {
    context.assertActive();
    const { selectedSessionId, selectedComponentId, connection } = context.store.getState();
    if (selectedSessionId === null || connection.status !== "connected") return;
    context.requireRuntimeCapability("component-operations");
    const admitted = admission();
    const token = context.freshness.begin("operation-traces", {
      sessionId: selectedSessionId,
      ...(selectedComponentId === null ? {} : { componentId: selectedComponentId }),
    });
    const params: GetRecentOperationTracesParams = {
      limit,
      ...(selectedComponentId === null ? {} : { componentId: selectedComponentId }),
    };
    context.store.dispatch({ type: "operation.traces.loading" });
    try {
      const result = await context.transport.request({
        method: RPC_METHODS.getRecentOperationTraces,
        params,
        sessionId: selectedSessionId,
      });
      if (!isCurrent(token) || !admitted()) return;
      if (!isGetRecentOperationTracesResult(result, params)) {
        throw applicationValidationError("Invalid operation trace response");
      }
      context.store.dispatch({ type: "operation.traces.resolved", result });
    } catch (error) {
      if (!isCurrent(token) || !admitted()) return;
      context.store.dispatch({
        type: "operation.traces.failed",
        failure: normalizeApplicationFailure(error),
      });
    }
  };

  const executeOperation = async (
    operation: ComponentOperation,
    form: DevtoolsOperationFormState,
    risk: DevtoolsOperationRisk,
    attemptId: string,
    confirmed: boolean,
  ): Promise<void> => {
    requireCatalog();
    if (!form.valid) return;
    const state = context.store.getState();
    if (operation.componentId !== state.selectedComponentId) return;
    const sessionId = state.selectedSessionId;
    if (sessionId === null || state.connection.status !== "connected") return;
    const args = form.fields
      .filter((field) => field.validation === "valid")
      .map((field) => field.parsedValue as SerializedValue);
    if (
      (state.operations.discovery.status !== "ready" &&
        state.operations.discovery.status !== "empty") ||
      !isOperationDiscoverySuccess(state.operations.discovery.data)
    ) {
      return;
    }
    const params: InvokeComponentOperationParams = {
      componentId: operation.componentId,
      operationId: operation.id,
      discoveryRevision: state.operations.discovery.data.revision,
      args,
      confirmed,
      initiator: "human",
    };
    if (!isInvokeComponentOperationParams(params)) {
      context.store.dispatch({
        type: "operation.execution.failed",
        attemptId,
        operationId: operation.id,
        failure: {
          code: "INVALID_ARGUMENTS",
          message: "Operation parameters exceed the accepted serialized-value bounds",
          source: "validation",
        },
        finishedAt: context.now(),
      });
      return;
    }

    const admitted = admission();
    const discovery = state.operations.discovery;
    const token = context.freshness.begin("operations", {
      sessionId,
      componentId: operation.componentId,
    });
    context.store.dispatch({
      type: "operation.execution.pending",
      attemptId,
      operationId: operation.id,
      risk,
      startedAt: context.now(),
    });
    try {
      const result = await context.transport.request({
        method: RPC_METHODS.invokeComponentOperation,
        params,
        sessionId,
      });
      if (
        !isCurrent(token) ||
        !admitted() ||
        context.store.getState().operations.discovery !== discovery
      )
        return;
      if (!isInvokeComponentOperationResult(result, params)) {
        throw applicationValidationError("Invalid operation invocation response");
      }
      context.store.dispatch({
        type: "operation.execution.resolved",
        attemptId,
        operationId: operation.id,
        result,
        finishedAt: context.now(),
      });
      // Publication may synchronously trigger host withdrawal/disposal.
      if (isCurrent(token) && admitted()) void refreshOperationTraces();
    } catch (error) {
      if (
        !isCurrent(token) ||
        !admitted() ||
        context.store.getState().operations.discovery !== discovery
      )
        return;
      context.store.dispatch({
        type: "operation.execution.failed",
        attemptId,
        operationId: operation.id,
        failure: normalizeApplicationFailure(error),
        uncertain: true,
        finishedAt: context.now(),
      });
    }
  };

  return {
    async refreshOperations() {
      context.assertActive();
      if (context.store.getState().operations.execution.status === "pending") return;
      const { selectedSessionId, selectedComponentId, connection } = context.store.getState();
      if (
        selectedSessionId === null ||
        selectedComponentId === null ||
        connection.status !== "connected"
      ) {
        return;
      }
      context.requireRuntimeCapability("component-operations");
      const admitted = admission();
      catalogCurrent = undefined;
      const token = context.freshness.begin("operations", {
        sessionId: selectedSessionId,
        componentId: selectedComponentId,
      });
      const params: GetComponentOperationsParams = { componentId: selectedComponentId };
      context.store.dispatch({ type: "operations.loading" });
      try {
        const result = await context.transport.request({
          method: RPC_METHODS.getComponentOperations,
          params,
          sessionId: selectedSessionId,
        });
        if (!isCurrent(token) || !admitted()) return;
        if (!isGetComponentOperationsResult(result, params)) {
          throw applicationValidationError("Invalid operation discovery response");
        }
        context.store.dispatch({ type: "operations.resolved", result });
        const discovered = context.store.getState().operations.discovery;
        catalogCurrent = () =>
          admitted() && context.store.getState().operations.discovery === discovered;
        if (isOperationDiscoverySuccess(result)) {
          const firstOperation = result.operations[0];
          if (firstOperation !== undefined) {
            context.store.dispatch({ type: "operation.selected", operation: firstOperation });
          }
        }
      } catch (error) {
        if (!isCurrent(token) || !admitted()) return;
        context.store.dispatch({
          type: "operations.failed",
          failure: normalizeApplicationFailure(error),
        });
      }
    },
    selectOperation(operationId) {
      context.assertActive();
      if (context.store.getState().operations.execution.status === "pending") return;
      requireCatalog();
      context.store.dispatch({
        type: "operation.selected",
        operation: findOperation(context.store.getState(), operationId),
      });
    },
    updateOperationParameter(operationId, name, text) {
      context.assertActive();
      if (context.store.getState().operations.execution.status === "pending") return;
      requireCatalog();
      context.store.dispatch({ type: "operation.parameter.changed", operationId, name, text });
    },
    async requestOperation(operationId) {
      context.assertActive();
      const state = context.store.getState();
      if (
        state.operations.execution.status === "pending" ||
        state.operations.execution.status === "confirming"
      ) {
        return;
      }
      requireCatalog();
      const operation = findOperation(state, operationId);
      const form = state.operations.forms[operationId] ?? createOperationForm(operation);
      if (!form.valid) return;
      const risk = operationRisk(operation.safety);
      const attemptId = context.nextId("attempt");
      if (risk.decision === "deny") {
        context.store.dispatch({
          type: "operation.execution.failed",
          attemptId,
          operationId,
          failure: {
            code: "DANGEROUS_DENIED",
            message: "Dangerous operations are denied by default",
            source: "protocol",
          },
          finishedAt: context.now(),
        });
        return;
      }
      if (risk.decision === "confirm") {
        context.store.dispatch({
          type: "operation.execution.confirming",
          attemptId,
          operationId,
          risk,
        });
        return;
      }
      await executeOperation(operation, form, risk, attemptId, false);
    },
    async confirmOperation() {
      context.assertActive();
      const execution = context.store.getState().operations.execution;
      if (execution.status !== "confirming") return;
      requireCatalog();
      const operation = findOperation(context.store.getState(), execution.operationId);
      const form =
        context.store.getState().operations.forms[operation.id] ?? createOperationForm(operation);
      await executeOperation(operation, form, execution.risk, execution.attemptId, true);
    },
    cancelOperation() {
      context.assertActive();
      const execution = context.store.getState().operations.execution;
      if (execution.status === "pending") {
        context.freshness.invalidate("operations");
        context.store.dispatch({
          type: "operation.execution.failed",
          attemptId: execution.attemptId,
          operationId: execution.operationId,
          uncertain: true,
          finishedAt: context.now(),
          failure: {
            code: "WAIT_CANCELLED",
            message:
              "Stopped waiting. The operation may have executed; cancellation does not roll it back.",
            source: "transport",
          },
        });
        return;
      }
      context.store.dispatch({ type: "operation.execution.cancelled" });
    },
    refreshOperationTraces,
  };
}

function findOperation(state: OperationHostState, operationId: string): ComponentOperation {
  const resource = state.operations.discovery;
  if (
    (resource.status !== "ready" && resource.status !== "empty") ||
    !isOperationDiscoverySuccess(resource.data)
  ) {
    throw new RangeError("Operations are not loaded");
  }
  const operation = resource.data.operations.find((item) => item.id === operationId);
  if (operation === undefined) throw new RangeError(`Unknown operation: ${operationId}`);
  return operation;
}
