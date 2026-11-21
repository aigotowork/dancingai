import type {
  ComponentIndexRecord,
  ComponentStateSnapshot,
  StateAdapterSnapshot,
} from "@dancingai/inspection-contracts/values";
import { cloneComponentIndexRecord } from "../component/component-index-snapshot.js";
import type { ComponentRegistry } from "../component/component-registry.js";
import { isMountedComponentId } from "../component/mounted-component-id.js";
import { TaggedSnapshotCache } from "../tagged-snapshot-cache.js";
import {
  type ComponentStateAdapterFailure,
  type ComponentStateAdapterSlotRegistration,
  type ComponentStateCollector,
  type ComponentStateCollectorRegistration,
  type ComponentStateFailure,
  type ComponentStateProviderFailure,
  type ComponentStateQueryResult,
  type ComponentStateServiceOptions,
  DEFAULT_COMPONENT_STATE_TIMEOUT_MS,
  DEFAULT_COMPONENT_STATE_TTL_MS,
  type StateAdapterSlotDescriptor,
} from "./state-contracts.js";
import {
  type ComponentStateSnapshotLimits,
  ComponentStateSnapshotValidationError,
  cloneAndValidateComponentStateSnapshot,
  cloneAndValidateStateAdapterSnapshot,
  DEFAULT_COMPONENT_STATE_SNAPSHOT_LIMITS,
} from "./state-snapshot.js";

const MAX_COMPONENT_STATE_TTL_MS = 10_000;
const MAX_TAG_LENGTH = 128;
const MAX_TAGS = 32;

interface CollectorRecord extends Omit<ComponentStateCollectorRegistration, "id" | "tags"> {
  readonly id: string;
  readonly tags: readonly string[];
  readonly generation: number;
}

interface AdapterRecord extends Omit<ComponentStateAdapterSlotRegistration, "tags"> {
  readonly tags: readonly string[];
  readonly generation: number;
}

interface CollectionToken {
  readonly epoch: number;
  readonly generation: number;
  readonly renderRevision: number;
  readonly collectorGeneration: number;
  readonly adapterGeneration: number;
}

interface CachedComponentState {
  readonly snapshot: ComponentStateSnapshot;
  readonly adapterErrors: readonly ComponentStateAdapterFailure[];
}

export class ComponentStateService {
  readonly #registry: ComponentRegistry;
  readonly #cache = new TaggedSnapshotCache<CachedComponentState>();
  readonly #ttlMs: number;
  readonly #timeoutMs: number;
  readonly #clock: () => number;
  readonly #limits: ComponentStateSnapshotLimits;
  readonly #renderRevisions = new Map<string, number>();
  readonly #adapters = new Map<string, AdapterRecord>();
  readonly #pending = new Map<AbortController, string>();
  #collector: CollectorRecord | undefined;
  #collectorGeneration = 0;
  #adapterGeneration = 0;
  #epoch = 0;

