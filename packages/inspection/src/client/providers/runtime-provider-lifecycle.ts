import {
  AdapterRegistry,
  type ComponentAdapterContext,
  mediaElementAdapterRegistration,
} from "../../adapters/index.js";
import type {
  ComponentDebugBus,
  ComponentOperationProviderContext,
  ComponentOperationProviderInvocationResult,
  ComponentVisualProviderRequest,
  ComponentVisualProviderResult,
  ComponentVisualProviderValue,
} from "../../runtime/core/index.js";
import type {
  ReactOperationInvocationValue,
  ReactOperationProviderResult,
  ReactProviderPortLease,
} from "../../runtime/react/index.js";
import {
  type ComponentRootBorrower,
  createVisualContextCollector,
  type VisualBox,
  VisualCaptureError,
  type VisualContextCollector,
  type VisualStyleSource,
} from "../../runtime/visual/index.js";
import type { ClientAdapterContextLifecycle } from "./adapter-context-lifecycle.js";
import type {
  ClientRuntimeRpcLifecycle,
  ClientVisualFreshnessPort,
} from "./runtime-rpc-lifecycle.js";

const REACT_PROVIDER_ID = "runtime-react";
const ADAPTER_PROVIDER_ID = "component-adapters";
const VISUAL_PROVIDER_ID = "runtime-visual";

type RuntimeFeature = "state" | "operations" | "visual";
type CapturedVisualContext = Awaited<ReturnType<VisualContextCollector["captureComponent"]>>;

interface VisualCollectorPort {
  captureComponent(
    componentId: string,
    options?: Parameters<VisualContextCollector["captureComponent"]>[1],
  ): Promise<CapturedVisualContext>;
  getComponentBox: VisualContextCollector["getComponentBox"];
  getComponentComputedStyle: VisualContextCollector["getComponentComputedStyle"];
  getComponentStyleSources(
    componentId: string,
    options?: Parameters<VisualContextCollector["getComponentStyleSources"]>[1],
  ): Promise<readonly VisualStyleSource[]>;
}

export interface RuntimeProviderIdentityPort {
  isProviderContextCurrent(registryGeneration?: number): boolean;
  acquireProviderPorts(): ReactProviderPortLease | undefined;
}

export interface ClientRuntimeProviderLifecycleOptions {
  readonly bus: ComponentDebugBus;
  readonly identity: RuntimeProviderIdentityPort;
  readonly runtimeRpc: Pick<
    ClientRuntimeRpcLifecycle,
    "activateState" | "activateOperations" | "activateVisual"
  >;
  readonly visualFreshness?: ClientVisualFreshnessPort;
  readonly adapterRegistry?: AdapterRegistry;
  readonly adapterContext?: Pick<ClientAdapterContextLifecycle, "getSnapshot" | "subscribe">;
  readonly document?: Document;
  readonly now?: () => number;
  readonly visualCollectorFactory?: (rootBorrower: ComponentRootBorrower) => VisualCollectorPort;
}

export interface ClientRuntimeProviderLifecycle {
  activate(): unknown;
  dispose(): unknown;
}

