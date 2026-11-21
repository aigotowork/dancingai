/** Sealed association candidates for a synchronous historical observation, not current DOM borrowing. */

import { isObjectLike, MAX_FIBER_NODES } from "../compatibility/react-19-1-1/FiberLayout.js";
import {
  type CopiedFiber,
  FiberObservationCopy,
  ownObservationData,
} from "../compatibility/react-19-1-1/FiberObservation.js";
import { inspectionContains, isInspectionToolNode } from "../dom/InspectionRoots.js";
import {
  MAX_COMPONENT_DOM_ROOTS,
  notFoundAssociationResult,
  okAssociationResult,
  type ReactAssociationResult,
  type ReactDomRootVisitSummary,
  unavailableAssociationResult,
  unsupportedAssociationResult,
} from "./ReactAssociationPort.js";
import type { ReactAssociationView } from "./ReactAssociationState.js";

export interface ReactCandidateObservationUnit {
  readonly association: { readonly startedAt: number; readonly endedAt: number };
  readonly geometry: { readonly startedAt: number; readonly endedAt: number } | null;
  readonly rootGroups: number;
  readonly outcomes: readonly {
    readonly componentId: string;
    readonly rootsTruncated: boolean;
    readonly association: ReactAssociationResult<ReactDomRootVisitSummary>;
  }[];
}

export type ReactCandidateSampler = (
  componentId: string,
  root: Element,
  current: () => void,
) => void;

interface Entry {
  readonly node: CopiedFiber;
  readonly parent?: number;
}
interface SealedTarget {
  readonly componentId: string;
  readonly entries?: readonly Entry[];
  readonly failure?: ReactAssociationResult<never>;
}

/** No DOM classification or callback occurs until every target's direct closure is copied. */
export function observeDomCandidates(
  view: ReactAssociationView,
  componentIds: readonly string[],
  sample: ReactCandidateSampler,
  current: () => void,
): ReactCandidateObservationUnit {
  current();
  const startedAt = performance.now();
  let associationEndedAt: number | undefined;
  let geometryStartedAt: number | undefined;
  let rootGroups = 0;
  const truncatedTargets = new Set<string>();
  try {
    const copy = new FiberObservationCopy(current);
    const groups = new Map<object, Array<{ id: string; held: object }>>();
    const targets = new Map<string, SealedTarget>();
    for (const id of componentIds) {
      current();
      if (!view.records.has(id)) {
        targets.set(id, {
          componentId: id,
          failure: notFoundAssociationResult("component-not-found"),
        });
        continue;
      }
      const held = view.fiberRefs.get(id)?.deref();
      if (!isObjectLike(held)) {
        targets.set(id, { componentId: id, failure: notFoundAssociationResult("fiber-not-found") });
        continue;
      }
      const root = copy.hostRoot(held);
      if (!root) {
        targets.set(id, { componentId: id, failure: unavailableAssociationResult("unmounted") });
        continue;
      }
      groups.set(root, [...(groups.get(root) ?? []), { id, held }]);
    }
    const roots: Array<{ root: object; current: object }> = [];
    for (const [root, group] of groups) {
      rootGroups++;
      const resolved = copy.resolve(
        root,
        group.map((target) => target.held),
      );
      if (resolved.current) roots.push({ root, current: resolved.current });
      group.forEach((target, index) => {
        const resolution = resolved.results[index];
        let sealed: SealedTarget;
        if (!resolution || resolution.status === "invalid") {
          sealed = {
            componentId: target.id,
            failure: unsupportedAssociationResult(
              "unsupported-fiber-layout",
              resolution?.detail ?? "invalid-fiber-links",
            ),
          };
        } else if (resolution.status === "unmounted") {
          sealed = { componentId: target.id, failure: unavailableAssociationResult("unmounted") };
        } else if (view.fiberIds.get(resolution.fiber) !== target.id) {
          sealed = {
            componentId: target.id,
            failure: {
              capability: "component-association",
              status: "stale",
              reason: "association-invalidated",
            },
          };
        } else {
          sealed = sealClosure(copy, view, target.id, resolution.fiber);
        }
        targets.set(target.id, sealed);
      });
      current();
    }
    associationEndedAt = performance.now();
    const check = () => {
      current();
      for (const root of roots) {
        if (ownObservationData(root.root, "current") !== root.current)
          throw STALE_CANDIDATE_OBSERVATION;
        current();
      }
    };
    check();
    geometryStartedAt = performance.now();
    const outcomes = componentIds.map((componentId) => {
      check();
      const target = targets.get(componentId);
      if (!target || target.failure)
        return {
          componentId,
          rootsTruncated: false,
          association: target?.failure ?? notFoundAssociationResult("component-not-found"),
        };
      const seen = new Set<Element>();
      const ancestors: boolean[] = [];
      let visited = 0;
      let truncated = false;
      for (const [index, entry] of (target.entries ?? []).entries()) {
        check();
        const inherited = entry.parent === undefined ? false : ancestors[entry.parent] === true;
        const candidate = entry.node.stateNode;
        const element = guarded(
          check,
          () => isObjectLike(candidate) && (candidate as { nodeType?: unknown }).nodeType === 1,
        )
          ? (candidate as Element)
          : undefined;
        ancestors[index] = entry.node.tag === 4 ? false : inherited || element !== undefined;
        if (!element || inherited || seen.has(element)) continue;
        const document = guarded(check, () => element.ownerDocument);
        if (
          guarded(check, () => element.isConnected === false) ||
          isInspectionToolNode(element, check) ||
          (document && !inspectionContains(document, element, check))
        )
          continue;
        check();
        seen.add(element);
        if (visited >= MAX_COMPONENT_DOM_ROOTS) {
          truncated = true;
          truncatedTargets.add(componentId);
          continue;
        }
        // A sampler returning a Promise is refused; no handle/callback crosses an await.
        if (sample(componentId, element, check) !== undefined)
          throw new Error("Asynchronous candidate sampler");
        visited++;
        check();
      }
      return {
        componentId,
        rootsTruncated: truncated,
        association:
          visited > 0
            ? okAssociationResult({ visited, truncated })
            : unavailableAssociationResult("dom-root-not-found"),
      };
    });
    check();
    const geometryEndedAt = performance.now();
    return {
      association: { startedAt, endedAt: associationEndedAt },
      geometry: { startedAt: geometryStartedAt, endedAt: geometryEndedAt },
      rootGroups,
      outcomes,
    };
  } catch (error) {
    if (error !== STALE_CANDIDATE_OBSERVATION) throw error;
    const endedAt = performance.now();
    return {
      association: { startedAt, endedAt: associationEndedAt ?? endedAt },
      geometry: geometryStartedAt === undefined ? null : { startedAt: geometryStartedAt, endedAt },
      rootGroups,
      outcomes: componentIds.map((componentId) => ({
        componentId,
        rootsTruncated: truncatedTargets.has(componentId),
        association: {
          capability: "component-association",
          status: "stale",
          reason: "association-invalidated",
        },
      })),
    };
  }
}

