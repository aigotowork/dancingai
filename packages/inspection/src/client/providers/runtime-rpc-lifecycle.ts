import {
  DEFAULT_OPERATION_QUERY_LIMIT,
  type GetComponentOperationsParams,
  type GetRecentOperationTracesParams,
  type InvokeComponentOperationParams,
  isCaptureVisualContextParams,
  isCaptureVisualContextResult,
  isGetComponentBoxParams,
  isGetComponentBoxResult,
  isGetComponentOperationsParams,
  isGetComponentOperationsResult,
  isGetComponentStateParams,
  isGetComponentStateResult,
  isGetComputedStyleParams,
  isGetComputedStyleResult,
  isGetRecentOperationTracesParams,
  isGetRecentOperationTracesResult,
  isGetStyleSourcesParams,
  isGetStyleSourcesResult,
  isInvokeComponentOperationParams,
  isInvokeComponentOperationResult,
  type OperationEvidence,
  type OperationEvidenceState,
  type OperationRejectionCategory,
  type OperationTerminal,
  type OperationTrace,
  RPC_METHODS,
  type RpcContractMethod,
  type RpcMethodParams,
  type RpcMethodResult,
} from "@dancingai/inspection-contracts/protocol";
import type {
  ComponentDebugBus,
  ComponentOperationQueryResult,
  ComponentVisualBoxQueryResult,
  ComponentVisualComputedStyleQueryResult,
  ComponentVisualContextQueryResult,
  ComponentVisualStyleSourceQueryResult,
  OperationEvidenceCapture as CoreOperationEvidence,
  OperationTerminalResult as CoreOperationTerminal,
  OperationTerminalTrace as CoreOperationTrace,
} from "../../runtime/core/index.js";
import type { RuntimeRpcHandler, RuntimeWsConnection } from "../../transport/index.js";

type RuntimeFeature = "state" | "operations" | "visual";

interface RuntimeFeatureDefinition {
  readonly capability: "hook-state" | "component-operations" | "visual-context";
  readonly handlers: ReadonlyArray<readonly [string, RuntimeRpcHandler]>;
}

interface FeatureRegistration {
  releaseCapability: (() => void) | undefined;
}

interface ConnectionBinding {
  readonly connection: RuntimeWsConnection;
  readonly unregister: Map<RuntimeFeature, Array<() => void>>;
  unsubscribeLifecycle: () => void;
}

export interface ClientRuntimeRpcLifecycle {
  activateState(): () => void;
  activateOperations(): () => void;
  activateVisual(): () => void;
  bindConnection(connection: RuntimeWsConnection): void;
  unbindConnection(): unknown;
  dispose(): unknown;
}

export interface ClientVisualFreshnessPort {
  ensureFresh(): void;
}

/** Gates provider-backed RPC collection on the initial committed React publication. */
export type ClientRuntimeReadiness = PromiseLike<unknown>;

