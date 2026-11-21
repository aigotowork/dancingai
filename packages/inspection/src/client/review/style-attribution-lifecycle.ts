import type {
  AdapterRegistry,
  CopiedRuntimeStyleSource as AdapterRuntimeStyleSource,
  CopiedStyleSourceHint,
  StyleAttributionOutcome,
} from "../../adapters/index.js";
import {
  type GetStyleAttributionParams,
  type GetStyleAttributionResult,
  MAX_STYLE_ATTRIBUTION_SOURCES,
  type StyleAttributionSource as ProtocolStyleAttributionSource,
} from "@dancingai/inspection-contracts/protocol";
import type { ComponentDebugBus, ComponentOperationProviderContext } from "../../runtime/core/index.js";
import type { ReactProviderPortLease } from "../../runtime/react/index.js";
import {
  assembleStyleAttribution,
  type CopiedAdapterAttributionFailure,
  type CopiedAdapterStyleAttribution,
  type CopiedRuntimeStyleSource,
  type CopiedUnresolvedStyleEvidence,
  type GeneratedStyleSourceHint,
  STYLE_ATTRIBUTION_LIMITS,
  type StyleAttributionResult,
  type StyleAttributionSource,
  type StyleEvidenceStamp,
} from "../../runtime/visual/index.js";
import { type ComponentIndexRecord, createId } from "@dancingai/inspection-contracts/values";
import type { ClientStyleHintLifecycle } from "../evidence/style-hint-lifecycle.js";
import type { ClientAdapterContextLifecycle } from "../providers/adapter-context-lifecycle.js";
import type { ClientRuntimeReviewSessionLifecycle } from "./runtime-review-session-lifecycle.js";

export interface StyleAttributionIdentityPort {
  acquireProviderPorts(): ReactProviderPortLease | undefined;
}

export interface ClientStyleAttributionFreshnessPort {
  ensureFresh(): void;
  getVisualRevision(): number;
}

export interface ClientStyleAttributionLifecycleOptions {
  readonly bus: Pick<
    ComponentDebugBus,
    | "getComponentComputedStyle"
    | "getComponentIndexStatus"
    | "getComponentStyleSources"
    | "getComponentSummary"
  >;
  readonly identity: StyleAttributionIdentityPort;
  readonly registry: AdapterRegistry;
  readonly styleHints: ClientStyleHintLifecycle;
  readonly adapterContext: Pick<ClientAdapterContextLifecycle, "getSnapshot">;
  readonly sessions: ClientRuntimeReviewSessionLifecycle;
  readonly visualFreshness: ClientStyleAttributionFreshnessPort;
  readonly now?: () => number;
}

export interface ClientStyleAttributionLifecycle {
  capture(
    params: GetStyleAttributionParams,
    signal: AbortSignal,
  ): Promise<GetStyleAttributionResult>;
  dispose(): void;
}

interface RequestEvidence {
  readonly component: ComponentIndexRecord;
  readonly mountedRevision: number;
  readonly computedStyle: Readonly<Record<string, string>>;
  readonly runtimeSources: readonly CopiedRuntimeStyleSource[];
  readonly adapterRuntimeSources: readonly AdapterRuntimeStyleSource[];
  readonly unresolved: readonly CopiedUnresolvedStyleEvidence[];
}

interface HintEvidence {
  readonly visual: readonly GeneratedStyleSourceHint[];
  readonly adapter: readonly CopiedStyleSourceHint[];
  readonly protocolKinds: ReadonlyMap<string, "tailwind-token" | "css-module-local">;
}

