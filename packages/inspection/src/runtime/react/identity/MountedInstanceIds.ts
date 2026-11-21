import type { ComponentInstanceId } from "@dancingai/inspection-contracts/values";
import { createId } from "@dancingai/inspection-contracts/values";
import type { FiberLike } from "../compatibility/react-19-1-1/FiberLayout.js";

export interface StagedInstanceId {
  readonly fiber: FiberLike;
  readonly alternate?: FiberLike;
  readonly id: ComponentInstanceId;
}

export class MountedInstanceIds {
  readonly #ids = new WeakMap<object, ComponentInstanceId>();
  readonly #reverse = new Map<ComponentInstanceId, WeakRef<object>>();
  readonly #createId: () => string;

  constructor(createInstanceId: (() => string) | undefined) {
    this.#createId = createInstanceId ?? (() => createId("component"));
  }

  stage(fiber: FiberLike, used: ReadonlySet<string>): StagedInstanceId {
    const current = fiber as object;
    const alternate = isObject(fiber.alternate) ? fiber.alternate : undefined;
    const existing = this.#ids.get(current) ?? (alternate ? this.#ids.get(alternate) : undefined);
    if (existing !== undefined) return { fiber, ...(alternate ? { alternate } : {}), id: existing };

    const id = this.#createId();
    if (!isValidInstanceId(id) || used.has(id)) {
      throw new Error("invalid-instance-id");
    }
    return { fiber, ...(alternate ? { alternate } : {}), id };
  }

  commit(staged: readonly StagedInstanceId[]): void {
    const liveIds = new Set<ComponentInstanceId>();
    for (const entry of staged) {
      this.#ids.set(entry.fiber as object, entry.id);
      if (entry.alternate !== undefined) this.#ids.set(entry.alternate as object, entry.id);
      this.#reverse.set(entry.id, new WeakRef(entry.fiber as object));
      liveIds.add(entry.id);
    }
    for (const id of this.#reverse.keys()) {
      if (liveIds.has(id)) continue;
      const stale = this.#reverse.get(id)?.deref();
      if (stale !== undefined) this.#ids.delete(stale);
      this.#reverse.delete(id);
    }
  }

  get(fiber: FiberLike): ComponentInstanceId | undefined {
    return this.#ids.get(fiber as object);
  }

  getReverse(id: ComponentInstanceId): object | undefined {
    const value = this.#reverse.get(id)?.deref();
    if (value === undefined) this.#reverse.delete(id);
    return value;
  }

  clear(): void {
    this.#reverse.clear();
  }
}

function isObject(value: unknown): value is object {
  return typeof value === "object" && value !== null;
}

function isValidInstanceId(value: unknown): value is ComponentInstanceId {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= 256 &&
    !value.startsWith("dus_")
  );
}
