/** @aiPurpose Own explicitly requested layout observations for one admitted page scope. */
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { createBrowserComponentExploration, createBrowserComponentObservationExploration, INSPECTION_LAYERS } from "@dancingai/inspection/overlay";
import { COMPONENT_INVENTORY_OBSERVATION_CAPABILITY, isGetComponentAtPointResult, type ComponentExplorationParams, type InventoryGeometryObservationV1 } from "@dancingai/inspection-contracts/protocol";
import {readRuntimeExploration} from "../context-workspace/provider.js";
import {readRuntimeInventoryObservation} from "../context-workspace/inventory-observation/reader.js";
import type {RuntimeInventoryMode} from "../context-workspace/inventory-observation/mode.js";
import type { PageV2Scope } from "./contracts.js";

/** @aiPurpose Own one explicitly enabled component surface. @aiUsage Fresh remains the default; the temporal mode requires its exact capability and distinct envelope-aware port. */
export function useComponentLayout(scope: PageV2Scope | null, document: Document, selecting: boolean, callbacks: {onFocus?(id: string | undefined): void; onSelect?(id: string): void; onLocate?(id: string): void; onReference?(id: string): void} = {}, container?: RefObject<HTMLDivElement | null>, presentation: {compact?: boolean; compactContainer?: RefObject<HTMLDivElement | null>; inventoryMode?: RuntimeInventoryMode; selectedId?: string | undefined} = {}) {
  const latest = useRef(callbacks);
  latest.current = callbacks;
  const [requestedScope, setRequestedScope] = useState<string | null>(null);
  const [acceptedObservation, setAcceptedObservation] = useState<{scopeKey: string; value: InventoryGeometryObservationV1} | undefined>();
  const surface = useRef<ReturnType<typeof createBrowserComponentExploration> | null>(null);
  const desiredSelection = useRef(presentation.selectedId);
  desiredSelection.current = presentation.selectedId;
  const deliveredSelection = useRef<{surface: NonNullable<typeof surface.current>; id: string | undefined} | null>(null);
  const selectedId = presentation.selectedId;
  const mode = presentation.inventoryMode ?? 'fresh';
  const available = !!scope?.isCurrent() && scope.capabilities.includes(mode === 'observation' ? COMPONENT_INVENTORY_OBSERVATION_CAPABILITY : "component-exploration");
  const mounted = available && requestedScope === scope?.key;
  const enabled = mounted && !selecting;
  const stop = useCallback(() => {
    // Explicit disposal; temporary picker/hidden states disable the same surface below.
    surface.current?.dispose();
    surface.current = null;
    deliveredSelection.current = null;
    setRequestedScope(null);
  }, []);
  useEffect(() => {
    if (!mounted || !scope) {
      setRequestedScope(null);
      return;
    }
    let active = true;
    const observationLifetime = new AbortController();
    async function read(params: ComponentExplorationParams) {
      if (!active || !scope!.isCurrent()) throw new Error("页面布局已关闭");
      const result = await readRuntimeExploration(scope!, params);
      if (!active || !scope!.isCurrent()) throw new Error("页面布局已关闭");
      return result;
    }
    const initialSelectedId = desiredSelection.current;
    const options = {
      document,
      ...(initialSelectedId === undefined ? {} : { selectedId: initialSelectedId }),
      ...(container?.current ? {container: container.current} : {}),
      ...(presentation.compactContainer?.current ? {compactContainer: presentation.compactContainer.current} : {}),
      initialTechnical: false,
      // The host owns panel stacking; exploration paint stays behind Page tools.
      overlayZIndex: INSPECTION_LAYERS.structure,
      selectedHighlight: "host" as const,
      ...(scope.capabilities.includes("component-at-point") ? {async resolveNodeAtPoint(point: {x: number; y: number}) {
        if (!active || !scope.isCurrent()) return undefined;
        const result = await scope.transport.request({method: "get_component_at_point", sessionId: scope.session.id, params: point});
        if (!active || !scope.isCurrent()) return undefined;
        if (!isGetComponentAtPointResult(result, point)) throw new Error("组件命中数据无法验证");
        return result.componentId ?? undefined;
      }} : {}),
      onSelect: (id: string) => latest.current.onSelect?.(id),
      onLocate: (id: string) => latest.current.onLocate?.(id),
      onFocus: (id: string | undefined) => latest.current.onFocus?.(id),
      onReference: (id: string) => latest.current.onReference?.(id),
      isToolUiTarget: (target: EventTarget | null) => !!document.defaultView && target instanceof document.defaultView.Element &&
        !!target.closest("[data-dancingai-page-tools]"),
      cancel: stop,
      async readSummary(componentId: string) {
        const result = await read({ kind: "summary", componentId });
        if (result.kind !== "summary") throw new Error("组件摘要数据无法验证");
        return result;
      },
    };
    // Temporal observations use their own public surface port. Its envelope cannot
    // be passed to the legacy inventory facade as current component geometry.
    const exploration = mode === 'observation'
      ? createBrowserComponentObservationExploration<InventoryGeometryObservationV1>({...options,
        onObservationChange(value) {
          if (!active) return;
          const current = scope.isCurrent() && document.defaultView?.document === document &&
            scope.capabilities.includes(COMPONENT_INVENTORY_OBSERVATION_CAPABILITY);
          setAcceptedObservation(value && current ? {scopeKey: scope.key, value} : undefined);
        },
        async readObservation(technical) {
          if (!active) throw new Error("页面布局已关闭");
          const result = await readRuntimeInventoryObservation(scope, document, technical, observationLifetime.signal);
          if (!active) throw new Error("页面布局已关闭");
          return result;
        }})
      : createBrowserComponentExploration({...options, async readInventory(technical) {
          const result = await read({kind: 'inventory', technical});
          if (result.kind !== 'inventory') throw new Error("组件布局数据无法验证");
          return result;
        }});
    surface.current = exploration;
    deliveredSelection.current = { surface: exploration, id: initialSelectedId };

    return () => {
      active = false;
      observationLifetime.abort();
      setAcceptedObservation(undefined);
      exploration.dispose();
      if (surface.current === exploration) surface.current = null;
      if (deliveredSelection.current?.surface === exploration) deliveredSelection.current = null;
    };
  }, [mounted, mode, scope, document, stop]);
  // Host selection is input to an enabled surface, not a second post-enable action.
  // Keep real changes on the original Overlay path; never rebuild for selection.
  useEffect(() => {
    const exploration = surface.current;
    if (!exploration) return;
    if (!enabled) exploration.setEnabled(false);
    const delivered = deliveredSelection.current;
    if (!delivered || delivered.surface !== exploration || delivered.id !== selectedId) {
      exploration.setSelected(selectedId);
      deliveredSelection.current = { surface: exploration, id: selectedId };
    }
    if (enabled) exploration.setEnabled(true);
  }, [enabled, mounted, mode, scope, document, selectedId]);
  useEffect(() => {surface.current?.setCompact(presentation.compact ?? false);}, [mounted, mode, presentation.compact]);
  const observation = mode === 'observation' && enabled && acceptedObservation?.scopeKey === scope?.key ? acceptedObservation?.value : undefined;
  return {enabled, available, observation, stop, focus: (id: string | undefined) => surface.current?.focus(id), open: () => setRequestedScope(scope?.key ?? null), toggle: () => mounted ? stop() : setRequestedScope(scope?.key ?? null)};
}
