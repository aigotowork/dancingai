import { describe, expect, it } from "vitest";
import { prepareExplorationRows } from "../../../src/overlay/exploration/row-preparation.js";

function clock(onSchedule?: () => void) {
  const tasks = new Map<number, () => void>();
  let next = 0;
  const window: Pick<Window, "setTimeout" | "clearTimeout"> = {
    setTimeout(handler, delay) {
      if (typeof handler !== "function" || delay !== 0) throw new Error("Expected a real task");
      const id = ++next;
      tasks.set(id, () => handler());
      onSchedule?.();
      return id;
    },
    clearTimeout(id) {
      if (id !== undefined) tasks.delete(id);
    },
  };
  return {
    window,
    pending: () => tasks.size,
    fire() {
      const first = tasks.entries().next();
      if (first.done) throw new Error("No pending task");
      const [id, action] = first.value;
      tasks.delete(id);
      action();
    },
  };
}

function input(count: number, window: Pick<Window, "setTimeout" | "clearTimeout">) {
  const controller = new AbortController();
  const created: string[] = [];
  const disposed: string[] = [];
  const ids = Array.from({ length: count }, (_, index) => `row-${index}`);
  return {
    controller,
    created,
    disposed,
    ids,
    options: {
      window,
      signal: controller.signal,
      isCurrent: () => true,
      ids: () => ids,
      create(id: string) {
        created.push(id);
        return {
          dispose: () => {
            disposed.push(id);
          },
        };
      },
    },
  };
}

describe("cold exploration row resource lifetime", () => {
  it("offers a real task after32 new rows, then transfers all33 without a trailing task", async () => {
    const timer = clock(),
      fixture = input(33, timer.window);
    const pending = prepareExplorationRows(fixture.options);
    expect(fixture.created).toHaveLength(32);
    expect(timer.pending()).toBe(1);
    timer.fire();
    const rows = await pending;
    expect([...(rows?.keys() ?? [])]).toEqual(fixture.ids);
    expect(fixture.created).toHaveLength(33);
    expect(fixture.disposed).toEqual([]);
    expect(timer.pending()).toBe(0);
  });

  it("does not schedule a task for exactly32 or zero rows", async () => {
    for (const count of [0, 32]) {
      const timer = clock(),
        fixture = input(count, timer.window);
      expect((await prepareExplorationRows(fixture.options))?.size).toBe(count);
      expect(timer.pending()).toBe(0);
    }
  });

  it("cancels the outstanding task and disposes all detached resources on withdrawal", async () => {
    const timer = clock(),
      fixture = input(33, timer.window);
    const pending = prepareExplorationRows(fixture.options);
    fixture.controller.abort();
    expect(await pending).toBeUndefined();
    expect(timer.pending()).toBe(0);
    expect(fixture.disposed).toEqual(fixture.created);
  });

  it("checks read ownership during creation and never transfers revoked resources", async () => {
    const timer = clock(),
      fixture = input(33, timer.window);
    let current = true;
    const rows = await prepareExplorationRows({
      ...fixture.options,
      isCurrent: () => current,
      create(id) {
        const row = fixture.options.create(id);
        if (id === "row-16") current = false;
        return row;
      },
    });
    expect(rows).toBeUndefined();
    expect(fixture.created).toHaveLength(17);
    expect(fixture.disposed).toEqual(fixture.created);
    expect(timer.pending()).toBe(0);
  });

  it("replans from the latest navigation and releases unused detached rows", async () => {
    const timer = clock(),
      fixture = input(33, timer.window);
    let ids = fixture.ids;
    const pending = prepareExplorationRows({ ...fixture.options, ids: () => ids });
    ids = ["row-5", "new-focus-row"];
    timer.fire();
    const rows = await pending;
    expect([...(rows?.keys() ?? [])].sort()).toEqual([...ids].sort());
    expect(fixture.created.filter((id) => id === "row-5")).toHaveLength(1);
    expect(fixture.disposed).toHaveLength(31);
    expect(fixture.disposed).not.toContain("row-5");
    expect(timer.pending()).toBe(0);
  });

  it("releases the preceding resources when row creation fails", async () => {
    const timer = clock(),
      fixture = input(33, timer.window);
    await expect(
      prepareExplorationRows({
        ...fixture.options,
        create(id) {
          if (id === "row-3") throw new Error("create failed");
          return fixture.options.create(id);
        },
      }),
    ).rejects.toThrow("create failed");
    expect(fixture.disposed).toEqual(fixture.created);
    expect(timer.pending()).toBe(0);
  });

  it("clears a timer returned after scheduling reentrantly revokes the read", async () => {
    const controller = new AbortController();
    const timer = clock(() => controller.abort()),
      fixture = input(33, timer.window);
    const rows = await prepareExplorationRows({ ...fixture.options, signal: controller.signal });
    expect(rows).toBeUndefined();
    expect(fixture.disposed).toEqual(fixture.created);
    expect(timer.pending()).toBe(0);
  });
});
