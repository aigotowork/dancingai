import { inspectionContains, isInspectionToolNode } from "../dom/InspectionRoots.js";
import type { ComponentIndexRecord, ComponentInstanceId } from "@dancingai/inspection-contracts/values";
import {
  type FiberLike,
  type FiberRootLike,
  isFiberLike,
  isHostPortalFiber,
  isObjectLike,
  MAX_FIBER_NODES,
  validFiberLinks,
} from "../compatibility/react-19-1-1/FiberLayout.js";
import {
  type ComponentDefinitionIndex,
  type DefinitionFacts,
  isUseSiteId,
} from "../identity/ComponentDefinitionIndex.js";
import type { MountedInstanceIds, StagedInstanceId } from "../identity/MountedInstanceIds.js";
import { keyedLocatorPath, uniqueComponentLocators } from "../identity/ComponentLocators.js";
import type { ReactRootCandidate } from "./ReactRootDiscovery.js";

interface CaptureObservation {
  readonly fiber: FiberLike;
  readonly definition: DefinitionFacts;
  readonly id: ComponentInstanceId;
  readonly parentId?: ComponentInstanceId;
  readonly locatorPath: string[];
}

export interface ReactComponentCaptureInput {
  readonly roots: readonly ReactRootCandidate[];
  readonly definitions: ComponentDefinitionIndex;
  readonly ids: MountedInstanceIds;
  readonly startDirty: number;
  readonly definitionGeneration: number;
  readonly capturedAt: number;
  readonly getDirtyVersion: () => number;
}

export interface ReactComponentCaptureResult {
  readonly records: readonly ComponentIndexRecord[];
  readonly stagedIds: readonly StagedInstanceId[];
  readonly fiberIds: ReadonlyMap<object, ComponentInstanceId>;
  readonly hostIds: ReadonlyMap<Element, ComponentInstanceId>;
  readonly propsMembership: WeakMap<FiberLike, CapturedPropsMembership>;
  readonly roots: readonly ReactRootCandidate[];
}

export interface CapturedPropsMembership {
  readonly root: WeakRef<FiberRootLike>;
  readonly current: WeakRef<FiberLike>;
  readonly alternate: WeakRef<FiberLike> | undefined;
}

export class ReactComponentCaptureFailure extends Error {
  readonly status: "unsupported" | "unavailable" | "error";
  readonly reason: string;

  constructor(status: "unsupported" | "unavailable" | "error", reason: string) {
    super(reason);
    this.status = status;
    this.reason = reason;
  }
}

