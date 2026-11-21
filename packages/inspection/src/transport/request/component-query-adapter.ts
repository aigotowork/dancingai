import {
  type ComponentFlags,
  type ComponentNotFoundErrorData,
  type ComponentQueryMethod,
  type ComponentSourceLocation,
  type ComponentSummary,
  type ComponentSummaryMeta,
  createComponentIndexReadinessError,
  isComponentQueryMethod,
  isDiveIntoComponentResult,
  isGetComponentSourceResult,
  isGetComponentSummaryResult,
  isGetPageSnapshotResult,
  isSearchComponentsResult,
  type JsonValue,
  RPC_ERROR_CODES,
  RPC_METHODS,
  type RpcRequest,
  type RpcResponse,
  rpcFailure,
  rpcSuccess,
  validateComponentQueryRequest,
} from "@dancingai/inspection-contracts/protocol";
import { ComponentQueryInputError, type ComponentDebugBus } from "../../runtime/core/index.js";
import type { ComponentIndexRecord, DebugMeta, SourceLocation } from "@dancingai/inspection-contracts/values";
import type { ComponentQueryReadiness, ComponentQueryReadinessPort } from "../contracts.js";

const INTERNAL_ERROR_MESSAGE = "Runtime component query failed";

export class ComponentQueryAdapter {
  #bus: ComponentDebugBus | undefined;
  #readiness: ComponentQueryReadinessPort | undefined;
  #released = false;

  constructor(bus: ComponentDebugBus, readiness?: ComponentQueryReadinessPort) {
    this.#bus = bus;
    this.#readiness = readiness;
  }

  handles(method: string): method is ComponentQueryMethod {
    return isComponentQueryMethod(method);
  }

