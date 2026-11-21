import { projectExplorationComponents } from "../../overlay/index.js";
/** Explicit association-before-geometry observation; never feeds the current highlight port. */
import {
  COMPONENT_INVENTORY_OBSERVATION_SEMANTICS,
  type ComponentInventoryObservationParams,
  type ComponentSummary,
  type InventoryGeometryObservationV1,
  type InventoryGeometryOutcome,
  isInventoryGeometryObservationV1,
  MAX_INVENTORY_OBSERVATION_ROOTS,
  MAX_INVENTORY_OBSERVATION_TARGETS,
} from "@dancingai/inspection-contracts/protocol";
import type { ComponentDebugBus } from "../../runtime/core/index.js";
import type { ReactAssociationPort } from "../../runtime/react/index.js";
import type { Rect } from "@dancingai/inspection-contracts/values";
import { readGraph, union } from "./component-exploration.js";

const UNIT_TARGETS = 32;
const TASK_BUDGET_MS = 50;
const MAX_COORDINATE = 1_000_000;
type Outcome = InventoryGeometryOutcome;

export async function readComponentInventoryObservation(
  bus: ComponentDebugBus,
  association: ReactAssociationPort,
  document: Document,
  params: ComponentInventoryObservationParams,
  current: () => void,
  isToolUiTarget?: (target: EventTarget | null) => boolean,
): Promise<InventoryGeometryObservationV1> {
  const observe = association.observeComponentDomCandidates;
  if (!observe) throw new Error("Inventory observation provider unavailable");
  const check = () => {
    current();
    const view = document.defaultView;
    current();
    if (view) {
      const original = view.document;
      current();
      if (original !== document) throw new Error("Original observation Document changed");
    }
  };
  check();
  const startedAt = Date.now(),
    start = performance.now();
  const generation = bus.getComponentIndexStatus().generation;
  let { components, truncated } = readGraph(bus);
  const initial = components;
  const targets = initial.slice(0, MAX_INVENTORY_OBSERVATION_TARGETS);
  const outcomes: Outcome[] = [];
  const groups: InventoryGeometryObservationV1["observation"]["groups"] = [];
  let taskStartedAt = performance.now();
  for (let first = 0; first < targets.length; first += UNIT_TARGETS) {
    check();
    if (first > 0 && performance.now() - taskStartedAt >= TASK_BUDGET_MS) {
      await new Promise<void>((resolve, reject) =>
        setTimeout(() => {
          try {
            check();
            resolve();
          } catch (error) {
            reject(error);
          }
        }, 0),
      );
      check();
      taskStartedAt = performance.now();
    }
    const unit = targets.slice(first, first + UNIT_TARGETS);
    const samples = new Map(unit.map((target) => [target.id, { sampled: 0, rects: [] as Rect[] }]));
    const before = performance.now();
    const result = Reflect.apply(observe, association, [
      unit.map((target) => target.id),
      (componentId: string, root: Element, samplingCurrent: () => void) => {
        const sampleCheck = () => {
          check();
          samplingCurrent();
          check();
        };
        sampleCheck();
        const sample = samples.get(componentId);
        if (!sample || sample.sampled >= MAX_INVENTORY_OBSERVATION_ROOTS)
          throw new Error("Invalid observation sample identity");
        sample.sampled++;
        const box = sampleCandidate(root, document, sampleCheck, isToolUiTarget);
        if (box) sample.rects.push(box);
        sampleCheck();
      },
      check,
    ]) as ReturnType<NonNullable<ReactAssociationPort["observeComponentDomCandidates"]>>;
    check();
    const end = performance.now();
    if (result.status === "released" || result.status === "disposed" || result.status === "error")
      throw new Error(`Inventory observation ${result.status}`);
    const groupIndex = groups.length;
    groups.push({
      unitIndex: first / UNIT_TARGETS,
      rootGroups: result.status === "ok" ? result.value.rootGroups : 0,
      association:
        result.status === "ok"
          ? {
              startMs: result.value.association.startedAt - start,
              endMs: result.value.association.endedAt - start,
            }
          : { startMs: before - start, endMs: end - start },
      geometry:
        result.status === "ok" && result.value.geometry
          ? {
              startMs: result.value.geometry.startedAt - start,
              endMs: result.value.geometry.endedAt - start,
            }
          : null,
    });
    for (const target of unit) {
      const sample = samples.get(target.id);
      if (!sample) throw new Error("Missing observation sample ledger");
      const targetResult =
        result.status === "ok"
          ? result.value.outcomes.find((item) => item.componentId === target.id)
          : undefined;
      const observed = result.status === "ok" ? targetResult?.association : result;
      if (!observed) throw new Error("Missing observation target outcome");
      const base = {
        componentId: target.id,
        useSiteId: target.useSiteId,
        groupIndex,
        roots: {
          sampled: sample.sampled,
          measured: sample.rects.length,
          truncated: targetResult?.rootsTruncated === true,
        },
      };
      const single = sample.rects.length === 1 ? sample.rects[0] : undefined;
      if (observed.status === "ok")
        outcomes.push(
          sample.rects.length
            ? {
                ...base,
                status: "mounted-candidate",
                reason: null,
                rect: single ?? union(sample.rects),
              }
            : { ...base, status: "unmeasurable", reason: "no-valid-rect", rect: null },
        );
      else {
        const failure = observationFailure(
          observed.status,
          observed.reason,
          "detail" in observed ? observed.detail : undefined,
        );
        outcomes.push({ ...base, ...failure, rect: null });
      }
    }
  }
  check();
  if (bus.getComponentIndexStatus().generation !== generation) {
    const latest = readGraph(bus);
    components = latest.components;
    truncated ||= latest.truncated;
  }
  const final = new Map(components.map((component) => [component.id, component.useSiteId]));
  const measured = new Map<string, Rect>();
  let survivingTargets = 0;
  for (const [index, outcome] of outcomes.entries()) {
    if (final.get(outcome.componentId) !== outcome.useSiteId) {
      outcomes[index] = {
        ...outcome,
        status: "discarded",
        rect: null,
        reason: final.has(outcome.componentId) ? "use-site-changed" : "not-in-final-graph",
      };
    } else {
      survivingTargets++;
      if (outcome.status === "mounted-candidate" && outcome.rect)
        measured.set(outcome.componentId, outcome.rect);
    }
  }
  const unobservedComponents = components.length - survivingTargets;
  const result: InventoryGeometryObservationV1 = {
    semantics: COMPONENT_INVENTORY_OBSERVATION_SEMANTICS,
    observationId: params.observationId,
    inventory: {
      kind: "inventory",
      components,
      boxes: observedGeometryBoxes(components, measured, params.technical),
      truncated:
        truncated || initial.length > MAX_INVENTORY_OBSERVATION_TARGETS || unobservedComponents > 0,
    },
    observation: { startedAt, durationMs: performance.now() - start, groups },
    geometry: { outcomes },
    coverage: {
      initialComponentCount: initial.length,
      graphTruncated: truncated,
      targetLimitReached: initial.length > MAX_INVENTORY_OBSERVATION_TARGETS,
      unobservedComponents,
      incompleteGroups: groups.filter((group) => group.geometry === null).length,
    },
  };
  if (!isInventoryGeometryObservationV1(result, params))
    throw new Error("Invalid inventory observation");
  check();
  return result;
}

