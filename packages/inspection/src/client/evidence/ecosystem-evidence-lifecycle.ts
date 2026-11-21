import type { AdapterRegistryOptions } from "../../adapters/index.js";
import {
  type AdapterCompatibilityEvidence,
  type AdapterManifest,
  type AdapterPublicContext,
  AdapterRegistry,
  mediaElementAdapterRegistration,
  representativeAdapterRegistrations,
  type StyleSourceHint,
} from "../../adapters/index.js";
import type {
  StateSourcesResult, GlobalStateParams, GlobalStateResult,
  EvidenceScope,
  GetAdapterHealthParams,
  GetAdapterHealthResult,
} from "@dancingai/inspection-contracts/protocol";
import { DEFAULT_ADAPTER_HEALTH_LIMIT } from "@dancingai/inspection-contracts/protocol";
import type { ComponentDebugBus } from "../../runtime/core/index.js";
import type { ClientAdapterContextLifecycle } from "../providers/adapter-context-lifecycle.js";
import type { ClientStyleHintLifecycle } from "./style-hint-lifecycle.js";
import { mapAdapterHealth } from "./visual-evidence-projection.js";

export interface EcosystemEvidenceLifecycleOptions {
  readonly bus: ComponentDebugBus;
  readonly styleHints: ClientStyleHintLifecycle;
  readonly adapterContext: ClientAdapterContextLifecycle;
  readonly now?: AdapterRegistryOptions["now"];
  readonly adapterRegistryFactory?: () => AdapterRegistry;
}

export interface EcosystemEvidenceLifecycle {
  readonly adapterRegistry: AdapterRegistry;
  activate(): unknown;
  deactivate(): unknown;
  getStateSources(scope: EvidenceScope): StateSourcesResult;
  getGlobalState(params: GlobalStateParams, scope: EvidenceScope, signal: AbortSignal): Promise<GlobalStateResult>;
  getAdapterHealth(
    params: GetAdapterHealthParams,
    scope: EvidenceScope,
    signal: AbortSignal,
  ): Promise<GetAdapterHealthResult>;
  dispose(): unknown;
}