/** Builds a complete staged view; the producer alone decides whether to commit it. */
export function captureReactComponentView(
  input: ReactComponentCaptureInput,
): ReactComponentCaptureResult {
  const observations: CaptureObservation[] = [];
  const stagedIds: StagedInstanceId[] = [];
  const stagedIdByFiber = new Map<object, ComponentInstanceId>();
  const hostIds = new Map<Element, ComponentInstanceId>();
  const propsMembership = new WeakMap<FiberLike, CapturedPropsMembership>();
  const rootCurrents = input.roots.map((entry) => ({ root: entry.root, current: entry.current }));
  const usedIds = new Set<string>();

  for (const entry of input.roots) {
    const firstStaged = stagedIds.length;
    let skippedPortal = false;
    // A bailed-out child can retain a return pointer to the other parent alternate.
    // Carry ancestry from the committed child/sibling traversal, never that stale link.
    const stack: Array<{ fiber: FiberLike; ancestor: CaptureObservation | undefined; path: readonly string[] }> = [];
    if (isFiberLike(entry.current.child))
      stack.push({ fiber: entry.current.child, ancestor: undefined, path: [] });
    const visited = new Set<FiberLike>();
    let visitedCount = 0;
    while (stack.length > 0) {
      const next = stack.pop();
      if (next === undefined) continue;
      const { fiber, ancestor } = next;
      const key = Object.getOwnPropertyDescriptor(fiber, "key");
      let path = keyedLocatorPath(next.path, key && !("value" in key) ? {} : key?.value);
      if (visited.has(fiber)) throw new ReactComponentCaptureFailure("unsupported", "fiber-cycle");
      visited.add(fiber);
      visitedCount += 1;
      if (visitedCount > MAX_FIBER_NODES) {
        throw new ReactComponentCaptureFailure("unsupported", "traversal-limit-exceeded");
      }
      if (!validFiberLinks(fiber)) {
        throw new ReactComponentCaptureFailure("unsupported", "invalid-fiber-links");
      }

      if (isHostPortalFiber(fiber)) {
        const container = (fiber.stateNode as { containerInfo?: Node } | null)?.containerInfo;
        if (container && (isInspectionToolNode(container) ||
          (container.nodeType === 11 && container.ownerDocument && !inspectionContains(container.ownerDocument, container)))) {
          skippedPortal = true;
          if (isFiberLike(fiber.sibling)) stack.push({ fiber: fiber.sibling, ancestor, path: next.path });
          continue;
        }
      }
      const marker = readUseSiteMarker(fiber);
      if (marker.ambiguous) {
        throw new ReactComponentCaptureFailure("unsupported", "ambiguous-use-site-marker");
      }
      if (marker.present && marker.value === undefined) {
        throw new ReactComponentCaptureFailure("unsupported", "invalid-use-site-marker");
      }
      let observation: CaptureObservation | undefined;
      if (marker.value !== undefined) {
        const definition = input.definitions.get(marker.value);
        if (definition === undefined) {
          throw new ReactComponentCaptureFailure("unavailable", "stale-use-site-marker");
        }
        if (
          !(ancestor !== undefined && isTransparentDuplicate(fiber, ancestor.fiber, marker.value))
        ) {
          const staged = input.ids.stage(fiber, usedIds);
          if (usedIds.has(staged.id)) {
            throw new ReactComponentCaptureFailure("unsupported", "duplicate-instance-id");
          }
          usedIds.add(staged.id);
          stagedIds.push(staged);
          stagedIdByFiber.set(fiber as object, staged.id);
          if (staged.alternate !== undefined) {
            stagedIdByFiber.set(staged.alternate as object, staged.id);
          }
          observation = {
            fiber,
            definition,
            id: staged.id,
            locatorPath: [...path, `site:${definition.useSiteId}`],
            ...(ancestor === undefined ? {} : { parentId: ancestor.id }),
          };
          observations.push(observation);
          path = observation.locatorPath;
        }
      }
      const nearest = observation ?? ancestor;
      if (nearest !== undefined && isElement(fiber.stateNode))
        hostIds.set(fiber.stateNode, nearest.id);
      if (isFiberLike(fiber.sibling)) stack.push({ fiber: fiber.sibling, ancestor, path: next.path });
      if (isFiberLike(fiber.child)) stack.push({ fiber: fiber.child, ancestor: nearest, path });
    }
    if (skippedPortal) continue;
    const root = new WeakRef(entry.root);
    const current = new WeakRef(entry.current);
    for (let index = firstStaged; index < stagedIds.length; index += 1) {
      const staged = stagedIds[index]!;
      const alternate = staged.alternate;
      if (alternate !== undefined && (visited.has(alternate) || alternate.alternate !== staged.fiber)) continue;
      propsMembership.set(staged.fiber, { root, current, alternate: alternate && new WeakRef(alternate) });
    }
  }

  const locators = uniqueComponentLocators(observations.map((value) => value.locatorPath));
  const records: ComponentIndexRecord[] = observations.map((observation, index) => {
    const record: ComponentIndexRecord = {
      id: observation.id,
      ...(locators[index] === undefined ? {} : { locator: locators[index] }),
      useSiteId: observation.definition.useSiteId,
      displayName: observation.definition.displayName,
      childrenIds: [],
      flags: observation.definition.meta === undefined ? {} : { hasDebugMeta: true },
      lastSeenAt: input.capturedAt,
      ...(observation.definition.meta === undefined
        ? {}
        : { meta: cloneMeta(observation.definition.meta) }),
      source: { ...observation.definition.source },
      ...(observation.parentId === undefined ? {} : { parentId: observation.parentId }),
    };
    return record;
  });
  const recordsById = new Map(records.map((record) => [record.id, record]));
  for (const record of records) {
    if (record.parentId === undefined) continue;
    const parent = recordsById.get(record.parentId);
    if (parent === undefined) {
      throw new ReactComponentCaptureFailure("unsupported", "missing-parent");
    }
    parent.childrenIds.push(record.id);
  }
  if (
    input.getDirtyVersion() !== input.startDirty ||
    input.definitions.generation !== input.definitionGeneration
  ) {
    throw new ReactComponentCaptureFailure("error", "refresh-invalidated");
  }
  for (const entry of rootCurrents) {
    if (entry.root.current !== entry.current) {
      throw new ReactComponentCaptureFailure("error", "refresh-invalidated");
    }
  }
  return {
    records,
    stagedIds,
    fiberIds: stagedIdByFiber,
    hostIds,
    propsMembership,
    roots: input.roots,
  };
}