  constructor(registry: ComponentRegistry, options: ComponentStateServiceOptions = {}) {
    this.#registry = registry;
    this.#ttlMs = readTtl(options.ttlMs);
    this.#timeoutMs = options.timeoutMs ?? DEFAULT_COMPONENT_STATE_TIMEOUT_MS;
    if (!Number.isSafeInteger(this.#timeoutMs) || this.#timeoutMs < 1 || this.#timeoutMs > 30_000) {
      throw new RangeError("State collection timeout must be an integer between 1 and 30000ms");
    }
    this.#clock = options.clock ?? Date.now;
    this.#limits = readLimits(options.limits);
  }

  registerStateCollector(
    registration: ComponentStateCollectorRegistration | ComponentStateCollector,
  ): () => void {
    const normalized =
      typeof registration === "function" ? { id: "primary", collect: registration } : registration;
    const id = normalized.id ?? "primary";
    assertRegistrationId(id);
    if (typeof normalized.collect !== "function")
      throw new TypeError("State collector must be callable");
    const tags = normalizeTags(normalized.tags);
    const generation = ++this.#collectorGeneration;
    const record: CollectorRecord = { ...normalized, id, tags, generation };
    this.#collector = record;
    this.#epoch += 1;
    this.#abortPending();
    this.#cache.invalidateAll();
    return () => {
      if (this.#collector?.generation !== generation) return;
      this.#collector = undefined;
      this.#epoch += 1;
      this.#abortPending();
      this.#cache.invalidateAll();
    };
  }

  registerStateAdapterSlot(registration: ComponentStateAdapterSlotRegistration): () => void {
    assertRegistrationId(registration.id);
    if (typeof registration.collect !== "function")
      throw new TypeError("State adapter must be callable");
    if (!this.#adapters.has(registration.id) && this.#adapters.size >= this.#limits.maxAdapters) {
      throw new RangeError("Too many state adapter slots");
    }
    const tags = normalizeTags(registration.tags);
    const generation = ++this.#adapterGeneration;
    this.#adapters.set(registration.id, { ...registration, tags, generation });
    this.#epoch += 1;
    this.#abortPending();
    this.#cache.invalidateAll();
    return () => {
      const current = this.#adapters.get(registration.id);
      if (current?.generation !== generation) return;
      this.#adapters.delete(registration.id);
      this.#epoch += 1;
      this.#abortPending();
      this.#cache.invalidateAll();
    };
  }

  listStateAdapterSlots(): StateAdapterSlotDescriptor[] {
    return [...this.#adapters.values()]
      .sort((left, right) => compareIds(left.id, right.id))
      .map(({ id, tags }) => ({ id, tags: [...tags] }));
  }

  async getComponentState(componentId: string): Promise<ComponentStateQueryResult> {
    let selected: ComponentIndexRecord;
    try {
      const summary = this.#registry.getComponentSummary(componentId);
      if (summary.status === "not-found") return summary;
      selected = summary.component;
    } catch (error) {
      return this.#error(componentId, "invalid-component-id", messageFor(error));
    }

    const collector = this.#collector;
    if (collector === undefined) {
      return { status: "unavailable", componentId, reason: "collector-not-registered" };
    }
    const generation = this.#registry.generation;
    const now = this.#clock();
    const cached = this.#cache.get(componentId, now, this.#ttlMs);
    if (cached.status === "hit" && cached.entry.tags.includes(registryTag(generation))) {
      return {
        status: "found",
        componentId,
        snapshot: cloneAndValidateComponentStateSnapshot(
          cached.entry.value.snapshot,
          componentId,
          this.#limits,
        ),
        cacheStatus: "hit",
        adapterErrors: cloneAdapterErrors(cached.entry.value.adapterErrors),
      };
    }
    if (cached.status === "hit") this.#cache.invalidateTag(componentTag(componentId));

    const adapters = [...this.#adapters.values()].sort((left, right) =>
      compareIds(left.id, right.id),
    );
    const token: CollectionToken = {
      epoch: this.#epoch,
      generation,
      renderRevision: this.#renderRevisions.get(componentId) ?? 0,
      collectorGeneration: collector.generation,
      adapterGeneration: this.#adapterGeneration,
    };
    const controller = new AbortController();
    this.#pending.set(controller, componentId);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.#timeoutMs);
    const cancelled = (): ComponentStateQueryResult =>
      this.#error(
        componentId,
        timedOut ? "collector-failed" : "collection-invalidated",
        timedOut
          ? "Component state collection timed out"
          : "Component state collection was invalidated before commit",
        timedOut ? { providerStatus: "error", providerReason: "collection-timeout" } : undefined,
      );
    try {
      let primary: ComponentStateSnapshot;
      try {
        const result: unknown = await awaitCollection(
          collector.collect(componentId, {
            component: cloneComponentIndexRecord(selected),
            signal: controller.signal,
          }),
          controller.signal,
        );
        const failure = readProviderFailure(result);
        if (failure !== undefined) {
          return this.#error(componentId, "collector-failed", failure.message, failure);
        }
        primary = cloneAndValidateComponentStateSnapshot(result, componentId, this.#limits);
      } catch (error) {
        if (controller.signal.aborted) return cancelled();
        return this.#error(
          componentId,
          error instanceof ComponentStateSnapshotValidationError
            ? "invalid-snapshot"
            : "collector-failed",
          messageFor(error),
          providerDiagnostic(error),
        );
      }

      const adapterErrors: ComponentStateAdapterFailure[] = [];
      const adapterSnapshots: StateAdapterSnapshot[] = [];
      const seenAdapters = new Set((primary.relatedGlobalState ?? []).map((item) => item.adapter));
      for (const adapter of adapters) {
        if (controller.signal.aborted) return cancelled();
        try {
          const raw: unknown = await awaitCollection(
            adapter.collect(componentId, {
              component: cloneComponentIndexRecord(selected),
              signal: controller.signal,
            }),
            controller.signal,
          );
          const failure = readProviderFailure(raw);
          if (failure !== undefined) {
            adapterErrors.push({
              adapterId: adapter.id,
              code: "collector-failed",
              message: failure.message,
            });
            continue;
          }
          const values = Array.isArray(raw) ? raw : [raw];
          if (
            values.length > this.#limits.maxAdapters ||
            values.length === 0 ||
            seenAdapters.size + values.length > this.#limits.maxAdapters
          ) {
            throw new ComponentStateSnapshotValidationError("too-many-adapters");
          }
          const slotSnapshots: StateAdapterSnapshot[] = [];
          const slotAdapterIds = new Set<string>();
          for (const value of values) {
            const snapshot = cloneAndValidateStateAdapterSnapshot(value, this.#limits);
            if (seenAdapters.has(snapshot.adapter) || slotAdapterIds.has(snapshot.adapter)) {
              throw new ComponentStateSnapshotValidationError("duplicate-adapter-id");
            }
            slotAdapterIds.add(snapshot.adapter);
            slotSnapshots.push(snapshot);
          }
          cloneAndValidateComponentStateSnapshot(
            {
              ...primary,
              relatedGlobalState: [
                ...(primary.relatedGlobalState ?? []),
                ...adapterSnapshots,
                ...slotSnapshots,
              ],
            },
            componentId,
            this.#limits,
          );
          for (const snapshot of slotSnapshots) seenAdapters.add(snapshot.adapter);
          adapterSnapshots.push(...slotSnapshots);
        } catch (error) {
          if (controller.signal.aborted) return cancelled();
          adapterErrors.push({
            adapterId: adapter.id,
            code:
              error instanceof ComponentStateSnapshotValidationError
                ? "invalid-snapshot"
                : "collector-failed",
            message: messageFor(error),
          });
        }
      }

      if (controller.signal.aborted) return cancelled();
      if (!this.#isCurrent(componentId, token)) {
        return this.#error(
          componentId,
          "collection-invalidated",
          "Component state collection was invalidated before commit",
        );
      }
      let snapshot: ComponentStateSnapshot;
      try {
        snapshot = cloneAndValidateComponentStateSnapshot(
          {
            ...primary,
            ...(adapterSnapshots.length === 0 && primary.relatedGlobalState === undefined
              ? {}
              : {
                  relatedGlobalState: [...(primary.relatedGlobalState ?? []), ...adapterSnapshots],
                }),
          },
          componentId,
          this.#limits,
        );
      } catch (error) {
        return this.#error(componentId, "invalid-snapshot", messageFor(error));
      }
      const tags = [
        "state",
        componentTag(componentId),
        collectorTag(collector.id),
        registryTag(generation),
        ...collector.tags,
        ...adapters.flatMap((adapter) => [adapterTag(adapter.id), ...adapter.tags]),
      ];
      this.#cache.set(
        componentId,
        { snapshot, adapterErrors: cloneAdapterErrors(adapterErrors) },
        this.#clock(),
        tags,
      );
      return {
        status: "found",
        componentId,
        snapshot: cloneAndValidateComponentStateSnapshot(snapshot, componentId, this.#limits),
        cacheStatus: "miss",
        adapterErrors,
      };
    } finally {
      clearTimeout(timer);
      this.#pending.delete(controller);
    }
  }

  notifyComponentRendered(componentId: string): number {
    assertComponentId(componentId);
    const revision = (this.#renderRevisions.get(componentId) ?? 0) + 1;
    this.#renderRevisions.set(componentId, revision);
    this.#abortPending(componentId);
    this.#cache.invalidateTag(componentTag(componentId));
    return revision;
  }

  invalidateComponentState(componentId: string): number {
    assertComponentId(componentId);
    const revision = (this.#renderRevisions.get(componentId) ?? 0) + 1;
    this.#renderRevisions.set(componentId, revision);
    this.#abortPending(componentId);
    return this.#cache.invalidateTag(componentTag(componentId));
  }

  invalidateStateCacheTag(tag: string): number {
    assertTag(tag);
    this.#epoch += 1;
    this.#abortPending();
    return this.#cache.invalidateTag(tag);
  }

  invalidateAllComponentState(): number {
    this.#epoch += 1;
    this.#renderRevisions.clear();
    this.#abortPending();
    return this.#cache.invalidateAll();
  }

  #abortPending(componentId?: string): void {
    for (const [controller, target] of this.#pending) {
      if (componentId === undefined || componentId === target) controller.abort();
    }
  }

  #isCurrent(componentId: string, token: CollectionToken): boolean {
    const collector = this.#collector;
    return (
      this.#epoch === token.epoch &&
      this.#registry.generation === token.generation &&
      (this.#renderRevisions.get(componentId) ?? 0) === token.renderRevision &&
      collector?.generation === token.collectorGeneration &&
      this.#adapterGeneration === token.adapterGeneration
    );
  }

  #error(
    componentId: string,
    code: ComponentStateFailure["code"],
    message: string,
    provider?: Pick<ComponentStateFailure, "providerStatus" | "providerReason" | "providerDetail">,
  ): ComponentStateQueryResult {
    return {
      status: "error",
      componentId,
      error: { code, message: message.slice(0, 512), ...providerDiagnostic(provider) },
    };
  }
}

function providerDiagnostic(
  value: unknown,
): Pick<ComponentStateFailure, "providerStatus" | "providerReason" | "providerDetail"> | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const result: { providerStatus?: string; providerReason?: string; providerDetail?: string } = {};
  try {
    for (const key of ["providerStatus", "providerReason", "providerDetail"] as const) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (descriptor === undefined || !("value" in descriptor) || descriptor.value === undefined)
        continue;
      if (
        typeof descriptor.value !== "string" ||
        !/^[a-z][a-z0-9-]{0,127}$/.test(descriptor.value) ||
        /secret|password|token|authorization|cookie/i.test(descriptor.value)
      )
        return undefined;
      result[key] = descriptor.value;
    }
    return result.providerStatus === undefined ? undefined : result;
  } catch {
    return undefined;
  }
}

