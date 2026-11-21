import type { ComponentIndexRecord, ComponentOperation, SerializedValue } from "@dancingai/inspection-contracts/values";
import { createId } from "@dancingai/inspection-contracts/values";
import { cloneComponentIndexRecord } from "../component/component-index-snapshot.js";
import type { ComponentRegistry } from "../component/component-registry.js";
import type { ComponentStateService } from "../state/component-state-service.js";
import { TaggedSnapshotCache } from "../tagged-snapshot-cache.js";
import type {
  ComponentOperationInvocationRequest,
  ComponentOperationInvokeResult,
  ComponentOperationProviderContext,
  ComponentOperationProviderDescriptor,
  ComponentOperationProviderFailure,
  ComponentOperationProviderInvocationResult,
  ComponentOperationProviderRegistration,
  ComponentOperationQueryOptions,
  ComponentOperationQueryResult,
  ComponentOperationServiceOptions,
  OperationEvidenceCapture,
  OperationEvidenceFailure,
  OperationEvidencePhase,
  OperationEvidenceProviderDescriptor,
  OperationEvidenceProviderRegistration,
  OperationInitiator,
  OperationPolicyDecision,
  OperationTerminalResult,
  OperationTerminalTrace,
  OperationTraceQueryOptions,
  OperationTraceResult,
  RecentOperationTraceResult,
} from "./operation-contracts.js";
import {
  assertComponentId,
  assertEvidenceRegistration,
  assertProviderRegistration,
  assertQueryOptions,
  assertText,
  bestEffortInvocationIdentity,
  type CachedOperationDiscovery,
  cloneProviderFailures,
  cloneResolved,
  compareText,
  componentTag,
  deniedPolicy,
  discoveryError,
  type InternalOperationDiscoveryResult,
  MAX_OPERATION_EVIDENCE_PROVIDERS,
  MAX_OPERATION_PROVIDERS,
  messageFor,
  normalizeTags,
  type OperationProviderRecord,
  policyMessage,
  providerTag,
  type ResolvedOperation,
  readBestEffortInitiator,
  readInvocationRequest,
  readPriority,
  readTraceLimit,
  readTraceQuery,
  readTtl,
  registryTag,
  rejected,
  type ValidatedInvocationRequest,
} from "./operation-discovery.js";
import {
  captureOperationEvidence,
  type OperationEvidenceProviderRecord,
} from "./operation-evidence.js";
import { evaluateOperationPolicy } from "./operation-policy.js";
import {
  cloneAndValidateOperationArgs,
  cloneAndValidateOperationSet,
  cloneAndValidateProviderInvocationResult,
  cloneOperation,
  DEFAULT_OPERATION_BOUNDARY_LIMITS,
  OperationBoundaryError,
} from "./operation-snapshot.js";
import { OperationTraceStore } from "./operation-trace-store.js";

type OperationStateAccess = Pick<
  ComponentStateService,
  "getComponentState" | "invalidateComponentState"
>;

interface FinishInvocationInput {
  readonly invocationId: string;
  readonly startedAt: number;
  readonly initiator: OperationInitiator;
  readonly args: readonly SerializedValue[];
  readonly policy: OperationPolicyDecision;
  readonly terminal: OperationTerminalResult;
  readonly componentId?: string;
  readonly operationId?: string;
  readonly operation?: ComponentOperation;
  readonly providerId?: string;
  readonly discoveryRevision?: string;
  readonly before?: OperationEvidenceCapture;
  readonly after?: OperationEvidenceCapture;
}

/**
 * @aiPurpose Own provider revisions, guarded invocation and terminal operation traces.
 * @aiUsage Compose privately in the Bus with the shared Registry and query/invalidation State access.
 */
export class ComponentOperationService {
  readonly #registry: ComponentRegistry;
  readonly #stateService: OperationStateAccess | undefined;
  readonly #cache = new TaggedSnapshotCache<CachedOperationDiscovery>();
  readonly #providers = new Map<string, OperationProviderRecord>();
  readonly #evidenceProviders = new Map<string, OperationEvidenceProviderRecord>();
  readonly #componentRevisions = new Map<string, number>();
  readonly #traceStore: OperationTraceStore;
  readonly #ttlMs: number;
  readonly #clock: () => number;
  readonly #settle: ComponentOperationServiceOptions["settle"];
  #providerGeneration = 0;
  #evidenceProviderGeneration = 0;
  #epoch = 0;