/** Owns capability-gated Phase 4-6 RPC handlers for the current connection epoch. */
export function createClientRuntimeRpcLifecycle(
  bus: ComponentDebugBus,
  visualFreshness?: ClientVisualFreshnessPort,
  runtimeReadiness?: ClientRuntimeReadiness,
  currentCapture?: {waitForCurrentCapture(signal?: AbortSignal): Promise<boolean>},
): ClientRuntimeRpcLifecycle {
  const definitions = createFeatureDefinitions(bus, visualFreshness, runtimeReadiness, currentCapture);
  const active = new Map<RuntimeFeature, FeatureRegistration>();
  let binding: ConnectionBinding | undefined;
  let disposed = false;

  return {
    activateState: () => activate("state"),
    activateOperations: () => activate("operations"),
    activateVisual: () => activate("visual"),
    bindConnection,
    unbindConnection,
    dispose,
  };

  function activate(feature: RuntimeFeature): () => void {
    if (disposed) throw new Error("Cannot activate a disposed Client RPC lifecycle");
    if (active.has(feature)) throw new Error(`Client RPC feature is already active: ${feature}`);
    const definition = definitions[feature];
    active.set(feature, { releaseCapability: undefined });
    let unregister: Array<() => void> | undefined;
    try {
      if (binding !== undefined) {
        unregister = registerHandlers(binding.connection, definition.handlers);
        binding.unregister.set(feature, unregister);
      }
      acquireCapability(feature);
    } catch (error) {
      if (binding !== undefined) binding.unregister.delete(feature);
      cleanupFunctions(unregister);
      releaseCapability(active.get(feature));
      active.delete(feature);
      throw error;
    }

    let released = false;
    return () => {
      if (released) return;
      released = true;
      deactivate(feature);
    };
  }

  function deactivate(feature: RuntimeFeature): unknown {
    const registration = active.get(feature);
    if (registration === undefined) return undefined;
    active.delete(feature);
    let firstError = cleanupFunctions(binding?.unregister.get(feature));
    binding?.unregister.delete(feature);
    firstError ??= releaseCapability(registration);
    return firstError;
  }

  function bindConnection(connection: RuntimeWsConnection): void {
    if (disposed) throw new Error("Cannot bind a disposed Client RPC lifecycle");
    if (binding !== undefined) throw new Error("Client RPC connection is already bound");
    const current: ConnectionBinding = {
      connection,
      unregister: new Map(),
      unsubscribeLifecycle: () => undefined,
    };
    binding = current;
    try {
      current.unsubscribeLifecycle = connection.subscribeLifecycle((observation) => {
        if (binding !== current) return;
        if (observation.state !== "closed" && observation.state !== "disposed") return;
        const bindingError = unbindConnection();
        const capabilityError = releaseCapabilities();
        void bindingError;
        void capabilityError;
      });
      if (binding !== current) {
        current.unsubscribeLifecycle();
        return;
      }
      for (const feature of active.keys()) {
        current.unregister.set(
          feature,
          registerHandlers(connection, definitions[feature].handlers),
        );
        acquireCapability(feature);
      }
    } catch (error) {
      const cleanupError = unbindConnection();
      throw cleanupError ?? error;
    }
  }

  function unbindConnection(): unknown {
    const current = binding;
    if (current === undefined) return undefined;
    binding = undefined;
    let firstError: unknown;
    try {
      current.unsubscribeLifecycle();
    } catch (error) {
      firstError = error;
    }
    for (const unregister of [...current.unregister.values()].reverse()) {
      const unregisterError = cleanupFunctions(unregister);
      firstError ??= unregisterError;
    }
    current.unregister.clear();
    return firstError;
  }

  function acquireCapability(feature: RuntimeFeature): void {
    const registration = active.get(feature);
    if (registration === undefined || registration.releaseCapability !== undefined) return;
    registration.releaseCapability = bus.registerRuntimeCapability(definitions[feature].capability);
  }

  function releaseCapabilities(): unknown {
    let firstError: unknown;
    for (const registration of active.values()) {
      firstError ??= releaseCapability(registration);
    }
    return firstError;
  }

  function releaseCapability(registration: FeatureRegistration | undefined): unknown {
    const release = registration?.releaseCapability;
    if (registration !== undefined) registration.releaseCapability = undefined;
    if (release === undefined) return undefined;
    try {
      release();
      return undefined;
    } catch (error) {
      return error;
    }
  }

  function dispose(): unknown {
    if (disposed) return undefined;
    disposed = true;
    let firstError = unbindConnection();
    for (const feature of [...active.keys()].reverse()) {
      const featureError = deactivate(feature);
      firstError ??= featureError;
    }
    return firstError;
  }
}

function createFeatureDefinitions(
  bus: ComponentDebugBus,
  visualFreshness?: ClientVisualFreshnessPort,
  runtimeReadiness?: ClientRuntimeReadiness,
  currentCapture?: {waitForCurrentCapture(signal?: AbortSignal): Promise<boolean>},
): Record<RuntimeFeature, RuntimeFeatureDefinition> {
  return {
    state: {
      capability: "hook-state",
      handlers: [
        [
          RPC_METHODS.getComponentState,
          (params) => getComponentState(bus, runtimeReadiness, params),
        ],
      ],
    },
    operations: {
      capability: "component-operations",
      handlers: [
        [
          RPC_METHODS.getComponentOperations,
          (params, context) => getComponentOperations(bus, runtimeReadiness, params, currentCapture, context?.signal),
        ],
        [RPC_METHODS.invokeComponentOperation, async (params, context) => {
          if (!isInvokeComponentOperationParams(params)) throw invalidParams(RPC_METHODS.invokeComponentOperation);
          await waitForCurrentCapture(currentCapture, context?.signal);
          return invokeComponentOperation(bus, params);
        }],
        [RPC_METHODS.getRecentOperationTraces, (params) => getRecentOperationTraces(bus, params)],
      ],
    },
    visual: {
      capability: "visual-context",
      handlers: [
        [RPC_METHODS.getComponentBox, (params) => getComponentBox(bus, visualFreshness, params)],
        [
          RPC_METHODS.captureVisualContext,
          (params) => captureVisualContext(bus, visualFreshness, params),
        ],
        [RPC_METHODS.getComputedStyle, (params) => getComputedStyle(bus, visualFreshness, params)],
        [RPC_METHODS.getStyleSources, (params) => getStyleSources(bus, visualFreshness, params)],
      ],
    },
  };
}

