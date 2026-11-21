import {
  type BrowserOverlayAgentOptions,
  createBrowserOverlayAgent,
  INSPECTION_LAYERS,
  type OverlayAgent,
  type OverlayComponentHighlight,
  type OverlayComponentPresentation,
  type OverlayComponentQueryPort,
  type OverlaySelection,
} from "../../overlay/index.js";
import {
  COMPONENT_INVENTORY_OBSERVATION_CAPABILITY,
  isComponentExplorationParams,
  isComponentExplorationResult,
  isComponentInventoryObservationParams,
  isComponentSelectedEventPayload,
  isGetComponentAtPointParams,
  isGetComponentAtPointResult,
  isHighlightComponentParams,
  isReviewSelectionEventPayload,
  isSetInspectModeParams,
  isSetInteractionControlParams,
  isSetInteractionControlResult,
  isSetReviewModeParams,
  isSetReviewModeResult,
  RPC_ERROR_CODES,
  RPC_EVENTS,
  RPC_METHODS,
  type RpcMethodParams,
  type RpcMethodResult,
} from "@dancingai/inspection-contracts/protocol";
import type { ComponentDebugBus } from "../../runtime/core/index.js";
import { inspectionElementFromPoint, type ReactProviderPortLease } from "../../runtime/react/index.js";
import { RuntimeRpcHandlerFailure, type RuntimeWsConnection } from "../../transport/index.js";
import type { Rect } from "@dancingai/inspection-contracts/values";
import { createId } from "@dancingai/inspection-contracts/values";
import { readComponentDetail } from "./component-detail.js";

import { readComponentExploration } from "./component-exploration.js";
import { readComponentInventoryObservation } from "./component-inventory-observation.js";
import type { ClientInteractionControlLifecycle } from "./interaction-control-lifecycle.js";

const MAX_VIEWPORT_COORDINATE = 1_000_000;

type OverlayFactory = (options: BrowserOverlayAgentOptions) => OverlayAgent;

export interface OverlayIdentityPort {
  readonly identityReady?: PromiseLike<{
    readonly status: "committed" | "unsupported" | "failed" | "disabled";
  }>;
  acquireProviderPorts(): ReactProviderPortLease | undefined;
  waitForCurrentCapture?(signal?: AbortSignal): Promise<boolean>;
  releaseProviderPorts?(): unknown;
}

/**
 * @aiPurpose Supply installation-owned component, session and tool UI boundaries to Overlay.
 * @aiUsage Pass the current page-host target predicate without teaching Overlay about DevTools markup.
 */
export interface ClientOverlayLifecycleOptions {
  readonly bus: ComponentDebugBus;
  readonly identity?: OverlayIdentityPort;
  readonly document?: Document;
  readonly overlayFactory?: OverlayFactory;
  readonly interactionControl?: ClientInteractionControlLifecycle;
  readonly isToolUiTarget?: (target: EventTarget | null) => boolean;
}

export interface ClientOverlayLifecycle {
  activate(): void;
  bindConnection(connection: RuntimeWsConnection): void;
  resetInteractionSurface(): unknown;
  acquireComponentPresentation(sessionId: string): OverlayComponentPresentation | undefined;
  unbindConnection(): unknown;
  dispose(): unknown;
}

interface ConnectionBinding {
  readonly connection: RuntimeWsConnection;
  readonly epoch: number;
  readonly unregister: Array<() => void>;
  terminal: boolean;
  overlayReset: boolean;
}

