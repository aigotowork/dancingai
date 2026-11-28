import type { ComponentIndexRecord, ComponentInstanceId } from "@dancingai/inspection-contracts/values";
import {
  installReactCommitBridge,
  type ReactCommitRootSignal,
} from "../compatibility/react-19-1-1/bridge.js";
import type { FiberLike } from "../compatibility/react-19-1-1/FiberLayout.js";
import { type ReactInspectionResult, unsupportedReactCapability } from "../contracts.js";
import {
  ComponentDefinitionIndex,
  DefinitionValidationError,
} from "../identity/ComponentDefinitionIndex.js";
import { MountedInstanceIds } from "../identity/MountedInstanceIds.js";
import { React19OperationDiscoveryDriver } from "../operation/React19OperationDiscoveryDriver.js";
import { React19OperationInvocationDriver } from "../operation/React19OperationInvocationDriver.js";
import type { ReactOperationDiscoveryDriver } from "../operation/ReactOperationDiscovery.js";
import type { HookRuntimeDriver } from "../state/HookRuntimeReader.js";
import { HookSourceMapResolver } from "../state/HookSourceMapResolver.js";
import { React19HookRuntimeDriver } from "../state/React19HookRuntimeDriver.js";
import { collectReactHookState } from "../state/ReactHookStateCollection.js";
import type { ReactHookStateCollectionOutcome } from "../state/ReactHookStateProviderPort.js";
import type { ReactAssociationResult, ReactDomRootVisitSummary } from "./ReactAssociationPort.js";
import { ReactAssociationState } from "./ReactAssociationState.js";
import { componentIndexCapability } from "./ReactComponentCapability.js";
import {
  type CapturedPropsMembership,
  captureReactComponentView,
  cloneComponentRecord as cloneRecord,
  ReactComponentCaptureFailure,
} from "./ReactComponentCapture.js";
import type {
  React19ComponentIndexDriverOptions,
  React19ComponentIndexSnapshot,
  ReactComponentIndexDriver,
  ReactDefinitionSnapshot,
  ReactFiberHandle,
  ReactGenerationRefreshInput,
  ReactIdentityProducer,
  ReactInvalidationReason,
  RefreshIndexOptions,
} from "./ReactComponentIndexer.js";
import { ReactComponentIndexer } from "./ReactComponentIndexer.js";
import { ReactComponentQueries } from "./ReactComponentQueries.js";
import { createReactProviderOwner } from "./ReactProviderOwner.js";
import {
  createReactProviderPortLease,
  type ReactProviderPortLease,
} from "./ReactProviderPortLease.js";
import { ReactRootDiscovery } from "./ReactRootDiscovery.js";

