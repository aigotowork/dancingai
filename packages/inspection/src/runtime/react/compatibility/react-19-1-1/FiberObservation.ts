/** Call-local copied topology for historical association observations, never a currentness cache. */
import {
  type CurrentFiberResolution,
  type FiberLike,
  type FiberProbeFailure,
  isObjectLike,
  MAX_FIBER_ANCESTRY,
  MAX_FIBER_NODES,
} from "./FiberLayout.js";

type Detail = FiberProbeFailure["detail"];
const FIELDS = ["return", "child", "sibling", "alternate", "stateNode"] as const;

export interface CopiedFiber {
  readonly tag: number;
  readonly return: unknown;
  readonly child: unknown;
  readonly sibling: unknown;
  readonly alternate: unknown;
  readonly stateNode: unknown;
}

/** Own-data reads only; traps can still reenter, so this is an interval, not an atomic snapshot. */
export function ownObservationData(value: object, key: PropertyKey): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  if (!descriptor || !("value" in descriptor)) throw new Error("Unreadable observation data");
  return descriptor.value;
}

export class FiberObservationCopy {
  readonly #nodes = new Map<object, CopiedFiber | undefined>();
  constructor(readonly current: () => void = () => {}) {}

  data(value: object, key: PropertyKey): unknown {
    this.current();
    const data = ownObservationData(value, key);
    this.current();
    return data;
  }

  read(value: unknown): CopiedFiber | undefined {
    if (!isObjectLike(value)) return undefined;
    if (this.#nodes.has(value)) return this.#nodes.get(value);
    // Refuse recursive descriptor traps; no getter or partly built node becomes evidence.
    this.#nodes.set(value, undefined);
    try {
      const tag = this.data(value, "tag");
      if (typeof tag !== "number" || !Number.isInteger(tag) || tag < 0 || tag > 31)
        return undefined;
      const values = FIELDS.map((field) => this.data(value, field));
      const node: CopiedFiber = Object.freeze({
        tag,
        return: values[0],
        child: values[1],
        sibling: values[2],
        alternate: values[3],
        stateNode: values[4],
      });
      this.#nodes.set(value, node);
      return node;
    } catch {
      this.current();
      return undefined;
    }
  }

  valid(node: CopiedFiber): boolean {
    return [node.return, node.child, node.sibling, node.alternate].every(
      (link) => link === null || link === undefined || this.read(link) !== undefined,
    );
  }

  hostRoot(held: object): object | undefined {
    const seen = new Set<object>();
    let value: unknown = held;
    for (let depth = 0; depth < MAX_FIBER_ANCESTRY && isObjectLike(value); depth++) {
      if (seen.has(value)) return undefined;
      seen.add(value);
      const copy = this.read(value);
      if (copy?.tag === 3) return isObjectLike(copy.stateNode) ? copy.stateNode : undefined;
      try {
        value = this.data(value, "return");
      } catch {
        this.current();
        return undefined;
      }
    }
    return undefined;
  }

  /** One shared DFS, followed by per-target necessary-prefix projection. */
  resolve(
    root: object,
    held: readonly object[],
  ): { readonly current?: object; readonly results: readonly CurrentFiberResolution[] } {
    let current: unknown;
    try {
      current = this.data(root, "current");
    } catch {
      this.current();
      return this.#rootFailure(held, "invalid-current-fiber");
    }
    const host = this.read(current);
    if (!isObjectLike(current) || !host || host.tag !== 3)
      return this.#rootFailure(held, "invalid-current-fiber");
    if (host.stateNode !== root) return this.#rootFailure(held, "root-current-mismatch");
    if (!this.valid(host)) return this.#rootFailure(held, "invalid-fiber-links");

    const pairs = held.map((fiber) => {
      try {
        const alternate = this.data(fiber, "alternate");
        if (alternate === null || alternate === undefined) return { fiber };
        if (!isObjectLike(alternate) || this.data(alternate, "alternate") !== fiber)
          return { fiber, invalid: true };
        return { fiber, alternate };
      } catch {
        this.current();
        return { fiber, invalid: true };
      }
    });
    const pending = new Set<number>();
    const watched = new Map<object, number[]>();
    pairs.forEach((pair, index) => {
      if (pair.invalid) return;
      pending.add(index);
      for (const key of new Set([pair.fiber, pair.alternate])) {
        if (!key) continue;
        watched.set(key, [...(watched.get(key) ?? []), index]);
      }
    });
    const positions = new Map<object, number>();
    const seen = new Set<object>();
    const stack: object[] = [current];
    let failure: Detail | undefined;
    while (stack.length && pending.size) {
      const value = stack.pop();
      if (!value) continue;
      if (seen.has(value)) {
        failure = "fiber-cycle";
        break;
      }
      seen.add(value);
      if (seen.size > MAX_FIBER_NODES) {
        failure = "traversal-limit-exceeded";
        break;
      }
      const node = this.read(value);
      if (!node || !this.valid(node)) {
        failure = "invalid-fiber-links";
        break;
      }
      positions.set(value, positions.size);
      for (const index of watched.get(value) ?? []) {
        const pair = pairs[index];
        if (pair && positions.has(pair.fiber) && (!pair.alternate || positions.has(pair.alternate)))
          pending.delete(index);
      }
      if (isObjectLike(node.sibling)) stack.push(node.sibling);
      if (isObjectLike(node.child)) stack.push(node.child);
    }
    const results: CurrentFiberResolution[] = pairs.map((pair) => {
      if (pair.invalid) return { status: "invalid", detail: "alternate-mismatch" };
      const first = positions.has(pair.fiber);
      const second = pair.alternate !== undefined && positions.has(pair.alternate);
      if (first && second) return { status: "invalid", detail: "fiber-membership-mismatch" };
      if (first && pair.alternate === undefined)
        return { status: "mounted", fiber: pair.fiber as FiberLike };
      if (failure) return { status: "invalid", detail: failure };
      if (first) return { status: "mounted", fiber: pair.fiber as FiberLike };
      if (second) return { status: "mounted", fiber: pair.alternate as FiberLike };
      return { status: "unmounted" };
    });
    return { current, results };
  }

  #rootFailure(held: readonly object[], detail: Detail) {
    return { results: held.map((): CurrentFiberResolution => ({ status: "invalid", detail })) };
  }
}