export function cloneComponentRecord(record: ComponentIndexRecord): ComponentIndexRecord {
  return {
    id: record.id,
    ...(record.locator === undefined ? {} : { locator: { version: 1, path: [...record.locator.path] } }),
    useSiteId: record.useSiteId,
    displayName: record.displayName,
    childrenIds: [...record.childrenIds],
    flags: { ...record.flags },
    lastSeenAt: record.lastSeenAt,
    ...(record.meta === undefined ? {} : { meta: cloneMeta(record.meta) }),
    ...(record.source === undefined ? {} : { source: { ...record.source } }),
    ...(record.parentId === undefined ? {} : { parentId: record.parentId }),
  };
}

function readUseSiteMarker(fiber: FiberLike): {
  present: boolean;
  value?: string;
  ambiguous?: boolean;
} {
  if (!isComponentTag(fiber.tag) || !isObjectLike(fiber.memoizedProps)) return { present: false };
  const props = fiber.memoizedProps as Record<string, unknown>;
  const values: unknown[] = [];
  for (const key of ["__dancingaiUseSiteId", "data-dancingai-use-site-id"]) {
    if (Object.hasOwn(props, key)) values.push(props[key]);
  }
  if (values.length === 0) return { present: false };
  if (values.some((value) => !isUseSiteId(value))) return { present: true };
  const unique = new Set(values as string[]);
  if (unique.size !== 1) return { present: true, ambiguous: true };
  return { present: true, value: values[0] as string };
}

function isComponentTag(tag: unknown): boolean {
  return (
    tag === 0 || tag === 1 || tag === 2 || tag === 11 || tag === 14 || tag === 15 || tag === 16
  );
}

function isTransparentDuplicate(fiber: FiberLike, ancestor: FiberLike, useSiteId: string): boolean {
  if (fiber === ancestor || !isUseSiteId(useSiteId)) return false;
  const ancestorMarker = readUseSiteMarker(ancestor);
  if (ancestorMarker.value !== useSiteId) return false;
  if (fiber.elementType === undefined || ancestor.elementType === undefined) return false;
  return fiber.elementType !== ancestor.elementType && fiber.type !== ancestor.type;
}

function isElement(value: unknown): value is Element {
  return isObjectLike(value) && (value as { nodeType?: unknown }).nodeType === 1;
}

function cloneMeta(
  meta: NonNullable<ComponentIndexRecord["meta"]>,
): NonNullable<ComponentIndexRecord["meta"]> {
  return { ...meta, ...(meta.tags === undefined ? {} : { tags: [...meta.tags] }) };
}
