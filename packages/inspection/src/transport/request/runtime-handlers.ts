import {
  isInventoryGeometryObservationV1,
  isJsonValue,
  PROTOCOL_VERSION,
  RPC_METHODS,
  type RpcRequest,
  type RpcResponse,
  type RuntimeInfo,
  rpcFailure,
  rpcSuccess,
  validateComponentInventoryObservationRequest,
} from "@dancingai/inspection-contracts/protocol";
import type { ComponentDebugBus } from "../../runtime/core/index.js";
import type {
  ComponentQueryReadinessPort,
  RuntimeRpcHandler,
  RuntimeRpcHandlerContext,
} from "../contracts.js";
import { ComponentQueryAdapter } from "./component-query-adapter.js";

export interface RuntimeHandlerRegistry {
  readonly componentQueries: ComponentQueryAdapter;
  readonly custom: Map<string, RuntimeRpcHandler>;
}

export function createRuntimeHandlers(
  bus: ComponentDebugBus,
  readiness?: ComponentQueryReadinessPort,
): RuntimeHandlerRegistry {
  return {
    componentQueries: new ComponentQueryAdapter(bus, readiness),
    custom: new Map<string, RuntimeRpcHandler>([
      [RPC_METHODS.getRuntimeInfo, () => createRuntimeInfo(bus)],
    ]),
  };
}

export async function dispatchRuntimeRequest(
  handlers: RuntimeHandlerRegistry,
  request: RpcRequest,
  context: RuntimeRpcHandlerContext,
): Promise<RpcResponse> {
  if (handlers.componentQueries.handles(request.method)) {
    return handlers.componentQueries.dispatch(request);
  }

  // Client owns the optional producer. A catalog/schema alone installs no handler
  // or capability; this transport only validates its explicit wire boundary.
  const observation =
    request.method === RPC_METHODS.getComponentInventoryObservation
      ? validateComponentInventoryObservationRequest(request)
      : undefined;
  if (observation && !observation.ok)
    return rpcFailure(
      request.id,
      observation.error.code,
      observation.error.message,
      observation.error.data,
    );

  const handler = handlers.custom.get(request.method);
  if (!handler) {
    return rpcFailure(
      request.id,
      "METHOD_NOT_FOUND",
      `Runtime method not found: ${request.method}`,
    );
  }

  const result = await handler(request.params, context);
  if (observation?.ok && !isInventoryGeometryObservationV1(result, observation.params))
    return rpcFailure(
      request.id,
      "INTERNAL_ERROR",
      "Runtime inventory observation returned an invalid result",
    );
  if (result === undefined) return rpcSuccess(request.id);
  if (!isJsonValue(result)) {
    return rpcFailure(
      request.id,
      "INTERNAL_ERROR",
      "Runtime handler returned a non-JSON-safe result",
    );
  }
  return rpcSuccess(request.id, result);
}

function createRuntimeInfo(bus: ComponentDebugBus): RuntimeInfo {
  return { protocolVersion: PROTOCOL_VERSION, ...bus.getRuntimeInfo() };
}