/** Runs one copied-input, pre/post-stamped multi-source attribution transaction. */
export function createClientStyleAttributionLifecycle(
  options: ClientStyleAttributionLifecycleOptions,
): ClientStyleAttributionLifecycle {
  const now = options.now ?? Date.now;
  const pending = new Set<AbortController>();
  let disposed = false;
  const unsubscribeHints = options.styleHints.subscribe(() => abortPending());

  return { capture, dispose };

  async function capture(
    params: GetStyleAttributionParams,
    signal: AbortSignal,
  ): Promise<GetStyleAttributionResult> {
    const session = options.sessions.getSnapshot();
    if (disposed || session.disposed || session.sessionId === undefined) {
      return { status: "unavailable", componentId: params.componentId, reason: "evidence-stale" };
    }
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) controller.abort();
    pending.add(controller);
    try {
      options.visualFreshness.ensureFresh();
      const lease = options.identity.acquireProviderPorts();
      if (lease === undefined) return unavailableComponent(params.componentId);
      const component = options.bus.getComponentSummary(params.componentId);
      if (component.status !== "found") return unavailableComponent(params.componentId);
      const indexGeneration = options.bus.getComponentIndexStatus().generation;
      const publicContext = resolvePublicContext(
        lease,
        component.component,
        indexGeneration,
        controller.signal,
      );
      if (publicContext === undefined) return unavailableComponent(params.componentId);
      const hintSnapshot = options.styleHints.getSnapshot();
      const adapterContext = options.adapterContext.getSnapshot();
      const beforeStamp: StyleEvidenceStamp = {
        sessionEpoch: session.epoch,
        componentId: params.componentId,
        indexGeneration,
        mountedRevision: publicContext.mountedRevision,
        visualRevision: options.visualFreshness.getVisualRevision(),
        hintGeneration: hintSnapshot.generation,
        adapterEpoch: options.registry.adapterEpoch,
      };
      const requestedProperties = params.properties ?? [];
      const evidence = await collectRequestEvidence(
        options.bus,
        component.component,
        publicContext.mountedRevision,
        beforeStamp.visualRevision,
        requestedProperties,
        controller.signal,
      );
      if (evidence === undefined) return unavailableComponent(params.componentId);
      const properties =
        requestedProperties.length > 0
          ? requestedProperties
          : Object.keys(evidence.computedStyle).slice(
              0,
              STYLE_ATTRIBUTION_LIMITS.maxRequestedProperties,
            );
      const hints = collectHints(
        options.styleHints.getStyleSourceHints(component.component.useSiteId),
        component.component.useSiteId,
        hintSnapshot.generation,
      );
      const adapterOutcomes = await options.registry.resolveStyleAttributions({
        component: evidence.component,
        useSiteId: evidence.component.useSiteId,
        computedStyle: evidence.computedStyle,
        runtimeSources: evidence.adapterRuntimeSources,
        sourceHints: hints.adapter,
        stamp: {
          sessionEpoch: beforeStamp.sessionEpoch,
          componentId: beforeStamp.componentId,
          indexGeneration: beforeStamp.indexGeneration,
          mountedRevision: beforeStamp.mountedRevision,
          visualRevision: beforeStamp.visualRevision,
          hintGeneration: hintSnapshot.generation,
          adapterEpoch: beforeStamp.adapterEpoch ?? options.registry.adapterEpoch,
        },
        maxSources: params.maxSources ?? MAX_STYLE_ATTRIBUTION_SOURCES,
        libraryVersions: adapterContext.libraryVersions,
        signal: controller.signal,
      });
      const after = currentStamp(options, lease, evidence.component, controller.signal);
      if (
        after === undefined ||
        options.adapterContext.getSnapshot().generation !== adapterContext.generation
      ) {
        return unavailableStale(params.componentId);
      }
      const outcome = assembleStyleAttribution({
        componentId: params.componentId,
        useSiteId: evidence.component.useSiteId,
        captureId: createId("style-attribution"),
        capturedAt: boundedNow(now),
        beforeStamp,
        afterStamp: after,
        requestedProperties: properties,
        computedStyle: evidence.computedStyle,
        runtimeSources: evidence.runtimeSources,
        sourceHints: hints.visual,
        adapterAttributions: mapAdapterAttributions(adapterOutcomes),
        adapterFailures: mapAdapterFailures(adapterOutcomes, properties),
        unresolved: evidence.unresolved,
        ...(params.maxSources === undefined ? {} : { maxSources: params.maxSources }),
      });
      if (outcome.status === "unavailable") return unavailableStale(params.componentId);
      if (outcome.status === "error") throw new TypeError(outcome.message);
      const projected = projectAttribution(outcome.value, hints.protocolKinds);
      return projected;
    } finally {
      pending.delete(controller);
      signal.removeEventListener("abort", abort);
    }
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    unsubscribeHints();
    abortPending();
  }

  function abortPending(): void {
    for (const controller of pending) controller.abort();
    pending.clear();
  }
}

function resolvePublicContext(
  lease: ReactProviderPortLease,
  component: ComponentIndexRecord,
  registryGeneration: number,
  signal: AbortSignal,
): { readonly mountedRevision: number } | undefined {
  const context: ComponentOperationProviderContext = {
    component,
    componentRevision: 0,
    registryGeneration,
    signal,
  };
  const result = lease.publicContext.resolve(context);
  return result.status === "ok" ? { mountedRevision: result.mountedRevision } : undefined;
}