  constructor(
    registry: ComponentRegistry,
    stateService?: OperationStateAccess,
    options: ComponentOperationServiceOptions = {},
  ) {
    this.#registry = registry;
    this.#stateService = stateService;
    this.#ttlMs = readTtl(options.ttlMs);
    this.#clock = options.clock ?? Date.now;
    this.#settle = options.settle;
    this.#traceStore = new OperationTraceStore(readTraceLimit(options.traceLimit));
  }

  registerOperationProvider(registration: ComponentOperationProviderRegistration): () => void {
    assertProviderRegistration(registration);
    if (!this.#providers.has(registration.id) && this.#providers.size >= MAX_OPERATION_PROVIDERS) {
      throw new RangeError("Too many component operation providers");
    }
    const priority = readPriority(registration.priority);
    const tags = normalizeTags(registration.tags);
    const generation = ++this.#providerGeneration;
    this.#providers.set(registration.id, { ...registration, priority, tags, generation });
    this.#epoch += 1;
    this.#cache.invalidateAll();
    return () => {
      if (this.#providers.get(registration.id)?.generation !== generation) return;
      this.#providers.delete(registration.id);
      this.#epoch += 1;
      this.#cache.invalidateAll();
    };
  }

  listOperationProviders(): ComponentOperationProviderDescriptor[] {
    return this.#sortedProviders().map(({ id, priority, tags }) => ({
      id,
      priority,
      tags: [...tags],
    }));
  }

  registerOperationEvidenceProvider(
    registration: OperationEvidenceProviderRegistration,
  ): () => void {
    assertEvidenceRegistration(registration);
    if (
      !this.#evidenceProviders.has(registration.id) &&
      this.#evidenceProviders.size >= MAX_OPERATION_EVIDENCE_PROVIDERS
    ) {
      throw new RangeError("Too many operation evidence providers");
    }
    const generation = ++this.#evidenceProviderGeneration;
    this.#evidenceProviders.set(registration.id, { ...registration, generation });
    return () => {
      if (this.#evidenceProviders.get(registration.id)?.generation !== generation) return;
      this.#evidenceProviders.delete(registration.id);
    };
  }

  listOperationEvidenceProviders(): OperationEvidenceProviderDescriptor[] {
    return [...this.#evidenceProviders.values()]
      .sort((left, right) => compareText(left.id, right.id))
      .map(({ id }) => ({ id }));
  }

  async getComponentOperations(
    componentId: string,
    options?: ComponentOperationQueryOptions,
  ): Promise<ComponentOperationQueryResult> {
    const result = await this.#discover(componentId, options);
    if (result.status !== "found") return result;
    return {
      status: "found",
      componentId,
      revision: result.revision,
      operations: result.resolved.map(({ operation }) => cloneOperation(operation)),
      cacheStatus: result.cacheStatus,
      providerErrors: cloneProviderFailures(result.providerErrors),
    };
  }

  async invokeComponentOperation(
    request: ComponentOperationInvocationRequest,
  ): Promise<ComponentOperationInvokeResult> {
    const invocationId = createId("operation");
    const startedAt = this.#now();
    let validated: ValidatedInvocationRequest;
    try {
      validated = readInvocationRequest(request);
    } catch (error) {
      return this.#finishInvocation({
        invocationId,
        startedAt,
        initiator: readBestEffortInitiator(request),
        args: [],
        policy: deniedPolicy("unclassified", "invalid-request", false),
        terminal: rejected("invalid-request", messageFor(error)),
        ...bestEffortInvocationIdentity(request),
      });
    }

    if (validated.signal.aborted) {
      return this.#finishInvocation({
        invocationId,
        startedAt,
        initiator: validated.initiator,
        args: [],
        policy: deniedPolicy("unclassified", "aborted", validated.confirmed),
        terminal: rejected("aborted", "Operation invocation was aborted before discovery"),
        componentId: validated.componentId,
        discoveryRevision: validated.discoveryRevision,
      });
    }

    let discovery: InternalOperationDiscoveryResult;
    try {
      discovery = await this.#discover(validated.componentId, { signal: validated.signal });
    } catch (error) {
      return this.#finishInvocation({
        invocationId,
        startedAt,
        initiator: validated.initiator,
        args: [],
        policy: deniedPolicy("unclassified", "discovery-failed", validated.confirmed),
        terminal: rejected("discovery-failed", messageFor(error)),
        componentId: validated.componentId,
        operationId: validated.operationId,
        discoveryRevision: validated.discoveryRevision,
      });
    }
    if (discovery.status !== "found") {
      return this.#finishDiscoveryRejection(invocationId, startedAt, validated, discovery);
    }
    if (validated.discoveryRevision !== discovery.revision) {
      return this.#finishInvocation({
        invocationId,
        startedAt,
        initiator: validated.initiator,
        args: [],
        policy: deniedPolicy("unclassified", "stale-discovery", validated.confirmed),
        terminal: rejected("stale-discovery", "Operation discovery revision is stale"),
        componentId: validated.componentId,
        operationId: validated.operationId,
        discoveryRevision: validated.discoveryRevision,
      });
    }
    const resolved = discovery.resolved.find(
      ({ operation }) => operation.id === validated.operationId,
    );
    if (resolved === undefined) {
      return this.#finishInvocation({
        invocationId,
        startedAt,
        initiator: validated.initiator,
        args: [],
        policy: deniedPolicy("unclassified", "operation-not-found", validated.confirmed),
        terminal: rejected("operation-not-found", "Operation is not in the current discovery"),
        componentId: validated.componentId,
        operationId: validated.operationId,
        discoveryRevision: validated.discoveryRevision,
      });
    }

    let args: SerializedValue[];
    try {
      args = cloneAndValidateOperationArgs(validated.args, resolved.operation);
    } catch (error) {
      return this.#finishInvocation({
        invocationId,
        startedAt,
        initiator: validated.initiator,
        args: [],
        policy: deniedPolicy(resolved.operation.safety, "invalid-arguments", validated.confirmed),
        terminal: rejected("invalid-arguments", messageFor(error)),
        componentId: validated.componentId,
        operation: resolved.operation,
        providerId: resolved.providerId,
        discoveryRevision: validated.discoveryRevision,
      });
    }

    const policy = evaluateOperationPolicy(resolved.operation.safety, validated.confirmed);
    if (policy.outcome === "denied") {
      const code =
        policy.reason === "confirmation-required"
          ? "confirmation-required"
          : policy.reason === "dangerous-denied"
            ? "dangerous-denied"
            : "unclassified-denied";
      return this.#finishInvocation({
        invocationId,
        startedAt,
        initiator: validated.initiator,
        args,
        policy,
        terminal: rejected(code, policyMessage(policy)),
        componentId: validated.componentId,
        operation: resolved.operation,
        providerId: resolved.providerId,
        discoveryRevision: validated.discoveryRevision,
      });
    }

    const before = await this.#captureEvidence(
      "before",
      invocationId,
      discovery.component,
      resolved.operation,
      validated.signal,
    );
    if (validated.signal.aborted) {
      return this.#finishInvocation({
        invocationId,
        startedAt,
        initiator: validated.initiator,
        args,
        policy,
        terminal: rejected("aborted", "Operation invocation was aborted before provider execution"),
        componentId: validated.componentId,
        operation: resolved.operation,
        providerId: resolved.providerId,
        discoveryRevision: validated.discoveryRevision,
        before,
      });
    }
    const provider = this.#providers.get(resolved.providerId);
    if (
      provider?.generation !== resolved.providerGeneration ||
      this.#revisionFor(validated.componentId) !== discovery.revision
    ) {
      return this.#finishInvocation({
        invocationId,
        startedAt,
        initiator: validated.initiator,
        args,
        policy,
        terminal: rejected("stale-discovery", "Operation changed before provider execution"),
        componentId: validated.componentId,
        operation: resolved.operation,
        providerId: resolved.providerId,
        discoveryRevision: validated.discoveryRevision,
        before,
      });
    }

    let terminal: OperationTerminalResult;
    let providerResult: ComponentOperationProviderInvocationResult | undefined;
    try {
      const providerArgs = cloneAndValidateOperationArgs(args, resolved.operation);
      providerResult = cloneAndValidateProviderInvocationResult(
        await provider.invoke(
          {
            componentId: validated.componentId,
            operation: cloneOperation(resolved.operation),
            discoveryRevision: validated.discoveryRevision,
            args: providerArgs,
          },
          this.#providerContext(discovery.component, validated.componentId, validated.signal),
        ),
      );
      terminal =
        providerResult.status === "succeeded"
          ? { status: "succeeded", value: providerResult.value }
          : providerResult.status === "unsupported"
            ? rejected("provider-unsupported", providerResult.message)
            : { status: "error", code: "provider-failed", message: providerResult.message };
    } catch (error) {
      terminal = {
        status: "error",
        code:
          error instanceof OperationBoundaryError ? "invalid-provider-result" : "provider-failed",
        message: messageFor(error),
      };
    }

    this.#stateService?.invalidateComponentState(validated.componentId);
    this.notifyComponentOperationsChanged(validated.componentId);
    let settleError: OperationEvidenceFailure | undefined;
    if (providerResult?.status === "succeeded" && this.#settle !== undefined) {
      try {
        await this.#settle({
          invocationId,
          componentId: validated.componentId,
          operation: cloneOperation(resolved.operation),
          signal: validated.signal,
        });
      } catch (error) {
        settleError = {
          providerId: "runtime-core:settle",
          phase: "after",
          code: "provider-failed",
          message: messageFor(error),
        };
      }
    }
    const after = await this.#captureEvidence(
      "after",
      invocationId,
      discovery.component,
      resolved.operation,
      validated.signal,
    );
    return this.#finishInvocation({
      invocationId,
      startedAt,
      initiator: validated.initiator,
      args,
      policy,
      terminal,
      componentId: validated.componentId,
      operation: resolved.operation,
      providerId: resolved.providerId,
      discoveryRevision: validated.discoveryRevision,
      before,
      after: settleError === undefined ? after : withSettleFailure(after, settleError),
    });
  }

  getOperationTrace(traceId: string): OperationTraceResult {
    assertText(traceId, "Operation trace id");
    return this.#traceStore.get(traceId);
  }

  getRecentOperationTraces(options?: OperationTraceQueryOptions): RecentOperationTraceResult {
    return this.#traceStore.recent(readTraceQuery(options));
  }

  notifyComponentOperationsChanged(componentId: string): number {
    assertComponentId(componentId);
    const revision = (this.#componentRevisions.get(componentId) ?? 0) + 1;
    this.#componentRevisions.set(componentId, revision);
    this.#cache.invalidateTag(componentTag(componentId));
    return revision;
  }

  invalidateOperationCacheTag(tag: string): number {
    assertText(tag, "Operation cache tag", 128);
    this.#epoch += 1;
    return this.#cache.invalidateTag(tag);
  }

  invalidateAllComponentOperations(): number {
    this.#epoch += 1;
    this.#componentRevisions.clear();
    return this.#cache.invalidateAll();
  }

  async #discover(
    componentId: string,
    options?: ComponentOperationQueryOptions,
  ): Promise<InternalOperationDiscoveryResult> {
    let component: ComponentIndexRecord;
    try {
      assertQueryOptions(options);
      const summary = this.#registry.getComponentSummary(componentId);
      if (summary.status === "not-found") return summary;
      component = summary.component;
    } catch (error) {
      return discoveryError(componentId, "invalid-component-id", messageFor(error), []);
    }
    if (this.#providers.size === 0) {
      return { status: "unavailable", componentId, reason: "provider-not-registered" };
    }
    const signal = options?.signal ?? new AbortController().signal;
    if (signal.aborted) {
      return discoveryError(
        componentId,
        "collection-invalidated",
        "Operation discovery was aborted",
        [],
      );
    }
    const generation = this.#registry.generation;
    const revision = this.#revisionFor(componentId);
    const cached = this.#cache.get(componentId, this.#now(), this.#ttlMs);
    if (
      cached.status === "hit" &&
      cached.entry.value.revision === revision &&
      cached.entry.tags.includes(registryTag(generation))
    ) {
      return {
        status: "found",
        componentId,
        component,
        revision,
        resolved: cloneResolved(cached.entry.value.resolved),
        cacheStatus: "hit",
        providerErrors: cloneProviderFailures(cached.entry.value.providerErrors),
      };
    }
    if (cached.status === "hit") this.#cache.invalidateTag(componentTag(componentId));

    const epoch = this.#epoch;
    const componentRevision = this.#componentRevisions.get(componentId) ?? 0;
    const providers = this.#sortedProviders();
    const providerErrors: ComponentOperationProviderFailure[] = [];
    const resolved: ResolvedOperation[] = [];
    const ids = new Set<string>();
    const names = new Set<string>();
    let successfulProviders = 0;
    for (const provider of providers) {
      if (signal.aborted) {
        return discoveryError(
          componentId,
          "collection-invalidated",
          "Operation discovery was aborted",
          providerErrors,
        );
      }
      try {
        const raw: unknown = await provider.getOperations(
          this.#providerContext(component, componentId, signal, componentRevision, generation),
        );
        if (!Array.isArray(raw)) {
          const outcome = cloneAndValidateProviderInvocationResult(raw);
          if (outcome.status === "succeeded")
            throw new OperationBoundaryError("invalid-discovery-result");
          providerErrors.push({
            providerId: provider.id,
            code: "provider-failed",
            message: outcome.message,
          });
          continue;
        }
        const operations = cloneAndValidateOperationSet(raw, componentId);
        const additions = operations.filter(
          (operation) => !ids.has(operation.id) && !names.has(operation.name),
        );
        if (
          resolved.length + additions.length >
          DEFAULT_OPERATION_BOUNDARY_LIMITS.maxTotalOperations
        ) {
          throw new OperationBoundaryError("too-many-total-operations");
        }
        successfulProviders += 1;
        for (const operation of additions) {
          ids.add(operation.id);
          names.add(operation.name);
          resolved.push({
            operation,
            providerId: provider.id,
            providerGeneration: provider.generation,
          });
        }
      } catch (error) {
        providerErrors.push({
          providerId: provider.id,
          code: signal.aborted
            ? "aborted"
            : error instanceof OperationBoundaryError
              ? "invalid-result"
              : "provider-failed",
          message: messageFor(error),
        });
      }
    }
    if (
      this.#epoch !== epoch ||
      this.#registry.generation !== generation ||
      (this.#componentRevisions.get(componentId) ?? 0) !== componentRevision
    ) {
      return discoveryError(
        componentId,
        "collection-invalidated",
        "Operation discovery was invalidated before commit",
        providerErrors,
      );
    }
    if (successfulProviders === 0) {
      return discoveryError(
        componentId,
        "discovery-failed",
        "Every operation provider failed discovery",
        providerErrors,
      );
    }
    const value: CachedOperationDiscovery = {
      revision,
      resolved: cloneResolved(resolved),
      providerErrors: cloneProviderFailures(providerErrors),
    };
    this.#cache.set(componentId, value, this.#now(), [
      "operation",
      componentTag(componentId),
      registryTag(generation),
      ...providers.flatMap((provider) => [providerTag(provider.id), ...provider.tags]),
    ]);
    return {
      status: "found",
      componentId,
      component,
      revision,
      resolved: cloneResolved(resolved),
      cacheStatus: "miss",
      providerErrors,
    };
  }

  #captureEvidence(
    phase: OperationEvidencePhase,
    invocationId: string,
    component: ComponentIndexRecord,
    operation: ComponentOperation,
    signal: AbortSignal,
  ): Promise<OperationEvidenceCapture> {
    return captureOperationEvidence({
      phase,
      invocationId,
      component,
      operation,
      signal,
      ...(this.#stateService === undefined ? {} : { stateService: this.#stateService }),
      providers: [...this.#evidenceProviders.values()],
      now: () => this.#now(),
    });
  }

  #finishDiscoveryRejection(
    invocationId: string,
    startedAt: number,
    request: ValidatedInvocationRequest,
    discovery: Exclude<InternalOperationDiscoveryResult, { readonly status: "found" }>,
  ): ComponentOperationInvokeResult {
    const invalidated =
      discovery.status === "error" && discovery.error.code === "collection-invalidated";
    const reason =
      discovery.status === "not-found"
        ? "component-not-found"
        : discovery.status === "unavailable"
          ? "operations-unavailable"
          : invalidated
            ? request.signal.aborted
              ? "aborted"
              : "stale-discovery"
            : "discovery-failed";
    const message =
      discovery.status === "not-found"
        ? "Component is not in the committed index"
        : discovery.status === "unavailable"
          ? "No operation provider is registered"
          : discovery.error.message;
    return this.#finishInvocation({
      invocationId,
      startedAt,
      initiator: request.initiator,
      args: [],
      policy: deniedPolicy("unclassified", reason, request.confirmed),
      terminal: rejected(reason, message),
      componentId: request.componentId,
      operationId: request.operationId,
      discoveryRevision: request.discoveryRevision,
    });
  }

  #finishInvocation(input: FinishInvocationInput): ComponentOperationInvokeResult {
    const completedAt = this.#now();
    const trace: OperationTerminalTrace = {
      id: input.invocationId,
      ...(input.componentId === undefined ? {} : { componentId: input.componentId }),
      ...(input.operation === undefined
        ? input.operationId === undefined
          ? {}
          : { operationId: input.operationId }
        : { operationId: input.operation.id, operationName: input.operation.name }),
      ...(input.providerId === undefined ? {} : { providerId: input.providerId }),
      ...(input.discoveryRevision === undefined
        ? {}
        : { discoveryRevision: input.discoveryRevision }),
      initiator: input.initiator,
      args: [...input.args],
      policy: input.policy,
      terminal: input.terminal,
      ...(input.before === undefined ? {} : { before: input.before }),
      ...(input.after === undefined ? {} : { after: input.after }),
      startedAt: input.startedAt,
      completedAt,
      durationMs: Math.max(0, completedAt - input.startedAt),
    };
    this.#traceStore.append(trace);
    const stored = this.#traceStore.get(input.invocationId);
    if (stored.status !== "found") throw new Error("Operation trace commit failed");
    if (stored.trace.terminal.status === "succeeded") {
      return { status: "succeeded", invocationId: input.invocationId, trace: stored.trace };
    }
    if (stored.trace.terminal.status === "rejected") {
      return { status: "rejected", invocationId: input.invocationId, trace: stored.trace };
    }
    return { status: "error", invocationId: input.invocationId, trace: stored.trace };
  }

  #providerContext(
    component: ComponentIndexRecord,
    componentId: string,
    signal: AbortSignal,
    componentRevision = this.#componentRevisions.get(componentId) ?? 0,
    registryGeneration = this.#registry.generation,
  ): ComponentOperationProviderContext {
    return {
      component: cloneComponentIndexRecord(component),
      componentRevision,
      registryGeneration,
      signal,
    };
  }

  #revisionFor(componentId: string): string {
    return `${this.#registry.generation}:${this.#epoch}:${this.#componentRevisions.get(componentId) ?? 0}`;
  }

  #sortedProviders(): OperationProviderRecord[] {
    return [...this.#providers.values()].sort(
      (left, right) => right.priority - left.priority || compareText(left.id, right.id),
    );
  }

  #now(): number {
    const value = this.#clock();
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
      throw new RangeError("Operation service clock must return a non-negative finite number");
    }
    return Object.is(value, -0) ? 0 : value;
  }
}

function withSettleFailure(
  evidence: OperationEvidenceCapture,
  failure: OperationEvidenceFailure,
): OperationEvidenceCapture {
  let providerId = failure.providerId;
  for (
    let suffix = 1;
    evidence.errors.some((error) => error.providerId === providerId);
    suffix += 1
  ) {
    providerId = `${failure.providerId}:${suffix}`;
  }
  const retained = evidence.errors.slice(0, MAX_OPERATION_EVIDENCE_PROVIDERS - 1);
  const omitted = evidence.errors.length - retained.length;
  const message =
    omitted === 0
      ? failure.message
      : `${omitted} additional evidence failure(s) omitted; settle failed: ${failure.message}`.slice(
          0,
          500,
        );
  return { ...evidence, errors: [{ ...failure, providerId, message }, ...retained] };
}