const COMPONENT_INDEXING_CAPABILITY = "component-indexing" as const;
/** Shared React DOM producer; its historical name is retained for existing consumers. */
export class React19ComponentIndexDriver
  implements ReactComponentIndexDriver, ReactIdentityProducer
{
  readonly indexer: ReactComponentIndexer;
  readonly hookDriver: HookRuntimeDriver;
  readonly operationDriver: ReactOperationDiscoveryDriver;
  #hookSourceMapResolver: HookSourceMapResolver | undefined;
  readonly #operationInvocationDriver: React19OperationInvocationDriver;
  readonly #providerPortLease: ReactProviderPortLease;
  readonly #scope: Document | ShadowRoot;
  readonly #now: () => number;
  readonly #ids: MountedInstanceIds;
  readonly #listeners = new Set<(reason: ReactInvalidationReason) => void>();
  readonly #fiberIds = new WeakMap<object, ComponentInstanceId>();
  readonly #fiberRefs = new Map<ComponentInstanceId, WeakRef<object>>();
  #hostIds = new WeakMap<Element, ComponentInstanceId>();
  readonly #bridge;
  readonly #rootDiscovery: ReactRootDiscovery;
  readonly #association: ReactAssociationState;
  readonly #queries: ReactComponentQueries;
  #definitions: ComponentDefinitionIndex;
  #definitionError: DefinitionValidationError | undefined;
  #implicitGeneration = 0;
  #dirtyVersion = 0;
  #mountedRevision = 0;
  #disposed = false;
  #records = new Map<ComponentInstanceId, ComponentIndexRecord>();

  constructor(options: React19ComponentIndexDriverOptions) {
    this.#scope = options.scope;
    this.#now = options.now ?? (() => Date.now());
    this.#ids = new MountedInstanceIds(options.createInstanceId);
    this.#association = new ReactAssociationState();
    this.#queries = new ReactComponentQueries({
      fiberIds: this.#fiberIds,
      getRecords: () => this.#records,
      isDisposed: () => this.#disposed,
    });
    try {
      this.#definitions = new ComponentDefinitionIndex(
        options.definitions.generation,
        options.definitions.definitions,
      );
    } catch (error) {
      this.#definitions = new ComponentDefinitionIndex(0, []);
      this.#definitionError =
        error instanceof DefinitionValidationError
          ? error
          : new DefinitionValidationError("invalid-definition");
    }
    this.indexer = new ReactComponentIndexer(this);
    this.#bridge = installReactCommitBridge(
      (signal) => this.#handleCommit(signal),
      () => this.#handleEvidence(),
      this.#scope,
      () => this.#handleEvidence(),
    );
    this.#rootDiscovery = new ReactRootDiscovery(this.#bridge);
    this.hookDriver = new React19HookRuntimeDriver({
      bridge: this.#bridge,
      resolveFiber: (componentId) => this.#fiberRefs.get(componentId)?.deref(),
      isDisposed: () => this.#disposed,
    });
    this.#hookSourceMapResolver =
      options.hookSourceMapLookup === undefined
        ? undefined
        : new HookSourceMapResolver({ lookup: options.hookSourceMapLookup });
    this.operationDriver = new React19OperationDiscoveryDriver({
      bridge: this.#bridge,
      resolveFiber: (componentId) => this.#fiberRefs.get(componentId)?.deref(),
      componentIdForFiber: (fiber) => this.#fiberIds.get(fiber),
      isDisposed: () => this.#disposed,
    });
    this.#operationInvocationDriver = new React19OperationInvocationDriver({
      bridge: this.#bridge,
      resolveFiber: (componentId) => this.#fiberRefs.get(componentId)?.deref(),
      componentIdForFiber: (fiber) => this.#fiberIds.get(fiber),
      isDisposed: () => this.#disposed,
    });
    this.#providerPortLease = createReactProviderPortLease(
      createReactProviderOwner({
        getEpoch: () => this.#association.revision,
        getMountedRevision: () => this.#mountedRevision,
        isDisposed: () => this.#disposed,
        getComponent: (componentId) => {
          const component = this.#records.get(componentId);
          return component === undefined ? undefined : cloneRecord(component);
        },
        collectHookState: (component) => this.#collectHookState(component),
        discoverOperations: (component) => this.operationDriver.discoverOperations(component),
        executeOperation: (input) => this.#operationInvocationDriver.execute(input),
        resolveOperationCapabilities: (component, operations) =>
          this.#operationInvocationDriver.resolveOperationCapabilities(component, operations),
        resolvePublicApis: (component) =>
          this.#operationInvocationDriver.resolvePublicApis(component),
        resolveComponentFromElement: (element) => this.#resolveComponentFromElement(element),
        readComponentProps: (componentId) => this.#association.readComponentProps(componentId),
        withComponentDomRoots: (componentId, visit) =>
          this.#withComponentDomRoots(componentId, visit),
        observeComponentDomCandidates: (componentIds, sample, current) =>
          this.#association.observeComponentDomCandidates(componentIds, sample, current),
        withRenderedComponentDomRoots: (componentId, visit) =>
          this.#association.withRenderedComponentDomRoots(componentId, visit),
      }),
    );
  }

  get capability() {
    return componentIndexCapability({
      bridge: this.#bridge,
      disposed: this.#disposed,
    });
  }

  acquireProviderPorts(): ReactProviderPortLease {
    return this.#providerPortLease;
  }

  #collectHookState(component: ComponentIndexRecord): ReactHookStateCollectionOutcome {
    return collectReactHookState({
      component,
      hookDriver: this.hookDriver,
      resolver: this.#hookSourceMapResolver,
      resolveFiber: (componentId) => this.#fiberRefs.get(componentId)?.deref(),
      now: this.#now,
    });
  }

  replaceDefinitions(input: ReactDefinitionSnapshot): void {
    if (this.#disposed) return;
    try {
      const next = new ComponentDefinitionIndex(input.generation, input.definitions);
      this.#definitions = next;
      this.#definitionError = undefined;
      this.#handleInvalidation("definitions");
    } catch (error) {
      this.#definitionError =
        error instanceof DefinitionValidationError
          ? error
          : new DefinitionValidationError("invalid-definition");
    }
  }

  refresh(
    input: ReactGenerationRefreshInput,
  ): ReactInspectionResult<React19ComponentIndexSnapshot> {
    if (this.#disposed) return this.#disposedResult();
    if (!Number.isSafeInteger(input.generation) || input.generation <= 0) {
      return this.#error("invalid-driver-result", "generation-must-be-positive");
    }
    if (!Number.isSafeInteger(input.definitionGeneration) || input.definitionGeneration < 0) {
      return this.#error("invalid-driver-result", "definition-generation-invalid");
    }
    if (this.#definitionError !== undefined) {
      return this.#error("invalid-driver-result", "invalid-definition-snapshot");
    }
    if (input.definitionGeneration !== this.#definitions.generation) {
      return this.#error("definition-generation-mismatch");
    }

    const startDirty = this.#dirtyVersion;
    const capturedAt = boundedNow(this.#now);
    const discovery = this.#rootDiscovery.discover(input.root ?? this.#scope, input.reason === "commit");
    if (discovery.failure !== undefined) {
      return this.#unsupportedRefresh(discovery.failure, discovery.detail);
    }
    if (discovery.roots.length > 0 && !this.#bridge.hasSupportedRenderer) {
      return this.#unsupportedRefresh(
        "unsupported-react-version",
        this.#bridge.hasVersionEvidence
          ? "renderer-version-mismatch"
          : "renderer-version-unverifiable",
      );
    }
    if (discovery.roots.length === 0) {
      if (discovery.sawMarker && !this.#bridge.hasSupportedRenderer) {
        return this.#unsupportedRefresh(
          "unsupported-react-version",
          this.#bridge.hasVersionEvidence
            ? "renderer-version-mismatch"
            : "renderer-version-unverifiable",
        );
      }
      if (!this.#rootDiscovery.knownRoot) {
        return {
          capability: COMPONENT_INDEXING_CAPABILITY,
          status: "unavailable",
          reason: "fiber-not-found",
        };
      }
      if (this.#dirtyVersion !== startDirty) return this.#error("refresh-invalidated");
      const snapshot: React19ComponentIndexSnapshot = {
        generation: input.generation,
        definitionGeneration: input.definitionGeneration,
        records: [],
        capturedAt,
      };
      this.#commitEmpty();
      this.#markAssociationCaptured();
      return { capability: COMPONENT_INDEXING_CAPABILITY, status: "ok", value: snapshot };
    }

    try {
      const result = captureReactComponentView({
        roots: discovery.roots,
        definitions: this.#definitions,
        ids: this.#ids,
        startDirty,
        definitionGeneration: input.definitionGeneration,
        capturedAt,
        getDirtyVersion: () => this.#dirtyVersion,
      });
      if (this.#dirtyVersion !== startDirty)
        throw new ReactComponentCaptureFailure("error", "refresh-invalidated");
      if (this.#definitions.generation !== input.definitionGeneration) {
        throw new ReactComponentCaptureFailure("error", "definition-generation-mismatch");
      }
      this.#ids.commit(result.stagedIds);
      for (const [fiber, id] of result.fiberIds) this.#fiberIds.set(fiber, id);
      const hostIds = new WeakMap<Element, ComponentInstanceId>();
      for (const [element, id] of result.hostIds) hostIds.set(element, id);
      this.#hostIds = hostIds;
      this.#records = new Map(result.records.map((record) => [record.id, record]));
      this.#fiberRefs.clear();
      for (const [fiber, id] of result.fiberIds) {
        if (!this.#fiberRefs.has(id)) this.#fiberRefs.set(id, new WeakRef(fiber));
      }
      this.#rootDiscovery.replaceCommittedRoots(result.roots, discovery.scannedCoverage);
      this.#markAssociationCaptured(result.propsMembership);
      const snapshot: React19ComponentIndexSnapshot = {
        generation: input.generation,
        definitionGeneration: input.definitionGeneration,
        records: result.records.map(cloneRecord),
        capturedAt,
      };
      return { capability: COMPONENT_INDEXING_CAPABILITY, status: "ok", value: snapshot };
    } catch (error) {
      if (error instanceof ReactComponentCaptureFailure) {
        if (error.status === "unsupported")
          return this.#unsupportedRefresh("unsupported-fiber-layout", error.reason);
        if (error.status === "unavailable") {
          return {
            capability: COMPONENT_INDEXING_CAPABILITY,
            status: "unavailable",
            reason: "component-not-found",
            detail: error.reason,
          };
        }
        if (error.reason === "definition-not-found") return this.#error("definition-not-found");
        if (error.reason === "definition-generation-mismatch") {
          return this.#error("definition-generation-mismatch");
        }
        if (error.reason === "refresh-invalidated") return this.#error("refresh-invalidated");
        return this.#error("invalid-driver-result", error.reason);
      }
      return this.#error("driver-failure");
    }
  }

  refreshIndex(
    options?: RefreshIndexOptions,
  ): ReactInspectionResult<React19ComponentIndexSnapshot> {
    this.#implicitGeneration = Math.max(0, this.#implicitGeneration) + 1;
    return this.refresh({
      generation: this.#implicitGeneration,
      definitionGeneration: this.#definitions.generation,
      ...(options?.root === undefined ? {} : { root: options.root }),
      reason: options?.reason === "render" ? "commit" : (options?.reason ?? "manual"),
    });
  }

  resolveComponentFromDom(node: Element): ReactInspectionResult<ComponentIndexRecord> {
    return this.#queries.resolveComponentFromDom(node);
  }

  resolveComponentFromFiber(fiber: ReactFiberHandle): ReactInspectionResult<ComponentIndexRecord> {
    return this.#queries.resolveComponentFromFiber(fiber);
  }

  getChildren(componentId: string): ReactInspectionResult<readonly ComponentIndexRecord[]> {
    return this.#queries.getChildren(componentId);
  }

  getParent(componentId: string): ReactInspectionResult<ComponentIndexRecord | undefined> {
    return this.#queries.getParent(componentId);
  }

  #resolveComponentFromElement(element: Element): ReactAssociationResult<ComponentIndexRecord> {
    return this.#association.resolveComponentFromElement(element);
  }

  #withComponentDomRoots(
    componentId: string,
    visit: (root: Element) => void,
  ): ReactAssociationResult<ReactDomRootVisitSummary> {
    return this.#association.withComponentDomRoots(componentId, visit);
  }

  subscribeInvalidation(listener: (reason: ReactInvalidationReason) => void): () => void {
    if (this.#disposed) return () => undefined;
    this.#listeners.add(listener);
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      this.#listeners.delete(listener);
    };
  }

  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#bridge.dispose();
    this.#listeners.clear();
    this.#records.clear();
    this.#fiberRefs.clear();
    this.#hostIds = new WeakMap();
    this.#rootDiscovery.clear();
    this.#hookSourceMapResolver = undefined;
    this.#ids.clear();
    this.#definitions.clear();
  }

  #handleCommit(signal: ReactCommitRootSignal | undefined): void {
    if (this.#disposed) return;
    if (!this.#rootDiscovery.recordCommit(signal)) return;
    this.#handleInvalidation("commit");
  }

  #handleEvidence(): void {
    if (this.#disposed) return;
    this.#rootDiscovery?.invalidateCoverage();
    this.#handleInvalidation("dom");
  }

  #handleInvalidation(reason: ReactInvalidationReason): void {
    this.#dirtyVersion += 1;
    this.#association.invalidate(this.#dirtyVersion);
    for (const listener of [...this.#listeners]) {
      try {
        listener(reason);
      } catch {
        // A consumer listener cannot break the observation bridge.
      }
    }
  }

  #commitEmpty(): void {
    this.#records.clear();
    this.#fiberRefs.clear();
    this.#hostIds = new WeakMap();
    this.#ids.commit([]);
    this.#rootDiscovery.clear();
  }

  #markAssociationCaptured(propsMembership = new WeakMap<FiberLike, CapturedPropsMembership>()): void {
    this.#association.markCaptured(this.#dirtyVersion, {
      records: this.#records,
      fiberIds: this.#fiberIds,
      fiberRefs: this.#fiberRefs,
      hostIds: this.#hostIds,
      propsMembership,
    });
    this.#mountedRevision =
      this.#mountedRevision >= Number.MAX_SAFE_INTEGER
        ? Number.MAX_SAFE_INTEGER
        : this.#mountedRevision + 1;
  }

  #unsupportedRefresh(
    reason: "unsupported-react-version" | "unsupported-fiber-layout",
    detail?: string,
  ): ReactInspectionResult<never> {
    this.#association.markUnsupported(this.#dirtyVersion, reason, detail);
    return this.#unsupported(reason, detail);
  }

  #unsupported(
    reason: "unsupported-react-version" | "unsupported-fiber-layout",
    detail?: string,
  ): ReactInspectionResult<never> {
    return unsupportedReactCapability(COMPONENT_INDEXING_CAPABILITY, reason, detail);
  }

  #error(
    reason:
      | "driver-failure"
      | "invalid-driver-result"
      | "definition-not-found"
      | "definition-generation-mismatch"
      | "refresh-invalidated",
    detail?: string,
  ): ReactInspectionResult<never> {
    return {
      capability: COMPONENT_INDEXING_CAPABILITY,
      status: "error",
      reason,
      ...(detail === undefined ? {} : { detail }),
    };
  }

  #disposedResult(): ReactInspectionResult<never> {
    return unsupportedReactCapability(
      COMPONENT_INDEXING_CAPABILITY,
      "capability-disabled",
      "disposed",
    );
  }
}

export function installReact19ComponentIdentity(
  options: React19ComponentIndexDriverOptions,
): ReactIdentityProducer {
  return new React19ComponentIndexDriver(options);
}

function boundedNow(now: () => number): number {
  try {
    const value = now();
    return Number.isSafeInteger(value) && value >= 0 ? value : Date.now();
  } catch {
    return Date.now();
  }
}