async function getComponentState(
  bus: ComponentDebugBus,
  runtimeReadiness: ClientRuntimeReadiness | undefined,
  input: unknown,
): Promise<RpcMethodResult<"get_component_state">> {
  if (!isGetComponentStateParams(input)) throw invalidParams(RPC_METHODS.getComponentState);
  const params: RpcMethodParams<"get_component_state"> = { componentId: input.componentId.trim() };
  await waitForRuntimeReadiness(runtimeReadiness);
  const result = await bus.getComponentState(params.componentId);
  if (!isGetComponentStateResult(result, params))
    throw invalidResult(RPC_METHODS.getComponentState);
  return result;
}

async function getComponentOperations(
  bus: ComponentDebugBus,
  runtimeReadiness: ClientRuntimeReadiness | undefined,
  input: unknown,
  currentCapture?: {waitForCurrentCapture(signal?: AbortSignal): Promise<boolean>},
  signal?: AbortSignal,
): Promise<RpcMethodResult<"get_component_operations">> {
  if (!isGetComponentOperationsParams(input)) {
    throw invalidParams(RPC_METHODS.getComponentOperations);
  }
  const params: GetComponentOperationsParams = { componentId: input.componentId.trim() };
  await waitForRuntimeReadiness(runtimeReadiness);
  // A page-tool render may invalidate React association after initial readiness.
  // Wait for the already scheduled publication before this single read; never replay invocation.
  await waitForCurrentCapture(currentCapture, signal);
  const core = await bus.getComponentOperations(params.componentId);
  const result = mapOperationDiscovery(core);
  if (!isGetComponentOperationsResult(result, params)) {
    throw invalidResult(RPC_METHODS.getComponentOperations);
  }
  return result;
}

/** Gate the first admission only. Core still owns revision/effect checks and is invoked once. */
async function waitForCurrentCapture(
  capture: {waitForCurrentCapture(signal?: AbortSignal): Promise<boolean>} | undefined,
  signal: AbortSignal | undefined,
): Promise<void> {
  if ((capture && !(await capture.waitForCurrentCapture(signal))) || signal?.aborted)
    throw new Error("Component operation is unavailable for the current capture");
}

async function waitForRuntimeReadiness(
  runtimeReadiness: ClientRuntimeReadiness | undefined,
): Promise<void> {
  if (runtimeReadiness === undefined) return;
  try {
    await runtimeReadiness;
  } catch {
    // Readiness outcomes are typed values; a foreign rejected promise must not
    // turn a provider request into an unhandled rejection. The following Core
    // query remains fail-closed and exposes its normal unavailable/error result.
  }
}

