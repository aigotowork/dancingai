import type { ComponentOperation, StateAdapterSnapshot, StyleSource } from "@dancingai/inspection-contracts/values";
import type {
  AdapterDiscoveryRequest,
  AdapterDiscoveryResult,
  AdapterFailure,
  AdapterFailureStage,
  AdapterHealthEvidence,
  AdapterKind,
  AdapterLibraryVersions,
  AdapterManifest,
  AdapterRegistration,
  AdapterRegistryOptions,
  AdapterResult,
  BoundComponentAdapterContext,
  ComponentAdapterContext,
  ComponentAdapterInvocationResult,
  ComponentAdapterMatchResult,
  ComponentAdapterUnsupportedDiagnostic,
  ComponentOperationDiscovery,
  ComponentOperationInvocation,
  DesignToken,
  DesignTokenOptions,
  GlobalStateOptions,
  MaybePromise,
  StyleResolveContext,
} from "../contracts.js";
import type {
  CopiedStyleAttributionContext,
  StyleAttributionOutcome,
} from "../style/style-attribution.js";
import {
  copyStyleAttributionContext,
  styleAttributionInputEvidence,
  validateStyleAdapterAttribution,
} from "../style/style-attribution-boundary.js";
import { evaluateAdapterCompatibility } from "./adapter-compatibility.js";
import {
  type AnyAdapter,
  bindComponentContext,
  cloneManifest,
  componentOperationDescriptorsEqual,
  requireDetectionResult,
  validateDesignTokens,
  validateInvocation,
  validateInvocationResult,
  validateLibraryVersions,
  validateLoadedAdapter,
  validateManifest,
  validateMatchResult,
  validateOperations,
  validateStateSnapshot,
  validateStyleSources,
} from "./adapter-contract-boundary.js";
import {
  AdapterRunError,
  disposedFailure,
  failed,
  failedAt,
  failure,
  invalidResult,
  lookupFailure,
  recordFailure,
  runFailure,
  throwIfAborted,
  unsupported,
  validateComponentRequestContext,
} from "./adapter-execution-boundary.js";

type AnyRegistration = AdapterRegistration<AdapterKind>;
type RegistryRecord = {
  readonly manifest: AdapterManifest;
  readonly load: AnyRegistration["load"];
  loadResult?: Promise<AdapterResult<AnyAdapter>>;
};
const DEFAULT_TIMEOUTS = { loadMs: 5_000, detectMs: 2_000, executeMs: 5_000 } as const;
const MAX_TIMEOUT_MS = 60_000;

function boundedTimeout(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1;
  return Math.min(Math.floor(value), MAX_TIMEOUT_MS);
}
export class AdapterRegistry {
  readonly #records = new Map<string, RegistryRecord>();
  readonly #health = new Map<string, AdapterHealthEvidence>();
  readonly #timeouts: { loadMs: number; detectMs: number; executeMs: number };
  readonly #now: () => number;
  #lifecycleEpoch = 0;
  #disposed = false;