function readTtl(value: number | undefined): number {
  const ttl = value ?? DEFAULT_COMPONENT_STATE_TTL_MS;
  if (
    !Number.isFinite(ttl) ||
    !Number.isSafeInteger(ttl) ||
    ttl <= 0 ||
    ttl > MAX_COMPONENT_STATE_TTL_MS
  ) {
    throw new RangeError(
      `Component state TTL must be an integer between 1 and ${MAX_COMPONENT_STATE_TTL_MS}ms`,
    );
  }
  return ttl;
}

function readLimits(
  overrides: Partial<ComponentStateSnapshotLimits> | undefined,
): ComponentStateSnapshotLimits {
  const result = { ...DEFAULT_COMPONENT_STATE_SNAPSHOT_LIMITS, ...(overrides ?? {}) };
  for (const value of Object.values(result)) {
    if (!Number.isSafeInteger(value) || value <= 0)
      throw new RangeError("State snapshot limits must be positive safe integers");
  }
  return result;
}

function normalizeTags(tags: readonly string[] | undefined): readonly string[] {
  if (tags === undefined) return [];
  if (!Array.isArray(tags) || tags.length > MAX_TAGS)
    throw new RangeError("Too many state cache tags");
  const normalized = [...new Set(tags)];
  for (const tag of normalized) assertTag(tag);
  return normalized;
}