async function collectRequestEvidence(
  bus: ClientStyleAttributionLifecycleOptions["bus"],
  component: ComponentIndexRecord,
  mountedRevision: number,
  visualRevision: number,
  requestedProperties: readonly string[],
  signal: AbortSignal,
): Promise<RequestEvidence | undefined> {
  const [computedResult, sourceResult] = await Promise.all([
    bus.getComponentComputedStyle(component.id, {
      ...(requestedProperties.length === 0 ? {} : { properties: requestedProperties }),
      maxProperties: STYLE_ATTRIBUTION_LIMITS.maxRequestedProperties,
    }),
    bus.getComponentStyleSources(component.id, {
      ...(requestedProperties.length === 0 ? {} : { properties: requestedProperties }),
      maxSources: STYLE_ATTRIBUTION_LIMITS.maxSources,
    }),
  ]);
  if (signal.aborted || computedResult.status !== "found" || sourceResult.status !== "found") {
    return undefined;
  }
  const captureId = createId("style-capture");
  const runtimeSources: CopiedRuntimeStyleSource[] = [];
  const adapterRuntimeSources: AdapterRuntimeStyleSource[] = [];
  const unresolved: CopiedUnresolvedStyleEvidence[] = [];
  sourceResult.value.styleSources.forEach((source, index) => {
    if (source.type === "unknown") {
      for (const [property, computedValue] of Object.entries(source.declarations ?? {})) {
        unresolved.push({ property, computedValue, reason: source.reason });
      }
      return;
    }
    const id = `${captureId}:runtime:${index}`;
    if (source.type === "inline") {
      runtimeSources.push({
        id,
        label: "inline style",
        declarations: source.declarations,
        kind: "runtime-inline",
        componentId: component.id,
        elementId: `${captureId}:element`,
        visualRevision,
      });
      adapterRuntimeSources.push({ id, type: "inline", declarations: source.declarations });
      return;
    }
    adapterRuntimeSources.push({
      id,
      type: source.type,
      selector: source.selector,
      declarations: source.declarations,
    });
    for (const [property, computedValue] of Object.entries(source.declarations)) {
      unresolved.push({ property, computedValue, reason: "identity-unproven" });
    }
  });
  return {
    component,
    mountedRevision,
    computedStyle: computedResult.value.computedStyle,
    runtimeSources,
    adapterRuntimeSources,
    unresolved,
  };
}

function collectHints(
  values: ReturnType<ClientStyleHintLifecycle["getStyleSourceHints"]>,
  useSiteId: string,
  generation: number,
): HintEvidence {
  const visual: GeneratedStyleSourceHint[] = [];
  const adapter: CopiedStyleSourceHint[] = [];
  const protocolKinds = new Map<string, "tailwind-token" | "css-module-local">();
  values.slice(0, STYLE_ATTRIBUTION_LIMITS.maxHintsPerUseSite).forEach((hint, index) => {
    if (hint.source === undefined || hint.source.column === undefined) return;
    const hintId = `hint:${generation}:${index}`;
    const sourceId = `hint-source:${generation}:${index}`;
    const label = hint.className ?? hint.moduleName ?? hint.kind;
    visual.push({
      id: sourceId,
      label,
      declarations: hint.declarations ?? {},
      kind: "generated-hint",
      useSiteId,
      hintGeneration: generation,
      hintId,
      sourceLocation: {
        file: hint.source.file,
        line: hint.source.line,
        column: hint.source.column,
      },
    });
    adapter.push({
      id: hintId,
      useSiteId,
      kind: hint.kind,
      ...(hint.className === undefined ? {} : { className: hint.className }),
      ...(hint.moduleName === undefined ? {} : { moduleName: hint.moduleName }),
      ...(hint.declarations === undefined ? {} : { declarations: hint.declarations }),
      source: hint.source,
    });
    protocolKinds.set(hintId, hint.kind === "tailwind" ? "tailwind-token" : "css-module-local");
  });
  return { visual, adapter, protocolKinds };
}

function currentStamp(
  options: ClientStyleAttributionLifecycleOptions,
  lease: ReactProviderPortLease,
  component: ComponentIndexRecord,
  signal: AbortSignal,
): StyleEvidenceStamp | undefined {
  const session = options.sessions.getSnapshot();
  const indexGeneration = options.bus.getComponentIndexStatus().generation;
  const publicContext = resolvePublicContext(lease, component, indexGeneration, signal);
  if (publicContext === undefined) return undefined;
  return {
    sessionEpoch: session.epoch,
    componentId: component.id,
    indexGeneration,
    mountedRevision: publicContext.mountedRevision,
    visualRevision: options.visualFreshness.getVisualRevision(),
    hintGeneration: options.styleHints.getSnapshot().generation,
    adapterEpoch: options.registry.adapterEpoch,
  };
}