/** Composes accepted React, Adapter, and Visual providers before advertising RPC support. */
export function createClientRuntimeProviderLifecycle(
  options: ClientRuntimeProviderLifecycleOptions,
): ClientRuntimeProviderLifecycle {
  const registrations = new Map<RuntimeFeature, Array<() => void>>();
  const now = options.now ?? Date.now;
  let adapterContextUnsubscribe: (() => void) | undefined;
  let activated = false;
  let disposed = false;

  return { activate, dispose };

  function activate(): unknown {
    if (disposed) throw new Error("Cannot activate a disposed Client provider lifecycle");
    if (activated) return undefined;
    activated = true;

    const lease = options.identity.acquireProviderPorts();
    if (lease === undefined) return new Error("React provider ports are unavailable");

    let firstError: unknown;
    if (options.adapterContext !== undefined) {
      try {
        adapterContextUnsubscribe = options.adapterContext.subscribe(() => {
          if (disposed) return;
          try {
            options.bus.invalidateAllComponentOperations();
          } catch {
            // A concurrent terminal transition already makes operation results unusable.
          }
        });
      } catch (error) {
        firstError = error;
      }
    }

    const stateError = activateFeature("state", (cleanup) => {
      cleanup.push(
        options.bus.registerStateCollector({
          id: REACT_PROVIDER_ID,
          collect(componentId, context) {
            const result = lease.hookState.collect(componentId, context);
            if (result.status === "ok" || result.status === "redacted") return result.value;
            return {
              status: result.status === "error" ? "error" : "unavailable",
              message: providerOutcomeMessage("React Hook state", result),
              providerStatus: result.status,
              ...("reason" in result ? { providerReason: result.reason } : {}),
              ...("detail" in result && result.detail !== undefined
                ? { providerDetail: result.detail }
                : {}),
            };
          },
        }),
      );
      cleanup.push(options.runtimeRpc.activateState());
    });
    firstError ??= stateError;

    const operationError = activateFeature("operations", (cleanup) => {
      cleanup.push(
        options.bus.registerOperationProvider({
          id: REACT_PROVIDER_ID,
          getOperations(context) {
            assertProviderContextCurrent(options.identity, context);
            const result = lease.operationDiscovery.discover(context);
            if (result.status === "ok") return result.value.operations;
            return {
              status: result.status === "error" ? "error" : "unsupported",
              code: `react-${result.status}`,
              message: providerOutcomeMessage("React operation discovery", result),
            };
          },
          async invoke(invocation, context) {
            assertProviderContextCurrent(options.identity, context);
            return mapReactInvocation(await lease.invocation.invoke(invocation, context));
          },
        }),
      );

      const adapters = options.adapterRegistry ?? new AdapterRegistry();
      if (options.adapterRegistry === undefined) {
        adapters.register(mediaElementAdapterRegistration());
        cleanup.push(() => adapters.dispose());
      }
      cleanup.push(
        options.bus.registerOperationProvider({
          id: ADAPTER_PROVIDER_ID,
          async getOperations(context) {
            const resolved = resolveAdapterContext(
              lease,
              context,
              options.identity,
              options.adapterContext,
            );
            if (resolved === undefined) return [];
            const operations = [];
            for (const manifest of adapters.list("component")) {
              const result = await adapters.discoverComponentOperations(
                manifest.id,
                resolved.context,
              );
              assertProviderContextCurrent(options.identity, context);
              assertAdapterContextCurrent(options.adapterContext, resolved.generation);
              if (!result.ok) continue;
              if (result.value.status === "supported") operations.push(...result.value.operations);
            }
            return operations;
          },
          async invoke(invocation, context) {
            const resolved = resolveAdapterContext(
              lease,
              context,
              options.identity,
              options.adapterContext,
            );
            if (resolved === undefined) {
              return unsupportedInvocation("PUBLIC_API_UNAVAILABLE", "Public API is unavailable");
            }
            for (const manifest of adapters.list("component")) {
              const discovery = await adapters.discoverComponentOperations(
                manifest.id,
                resolved.context,
              );
              assertProviderContextCurrent(options.identity, context);
              assertAdapterContextCurrent(options.adapterContext, resolved.generation);
              if (!discovery.ok) continue;
              if (
                discovery.value.status !== "supported" ||
                !discovery.value.operations.some(
                  (operation) => operation.id === invocation.operation.id,
                )
              ) {
                continue;
              }
              const result = await adapters.invokeComponentOperation(
                manifest.id,
                {
                  componentId: invocation.componentId,
                  operation: invocation.operation,
                  expectedRevision: resolved.context.lifecycle.revision,
                  args: invocation.args,
                },
                resolved.context,
              );
              if (!result.ok) {
                return {
                  status: "error",
                  code:
                    result.error.execution === "unknown" ? "execution-unknown" : result.error.code,
                  message:
                    result.error.execution === "unknown"
                      ? `Operation was dispatched; execution result is unknown. ${result.error.message}`.slice(
                          0,
                          500,
                        )
                      : result.error.message,
                };
              }
              return result.value.status === "succeeded"
                ? result.value
                : unsupportedInvocation(
                    result.value.diagnostic.code,
                    result.value.diagnostic.message,
                  );
            }
            return unsupportedInvocation(
              "OPERATION_UNAVAILABLE",
              "Adapter operation is unavailable",
            );
          },
        }),
      );
      cleanup.push(options.runtimeRpc.activateOperations());
    });
    firstError ??= operationError;

    const visualError = activateFeature("visual", (cleanup) => {
      const collector =
        options.visualCollectorFactory?.(lease.association) ??
        createVisualContextCollector({
          rootBorrower: lease.association,
          ...(options.document === undefined ? {} : { document: options.document }),
          now,
        });
      cleanup.push(
        options.bus.registerVisualProvider({
          id: VISUAL_PROVIDER_ID,
          capabilities: ["box", "context", "computed-style", "style-sources"],
          collect(request, context) {
            return collectVisual(collector, request, context.signal, now);
          },
        }),
      );
      cleanup.push(
        options.bus.registerOperationEvidenceProvider({
          id: VISUAL_PROVIDER_ID,
          async collect(context) {
            options.visualFreshness?.ensureFresh();
            const result = await options.bus.captureComponentVisualContext(context.component.id, {
              includeChildren: false,
              includeDom: false,
              includeComputedStyle: true,
              includeStyleSources: true,
            });
            return result.status === "found"
              ? [
                  {
                    kind: "visual-snapshot" as const,
                    id: result.snapshotId,
                    capturedAt: result.value.capturedAt,
                  },
                ]
              : [];
          },
        }),
      );
      cleanup.push(options.runtimeRpc.activateVisual());
    });
    firstError ??= visualError;

    return firstError;
  }

  function activateFeature(
    feature: RuntimeFeature,
    setup: (cleanup: Array<() => void>) => void,
  ): unknown {
    const cleanup: Array<() => void> = [];
    try {
      setup(cleanup);
      registrations.set(feature, cleanup);
      return undefined;
    } catch (error) {
      const cleanupError = cleanupFunctions(cleanup);
      return cleanupError ?? error;
    }
  }

  function dispose(): unknown {
    if (disposed) return undefined;
    disposed = true;
    let firstError: unknown;
    const contextCleanup = adapterContextUnsubscribe;
    adapterContextUnsubscribe = undefined;
    try {
      contextCleanup?.();
    } catch (error) {
      firstError = error;
    }
    for (const feature of ["visual", "operations", "state"] as const) {
      const cleanup = registrations.get(feature);
      registrations.delete(feature);
      const cleanupError = cleanupFunctions(cleanup);
      firstError ??= cleanupError;
    }
    return firstError;
  }
}