function observationFailure(
  status: string,
  reason: string,
  detail?: string,
): Pick<Outcome, "status" | "reason"> {
  if (status === "stale") return { status: "stale", reason: "association-invalidated" };
  if (status === "not-found") return { status: "not-found", reason: "component-not-found" };
  if (status === "unavailable") {
    if (reason === "unmounted") return { status: "not-found", reason: "unmounted" };
    if (reason === "index-not-ready") return { status: "stale", reason: "index-not-ready" };
    if (reason === "dom-root-not-found")
      return { status: "unmeasurable", reason: "no-eligible-root" };
  }
  return {
    status: "unsupported",
    reason: detail?.includes("membership")
      ? "membership-mismatch"
      : detail?.includes("traversal-limit")
        ? "traversal-limit"
        : reason === "unsupported-fiber-layout"
          ? "invalid-layout"
          : "association-unsupported",
  };
}

function sampleCandidate(
  root: Element,
  document: Document,
  current: () => void,
  isToolUiTarget: ((target: EventTarget | null) => boolean) | undefined,
): Rect | undefined {
  const read = <T>(operation: () => T): T => {
    current();
    const value = operation();
    current();
    return value;
  };
  if (read(() => root.ownerDocument) !== document) throw new Error("Observation crossed Document");
  if (!read(() => root.isConnected) || read(() => isToolUiTarget?.(root)) === true)
    return undefined;
  try {
    const method = read(() => root.getBoundingClientRect);
    const rect = read(() => Reflect.apply(method, root, []) as DOMRect);
    const box = {
      x: read(() => rect.x),
      y: read(() => rect.y),
      width: read(() => rect.width),
      height: read(() => rect.height),
    };
    return [box.x, box.y, box.width, box.height].every(Number.isFinite) &&
      box.width > 0 &&
      box.height > 0 &&
      Math.abs(box.x) <= MAX_COORDINATE &&
      Math.abs(box.y) <= MAX_COORDINATE &&
      box.width <= MAX_COORDINATE &&
      box.height <= MAX_COORDINATE
      ? box
      : undefined;
  } catch {
    current();
    return undefined;
  }
}