export const STALE_CANDIDATE_OBSERVATION = Symbol("stale-candidate-observation");

function sealClosure(
  copy: FiberObservationCopy,
  view: ReactAssociationView,
  componentId: string,
  fiber: object,
): SealedTarget {
  const fail = (detail: string): SealedTarget => ({
    componentId,
    failure: unsupportedAssociationResult("unsupported-fiber-layout", detail),
  });
  const first = copy.read(fiber)?.child;
  if (first === null || first === undefined) return { componentId, entries: [] };
  const stack: Array<{ value: unknown; parent?: number }> = [{ value: first }];
  const seen = new Set<object>();
  const entries: Entry[] = [];
  while (stack.length) {
    const entry = stack.pop();
    if (!entry) continue;
    if (!isObjectLike(entry.value)) return fail("invalid-fiber-links");
    if (seen.has(entry.value)) return fail("fiber-cycle");
    seen.add(entry.value);
    if (seen.size > MAX_FIBER_NODES) return fail("traversal-limit-exceeded");
    const node = copy.read(entry.value);
    if (!node || !copy.valid(node)) return fail("invalid-fiber-links");
    if (isObjectLike(node.sibling))
      stack.push({
        value: node.sibling,
        ...(entry.parent === undefined ? {} : { parent: entry.parent }),
      });
    const indexedId = view.fiberIds.get(entry.value);
    if (indexedId !== undefined && indexedId !== componentId) continue;
    const index = entries.length;
    entries.push({ node, ...(entry.parent === undefined ? {} : { parent: entry.parent }) });
    if (isObjectLike(node.child)) stack.push({ value: node.child, parent: index });
  }
  return { componentId, entries };
}

function guarded<T>(current: () => void, read: () => T): T {
  current();
  const value = read();
  current();
  return value;
}