function assertRegistrationId(value: unknown): asserts value is string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_TAG_LENGTH ||
    value.trim() !== value
  ) {
    throw new TypeError("State registration id must be a bounded non-empty string");
  }
}

function assertTag(value: unknown): asserts value is string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_TAG_LENGTH ||
    value.trim() !== value
  ) {
    throw new TypeError("State cache tag must be a bounded non-empty string");
  }
}

function assertComponentId(value: unknown): asserts value is string {
  if (!isMountedComponentId(value)) {
    throw new TypeError("Component id must be a bounded mounted-instance id");
  }
}

function componentTag(componentId: string): string {
  return `component:${componentId}`;
}

function collectorTag(id: string): string {
  return `collector:${id}`;
}

function adapterTag(id: string): string {
  return `adapter:${id}`;
}

function registryTag(generation: number): string {
  return `registry:${generation}`;
}

function compareIds(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function messageFor(error: unknown): string {
  return (error instanceof Error ? error.message || error.name : "State collection failed").slice(
    0,
    512,
  );
}

function cloneAdapterErrors(
  errors: readonly ComponentStateAdapterFailure[],
): ComponentStateAdapterFailure[] {
  return errors.map((error) => ({ ...error }));
}

// Race each awaited provider against the request lifetime, including providers that ignore abort.
function awaitCollection(value: unknown, signal: AbortSignal): Promise<unknown> {
  const pending = Promise.resolve(value);
  return new Promise((resolve, reject) => {
    const aborted = () => reject(new Error("State collection aborted"));
    const cleanup = () => signal.removeEventListener("abort", aborted);
    pending.then(
      (result) => {
        cleanup();
        signal.aborted ? aborted() : resolve(result);
      },
      (error: unknown) => {
        cleanup();
        reject(error);
      },
    );
    if (signal.aborted) {
      aborted();
      return;
    }
    signal.addEventListener("abort", aborted, { once: true });
  });
}

function readProviderFailure(value: unknown): ComponentStateProviderFailure | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const status = Object.getOwnPropertyDescriptor(value, "status");
  if (status === undefined) return undefined;
  const fields = Object.getOwnPropertyDescriptors(value);
  const allowed = ["status", "message", "providerStatus", "providerReason", "providerDetail"];
  if (
    (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) ||
    Object.entries(fields).some(([key, field]) => !allowed.includes(key) || !("value" in field)) ||
    (status.value !== "unavailable" && status.value !== "error") ||
    typeof fields.message?.value !== "string" ||
    fields.message.value.length === 0 ||
    fields.message.value.length > 512
  ) {
    throw new ComponentStateSnapshotValidationError("invalid-shape");
  }
  const diagnostic = providerDiagnostic({
    providerStatus: fields.providerStatus?.value ?? status.value,
    providerReason: fields.providerReason?.value,
    providerDetail: fields.providerDetail?.value,
  });
  if (diagnostic === undefined) {
    throw new ComponentStateSnapshotValidationError("invalid-shape");
  }
  return { status: status.value, message: fields.message.value, ...diagnostic };
}