async function invokeComponentOperation(
  bus: ComponentDebugBus,
  input: unknown,
): Promise<RpcMethodResult<"invoke_component_operation">> {
  if (!isInvokeComponentOperationParams(input)) {
    throw invalidParams(RPC_METHODS.invokeComponentOperation);
  }
  const params: InvokeComponentOperationParams = {
    componentId: input.componentId.trim(),
    operationId: input.operationId.trim(),
    discoveryRevision: input.discoveryRevision,
    args: input.args,
    confirmed: input.confirmed,
    ...(input.initiator === undefined ? {} : { initiator: input.initiator }),
  };
  const core = await bus.invokeComponentOperation(params);
  const trace = mapOperationTrace(core.trace);
  const base = {
    invocationId: core.invocationId,
    traceId: trace.traceId,
    policy: trace.policy,
    trace,
  };
  let result: RpcMethodResult<"invoke_component_operation">;
  switch (core.status) {
    case "succeeded":
      if (trace.terminal.status !== "succeeded") {
        throw invalidResult(RPC_METHODS.invokeComponentOperation);
      }
      result = { ...base, status: "succeeded", value: trace.terminal.value };
      break;
    case "rejected":
      if (trace.terminal.status !== "rejected") {
        throw invalidResult(RPC_METHODS.invokeComponentOperation);
      }
      result = {
        ...base,
        status: "rejected",
        rejection: {
          category: trace.terminal.category,
          code: trace.terminal.code,
          message: trace.terminal.message,
        },
      };
      break;
    case "error":
      if (trace.terminal.status !== "error") {
        throw invalidResult(RPC_METHODS.invokeComponentOperation);
      }
      result = {
        ...base,
        status: "error",
        error: {
          code: trace.terminal.code,
          message: trace.terminal.message,
        },
      };
      break;
  }
  if (!isInvokeComponentOperationResult(result, params)) {
    throw invalidResult(RPC_METHODS.invokeComponentOperation);
  }
  return result;
}

function getRecentOperationTraces(
  bus: ComponentDebugBus,
  input: unknown,
): RpcMethodResult<"get_recent_operation_traces"> {
  if (!isGetRecentOperationTracesParams(input)) {
    throw invalidParams(RPC_METHODS.getRecentOperationTraces);
  }
  const params: GetRecentOperationTracesParams = {
    ...(input.componentId === undefined ? {} : { componentId: input.componentId.trim() }),
    limit: input.limit ?? DEFAULT_OPERATION_QUERY_LIMIT,
  };
  const core = bus.getRecentOperationTraces(params);
  const traces = core.traces.map(mapOperationTrace);
  const result: RpcMethodResult<"get_recent_operation_traces"> = {
    status: traces.length === 0 ? "empty" : core.truncated ? "truncated" : "found",
    ...(params.componentId === undefined ? {} : { componentId: params.componentId }),
    limit: params.limit ?? DEFAULT_OPERATION_QUERY_LIMIT,
    traces,
    truncated: core.truncated,
  };
  if (!isGetRecentOperationTracesResult(result, params)) {
    throw invalidResult(RPC_METHODS.getRecentOperationTraces);
  }
  return result;
}

async function getComponentBox(
  bus: ComponentDebugBus,
  visualFreshness: ClientVisualFreshnessPort | undefined,
  input: unknown,
): Promise<RpcMethodResult<"get_component_box">> {
  if (!isGetComponentBoxParams(input)) throw invalidParams(RPC_METHODS.getComponentBox);
  const params: RpcMethodParams<"get_component_box"> = { componentId: input.componentId.trim() };
  visualFreshness?.ensureFresh();
  const core = await bus.getComponentBox(params.componentId);
  const value = visualFound(core, "box");
  const result: RpcMethodResult<"get_component_box"> = {
    componentId: value.componentId,
    box: value.box,
    capturedAt: value.capturedAt,
  };
  if (!isGetComponentBoxResult(result, params)) throw invalidResult(RPC_METHODS.getComponentBox);
  return result;
}

async function captureVisualContext(
  bus: ComponentDebugBus,
  visualFreshness: ClientVisualFreshnessPort | undefined,
  input: unknown,
): Promise<RpcMethodResult<"capture_visual_context">> {
  if (!isCaptureVisualContextParams(input)) {
    throw invalidParams(RPC_METHODS.captureVisualContext);
  }
  const params: RpcMethodParams<"capture_visual_context"> = {
    ...input,
    componentId: input.componentId.trim(),
  };
  visualFreshness?.ensureFresh();
  const core = await bus.captureComponentVisualContext(params.componentId, {
    ...(params.includeChildren === undefined ? {} : { includeChildren: params.includeChildren }),
    ...(params.includeDom === undefined ? {} : { includeDom: params.includeDom }),
    ...(params.includeComputedStyle === undefined
      ? {}
      : { includeComputedStyle: params.includeComputedStyle }),
    ...(params.includeStyleSources === undefined
      ? {}
      : { includeStyleSources: params.includeStyleSources }),
    ...(params.maxBoxes === undefined ? {} : { maxBoxes: params.maxBoxes }),
    ...(params.maxCssProperties === undefined ? {} : { maxCssProperties: params.maxCssProperties }),
  });
  if (core.status !== "found") throw coreUnavailable("visual context", core.status);
  const value = visualFound(core, "context");
  const result: RpcMethodResult<"capture_visual_context"> = {
    componentId: value.componentId,
    snapshotId: core.snapshotId,
    viewport: value.viewport,
    componentBox: value.componentBox,
    ...(value.childBoxes === undefined ? {} : { childBoxes: [...value.childBoxes] }),
    ...(value.domBoxes === undefined ? {} : { domBoxes: [...value.domBoxes] }),
    ...(value.computedStyle === undefined ? {} : { computedStyle: value.computedStyle }),
    ...(value.styleSources === undefined ? {} : { styleSources: [...value.styleSources] }),
    capturedAt: value.capturedAt,
  };
  if (!isCaptureVisualContextResult(result, params)) {
    throw invalidResult(RPC_METHODS.captureVisualContext);
  }
  return result;
}