function mapAdapterAttributions(
  outcomes: readonly StyleAttributionOutcome[],
): CopiedAdapterStyleAttribution[] {
  const result: CopiedAdapterStyleAttribution[] = [];
  for (const outcome of outcomes) {
    if (outcome.status !== "succeeded") continue;
    for (const claim of outcome.attribution.claims) {
      result.push({
        id: `${outcome.adapterId}:${claim.id}`,
        label: claim.source.className ?? claim.source.selector ?? claim.source.type,
        declarations: claim.source.declarations ?? {},
        kind: "adapter-attribution",
        adapterId: outcome.adapterId,
        adapterVersion: outcome.adapterVersion,
        adapterEpoch: outcome.adapterEpoch,
        componentId: outcome.inputs.componentId,
        useSiteId: outcome.inputs.useSiteId,
        inputHintIds: claim.inputIds.filter((id) => outcome.inputs.sourceHintIds.includes(id)),
        inputSourceIds: claim.inputIds.filter((id) => outcome.inputs.runtimeSourceIds.includes(id)),
      });
    }
  }
  return result;
}

function mapAdapterFailures(
  outcomes: readonly StyleAttributionOutcome[],
  properties: readonly string[],
): CopiedAdapterAttributionFailure[] {
  return outcomes
    .filter((outcome) => outcome.status !== "succeeded")
    .map((outcome) => ({
      adapterId: outcome.adapterId,
      code:
        outcome.status === "unsupported"
          ? "unsupported"
          : outcome.error.code === "ADAPTER_TIMED_OUT"
            ? "timeout"
            : "error",
      properties,
      ...(outcome.status === "failed" ? { message: outcome.error.message } : {}),
    }));
}

function projectAttribution(
  value: StyleAttributionResult,
  hintKinds: ReadonlyMap<string, "tailwind-token" | "css-module-local">,
): Extract<GetStyleAttributionResult, { status: "captured" }> {
  return {
    status: "captured",
    componentId: value.componentId,
    captureId: value.captureId,
    capturedAt: value.capturedAt,
    sources: value.sources.map((source) => projectSource(source, hintKinds)),
    properties: value.properties.map((property) => {
      if (property.computedValue === undefined) {
        throw new TypeError("Style attribution property is missing its computed value");
      }
      return {
        property: property.property,
        computedValue: property.computedValue,
        state: property.state,
        sourceIds: [...property.sourceIds],
      };
    }),
    unresolved: value.unresolved.map((group) => ({
      reason: group.reason,
      properties: group.properties.map((property) => ({ ...property })),
    })),
    partial: value.partial,
    truncated: value.truncated,
    limitations: value.limitations.map((limitation) => ({
      code: limitation.code,
      message: limitation.detail,
    })),
  };
}

function projectSource(
  source: StyleAttributionSource,
  hintKinds: ReadonlyMap<string, "tailwind-token" | "css-module-local">,
): ProtocolStyleAttributionSource {
  if (source.kind === "runtime-inline" || source.kind === "runtime-stylesheet") {
    return {
      id: source.id,
      tier: "runtime-declaration",
      kind: source.kind === "runtime-inline" ? "inline" : "stylesheet",
      label: source.label,
      componentId: source.componentId,
      elementId: source.elementId,
      visualRevision: source.visualRevision,
      ...(source.kind === "runtime-stylesheet" ? { selector: source.selector } : {}),
      declarations: { ...source.declarations },
    };
  }
  if (source.kind === "generated-hint") {
    if (source.sourceLocation === undefined) {
      throw new TypeError("Generated style attribution is missing its source location");
    }
    const kind = hintKinds.get(source.hintId);
    if (kind === undefined) {
      throw new TypeError("Generated style attribution is missing its exact hint kind");
    }
    return {
      id: source.id,
      tier: "generated-hint",
      kind,
      label: source.label,
      useSiteId: source.useSiteId,
      hintGeneration: source.hintGeneration,
      hintId: source.hintId,
      source: source.sourceLocation,
    };
  }
  return {
    id: source.id,
    tier: "adapter-attribution",
    label: source.label,
    adapterId: source.adapterId,
    adapterVersion: source.adapterVersion,
    adapterEpoch: source.adapterEpoch,
    componentId: source.componentId,
    useSiteId: source.useSiteId,
    inputHintIds: [...source.inputHintIds],
    declarations: { ...source.declarations },
  };
}

function unavailableComponent(componentId: string): GetStyleAttributionResult {
  return { status: "unavailable", componentId, reason: "component-unavailable" };
}

function unavailableStale(componentId: string): GetStyleAttributionResult {
  return { status: "unavailable", componentId, reason: "evidence-stale" };
}

function boundedNow(now: () => number): number {
  const value = now();
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.min(Math.floor(value), Number.MAX_SAFE_INTEGER);
}