export function createEcosystemEvidenceLifecycle(
  options: EcosystemEvidenceLifecycleOptions,
): EcosystemEvidenceLifecycle {
  const now = options.now ?? Date.now;
  const adapterContext = options.adapterContext;
  const registry = options.adapterRegistryFactory?.() ?? new AdapterRegistry({ now });
  const stateSlotReleases = new Map<string, () => void>();
  let contextUnsubscribe: (() => void) | undefined;
  let activated = false;
  let disposed = false;

  registerRepresentativeAdapters(registry);

  return { adapterRegistry: registry, activate, deactivate, getStateSources, getGlobalState, getAdapterHealth, dispose };

  function activate(): unknown {
    if (disposed) throw new Error("Cannot activate disposed ecosystem evidence lifecycle");
    if (activated) return undefined;
    try {
      contextUnsubscribe = adapterContext.subscribe(() => {
        if (!activated || disposed) return;
        try {
          options.bus.invalidateAllComponentState();
        } catch {
          // A concurrent terminal transition already makes cached state unusable.
        }
        reconcileStateSlots();
      });
      const stateSlotError = reconcileStateSlots();
      if (stateSlotError !== undefined) throw stateSlotError;
      activated = true;
      return undefined;
    } catch (error) {
      const cleanupError = cleanupContextSubscription();
      const stateSlotCleanupError = cleanupStateSlots();
      return cleanupError ?? stateSlotCleanupError ?? error;
    }
  }

  function deactivate(): unknown {
    if (disposed) return undefined;
    activated = false;
    let firstError = cleanupContextSubscription();
    firstError ??= cleanupStateSlots();
    return firstError;
  }

  function getStateSources(scope: EvidenceScope): StateSourcesResult {
    requireActive();
    const context = adapterContext.getSnapshot();
    return {...scope, generation: context.generation, sources: context.publicApis.flatMap(api => {
      const adapter = api.kind === 'zustand-store' ? 'ecosystem.zustand' : api.kind === 'react-query-client' ? 'ecosystem.react-query' : undefined;
      return adapter ? [{id: api.id, kind: api.kind as 'zustand-store' | 'react-query-client', adapter, ...(api.label === undefined ? {} : {label: api.label}), ...(api.version === undefined ? {} : {version: api.version})}] : [];
    })};
  }

  async function getGlobalState(params: GlobalStateParams, scope: EvidenceScope, signal: AbortSignal): Promise<GlobalStateResult> {
    requireActive(); signal.throwIfAborted();
    const context = adapterContext.getSnapshot();
    const unavailable = (reason: string): GlobalStateResult => ({...scope, status: 'unavailable', sourceId: params.sourceId, generation: params.generation, reason});
    if (context.generation !== params.generation) return unavailable('context-generation-changed');
    const source = getStateSources(scope).sources.find(source => source.id === params.sourceId);
    if (!source) return unavailable('state-source-not-registered');
    const api = context.publicApis.find(api => api.id === source.id)!;
    const result = await registry.getGlobalState(source.adapter, {signal, publicApis: [api], libraryVersions: context.libraryVersions, maxEntries: params.maxEntries ?? 32});
    signal.throwIfAborted(); requireActive();
    if (adapterContext.getSnapshot().generation !== context.generation) return unavailable('context-generation-changed');
    if (!result.ok) return unavailable(result.error.code);
    return {...scope, status: 'captured', sourceId: source.id, generation: context.generation, adapter: source.adapter, value: result.value.value, capturedAt: result.value.capturedAt, limitations: ['serialized-preview-bounded', ...(source.kind === 'react-query-client' ? ['query-entries-bounded'] : ['not-component-dependency-evidence'])]};
  }

  async function getAdapterHealth(
    params: GetAdapterHealthParams,
    scope: EvidenceScope,
    signal: AbortSignal,
  ): Promise<GetAdapterHealthResult> {
    requireActive();
    const currentContext = adapterContext.getSnapshot();
    const compatibility = new Map<string, readonly AdapterCompatibilityEvidence[]>();
    const requestedKind = params.kind;
    if (
      (requestedKind === undefined || requestedKind === "state") &&
      currentContext.publicApis.length > 0
    ) {
      const results = await registry.discover({
        kind: "state",
        context: {
          signal,
          publicApis: currentContext.publicApis,
          libraryVersions: currentContext.libraryVersions,
        },
      });
      for (const result of results)
        compatibility.set(result.manifest.id, result.compatibility ?? []);
    }
    const styleHints = allStyleHints(options.styleHints);
    if ((requestedKind === undefined || requestedKind === "style") && styleHints.length > 0) {
      const results = await registry.discover({
        kind: "style",
        context: {
          signal,
          styleHints,
          libraryVersions: currentContext.libraryVersions,
        },
      });
      for (const result of results)
        compatibility.set(result.manifest.id, result.compatibility ?? []);
    }
    throwIfAborted(signal);
    assertAdapterContextCurrent(adapterContext, currentContext.generation);

    const manifests = new Map(registry.list().map((manifest) => [manifest.id, manifest]));
    const health = registry
      .health()
      .filter((item) => params.kind === undefined || item.kind === params.kind)
      .filter(
        (item) => params.adapterIds === undefined || params.adapterIds.includes(item.adapterId),
      )
      .sort((left, right) => left.adapterId.localeCompare(right.adapterId));
    const limit = params.limit ?? DEFAULT_ADAPTER_HEALTH_LIMIT;
    const truncated = health.length > limit;
    const adapters = health
      .slice(0, limit)
      .map((item) =>
        mapAdapterHealth(item, manifests.get(item.adapterId), compatibility.get(item.adapterId)),
      );
    return {
      status: truncated ? "truncated" : adapters.length === 0 ? "empty" : "found",
      ...scope,
      limit,
      adapters,
      truncated,
    };
  }

  function dispose(): unknown {
    if (disposed) return undefined;
    disposed = true;
    activated = false;
    let firstError = cleanupContextSubscription();
    firstError ??= cleanupStateSlots();
    try {
      registry.dispose();
    } catch (error) {
      firstError ??= error;
    }
    try {
      const styleError = options.styleHints.dispose();
      firstError ??= styleError;
    } catch (error) {
      firstError ??= error;
    }
    try {
      const contextError = adapterContext.dispose();
      firstError ??= contextError;
    } catch (error) {
      firstError ??= error;
    }
    return firstError;
  }

  function reconcileStateSlots(): unknown {
    const currentContext = adapterContext.getSnapshot();
    const desired = new Map(
      registry
        .list("state")
        .filter((manifest) => requiredContextAvailable(manifest, currentContext.publicApis))
        .map((manifest) => [manifest.id, manifest]),
    );
    let firstError: unknown;
    for (const [adapterId, release] of [...stateSlotReleases]) {
      if (desired.has(adapterId)) continue;
      stateSlotReleases.delete(adapterId);
      try {
        release();
      } catch (error) {
        firstError ??= error;
      }
    }
    for (const manifest of desired.values()) {
      if (stateSlotReleases.has(manifest.id)) continue;
      try {
        const release = options.bus.registerStateAdapterSlot({
          id: manifest.id,
          async collect(_componentId, context) {
            const requestContext = adapterContext.getSnapshot();
            if (!requiredContextAvailable(manifest, requestContext.publicApis)) {
              throw new Error("Adapter context is unavailable");
            }
            const result = await registry.getGlobalState(manifest.id, {
              signal: context.signal,
              publicApis: requestContext.publicApis,
              libraryVersions: requestContext.libraryVersions,
              maxEntries: 32,
            });
            assertAdapterContextCurrent(adapterContext, requestContext.generation);
            if (!result.ok) throw new Error(result.error.message);
            return result.value;
          },
        });
        stateSlotReleases.set(manifest.id, release);
      } catch (error) {
        firstError ??= error;
      }
    }
    return firstError;
  }

  function cleanupContextSubscription(): unknown {
    const cleanup = contextUnsubscribe;
    contextUnsubscribe = undefined;
    if (cleanup === undefined) return undefined;
    try {
      cleanup();
      return undefined;
    } catch (error) {
      return error;
    }
  }

  function cleanupStateSlots(): unknown {
    let firstError: unknown;
    for (const [adapterId, release] of [...stateSlotReleases].reverse()) {
      stateSlotReleases.delete(adapterId);
      try {
        release();
      } catch (error) {
        firstError ??= error;
      }
    }
    return firstError;
  }

  function requireActive(): void {
    if (disposed || !activated) throw new Error("Ecosystem evidence lifecycle is inactive");
  }
}

function registerRepresentativeAdapters(registry: AdapterRegistry): void {
  for (const registration of [
    mediaElementAdapterRegistration(),
    ...representativeAdapterRegistrations,
  ]) {
    registry.register(registration);
  }
}

function requiredContextAvailable(
  manifest: AdapterManifest,
  publicApis: readonly AdapterPublicContext[],
): boolean {
  const required = (manifest.requiredContext ?? []).filter((item) => item.required === true);
  return (
    required.length > 0 &&
    required.every((item) => publicApis.some((api) => api.kind === item.kind))
  );
}

function allStyleHints(source: ClientStyleHintLifecycle): readonly StyleSourceHint[] {
  const result: StyleSourceHint[] = [];
  for (const hints of Object.values(source.getSnapshot().hintsByUseSite)) {
    for (const hint of hints) {
      if (result.length >= 64) return result;
      result.push(hint);
    }
  }
  return result;
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new Error("Evidence request was aborted");
}

function assertAdapterContextCurrent(
  context: Pick<ClientAdapterContextLifecycle, "getSnapshot">,
  generation: number,
): void {
  if (context.getSnapshot().generation !== generation) {
    throw new Error("Adapter context changed during request");
  }
}