/** Reduce copied edges once, preserving original direct dimensions under finite floating point. */
function observedGeometryBoxes(
  components: ComponentSummary[],
  measured: ReadonlyMap<string, Rect>,
  technical?: boolean,
): InventoryGeometryObservationV1["inventory"]["boxes"] {
  const edges = new Map<string, { left: number; top: number; right: number; bottom: number }>();
  for (const component of [...components].reverse()) {
    const own = measured.get(component.id),
      child = edges.get(component.id);
    const values = [
      ...(own
        ? [{ left: own.x, top: own.y, right: own.x + own.width, bottom: own.y + own.height }]
        : []),
      ...(child ? [child] : []),
    ];
    if (!values.length) continue;
    const box = {
      left: Math.min(...values.map((value) => value.left)),
      top: Math.min(...values.map((value) => value.top)),
      right: Math.max(...values.map((value) => value.right)),
      bottom: Math.max(...values.map((value) => value.bottom)),
    };
    edges.set(component.id, box);
    if (component.parentId) {
      const parent = edges.get(component.parentId);
      edges.set(
        component.parentId,
        parent
          ? {
              left: Math.min(parent.left, box.left),
              top: Math.min(parent.top, box.top),
              right: Math.max(parent.right, box.right),
              bottom: Math.max(parent.bottom, box.bottom),
            }
          : box,
      );
    }
  }
  return projectExplorationComponents(components, technical)
    .slice(0, MAX_INVENTORY_OBSERVATION_TARGETS)
    .flatMap((component) => {
      const box = edges.get(component.id),
        own = measured.get(component.id);
      if (!box) return [];
      const direct =
        own &&
        own.x === box.left &&
        own.y === box.top &&
        own.x + own.width === box.right &&
        own.y + own.height === box.bottom;
      return [
        {
          componentId: component.id,
          box:
            direct && own
              ? own
              : {
                  x: box.left,
                  y: box.top,
                  width: box.right - box.left,
                  height: box.bottom - box.top,
                },
          basis: direct ? ("component-dom" as const) : ("descendant-dom" as const),
        },
      ];
    });
}