async function getComputedStyle(
  bus: ComponentDebugBus,
  visualFreshness: ClientVisualFreshnessPort | undefined,
  input: unknown,
): Promise<RpcMethodResult<"get_computed_style">> {
  if (!isGetComputedStyleParams(input)) throw invalidParams(RPC_METHODS.getComputedStyle);
  const params: RpcMethodParams<"get_computed_style"> = {
    ...input,
    componentId: input.componentId.trim(),
  };
  visualFreshness?.ensureFresh();
  const core = await bus.getComponentComputedStyle(params.componentId, {
    ...(params.properties === undefined ? {} : { properties: params.properties }),
    ...(params.includeCustomProperties === undefined
      ? {}
      : { includeCustomProperties: params.includeCustomProperties }),
    ...(params.maxProperties === undefined ? {} : { maxProperties: params.maxProperties }),
  });
  const value = visualFound(core, "computed-style");
  const result: RpcMethodResult<"get_computed_style"> = {
    componentId: value.componentId,
    computedStyle: value.computedStyle,
    capturedAt: value.capturedAt,
  };
  if (!isGetComputedStyleResult(result, params)) {
    throw invalidResult(RPC_METHODS.getComputedStyle);
  }
  return result;
}

async function getStyleSources(
  bus: ComponentDebugBus,
  visualFreshness: ClientVisualFreshnessPort | undefined,
  input: unknown,
): Promise<RpcMethodResult<"get_style_sources">> {
  if (!isGetStyleSourcesParams(input)) throw invalidParams(RPC_METHODS.getStyleSources);
  const params: RpcMethodParams<"get_style_sources"> = {
    ...input,
    componentId: input.componentId.trim(),
  };
  visualFreshness?.ensureFresh();
  const core = await bus.getComponentStyleSources(params.componentId, {
    ...(params.properties === undefined ? {} : { properties: params.properties }),
    ...(params.maxSources === undefined ? {} : { maxSources: params.maxSources }),
  });
  const value = visualFound(core, "style-sources");
  const result: RpcMethodResult<"get_style_sources"> = {
    componentId: value.componentId,
    styleSources: [...value.styleSources],
    capturedAt: value.capturedAt,
  };
  if (!isGetStyleSourcesResult(result, params)) {
    throw invalidResult(RPC_METHODS.getStyleSources);
  }
  return result;
}

function mapOperationDiscovery(
  result: ComponentOperationQueryResult,
): RpcMethodResult<"get_component_operations"> {
  switch (result.status) {
    case "found":
      return {
        status: result.operations.length === 0 ? "empty" : "found",
        componentId: result.componentId,
        revision: result.revision,
        operations: [...result.operations],
        cacheStatus: result.cacheStatus,
        providerErrors: result.providerErrors.map((failure) => ({ ...failure })),
        truncated: false,
      };
    case "not-found":
      return { status: result.status, componentId: result.componentId };
    case "unavailable":
      return {
        status: result.status,
        componentId: result.componentId,
        reason: result.reason,
      };
    case "error":
      return {
        status: result.status,
        componentId: result.componentId,
        error: { ...result.error },
        providerErrors: result.providerErrors.map((failure) => ({ ...failure })),
      };
  }
}