/** Owns the installation-scoped overlay and connection-scoped overlay RPC handlers. */
export function createClientOverlayLifecycle(
  options: ClientOverlayLifecycleOptions,
): ClientOverlayLifecycle {
  const overlayFactory = options.overlayFactory ?? createBrowserOverlayAgent;
  const query = createComponentQueryPort(options);
  const pointQuery = createComponentQueryPort(options, true);
  let disposed = false;
  let epoch = 0;
  let binding: ConnectionBinding | undefined;
  let lease: ReactProviderPortLease | undefined;
  let overlay: OverlayAgent | undefined;
  let releaseCapability: (() => void) | undefined;
  let releaseExplorationCapability: (() => void) | undefined;
  let releaseObservationCapability: (() => void) | undefined;
  let releasePointCapability: (() => void) | undefined;
  let releaseInteractionCapability: (() => void) | undefined;
  let releaseFiniteInteractionCapability: (() => void) | undefined;

  return {
    activate,
    bindConnection,
    resetInteractionSurface,
    acquireComponentPresentation,
    unbindConnection,
    dispose,
  };

  function activate(): void {
    if (disposed) throw new Error("Cannot activate a disposed Client overlay lifecycle");
    if (releaseCapability !== undefined) return;

    const hadLease = lease !== undefined;
    const activeLease = ensureLease();
    try {
      releaseCapability = options.bus.registerRuntimeCapability("overlay-inspect");
      releasePointCapability = options.bus.registerRuntimeCapability("component-at-point");
      releaseExplorationCapability = options.bus.registerRuntimeCapability("component-exploration");
      if (typeof activeLease.association.observeComponentDomCandidates === "function")
        releaseObservationCapability = options.bus.registerRuntimeCapability(
          COMPONENT_INVENTORY_OBSERVATION_CAPABILITY,
        );
      if (options.interactionControl !== undefined) {
        releaseInteractionCapability = options.bus.registerRuntimeCapability("interaction-control");
        releaseFiniteInteractionCapability = options.bus.registerRuntimeCapability(
          "bounded-interaction-control",
        );
      }
    } catch (error) {
      releaseObservationCapability?.();
      releaseObservationCapability = undefined;
      releaseExplorationCapability?.();
      releaseExplorationCapability = undefined;
      releasePointCapability?.();
      releasePointCapability = undefined;
      releaseInteractionCapability?.();
      releaseInteractionCapability = undefined;
      releaseFiniteInteractionCapability?.();
      releaseFiniteInteractionCapability = undefined;
      releaseCapability?.();
      releaseCapability = undefined;
      if (!hadLease) {
        lease = undefined;
        try {
          activeLease.release();
        } catch {
          // Preserve the capability registration failure after lease rollback.
        }
      }
      throw error;
    }
  }

  function bindConnection(connection: RuntimeWsConnection): void {
    if (disposed) throw new Error("Cannot bind a disposed Client overlay lifecycle");
    if (binding !== undefined) {
      throw new Error("Client overlay connection is already bound");
    }

    const current: ConnectionBinding = {
      connection,
      epoch: ++epoch,
      unregister: [],
      terminal: false,
      overlayReset: false,
    };
    binding = current;
    try {
      current.unregister.push(
        connection.registerHandler(
          RPC_METHODS.getComponentInventoryObservation,
          async (params, context) => {
            const check = () => assertActiveRequest(current, context?.signal);
            check();
            if (!isComponentInventoryObservationParams(params))
              throw new TypeError("Invalid observation params");
            if (
              options.identity?.waitForCurrentCapture &&
              !(await options.identity.waitForCurrentCapture(context?.signal))
            )
              throw new Error("Component capture unavailable");
            check();
            const document = options.document ?? globalThis.document;
            if (!document) throw new Error("Inventory observation requires the original Document");
            return readComponentInventoryObservation(
              options.bus,
              ensureLease().association,
              document,
              params,
              check,
              options.isToolUiTarget,
            );
          },
        ),
      );
      current.unregister.push(
        connection.registerHandler(RPC_METHODS.getComponentExploration, async (params, context) => {
          assertActiveRequest(current, context?.signal);
          if (!isComponentExplorationParams(params))
            throw new TypeError("Invalid exploration params");
          if (
            options.identity?.waitForCurrentCapture &&
            !(await options.identity.waitForCurrentCapture(context?.signal))
          )
            throw new Error("Component capture unavailable");
          if (params.kind === "detail") {
            const generation = options.bus.getComponentIndexStatus().generation;
            const check = () => {
              assertActiveRequest(current, context?.signal);
              if (options.bus.getComponentIndexStatus().generation !== generation)
                throw new Error("Component index changed");
              if (
                options.document?.defaultView &&
                options.document.defaultView.document !== options.document
              )
                throw new Error("Original component Document changed");
            };
            check();
            const result = readComponentDetail(
              params.componentId,
              ensureLease().association,
              options.document,
              check,
            );
            if (!isComponentExplorationResult(result, params))
              throw new Error("Invalid component detail result");
            return result;
          }
          return readComponentExploration(options.bus, pointQuery, params, () =>
            assertActiveRequest(current, context?.signal),
          );
        }),
      );
      current.unregister.push(
        connection.registerHandler(RPC_METHODS.getComponentAtPoint, async (params, context) => {
          assertActiveRequest(current, context?.signal);
          if (!isGetComponentAtPointParams(params))
            throw new TypeError("Invalid component point params");
          if (
            options.identity?.waitForCurrentCapture &&
            !(await options.identity.waitForCurrentCapture(context?.signal))
          )
            throw new RuntimeRpcHandlerFailure({
              code: RPC_ERROR_CODES.internalError,
              message: "Component capture is unavailable",
              data: {
                kind: "component-point-association",
                status: "unavailable",
                reason: "capture-unavailable",
              },
            });
          assertActiveRequest(current, context?.signal);
          ensureLease();
          const id = await pointQuery.componentAtPoint(params);
          assertActiveRequest(current, context?.signal);
          const summary = id === undefined ? undefined : options.bus.getComponentSummary(id);
          const result = {
            x: params.x,
            y: params.y,
            componentId: summary?.status === "found" ? summary.component.id : null,
          };
          if (!isGetComponentAtPointResult(result, params))
            throw new TypeError("Invalid component point result");
          return result;
        }),
      );
      current.unregister.push(
        connection.registerHandler(RPC_METHODS.overlaySetInspectMode, (params, context) =>
          setInspectMode(current, params, context?.signal),
        ),
      );
      current.unregister.push(
        connection.registerHandler(RPC_METHODS.overlayHighlightComponent, (params) =>
          highlightComponent(current, params),
        ),
      );
      current.unregister.push(
        connection.registerHandler(RPC_METHODS.overlaySetReviewMode, (params) =>
          setReviewMode(current, params),
        ),
      );
      if (options.interactionControl !== undefined) {
        current.unregister.push(
          connection.registerHandler(RPC_METHODS.overlaySetInteractionControl, (params) =>
            setInteractionControl(current, params),
          ),
        );
      }
      current.unregister.push(
        connection.subscribeLifecycle((observation) => {
          if (binding !== current || current.epoch !== epoch || observation.state === "ready") {
            return;
          }
          current.terminal = true;
          options.interactionControl?.releaseCurrent();
          void resetOverlayForBinding(current);
        }),
      );
    } catch (error) {
      const cleanupError = unbindConnection();
      throw cleanupError ?? error;
    }
  }

  function unbindConnection(): unknown {
    const current = binding;
    if (current === undefined) return undefined;
    binding = undefined;
    epoch += 1;
    let firstError: unknown;
    for (const unregister of current.unregister.splice(0).reverse()) {
      try {
        unregister();
      } catch (error) {
        firstError ??= error;
      }
    }
    const resetError = resetOverlayForBinding(current);
    firstError ??= resetError;
    options.interactionControl?.releaseCurrent();
    return firstError;
  }

  function resetInteractionSurface(): unknown {
    const activeOverlay = overlay;
    if (activeOverlay === undefined) return undefined;
    try {
      if (activeOverlay.releaseInteraction !== undefined) activeOverlay.releaseInteraction();
      else activeOverlay.reset();
      return undefined;
    } catch (error) {
      return error;
    }
  }

  function dispose(): unknown {
    if (disposed) return undefined;
    disposed = true;
    epoch += 1;
    let firstError = unbindConnection();
    releaseExplorationCapability?.();
    releaseExplorationCapability = undefined;
    releaseObservationCapability?.();
    releaseObservationCapability = undefined;

    const activeCapabilityRelease = releaseCapability;
    releaseCapability = undefined;
    try {
      activeCapabilityRelease?.();
    } catch (error) {
      firstError ??= error;
    }
    try {
      releasePointCapability?.();
    } catch (error) {
      firstError ??= error;
    }
    releasePointCapability = undefined;
    const activeInteractionCapabilityRelease = releaseInteractionCapability;
    releaseInteractionCapability = undefined;
    try {
      activeInteractionCapabilityRelease?.();
      releaseFiniteInteractionCapability?.();
      releaseFiniteInteractionCapability = undefined;
    } catch (error) {
      firstError ??= error;
    }

    const activeOverlay = overlay;
    overlay = undefined;
    if (activeOverlay !== undefined) {
      try {
        activeOverlay.dispose();
      } catch (error) {
        firstError ??= error;
      }
    }

    const activeLease = lease;
    lease = undefined;
    if (options.identity?.releaseProviderPorts !== undefined) {
      try {
        const releaseError = options.identity.releaseProviderPorts();
        firstError ??= releaseError;
      } catch (error) {
        firstError ??= error;
      }
    } else {
      try {
        activeLease?.release();
      } catch (error) {
        firstError ??= error;
      }
    }
    return firstError;
  }

  async function setInspectMode(
    current: ConnectionBinding,
    params: unknown,
    signal: AbortSignal | undefined,
  ): Promise<RpcMethodResult<"overlay.set_inspect_mode">> {
    assertActiveRequest(current, signal);
    if (!isSetInspectModeParams(params)) {
      throw new TypeError("Invalid inspect mode params");
    }
    assertInteractionLease(params.interactionLeaseId);

    if (params.enabled) {
      if (lease === undefined && options.identity?.identityReady !== undefined) {
        const outcome = await options.identity.identityReady;
        assertActiveRequest(current, signal);
        if (outcome.status !== "committed") {
          throw new Error("React component association is unavailable");
        }
      }
      ensureOverlay().enableInspectMode();
    } else {
      overlay?.disableInspectMode();
    }
    assertActiveRequest(current, signal);
    return {
      enabled: params.enabled,
      ...(params.interactionLeaseId === undefined
        ? {}
        : { interactionLeaseId: params.interactionLeaseId }),
    };
  }

  function acquireComponentPresentation(
    expectedSessionId: string,
  ): OverlayComponentPresentation | undefined {
    const current = binding;
    if (
      disposed ||
      current === undefined ||
      current.terminal ||
      !current.connection.sessionId ||
      current.connection.sessionId !== expectedSessionId
    )
      return undefined;
    const sessionId = current.connection.sessionId;
    const presentation = ensureOverlay().acquireComponentPresentation?.();
    if (presentation === undefined) return undefined;
    let active = true;
    const dispose = () => {
      if (!active) return;
      active = false;
      presentation.dispose();
    };
    const check = () => {
      if (!active) throw new Error("Component presentation is disposed");
      assertCurrentBinding(current);
      if (current.connection.sessionId !== sessionId)
        throw new Error("Component presentation session changed");
    };
    try {
      check();
    } catch {
      dispose();
      return undefined;
    }
    return {
      async highlightComponent(componentId) {
        check();
        if (!isHighlightComponentParams({ componentId }))
          throw new TypeError("Invalid component highlight params");
        const id = componentId.trim();
        if (options.bus.getComponentSummary(id).status === "not-found")
          throw new Error(`Component not found: ${id}`);
        check();
        await presentation.highlightComponent(id);
        check();
      },
      dispose,
    };
  }

  async function highlightComponent(
    current: ConnectionBinding,
    params: unknown,
  ): Promise<RpcMethodResult<"overlay.highlight_component">> {
    assertCurrentBinding(current);
    if (!isHighlightComponentParams(params)) {
      throw new TypeError("Invalid component highlight params");
    }
    const normalized: RpcMethodParams<"overlay.highlight_component"> = {
      componentId: params.componentId.trim(),
    };
    if (options.bus.getComponentSummary(normalized.componentId).status === "not-found") {
      throw new RuntimeRpcHandlerFailure({
        code: RPC_ERROR_CODES.internalError,
        message: `Component not found: ${normalized.componentId}`,
      });
    }

    await ensureOverlay().highlightComponent(normalized.componentId);
    assertCurrentBinding(current);
    return { componentId: normalized.componentId };
  }

  function setReviewMode(
    current: ConnectionBinding,
    params: unknown,
  ): RpcMethodResult<"overlay.set_review_mode"> {
    assertCurrentBinding(current);
    if (!isSetReviewModeParams(params)) throw new TypeError("Invalid review mode params");
    assertInteractionLease(params.interactionLeaseId);
    const selectionMode = params.selectionMode ?? "component-or-region";
    if (!params.enabled) {
      overlay?.disableReviewMode();
    } else {
      const activeOverlay = ensureOverlay();
      activeOverlay.enableReviewMode();
      if (selectionMode === "region") activeOverlay.startRegionSelect();
    }
    assertCurrentBinding(current);
    const normalizedParams = {
      enabled: params.enabled,
      selectionMode,
      ...(params.interactionLeaseId === undefined
        ? {}
        : { interactionLeaseId: params.interactionLeaseId }),
    };
    const result = {
      enabled: params.enabled,
      selectionMode,
      ...(params.interactionLeaseId === undefined
        ? {}
        : { interactionLeaseId: params.interactionLeaseId }),
    };
    if (!isSetReviewModeResult(result, normalizedParams)) {
      throw new TypeError("Invalid review mode result");
    }
    return result;
  }

  function setInteractionControl(
    current: ConnectionBinding,
    params: unknown,
  ): RpcMethodResult<"overlay.set_interaction_control"> {
    assertCurrentBinding(current);
    if (!isSetInteractionControlParams(params)) {
      throw new TypeError("Invalid interaction-control params");
    }
    const lifecycle = options.interactionControl;
    if (lifecycle === undefined) throw new Error("Interaction control is unavailable");
    const result = lifecycle.apply(params);
    if (result.status === "released") {
      const resetError = resetInteractionSurface();
      if (resetError !== undefined) throw resetError;
    }
    assertCurrentBinding(current);
    if (!isSetInteractionControlResult(result, params)) {
      throw new TypeError("Invalid interaction-control result");
    }
    return result;
  }

  function assertInteractionLease(leaseId: string | undefined): void {
    if (leaseId === undefined) return;
    if (options.interactionControl?.isCurrentLease(leaseId) !== true) {
      throw new TypeError("Interaction lease is not current");
    }
  }

  function ensureOverlay(): OverlayAgent {
    if (disposed) throw new Error("Client overlay lifecycle is disposed");
    if (overlay !== undefined) return overlay;
    const document = options.document ?? globalThis.document;
    if (document === undefined) throw new Error("Client overlay requires a browser document");
    ensureLease();
    overlay = overlayFactory({
      query,
      hoverDelayMs: 0,
      zIndex: INSPECTION_LAYERS.highlight,
      document,
      ...(document.defaultView === null ? {} : { window: document.defaultView }),
      isToolUiTarget: (target) =>
        options.isToolUiTarget?.(target) === true ||
        (document.defaultView !== null &&
          target instanceof document.defaultView.Element &&
          !!target.closest("[data-dancingai-component-overview]")),
      onSelection,
    });
    return overlay;
  }

  function ensureLease(): ReactProviderPortLease {
    if (lease !== undefined) return lease;
    const acquired = options.identity?.acquireProviderPorts();
    if (acquired === undefined) {
      throw new Error("React component association is unavailable");
    }
    lease = acquired;
    return acquired;
  }

  function onSelection(selection: OverlaySelection): void {
    const current = binding;
    if (
      disposed ||
      current === undefined ||
      current.epoch !== epoch ||
      current.terminal ||
      current.connection.sessionId === undefined ||
      current.connection.sessionId.trim().length === 0
    ) {
      return;
    }
    if (selection.kind === "component") {
      if (selection.componentId === undefined) return;
      if (selection.mode === "review") {
        const payload = {
          selectionId: createId("selection"),
          target: { type: "component" as const, componentId: selection.componentId },
          selectedAt: selection.selectedAt,
        };
        if (!isReviewSelectionEventPayload(payload)) return;
        try {
          current.connection.sendEvent(RPC_EVENTS.reviewSelection, payload);
        } catch {
          // A closed or replaced transport must not turn a page click into an app error.
        }
        return;
      }
      const payload = { componentId: selection.componentId };
      if (!isComponentSelectedEventPayload(payload)) return;
      try {
        current.connection.sendEvent(RPC_EVENTS.componentSelected, payload);
      } catch {
        // A closed or replaced transport must not turn a page click into an app error.
      }
      return;
    }
    const payload = {
      selectionId: createId("selection"),
      target: {
        type: "region" as const,
        rect: { ...selection.rect },
        ...(selection.association.status === "associated"
          ? { componentId: selection.association.componentId }
          : {}),
      },
      selectedAt: selection.selectedAt,
    };
    if (!isReviewSelectionEventPayload(payload)) return;
    try {
      current.connection.sendEvent(RPC_EVENTS.reviewSelection, payload);
    } catch {
      // A closed or replaced transport must not turn a page click into an app error.
    }
  }

  function assertCurrentBinding(current: ConnectionBinding): void {
    if (disposed || binding !== current || current.epoch !== epoch || current.terminal) {
      throw new Error("Overlay request belongs to an inactive connection");
    }
  }

  function assertActiveRequest(current: ConnectionBinding, signal: AbortSignal | undefined): void {
    assertCurrentBinding(current);
    if (signal?.aborted === true) throw new Error("Overlay request was aborted");
  }

  function resetOverlayForBinding(current: ConnectionBinding): unknown {
    if (current.overlayReset) return undefined;
    current.overlayReset = true;
    const activeOverlay = overlay;
    if (activeOverlay === undefined) return undefined;
    let firstError: unknown;
    try {
      activeOverlay.reset();
    } catch (error) {
      firstError ??= error;
    }
    return firstError;
  }

  function createComponentQueryPort(
    lifecycleOptions: ClientOverlayLifecycleOptions,
    strictPoint = false,
  ): OverlayComponentQueryPort {
    return {
      async componentAtPoint(point) {
        if (disposed || !isFinitePoint(point)) {
          if (strictPoint) throw new Error("Component point query is unavailable");
          return undefined;
        }
        const document = lifecycleOptions.document ?? globalThis.document;
        if (document === undefined || typeof document.elementFromPoint !== "function") {
          if (strictPoint) throw new Error("Component point query requires a Document");
          return undefined;
        }
        let target: Element | null;
        try {
          target = inspectionElementFromPoint(document, point.x, point.y);
        } catch (error) {
          if (strictPoint) throw error;
          return undefined;
        }
        if (target === null || lifecycleOptions.isToolUiTarget?.(target)) return undefined;
        const result = ensureLease().association.resolveComponentFromElement(target);
        if (strictPoint && result.status !== "ok" && result.status !== "not-found")
          throw new RuntimeRpcHandlerFailure({
            code: RPC_ERROR_CODES.internalError,
            message: "Component association is unavailable",
            data: {
              kind: "component-point-association",
              status: result.status,
              reason: result.reason,
            },
          });
        return result.status === "ok" ? result.value.id : undefined;
      },
      async componentHighlight(componentId) {
        if (disposed) return undefined;
        const boxes: Rect[] = [];
        const result = ensureLease().association.withComponentDomRoots(componentId, (root) => {
          const box = copyViewportRect(root.getBoundingClientRect());
          if (box !== undefined) boxes.push(box);
        });
        if (result.status !== "ok" || boxes.length === 0) return undefined;
        const summary = lifecycleOptions.bus.getComponentSummary(componentId);
        return {
          componentId,
          boxes,
          ...(summary.status === "found" ? { label: summary.component.displayName } : {}),
        } satisfies OverlayComponentHighlight;
      },
    };
  }
}

function isFinitePoint(point: { readonly x: number; readonly y: number }): boolean {
  return (
    Number.isFinite(point.x) &&
    Number.isFinite(point.y) &&
    Math.abs(point.x) <= MAX_VIEWPORT_COORDINATE &&
    Math.abs(point.y) <= MAX_VIEWPORT_COORDINATE
  );
}

function copyViewportRect(rect: DOMRect): Rect | undefined {
  if (
    !Number.isFinite(rect.x) ||
    !Number.isFinite(rect.y) ||
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height) ||
    rect.width <= 0 ||
    rect.height <= 0 ||
    Math.abs(rect.x) > MAX_VIEWPORT_COORDINATE ||
    Math.abs(rect.y) > MAX_VIEWPORT_COORDINATE ||
    rect.width > MAX_VIEWPORT_COORDINATE ||
    rect.height > MAX_VIEWPORT_COORDINATE
  ) {
    return undefined;
  }
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
}