function resolveAdapterContext(
  lease: ReactProviderPortLease,
  context: ComponentOperationProviderContext,
  identity: RuntimeProviderIdentityPort,
  adapterContext?: Pick<ClientAdapterContextLifecycle, "getSnapshot">,
): { readonly context: ComponentAdapterContext; readonly generation?: number } | undefined {
  assertProviderContextCurrent(identity, context);
  const result = lease.publicContext.resolve(context);
  if (result.status === "ok") {
    const current = adapterContext?.getSnapshot();
    const libraryVersions = current?.libraryVersions ?? {};
    return {
      context: {
        ...result.value,
        ...(Object.keys(libraryVersions).length === 0
          ? {}
          : { libraryVersions: Object.freeze({ ...libraryVersions }) }),
      },
      ...(current === undefined ? {} : { generation: current.generation }),
    };
  }
  if (
    result.status === "not-found" ||
    result.status === "unmounted" ||
    result.status === "unsupported"
  ) {
    return undefined;
  }
  throw providerOutcomeError("React public context", result);
}

function assertProviderContextCurrent(
  identity: RuntimeProviderIdentityPort,
  context: ComponentOperationProviderContext,
): void {
  if (!identity.isProviderContextCurrent(context.registryGeneration)) {
    throw new Error("React capture publication is pending");
  }
}

function assertAdapterContextCurrent(
  adapterContext: Pick<ClientAdapterContextLifecycle, "getSnapshot"> | undefined,
  generation: number | undefined,
): void {
  if (generation !== undefined && adapterContext?.getSnapshot().generation !== generation) {
    throw new Error("Adapter context changed during component operation request");
  }
}

function mapReactInvocation(
  result: ReactOperationProviderResult<ReactOperationInvocationValue>,
): ComponentOperationProviderInvocationResult {
  if (result.status === "ok") {
    return { status: "succeeded", value: result.value.value };
  }
  if (result.status === "error") {
    return {
      status: "error",
      code: "react-error",
      message: providerOutcomeMessage("React operation invocation", result),
    };
  }
  return unsupportedInvocation(
    `react-${result.status}-${"reason" in result ? result.reason : "unavailable"}`,
    providerOutcomeMessage("React operation invocation", result),
  );
}