function mapOperationTrace(trace: CoreOperationTrace): OperationTrace {
  return {
    traceId: trace.id,
    ...(trace.componentId === undefined ? {} : { componentId: trace.componentId }),
    ...(trace.operationId === undefined ? {} : { operationId: trace.operationId }),
    ...(trace.operationName === undefined ? {} : { operationName: trace.operationName }),
    ...(trace.providerId === undefined ? {} : { providerId: trace.providerId }),
    ...(trace.discoveryRevision === undefined
      ? {}
      : { discoveryRevision: trace.discoveryRevision }),
    initiator: trace.initiator,
    args: [...trace.args],
    policy: { ...trace.policy },
    terminal: mapOperationTerminal(trace.terminal),
    ...(trace.before === undefined ? {} : { before: mapOperationEvidence(trace.before) }),
    ...(trace.after === undefined ? {} : { after: mapOperationEvidence(trace.after) }),
    startedAt: trace.startedAt,
    completedAt: trace.completedAt,
    durationMs: trace.durationMs,
  };
}

function mapOperationTerminal(trace: CoreOperationTrace["terminal"]): OperationTerminal {
  if (trace.status !== "rejected") return { ...trace };
  return { ...trace, category: rejectionCategory(trace.code) };
}

function rejectionCategory(
  code: Extract<CoreOperationTerminal, { status: "rejected" }>["code"],
): OperationRejectionCategory {
  switch (code) {
    case "confirmation-required":
    case "dangerous-denied":
    case "unclassified-denied":
      return "policy";
    case "stale-discovery":
      return "stale";
    case "provider-unsupported":
      return "unsupported";
    case "component-not-found":
    case "operations-unavailable":
    case "discovery-failed":
    case "operation-not-found":
      return "unavailable";
    case "invalid-request":
    case "invalid-arguments":
      return "invalid";
    case "aborted":
      return "aborted";
    default:
      throw new Error(`Unknown operation rejection code: ${code}`);
  }
}

function mapOperationEvidence(evidence: CoreOperationEvidence): OperationEvidence {
  const state: OperationEvidenceState =
    evidence.state.status === "captured"
      ? { status: "captured" }
      : evidence.state.status === "unavailable"
        ? { status: "missing", reason: evidence.state.reason }
        : { status: "failed", message: evidence.state.message };
  return {
    state,
    visual: {
      status:
        evidence.references.length > 0
          ? "captured"
          : evidence.errors.length > 0
            ? "failed"
            : "missing",
      references: [...evidence.references],
    },
    errors: [...evidence.errors],
    capturedAt: evidence.capturedAt,
  };
}

function visualFound(
  result: ComponentVisualBoxQueryResult,
  kind: "box",
): Extract<ComponentVisualBoxQueryResult, { status: "found" }>["value"];
function visualFound(
  result: ComponentVisualContextQueryResult,
  kind: "context",
): Extract<ComponentVisualContextQueryResult, { status: "found" }>["value"];
function visualFound(
  result: ComponentVisualComputedStyleQueryResult,
  kind: "computed-style",
): Extract<ComponentVisualComputedStyleQueryResult, { status: "found" }>["value"];
function visualFound(
  result: ComponentVisualStyleSourceQueryResult,
  kind: "style-sources",
): Extract<ComponentVisualStyleSourceQueryResult, { status: "found" }>["value"];
function visualFound(
  result:
    | ComponentVisualBoxQueryResult
    | ComponentVisualContextQueryResult
    | ComponentVisualComputedStyleQueryResult
    | ComponentVisualStyleSourceQueryResult,
  kind: "box" | "context" | "computed-style" | "style-sources",
) {
  if (result.status !== "found") throw coreUnavailable(`visual ${kind}`, result.status);
  if (result.value.kind !== kind) throw invalidResult(kind);
  return result.value;
}

function registerHandlers(
  connection: RuntimeWsConnection,
  handlers: RuntimeFeatureDefinition["handlers"],
): Array<() => void> {
  const unregister: Array<() => void> = [];
  try {
    for (const [method, handler] of handlers) {
      unregister.push(connection.registerHandler(method, handler));
    }
  } catch (error) {
    cleanupFunctions(unregister);
    throw error;
  }
  return unregister;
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

function invalidParams(method: RpcContractMethod | string): TypeError {
  return new TypeError(`Invalid params for ${method}`);
}

function invalidResult(method: RpcContractMethod | string): TypeError {
  return new TypeError(`Invalid result for ${method}`);
}

function coreUnavailable(feature: string, status: string): Error {
  return new Error(`Core ${feature} is unavailable: ${status}`);
}