  constructor(options: AdapterRegistryOptions = {}) {
    this.#timeouts = {
      loadMs: boundedTimeout(options.timeouts?.loadMs ?? DEFAULT_TIMEOUTS.loadMs),
      detectMs: boundedTimeout(options.timeouts?.detectMs ?? DEFAULT_TIMEOUTS.detectMs),
      executeMs: boundedTimeout(options.timeouts?.executeMs ?? DEFAULT_TIMEOUTS.executeMs),
    };
    this.#now = options.now ?? Date.now;
  }

  register<K extends AdapterKind>(registration: AdapterRegistration<K>): void {
    if (this.#disposed) throw new TypeError("adapter registry is disposed");
    if (typeof registration !== "object" || registration === null) {
      throw new TypeError("adapter registration must be an object");
    }
    validateManifest(registration.manifest);
    if (typeof registration.load !== "function") {
      throw new TypeError("adapter registration load must be a function");
    }
    if (this.#records.has(registration.manifest.id)) {
      throw new TypeError(`adapter id is already registered: ${registration.manifest.id}`);
    }
    this.#records.set(registration.manifest.id, {
      manifest: cloneManifest(registration.manifest),
      load: registration.load as AnyRegistration["load"],
    });
    this.#health.set(registration.manifest.id, {
      adapterId: registration.manifest.id,
      kind: registration.manifest.kind,
      status: "healthy",
      calls: 0,
      successes: 0,
      failures: 0,
      consecutiveFailures: 0,
    });
  }

  list(kind?: AdapterKind): AdapterManifest[] {
    return [...this.#records.values()]
      .filter((record) => kind === undefined || record.manifest.kind === kind)
      .map((record) => cloneManifest(record.manifest));
  }

  health(adapterId?: string): AdapterHealthEvidence[] {
    if (adapterId !== undefined) {
      const item = this.#health.get(adapterId);
      return item ? [{ ...item }] : [];
    }
    return [...this.#health.values()].map((item) => ({ ...item }));
  }

  dispose(): void {
    if (this.#disposed) return;
    this.#lifecycleEpoch += 1;
    this.#disposed = true;
    for (const [adapterId, item] of this.#health) {
      this.#health.set(adapterId, { ...item, status: "disposed", lastCheckedAt: this.#now() });
    }
  }

  async discover(request: AdapterDiscoveryRequest): Promise<AdapterDiscoveryResult[]> {
    const records = [...this.#records.values()].filter(
      (record) => record.manifest.kind === request.kind,
    );
    if (this.#disposed) {
      return records.map((record) => ({
        manifest: cloneManifest(record.manifest),
        status: "failed",
        error: disposedFailure(
          { adapterId: record.manifest.id, kind: record.manifest.kind },
          "lookup",
        ),
      }));
    }
    try {
      validateLibraryVersions(request.context.libraryVersions);
    } catch (error) {
      return records.map((record) => ({
        manifest: cloneManifest(record.manifest),
        status: "failed",
        error: failure(
          { adapterId: record.manifest.id, kind: record.manifest.kind },
          "lookup",
          "ADAPTER_INVALID_CONTEXT",
          error,
        ),
      }));
    }
    return Promise.all(
      records.map(async (record): Promise<AdapterDiscoveryResult> => {
        const compatibility = evaluateAdapterCompatibility(
          record.manifest,
          request.context.libraryVersions,
        );
        if (compatibility.requiredIncompatible) {
          return {
            manifest: cloneManifest(record.manifest),
            status: "not-matched",
            compatibility: compatibility.evidence,
          };
        }
        if (request.kind === "component") {
          const result = await this.#discoverComponent(record, request.context);
          if (!result.ok) {
            return {
              manifest: cloneManifest(record.manifest),
              status: "failed",
              error: result.error,
              ...(compatibility.evidence.length ? { compatibility: compatibility.evidence } : {}),
            };
          }
          if (result.value.status === "unsupported") {
            return {
              manifest: cloneManifest(record.manifest) as AdapterManifest<"component">,
              status: "unsupported",
              diagnostic: result.value.diagnostic,
              ...(compatibility.evidence.length ? { compatibility: compatibility.evidence } : {}),
            };
          }
          return {
            manifest: cloneManifest(record.manifest),
            status: "matched",
            ...(compatibility.evidence.length ? { compatibility: compatibility.evidence } : {}),
          };
        }
        const result = await this.#run(
          record,
          "detect",
          async (adapter) => {
            if (request.kind === "state" && adapter.kind === "state") {
              return requireDetectionResult(await adapter.detect(request.context));
            }
            if (request.kind === "style" && adapter.kind === "style") {
              return requireDetectionResult(await adapter.detect(request.context));
            }
            return false;
          },
          request.context.signal,
        );
        if (!result.ok) {
          return {
            manifest: cloneManifest(record.manifest),
            status: "failed",
            error: result.error,
            ...(compatibility.evidence.length ? { compatibility: compatibility.evidence } : {}),
          };
        }
        return {
          manifest: cloneManifest(record.manifest),
          status: result.value ? "matched" : "not-matched",
          ...(compatibility.evidence.length ? { compatibility: compatibility.evidence } : {}),
        };
      }),
    );
  }

  async discoverComponentOperations(
    adapterId: string,
    context: ComponentAdapterContext,
  ): Promise<
    AdapterResult<
      | ComponentOperationDiscovery
      | {
          readonly status: "unsupported";
          readonly diagnostic: ComponentAdapterUnsupportedDiagnostic;
        }
    >
  > {
    const recordResult = this.#getRecord(adapterId, "component");
    if (!recordResult.ok) return recordResult;
    const contextResult = validateComponentRequestContext(
      { adapterId, kind: "component" },
      context,
      "detect",
    );
    if (!contextResult.ok) return contextResult;
    const compatibility = this.#preflight(recordResult.value, context.libraryVersions, "detect");
    if (!compatibility.ok) return compatibility;
    if (context.lifecycle.state === "unmounted") {
      return {
        ok: true,
        value: unsupported("COMPONENT_UNMOUNTED", "component is no longer mounted"),
      };
    }
    const matched = await this.#matchComponent(recordResult.value, context);
    if (!matched.ok) return matched;
    if (matched.value.status === "unsupported") return { ok: true, value: matched.value };
    const bound = bindComponentContext(adapterId, context, matched.value.publicApiId);
    if (!bound.ok) return bound;
    const operations = await this.#getComponentOperations(recordResult.value, bound.value);
    if (!operations.ok) return operations;
    return {
      ok: true,
      value: {
        status: "supported",
        adapterId,
        componentId: context.component.id,
        revision: context.lifecycle.revision,
        operations: operations.value,
      },
    };
  }

  async invokeComponentOperation(
    adapterId: string,
    invocation: ComponentOperationInvocation,
    context: ComponentAdapterContext,
  ): Promise<AdapterResult<ComponentAdapterInvocationResult>> {
    const recordResult = this.#getRecord(adapterId, "component");
    if (!recordResult.ok) return recordResult;
    const contextResult = validateComponentRequestContext(
      { adapterId, kind: "component" },
      context,
      "execute",
    );
    if (!contextResult.ok) return contextResult;
    let normalized: ComponentOperationInvocation;
    try {
      normalized = validateInvocation(invocation);
    } catch (error) {
      return failedAt(
        { adapterId, kind: "component" },
        "execute",
        "ADAPTER_INVALID_CONTEXT",
        error,
      );
    }
    if (normalized.componentId !== context.component.id) {
      return failedAt(
        { adapterId, kind: "component" },
        "execute",
        "ADAPTER_INVALID_CONTEXT",
        "operation componentId does not match context",
      );
    }
    const compatibility = this.#preflight(recordResult.value, context.libraryVersions, "execute");
    if (!compatibility.ok) return compatibility;
    if (context.lifecycle.state === "unmounted") {
      return {
        ok: true,
        value: unsupported("COMPONENT_UNMOUNTED", "component is no longer mounted"),
      };
    }
    if (normalized.expectedRevision !== context.lifecycle.revision) {
      return {
        ok: true,
        value: unsupported("COMPONENT_CONTEXT_STALE", "component public API revision is stale"),
      };
    }
    if (context.signal?.aborted) {
      return failedAt(
        { adapterId, kind: "component" },
        "execute",
        "ADAPTER_ABORTED",
        "adapter request was aborted",
      );
    }
    const matched = await this.#matchComponent(recordResult.value, context);
    if (!matched.ok) return matched;
    if (matched.value.status === "unsupported") return { ok: true, value: matched.value };
    const bound = bindComponentContext(adapterId, context, matched.value.publicApiId);
    if (!bound.ok) return bound;
    const operations = await this.#getComponentOperations(recordResult.value, bound.value);
    if (!operations.ok) return operations;
    const current = operations.value.find((operation) => operation.id === normalized.operation.id);
    if (current === undefined) {
      return {
        ok: true,
        value: unsupported("OPERATION_UNAVAILABLE", "operation is not exposed by the public API"),
      };
    }
    if (!componentOperationDescriptorsEqual(normalized.operation, current)) {
      return {
        ok: true,
        value: unsupported("OPERATION_CHANGED", "operation descriptor changed after authorization"),
      };
    }
    return this.#run(
      recordResult.value,
      "execute",
      async (adapter) => {
        if (adapter.kind !== "component") {
          throw new TypeError("adapter kind changed during execution");
        }
        const result = await adapter.invokeOperation(normalized, bound.value);
        return invalidResult(() => validateInvocationResult(result));
      },
      context.signal,
      true,
    );
  }

  async getGlobalState(
    adapterId: string,
    options: GlobalStateOptions = {},
  ): Promise<AdapterResult<StateAdapterSnapshot>> {
    const recordResult = this.#getRecord(adapterId, "state");
    if (!recordResult.ok) return recordResult;
    return this.#executeTyped(
      recordResult.value,
      options.libraryVersions,
      options.signal,
      async (adapter) => {
        if (adapter.kind !== "state") {
          throw new TypeError("adapter kind changed during state capture");
        }
        const snapshot = await adapter.getGlobalState(options);
        return invalidResult(() => validateStateSnapshot(adapterId, snapshot));
      },
    );
  }

  async resolveStyleSources(
    adapterId: string,
    element: Element,
    context: StyleResolveContext = {},
  ): Promise<AdapterResult<readonly StyleSource[]>> {
    const recordResult = this.#getRecord(adapterId, "style");
    if (!recordResult.ok) return recordResult;
    return this.#executeTyped(
      recordResult.value,
      context.libraryVersions,
      context.signal,
      async (adapter) => {
        if (adapter.kind !== "style") {
          throw new TypeError("adapter kind changed during style resolution");
        }
        const sources = await adapter.resolveStyleSources(element, context);
        return invalidResult(() => validateStyleSources(sources));
      },
    );
  }

  async resolveStyleAttributions(
    context: CopiedStyleAttributionContext,
  ): Promise<StyleAttributionOutcome[]> {
    const records = [...this.#records.values()].filter(
      (record) => record.manifest.kind === "style",
    );
    const adapterEpoch = this.adapterEpoch;
    let copied: CopiedStyleAttributionContext;
    try {
      copied = copyStyleAttributionContext(context, adapterEpoch);
    } catch (error) {
      return records.map((record) => ({
        status: "failed",
        adapterId: record.manifest.id,
        ...(record.manifest.version === undefined
          ? {}
          : { adapterVersion: record.manifest.version }),
        adapterEpoch,
        compatibility: [],
        error: failure(
          { adapterId: record.manifest.id, kind: "style" },
          "execute",
          "ADAPTER_INVALID_CONTEXT",
          error,
        ),
      }));
    }
    const inputs = styleAttributionInputEvidence(copied);
    return Promise.all(
      records.map(async (record): Promise<StyleAttributionOutcome> => {
        const compatibility = evaluateAdapterCompatibility(record.manifest, copied.libraryVersions);
        const limitations = (record.manifest.limitations ?? []).slice(0, 16);
        const limitationsTruncated =
          limitations.length < (record.manifest.limitations?.length ?? 0);
        const base = {
          adapterId: record.manifest.id,
          ...(record.manifest.version === undefined
            ? {}
            : { adapterVersion: record.manifest.version }),
          adapterEpoch,
          compatibility: compatibility.evidence,
          inputs,
        };
        if (compatibility.requiredIncompatible) {
          return {
            ...base,
            status: "unsupported",
            reason: "version-unsupported",
            limitations,
            truncated: limitationsTruncated,
          };
        }
        if (record.manifest.version === undefined) {
          return {
            ...base,
            status: "unsupported",
            reason: "adapter-version-unavailable",
            limitations,
            truncated: limitationsTruncated,
          };
        }
        const result = await this.#run(
          record,
          "execute",
          async (adapter) => {
            if (adapter.kind !== "style")
              throw new TypeError("adapter kind changed during attribution");
            if (!adapter.resolveStyleAttribution) return undefined;
            const attribution = await adapter.resolveStyleAttribution(copied);
            return invalidResult(() => validateStyleAdapterAttribution(copied, attribution));
          },
          copied.signal,
        );
        if (!result.ok) return { ...base, status: "failed", error: result.error };
        if (result.value === undefined) {
          return {
            ...base,
            status: "unsupported",
            reason: "copied-attribution-unavailable",
            limitations,
            truncated: limitationsTruncated,
          };
        }
        return {
          ...base,
          status: "succeeded",
          adapterVersion: record.manifest.version,
          attribution: result.value,
        };
      }),
    );
  }

  async getDesignTokens(
    adapterId: string,
    options: DesignTokenOptions = {},
  ): Promise<AdapterResult<readonly DesignToken[]>> {
    const recordResult = this.#getRecord(adapterId, "style");
    if (!recordResult.ok) return recordResult;
    return this.#executeTyped(
      recordResult.value,
      options.libraryVersions,
      options.signal,
      async (adapter) => {
        if (adapter.kind !== "style") {
          throw new TypeError("adapter kind changed during token resolution");
        }
        const getDesignTokens = adapter.getDesignTokens;
        if (!getDesignTokens) return [];
        const tokens = await getDesignTokens(options);
        return invalidResult(() => validateDesignTokens(tokens));
      },
    );
  }

  get size(): number {
    return this.#records.size;
  }

  get adapterEpoch(): number {
    return this.#records.size + (this.#disposed ? 1 : 0);
  }

  async #executeTyped<T>(
    record: RegistryRecord,
    versions: AdapterLibraryVersions | undefined,
    signal: AbortSignal | undefined,
    operation: (adapter: AnyAdapter) => MaybePromise<T>,
  ): Promise<AdapterResult<T>> {
    const compatibility = this.#preflight(record, versions, "execute");
    if (!compatibility.ok) return compatibility;
    return this.#run(record, "execute", operation, signal);
  }

  #getRecord(adapterId: string, kind: AdapterKind): AdapterResult<RegistryRecord> {
    if (this.#disposed)
      return lookupFailure(adapterId, kind, "ADAPTER_DISPOSED", "adapter registry is disposed");
    const record = this.#records.get(adapterId);
    if (!record)
      return lookupFailure(
        adapterId,
        kind,
        "ADAPTER_NOT_FOUND",
        `adapter is not registered: ${adapterId}`,
      );
    if (record.manifest.kind !== kind) {
      return lookupFailure(
        adapterId,
        kind,
        "ADAPTER_KIND_MISMATCH",
        `adapter ${adapterId} is registered as ${record.manifest.kind}, not ${kind}`,
      );
    }
    return { ok: true, value: record };
  }

  #preflight(
    record: RegistryRecord,
    versions: AdapterLibraryVersions | undefined,
    stage: "detect" | "execute",
  ): AdapterResult<true> {
    try {
      validateLibraryVersions(versions);
    } catch (error) {
      return recordFailure(
        { adapterId: record.manifest.id, kind: record.manifest.kind },
        stage,
        "ADAPTER_INVALID_CONTEXT",
        error,
      );
    }
    const compatibility = evaluateAdapterCompatibility(record.manifest, versions);
    if (!compatibility.requiredIncompatible) return { ok: true, value: true };
    return recordFailure(
      { adapterId: record.manifest.id, kind: record.manifest.kind },
      stage,
      "ADAPTER_VERSION_UNSUPPORTED",
      "adapter has a known incompatible required library version",
    );
  }

  async #discoverComponent(
    record: RegistryRecord,
    context: ComponentAdapterContext,
  ): Promise<AdapterResult<ComponentAdapterMatchResult>> {
    const contextResult = validateComponentRequestContext(
      { adapterId: record.manifest.id, kind: "component" },
      context,
      "detect",
    );
    if (!contextResult.ok) return contextResult;
    if (context.lifecycle.state === "unmounted") {
      return {
        ok: true,
        value: unsupported("COMPONENT_UNMOUNTED", "component is no longer mounted"),
      };
    }
    return this.#matchComponent(record, context);
  }

  async #matchComponent(
    record: RegistryRecord,
    context: ComponentAdapterContext,
  ): Promise<AdapterResult<ComponentAdapterMatchResult>> {
    return this.#run(
      record,
      "detect",
      async (adapter) => {
        if (adapter.kind !== "component") {
          throw new TypeError("adapter kind changed during matching");
        }
        return validateMatchResult(await adapter.match(context));
      },
      context.signal,
    );
  }

  async #getComponentOperations(
    record: RegistryRecord,
    context: BoundComponentAdapterContext,
  ): Promise<AdapterResult<readonly ComponentOperation[]>> {
    return this.#run(
      record,
      "detect",
      async (adapter) => {
        if (adapter.kind !== "component") {
          throw new TypeError("adapter kind changed during discovery");
        }
        return validateOperations(context.component.id, await adapter.getOperations(context));
      },
      context.signal,
    );
  }

  async #load(record: RegistryRecord): Promise<AdapterResult<AnyAdapter>> {
    record.loadResult ??= Promise.resolve()
      .then(record.load)
      .then(
        (adapter): AdapterResult<AnyAdapter> => ({
          ok: true,
          value: validateLoadedAdapter(record.manifest, adapter),
        }),
        (error): AdapterResult<AnyAdapter> =>
          failed(
            failure(
              { adapterId: record.manifest.id, kind: record.manifest.kind },
              "load",
              "ADAPTER_LOAD_FAILED",
              error,
            ),
          ),
      )
      .catch(
        (error): AdapterResult<AnyAdapter> =>
          failed(
            failure(
              { adapterId: record.manifest.id, kind: record.manifest.kind },
              "load",
              "INVALID_ADAPTER",
              error,
            ),
          ),
      );
    return record.loadResult;
  }

  async #run<T>(
    record: RegistryRecord,
    stage: "detect" | "execute",
    operation: (adapter: AnyAdapter) => MaybePromise<T>,
    signal?: AbortSignal,
    command = false,
  ): Promise<AdapterResult<T>> {
    const epoch = this.#lifecycleEpoch;
    const startedAt = this.#now();
    let dispatched = false;
    try {
      this.#assertActive(epoch);
      throwIfAborted(signal);
      const loaded = await this.#withTimeout(this.#load(record), "load");
      this.#assertActive(epoch);
      throwIfAborted(signal);
      if (!loaded.ok) {
        this.#recordHealth(record, epoch, loaded.error, this.#now() - startedAt);
        this.#assertActive(epoch);
        return loaded;
      }
      dispatched = command;
      const value = await this.#withTimeout(Promise.resolve(operation(loaded.value)), stage);
      // A command receipt is an execution fact, independent of current query freshness.
      if (!command) {
        this.#assertActive(epoch);
        throwIfAborted(signal);
      }
      if (this.#isActive(epoch)) {
        this.#recordHealth(record, epoch, undefined, this.#now() - startedAt);
      }
      return { ok: true, value };
    } catch (error) {
      const identity = { adapterId: record.manifest.id, kind: record.manifest.kind };
      const durationMs = this.#now() - startedAt;
      const failureResult = this.#isActive(epoch)
        ? runFailure(identity, stage, error, durationMs)
        : disposedFailure(identity, stage);
      if (this.#isActive(epoch)) this.#recordHealth(record, epoch, failureResult, durationMs);
      return failed({ ...failureResult, ...(dispatched ? { execution: "unknown" as const } : {}) });
    }
  }

  async #withTimeout<T>(promise: Promise<T>, stage: AdapterFailureStage): Promise<T> {
    const timeoutMs = this.#timeouts[`${stage}Ms` as "loadMs" | "detectMs" | "executeMs"];
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () =>
          reject(
            new AdapterRunError(
              "timed-out",
              `adapter ${stage} exceeded ${timeoutMs}ms budget`,
              stage,
            ),
          ),
        timeoutMs,
      );
    });
    promise.catch(() => undefined);
    try {
      return await Promise.race([promise, timeout]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }

  #isActive(epoch: number): boolean {
    return !this.#disposed && epoch === this.#lifecycleEpoch;
  }

  #assertActive(epoch: number): void {
    if (!this.#isActive(epoch)) throw new Error("adapter registry is disposed");
  }

  #recordHealth(
    record: RegistryRecord,
    epoch: number,
    error: AdapterFailure | undefined,
    durationMs: number,
  ): void {
    this.#assertActive(epoch);
    const previous = this.#health.get(record.manifest.id) ?? {
      adapterId: record.manifest.id,
      kind: record.manifest.kind,
      status: "healthy" as const,
      calls: 0,
      successes: 0,
      failures: 0,
      consecutiveFailures: 0,
    };
    const status: AdapterHealthEvidence["status"] = !error
      ? "healthy"
      : error.code === "ADAPTER_TIMED_OUT"
        ? "timed-out"
        : error.code === "ADAPTER_ABORTED"
          ? "aborted"
          : "failed";
    this.#health.set(record.manifest.id, {
      ...previous,
      status,
      calls: previous.calls + 1,
      successes: previous.successes + (error ? 0 : 1),
      failures: previous.failures + (error ? 1 : 0),
      consecutiveFailures: error ? previous.consecutiveFailures + 1 : 0,
      ...(error
        ? { lastStage: error.stage, lastCode: error.code, lastMessage: error.message }
        : {}),
      lastDurationMs: durationMs,
      lastCheckedAt: this.#now(),
    });
  }
}
