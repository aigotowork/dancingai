import type { ComponentIndexRecord } from "@dancingai/inspection-contracts/values";
import { createId } from "@dancingai/inspection-contracts/values";
import type { ComponentRegistry } from "../component/component-registry.js";
import {
  type ComponentVisualProviderValue,
  cloneComponentVisualProviderValue,
} from "./component-visual-value.js";
import { collectVisualProvider } from "./visual-collection.js";
import {
  type ComponentVisualBoxQueryResult,
  type ComponentVisualComputedStyleOptions,
  type ComponentVisualComputedStyleQueryResult,
  type ComponentVisualContextOptions,
  type ComponentVisualContextQueryResult,
  type ComponentVisualError,
  type ComponentVisualFailure,
  type ComponentVisualNotFound,
  type ComponentVisualProviderDescriptor,
  type ComponentVisualProviderRegistration,
  type ComponentVisualServiceOptions,
  type ComponentVisualSnapshotQueryResult,
  type ComponentVisualStyleSourceOptions,
  type ComponentVisualStyleSourceQueryResult,
  type ComponentVisualUnavailable,
  DEFAULT_COMPONENT_VISUAL_CACHE_LIMIT,
  MAX_ERROR_MESSAGE_LENGTH,
} from "./visual-contracts.js";
import {
  buildVisualRequestTags,
  compareVisualText,
  createBoxVisualRequest,
  createComputedStyleVisualRequest,
  createContextVisualRequest,
  createStyleSourcesVisualRequest,
  createVisualCacheKey,
  type NormalizedVisualProviderRegistration,
  type NormalizedVisualRequest,
  normalizeVisualProviderRegistration,
  readComponentVisualId,
  readVisualCacheTag,
  readVisualSnapshotId,
  readVisualSnapshotLimit,
  readVisualTtl,
} from "./visual-request.js";
import { VisualSnapshotStore } from "./visual-snapshot-store.js";

interface ProviderRecord extends NormalizedVisualProviderRegistration {
  readonly generation: number;
}

interface CacheEntry {
  readonly value: ComponentVisualProviderValue;
  readonly snapshotId?: string;
  readonly storedAt: number;
  readonly tags: readonly string[];
}

interface CollectionToken {
  readonly providerEpoch: number;
  readonly providerGeneration: number;
  readonly registryGeneration: number;
  readonly componentRevision: number;
  readonly allInvalidationEpoch: number;
  readonly tagEpochs: readonly (readonly [string, number])[];
}

interface InFlightCollection {
  readonly componentId: string;
  readonly tags: readonly string[];
  readonly controller: AbortController;
  readonly promise: Promise<CollectionOutcome>;
}

type CollectionOutcome =
  | { readonly status: "found"; readonly entry: CacheEntry }
  | ComponentVisualUnavailable
  | ComponentVisualError;

type VisualQueryResult =
  | ComponentVisualBoxQueryResult
  | ComponentVisualContextQueryResult
  | ComponentVisualComputedStyleQueryResult
  | ComponentVisualStyleSourceQueryResult;

export class ComponentVisualService {
  readonly #registry: ComponentRegistry;
  readonly #cache = new Map<string, CacheEntry>();
  readonly #snapshots: VisualSnapshotStore;
  readonly #ttlMs: number;
  readonly #clock: () => number;
  readonly #visualRevisions = new Map<string, number>();
  readonly #tagEpochs = new Map<string, number>();
  readonly #inFlight = new Map<string, InFlightCollection>();
  #provider: ProviderRecord | undefined;
  #providerGeneration = 0;
  #providerEpoch = 0;
  #allInvalidationEpoch = 0;

  constructor(registry: ComponentRegistry, options: ComponentVisualServiceOptions = {}) {
    this.#registry = registry;
    this.#ttlMs = readVisualTtl(options.ttlMs);
    this.#clock = options.clock ?? Date.now;
    this.#snapshots = new VisualSnapshotStore(readVisualSnapshotLimit(options.snapshotLimit));
  }