function unsupportedInvocation(
  code: string,
  message: string,
): ComponentOperationProviderInvocationResult {
  return { status: "unsupported", code, message };
}

async function collectVisual(
  collector: VisualCollectorPort,
  request: ComponentVisualProviderRequest,
  signal: AbortSignal,
  now: () => number,
): Promise<ComponentVisualProviderResult> {
  try {
    switch (request.kind) {
      case "box": {
        const box = await collector.getComponentBox(request.componentId, { signal });
        return {
          status: "found",
          value: {
            kind: "box",
            componentId: request.componentId,
            box: copyBox(box),
            capturedAt: boundedNow(now),
          },
        };
      }
      case "context": {
        const value = await collector.captureComponent(request.componentId, {
          signal,
          ...request.options,
        });
        return { status: "found", value: mapVisualContext(request.componentId, value) };
      }
      case "computed-style": {
        const computedStyle = await collector.getComponentComputedStyle(request.componentId, {
          signal,
          ...request.options,
        });
        return {
          status: "found",
          value: {
            kind: "computed-style",
            componentId: request.componentId,
            computedStyle: { ...computedStyle },
            capturedAt: boundedNow(now),
          },
        };
      }
      case "style-sources": {
        const styleSources = await collector.getComponentStyleSources(request.componentId, {
          signal,
          ...request.options,
        });
        return {
          status: "found",
          value: {
            kind: "style-sources",
            componentId: request.componentId,
            styleSources: styleSources.map(copyStyleSource),
            capturedAt: boundedNow(now),
          },
        };
      }
    }
  } catch (error) {
    if (error instanceof VisualCaptureError) {
      if (
        error.code === "target-not-found" ||
        error.code === "association-not-found" ||
        error.code === "association-unavailable" ||
        error.code === "association-stale" ||
        error.code === "association-released" ||
        error.code === "association-disposed"
      ) {
        return { status: "unavailable", reason: "target-unavailable" };
      }
      if (error.code === "document-unavailable" || error.code === "viewport-unavailable") {
        return { status: "unavailable", reason: "environment-unavailable" };
      }
    }
    throw error;
  }
}

function mapVisualContext(
  componentId: string,
  context: CapturedVisualContext,
): ComponentVisualProviderValue {
  if (context.componentBox === undefined) {
    throw new VisualCaptureError("target-not-found", { type: "component", componentId });
  }
  return {
    kind: "context",
    componentId,
    viewport: { ...context.viewport },
    componentBox: copyBox(context.componentBox),
    ...(context.childBoxes === undefined ? {} : { childBoxes: context.childBoxes.map(copyBox) }),
    ...(context.domBoxes === undefined ? {} : { domBoxes: context.domBoxes.map(copyBox) }),
    ...(context.computedStyle === undefined ? {} : { computedStyle: { ...context.computedStyle } }),
    ...(context.styleSources === undefined
      ? {}
      : { styleSources: context.styleSources.map(copyStyleSource) }),
    capturedAt: context.capturedAt,
  };
}

function copyBox(box: VisualBox): VisualBox {
  return { ...box };
}

function copyStyleSource(source: VisualStyleSource): VisualStyleSource {
  return {
    ...source,
    ...(source.declarations === undefined ? {} : { declarations: { ...source.declarations } }),
  };
}

function providerOutcomeError(
  feature: string,
  result: { readonly status: string; readonly reason?: string; readonly detail?: string },
): Error {
  return new Error(providerOutcomeMessage(feature, result));
}

function providerOutcomeMessage(
  feature: string,
  result: { readonly status: string; readonly reason?: string; readonly detail?: string },
): string {
  return `${feature} is unavailable: ${result.status}${
    result.reason === undefined ? "" : `/${result.reason}`
  }${result.detail === undefined ? "" : ` (${result.detail})`}`;
}

function cleanupFunctions(functions: Array<() => void> | undefined): unknown {
  if (functions === undefined) return undefined;
  let firstError: unknown;
  for (const cleanup of functions.splice(0).reverse()) {
    try {
      cleanup();
    } catch (error) {
      firstError ??= error;
    }
  }
  return firstError;
}

function boundedNow(now: () => number): number {
  try {
    const value = now();
    return Number.isSafeInteger(value) && value >= 0 ? value : Date.now();
  } catch {
    return Date.now();
  }
}