  dispatch(request: RpcRequest): RpcResponse {
    const validated = validateComponentQueryRequest(request);
    if (!validated.ok) {
      return rpcFailure(
        request.id,
        validated.error.code,
        validated.error.message,
        validated.error.data,
      );
    }
    const bus = this.#bus;
    if (this.#released || !bus) return internalFailure(request.id);

    const readiness = this.#readReadiness();
    if (readiness === undefined) return internalFailure(request.id);
    if (readiness === "starting" || readiness === "unsupported" || readiness === "failed") {
      const error = createComponentIndexReadinessError(readiness);
      return rpcFailure(request.id, error.code, error.message, error.data);
    }

    try {
      switch (validated.method) {
        case RPC_METHODS.getPageSnapshot: {
          const outcome = bus.getPageSnapshot(validated.params);
          const result = {
            components: outcome.components.map(projectComponentSummary),
            capturedAt: outcome.capturedAt,
            truncated: outcome.truncated,
            ...(outcome.nextCursor === undefined ? {} : { nextCursor: outcome.nextCursor }),
          };
          return isGetPageSnapshotResult(result, validated.params)
            ? rpcSuccess(request.id, result as unknown as JsonValue)
            : internalFailure(request.id);
        }
        case RPC_METHODS.diveIntoComponent: {
          const outcome = bus.diveIntoComponent(validated.params.componentId, {
            ...(validated.params.limit === undefined ? {} : { limit: validated.params.limit }),
            ...(validated.params.cursor === undefined ? {} : { cursor: validated.params.cursor }),
          });
          if (outcome.status === "not-found") {
            return componentNotFound(request.id, validated.method, outcome.componentId);
          }
          if (outcome.status !== "found") return internalFailure(request.id);
          const result = {
            componentId: outcome.componentId,
            children: outcome.children.map(projectComponentSummary),
            truncated: outcome.truncated,
            ...(outcome.nextCursor === undefined ? {} : { nextCursor: outcome.nextCursor }),
          };
          return isDiveIntoComponentResult(result, validated.params)
            ? rpcSuccess(request.id, result as unknown as JsonValue)
            : internalFailure(request.id);
        }
        case RPC_METHODS.searchComponents: {
          const outcome = bus.searchComponents(validated.params);
          const result = {
            components: outcome.components.map(projectComponentSummary),
            truncated: outcome.truncated,
            ...(outcome.nextCursor === undefined ? {} : { nextCursor: outcome.nextCursor }),
          };
          return isSearchComponentsResult(result, validated.params)
            ? rpcSuccess(request.id, result as unknown as JsonValue)
            : internalFailure(request.id);
        }
        case RPC_METHODS.getComponentSummary: {
          const outcome = bus.getComponentSummary(validated.params.componentId);
          if (outcome.status === "not-found") {
            return componentNotFound(request.id, validated.method, outcome.componentId);
          }
          if (outcome.status !== "found") return internalFailure(request.id);
          const result = { component: projectComponentSummary(outcome.component) };
          return isGetComponentSummaryResult(result, validated.params)
            ? rpcSuccess(request.id, result as unknown as JsonValue)
            : internalFailure(request.id);
        }
        case RPC_METHODS.getComponentSource: {
          const outcome = bus.getComponentSource(validated.params.componentId);
          if (outcome.status === "not-found") {
            return componentNotFound(request.id, validated.method, outcome.componentId);
          }
          if (outcome.status !== "with-source" && outcome.status !== "without-source") {
            return internalFailure(request.id);
          }
          const result = {
            componentId: outcome.componentId,
            source: outcome.status === "with-source" ? projectSource(outcome.source) : null,
          };
          return isGetComponentSourceResult(result, validated.params)
            ? rpcSuccess(request.id, result as unknown as JsonValue)
            : internalFailure(request.id);
        }
      }
    } catch (error) {
      if (error instanceof ComponentQueryInputError && error.code === "stale-cursor")
        return rpcFailure(request.id, RPC_ERROR_CODES.invalidParams, "Component tree changed; refresh this branch before continuing.");
      return internalFailure(request.id);
    }
  }

  release(): void {
    if (this.#released) return;
    this.#released = true;
    this.#readiness = undefined;
    this.#bus = undefined;
  }

  #readReadiness(): ComponentQueryReadiness | undefined {
    if (this.#readiness === undefined) return "ready";

    let readiness: unknown;
    try {
      readiness = this.#readiness.read();
    } catch {
      return undefined;
    }
    return readiness === "starting" ||
      readiness === "ready" ||
      readiness === "unsupported" ||
      readiness === "failed"
      ? readiness
      : undefined;
  }
}

function projectComponentSummary(record: ComponentIndexRecord): ComponentSummary {
  return {
    id: record.id,
    ...(record.locator === undefined ? {} : { locator: { version: 1, path: [...record.locator.path] } }),
    useSiteId: record.useSiteId,
    displayName: record.displayName,
    childCount: record.childrenIds.length,
    flags: projectFlags(record.flags),
    lastSeenAt: record.lastSeenAt,
    ...(record.parentId === undefined ? {} : { parentId: record.parentId }),
    ...(record.meta === undefined ? {} : { meta: projectMeta(record.meta) }),
    ...(record.source === undefined ? {} : { source: projectSource(record.source) }),
  };
}

function projectMeta(meta: DebugMeta): ComponentSummaryMeta {
  return {
    ...(meta.name === undefined ? {} : { name: meta.name }),
    ...(meta.role === undefined ? {} : { role: meta.role }),
    ...(meta.domain === undefined ? {} : { domain: meta.domain }),
    ...(meta.tags === undefined ? {} : { tags: [...meta.tags] }),
  };
}

function projectSource(source: SourceLocation): ComponentSourceLocation {
  return {
    file: source.file,
    line: source.line,
    ...(source.column === undefined ? {} : { column: source.column }),
  };
}

function projectFlags(flags: ComponentIndexRecord["flags"]): ComponentFlags {
  return {
    ...(flags.hasDebugMeta === undefined ? {} : { hasDebugMeta: flags.hasDebugMeta }),
    ...(flags.hasState === undefined ? {} : { hasState: flags.hasState }),
    ...(flags.hasOperations === undefined ? {} : { hasOperations: flags.hasOperations }),
    ...(flags.hasError === undefined ? {} : { hasError: flags.hasError }),
    ...(flags.hasNetwork === undefined ? {} : { hasNetwork: flags.hasNetwork }),
    ...(flags.hasVisualWarning === undefined ? {} : { hasVisualWarning: flags.hasVisualWarning }),
  };
}

function componentNotFound(
  requestId: string,
  method: ComponentNotFoundErrorData["method"],
  componentId: string,
): RpcResponse {
  return rpcFailure(requestId, RPC_ERROR_CODES.componentNotFound, "Component not found", {
    method,
    componentId,
  });
}

function internalFailure(requestId: string): RpcResponse {
  return rpcFailure(requestId, RPC_ERROR_CODES.internalError, INTERNAL_ERROR_MESSAGE);
}