  registerVisualProvider(registration: ComponentVisualProviderRegistration): () => void {
    const normalized = normalizeVisualProviderRegistration(registration);
    const generation = ++this.#providerGeneration;
    this.#provider = { ...normalized, generation };
    this.#providerEpoch += 1;
    this.#invalidateAll("visual-provider");
    return () => {
      if (this.#provider?.generation !== generation) return;
      this.#provider = undefined;
      this.#providerEpoch += 1;
      this.#invalidateAll("visual-provider");
    };
  }

  getVisualProvider(): ComponentVisualProviderDescriptor | undefined {
    const provider = this.#provider;
    return provider === undefined
      ? undefined
      : {
          id: provider.id,
          tags: [...provider.tags],
          capabilities: [...provider.capabilities],
        };
  }

  getComponentBox(componentId: string): Promise<ComponentVisualBoxQueryResult> {
    return this.#collect(
      createBoxVisualRequest(componentId),
    ) as Promise<ComponentVisualBoxQueryResult>;
  }

  captureComponentVisualContext(
    componentId: string,
    options?: ComponentVisualContextOptions,
  ): Promise<ComponentVisualContextQueryResult> {
    return this.#collect(
      createContextVisualRequest(componentId, options),
    ) as Promise<ComponentVisualContextQueryResult>;
  }

  getComponentComputedStyle(
    componentId: string,
    options?: ComponentVisualComputedStyleOptions,
  ): Promise<ComponentVisualComputedStyleQueryResult> {
    return this.#collect(
      createComputedStyleVisualRequest(componentId, options),
    ) as Promise<ComponentVisualComputedStyleQueryResult>;
  }

  getComponentStyleSources(
    componentId: string,
    options?: ComponentVisualStyleSourceOptions,
  ): Promise<ComponentVisualStyleSourceQueryResult> {
    return this.#collect(
      createStyleSourcesVisualRequest(componentId, options),
    ) as Promise<ComponentVisualStyleSourceQueryResult>;
  }

  getVisualSnapshot(snapshotId: string): ComponentVisualSnapshotQueryResult {
    return this.#snapshots.get(readVisualSnapshotId(snapshotId));
  }

  notifyComponentVisualChanged(componentId: string): number {
    const id = readComponentVisualId(componentId);
    const revision = (this.#visualRevisions.get(id) ?? 0) + 1;
    this.#visualRevisions.set(id, revision);
    this.#invalidateComponentTag(id);
    return revision;
  }

  invalidateComponentVisual(componentId: string): number {
    const id = readComponentVisualId(componentId);
    const revision = (this.#visualRevisions.get(id) ?? 0) + 1;
    this.#visualRevisions.set(id, revision);
    return this.#invalidateComponentTag(id);
  }

  invalidateVisualCacheTag(tag: string): number {
    const normalized = readVisualCacheTag(tag);
    this.#tagEpochs.set(normalized, (this.#tagEpochs.get(normalized) ?? 0) + 1);
    let removed = 0;
    for (const [key, entry] of this.#cache) {
      if (entry.tags.includes(normalized)) {
        this.#cache.delete(key);
        removed += 1;
      }
    }
    for (const collection of this.#inFlight.values()) {
      if (collection.tags.includes(normalized)) collection.controller.abort();
    }
    return removed;
  }

  invalidateAllComponentVisuals(): number {
    this.#allInvalidationEpoch += 1;
    const removed = this.#cache.size;
    this.#cache.clear();
    this.#visualRevisions.clear();
    for (const collection of this.#inFlight.values()) collection.controller.abort();
    return removed;
  }

  async #collect(request: NormalizedVisualRequest): Promise<VisualQueryResult> {
    const component = this.#readComponent(request.componentId);
    if (component.status !== "found") return component;
    const provider = this.#provider;
    if (provider === undefined) {
      return {
        status: "unavailable",
        componentId: request.componentId,
        reason: "provider-not-registered",
      };
    }
    if (!provider.capabilities.includes(request.kind)) {
      return {
        status: "unavailable",
        componentId: request.componentId,
        reason: "capability-not-supported",
      };
    }

    const generation = this.#registry.generation;
    const tags = buildVisualRequestTags(request.componentId, generation, provider);
    const token = this.#token(request.componentId, generation, provider, tags);
    const key = createVisualCacheKey(request, token);
    const cached = this.#readCache(key, this.#now());
    if (cached !== undefined && cached.value.kind === request.kind) {
      return this.#foundResult(request, cached, "hit");
    }

    const currentCollection = this.#inFlight.get(key);
    if (currentCollection !== undefined) {
      return this.#resultFromCollection(request, await currentCollection.promise);
    }

    const controller = new AbortController();
    const promise = this.#collectMiss(request, provider, generation, tags, token, controller);
    const inFlight: InFlightCollection = {
      componentId: request.componentId,
      tags,
      controller,
      promise,
    };
    this.#inFlight.set(key, inFlight);
    try {
      return this.#resultFromCollection(request, await promise);
    } finally {
      if (this.#inFlight.get(key) === inFlight) this.#inFlight.delete(key);
    }
  }

  async #collectMiss(
    request: NormalizedVisualRequest,
    provider: ProviderRecord,
    generation: number,
    tags: readonly string[],
    token: CollectionToken,
    controller: AbortController,
  ): Promise<CollectionOutcome> {
    const result = await collectVisualProvider(request, provider, {
      componentId: request.componentId,
      componentRevision: token.componentRevision,
      registryGeneration: generation,
      signal: controller.signal,
    });
    if (!this.#isCurrent(request.componentId, token)) {
      return this.#invalidated(request.componentId);
    }
    if (result.status === "error") {
      return this.#error(request.componentId, result.error.code, result.error.message);
    }
    if (result.status === "unavailable") {
      return {
        status: "unavailable",
        componentId: request.componentId,
        reason: result.reason,
      };
    }
    const value = result.value;

    let snapshotId: string | undefined;
    if (value.kind === "context") {
      snapshotId = createVisualSnapshotId(this.#snapshots);
      this.#snapshots.append(snapshotId, value);
    }
    const entry: CacheEntry = {
      value: cloneComponentVisualProviderValue(value),
      ...(snapshotId === undefined ? {} : { snapshotId }),
      storedAt: this.#now(),
      tags,
    };
    const key = createVisualCacheKey(request, token);
    this.#setCache(key, entry);
    return { status: "found", entry };
  }

  #readComponent(
    componentId: string,
  ):
    | { readonly status: "found"; readonly component: ComponentIndexRecord }
    | ComponentVisualNotFound {
    const summary = this.#registry.getComponentSummary(componentId);
    return summary.status === "found" ? summary : { status: "not-found", componentId };
  }

  #foundResult(
    request: NormalizedVisualRequest,
    entry: CacheEntry,
    cacheStatus: "hit" | "miss",
  ): VisualQueryResult {
    const value = cloneComponentVisualProviderValue(entry.value);
    if (request.kind === "context" && value.kind === "context") {
      if (entry.snapshotId === undefined)
        return this.#error(
          request.componentId,
          "invalid-result",
          "Context snapshot reference is missing",
        );
      return {
        status: "found",
        componentId: request.componentId,
        value,
        cacheStatus,
        snapshotId: entry.snapshotId,
      };
    }
    return {
      status: "found",
      componentId: request.componentId,
      value: value as never,
      cacheStatus,
    };
  }

  #resultFromCollection(
    request: NormalizedVisualRequest,
    outcome: CollectionOutcome,
  ): VisualQueryResult {
    if (outcome.status === "found") {
      if (
        outcome.entry.snapshotId !== undefined &&
        !this.#snapshots.has(outcome.entry.snapshotId)
      ) {
        return this.#error(
          request.componentId,
          "collection-invalidated",
          "Component visual snapshot was evicted before result delivery",
        );
      }
      return this.#foundResult(request, outcome.entry, "miss");
    }
    if (outcome.status === "unavailable") return { ...outcome };
    return { ...outcome, error: { ...outcome.error } };
  }

  #token(
    componentId: string,
    registryGeneration: number,
    provider: ProviderRecord,
    tags: readonly string[],
  ): CollectionToken {
    return {
      providerEpoch: this.#providerEpoch,
      providerGeneration: provider.generation,
      registryGeneration,
      componentRevision: this.#visualRevisions.get(componentId) ?? 0,
      allInvalidationEpoch: this.#allInvalidationEpoch,
      tagEpochs: tags
        .map((tag) => [tag, this.#tagEpochs.get(tag) ?? 0] as const)
        .sort(([left], [right]) => compareVisualText(left, right)),
    };
  }

  #isCurrent(componentId: string, token: CollectionToken): boolean {
    if (
      this.#providerEpoch !== token.providerEpoch ||
      this.#provider?.generation !== token.providerGeneration ||
      this.#registry.generation !== token.registryGeneration ||
      (this.#visualRevisions.get(componentId) ?? 0) !== token.componentRevision ||
      this.#allInvalidationEpoch !== token.allInvalidationEpoch
    ) {
      return false;
    }
    return token.tagEpochs.every(([tag, epoch]) => (this.#tagEpochs.get(tag) ?? 0) === epoch);
  }

  #readCache(key: string, now: number): CacheEntry | undefined {
    const entry = this.#cache.get(key);
    if (entry === undefined) return undefined;
    if (now < entry.storedAt || now - entry.storedAt >= this.#ttlMs) {
      this.#cache.delete(key);
      return undefined;
    }
    if (entry.snapshotId !== undefined && !this.#snapshots.has(entry.snapshotId)) {
      this.#cache.delete(key);
      return undefined;
    }
    return entry;
  }

  #setCache(key: string, entry: CacheEntry): void {
    this.#cache.delete(key);
    this.#cache.set(key, entry);
    while (this.#cache.size > DEFAULT_COMPONENT_VISUAL_CACHE_LIMIT) {
      const oldest = this.#cache.keys().next().value;
      if (oldest === undefined) break;
      this.#cache.delete(oldest);
    }
  }

  #invalidateComponentTag(componentId: string): number {
    const tag = `component:${componentId}`;
    let removed = 0;
    for (const [key, entry] of this.#cache) {
      if (entry.tags.includes(tag)) {
        this.#cache.delete(key);
        removed += 1;
      }
    }
    for (const collection of this.#inFlight.values()) {
      if (collection.componentId === componentId) collection.controller.abort();
    }
    return removed;
  }

  #invalidateAll(tag: string): void {
    this.#allInvalidationEpoch += 1;
    this.#cache.clear();
    for (const collection of this.#inFlight.values()) collection.controller.abort();
    this.#tagEpochs.set(tag, (this.#tagEpochs.get(tag) ?? 0) + 1);
  }

  #invalidated(componentId: string): ComponentVisualError {
    return this.#error(
      componentId,
      "collection-invalidated",
      "Component visual collection was invalidated before commit",
    );
  }

  #error(
    componentId: string,
    code: ComponentVisualFailure["code"],
    message: string,
  ): ComponentVisualError {
    return {
      status: "error",
      componentId,
      error: { code, message: message.slice(0, MAX_ERROR_MESSAGE_LENGTH) },
    };
  }

  #now(): number {
    const value = this.#clock();
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
      throw new RangeError(
        "Component visual service clock must return a non-negative finite number",
      );
    }
    return Object.is(value, -0) ? 0 : value;
  }
}

function createVisualSnapshotId(store: VisualSnapshotStore): string {
  let id = createId("visual");
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (store.get(id).status === "not-found") return id;
    id = createId("visual");
  }
  throw new Error("Unable to allocate a unique visual snapshot id");
}
