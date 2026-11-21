/** @aiPurpose Preserve committed membership refusals while bounding repeated structural probes per synchronous query. */
import { describe, expect, it } from "vitest";
import {
  type FiberLike,
  MAX_FIBER_NODES,
  resolveCurrentFiberForRoot,
} from "../../../src/runtime/react/compatibility/react-19-1-1/FiberLayout.js";
import { FiberObservationCopy } from "../../../src/runtime/react/compatibility/react-19-1-1/FiberObservation.js";

interface TestFiber extends FiberLike {
  tag: number;
  return: TestFiber | null;
  child: TestFiber | null;
  sibling: TestFiber | null;
  alternate: TestFiber | null;
  stateNode: unknown;
}

interface TestRoot {
  current: TestFiber | null;
  containerInfo: object;
}

function fiber(parent: TestFiber | null = null, tag = 0): TestFiber {
  return { tag, return: parent, child: null, sibling: null, alternate: null, stateNode: null };
}

function fixture() {
  const root: TestRoot = { current: null, containerInfo: {} };
  const host = fiber(null, 3);
  host.stateNode = root;
  root.current = host;
  const held = fiber(host);
  host.child = held;
  return { root, host, held };
}

describe("committed current Fiber resolution", () => {
  it("re-proves held/alternate membership after a root flip and an unannounced in-place deletion", () => {
    const { root, host, held } = fixture();
    const alternate = fiber(host);
    held.alternate = alternate;
    alternate.alternate = held;
    expect(resolveCurrentFiberForRoot(held, root)).toEqual({ status: "mounted", fiber: held });

    const nextHost = fiber(null, 3);
    nextHost.stateNode = root;
    nextHost.child = alternate;
    root.current = nextHost;
    // Held return ancestry deliberately still points through the former HostRoot.
    expect(resolveCurrentFiberForRoot(held, root)).toEqual({ status: "mounted", fiber: alternate });
    nextHost.child = null;
    expect(resolveCurrentFiberForRoot(held, root)).toEqual({ status: "unmounted" });
    nextHost.child = held;
    expect(resolveCurrentFiberForRoot(held, root)).toEqual({ status: "mounted", fiber: held });
  });

  it("does not reuse a proof for a different, destroyed or mismatched root", () => {
    const { root, host, held } = fixture();
    expect(resolveCurrentFiberForRoot(held, root).status).toBe("mounted");
    expect(resolveCurrentFiberForRoot(held, fixture().root)).toEqual({ status: "unmounted" });
    root.current = null;
    expect(resolveCurrentFiberForRoot(held, root)).toEqual({
      status: "invalid",
      detail: "invalid-current-fiber",
    });
    root.current = host;
    host.stateNode = {};
    expect(resolveCurrentFiberForRoot(held, root)).toEqual({
      status: "invalid",
      detail: "root-current-mismatch",
    });
  });

  it("rejects asymmetric, simultaneously committed and self alternates", () => {
    const { root, host, held } = fixture();
    const alternate = fiber(host);
    held.alternate = alternate;
    expect(resolveCurrentFiberForRoot(held, root)).toEqual({
      status: "invalid",
      detail: "alternate-mismatch",
    });
    alternate.alternate = held;
    held.sibling = alternate;
    expect(resolveCurrentFiberForRoot(held, root)).toEqual({
      status: "invalid",
      detail: "fiber-membership-mismatch",
    });
    held.sibling = null;
    held.alternate = held;
    expect(resolveCurrentFiberForRoot(held, root)).toEqual({
      status: "invalid",
      detail: "fiber-membership-mismatch",
    });
  });

  it("still scans past a found side to refuse malformed evidence needed to prove the other side", () => {
    const { root, host, held } = fixture();
    const tail = fiber(host);
    tail.child = {} as TestFiber;
    held.sibling = tail;
    // A target without an alternate retains the original early-prefix guarantee.
    expect(resolveCurrentFiberForRoot(held, root)).toEqual({ status: "mounted", fiber: held });
    const alternate = fiber(host);
    held.alternate = alternate;
    alternate.alternate = held;
    expect(resolveCurrentFiberForRoot(held, root)).toEqual({
      status: "invalid",
      detail: "invalid-fiber-links",
    });
  });

  it("refuses a cycle after either found side when the missing side still needs proof", () => {
    for (const committed of ["held", "alternate"] as const) {
      const { root, host, held } = fixture();
      const alternate = fiber(host);
      held.alternate = alternate;
      alternate.alternate = held;
      const live = committed === "held" ? held : alternate;
      host.child = live;
      const tail = fiber(host);
      live.sibling = tail;
      tail.sibling = tail;
      expect(resolveCurrentFiberForRoot(held, root)).toEqual({
        status: "invalid",
        detail: "fiber-cycle",
      });
    }
  });

  it("rechecks required own-data fields after an earlier successful query without calling accessors", () => {
    for (const field of ["return", "child", "sibling", "alternate", "stateNode"] as const) {
      const { root, held } = fixture();
      expect(resolveCurrentFiberForRoot(held, root).status).toBe("mounted");
      let calls = 0;
      Object.defineProperty(held, field, {
        configurable: true,
        get() {
          calls += 1;
          return null;
        },
      });
      expect(resolveCurrentFiberForRoot(held, root)).toEqual({
        status: "invalid",
        detail: "invalid-fiber-links",
      });
      expect(calls).toBe(0);
    }
  });

  it("refuses missing data fields and descriptor failures without exposing thrown values", () => {
    const missing = fixture();
    Reflect.deleteProperty(missing.held, "stateNode");
    expect(resolveCurrentFiberForRoot(missing.held, missing.root)).toEqual({
      status: "invalid",
      detail: "invalid-fiber-links",
    });
    const failed = fixture();
    failed.host.child = new Proxy(failed.held, {
      getOwnPropertyDescriptor() {
        throw new Error("private descriptor failure");
      },
    });
    expect(resolveCurrentFiberForRoot(failed.held, failed.root)).toEqual({
      status: "invalid",
      detail: "invalid-fiber-links",
    });
  });

  it("retains the exact finite traversal boundary for a missing held/alternate pair", () => {
    const { root, host, held } = fixture();
    const alternate = fiber(host);
    held.alternate = alternate;
    alternate.alternate = held;
    let tail = host;
    // Root counts as one visited Fiber. No parent-chain recursion is involved.
    for (let count = 1; count < MAX_FIBER_NODES; count += 1) {
      const next = fiber(host);
      if (tail === host) host.child = next;
      else tail.sibling = next;
      tail = next;
    }
    expect(resolveCurrentFiberForRoot(held, root)).toEqual({ status: "unmounted" });
    tail.sibling = fiber(host);
    expect(resolveCurrentFiberForRoot(held, root)).toEqual({
      status: "invalid",
      detail: "traversal-limit-exceeded",
    });
  });

  it("bounds repeated shape reads for a broad tree within one query, then probes afresh on the next", () => {
    const { root, host } = fixture();
    const population = 256;
    let descriptorReads = 0;
    const observed = () =>
      new Proxy(fiber(host), {
        getOwnPropertyDescriptor(target, key) {
          descriptorReads += 1;
          return Reflect.getOwnPropertyDescriptor(target, key);
        },
      });
    const nodes = Array.from({ length: population }, observed);
    const first = nodes[0];
    const held = nodes[population / 2];
    if (!first || !held) {
      throw new Error("The fixed broad-tree fixture requires its first and middle Fibers");
    }
    const alternate = observed();
    held.alternate = alternate;
    alternate.alternate = held;
    host.child = first;
    nodes.forEach((node, index) => {
      node.sibling = nodes[index + 1] ?? null;
    });
    // The absent alternate requires proving the whole broad tree, beyond held.
    // Each credible object has six own-data descriptors. This bound allows root
    // probes as well, while rejecting repeated neighbour/prefix shape walks.
    for (let query = 0; query < 2; query += 1) {
      descriptorReads = 0;
      expect(resolveCurrentFiberForRoot(held, root)).toEqual({ status: "mounted", fiber: held });
      expect(descriptorReads).toBeGreaterThan(population * 5);
      expect(descriptorReads).toBeLessThan((population + 2) * 12);
    }
    first.sibling = null;
    expect(resolveCurrentFiberForRoot(held, root)).toEqual({ status: "unmounted" });
  });
});

describe("copied multi-target observation prefixes", () => {
  it("projects early success and necessary malformed suffix refusals independently", () => {
    const { root, host, held } = fixture();
    const later = fiber(host),
      absent = fiber(host);
    held.sibling = later;
    later.alternate = absent;
    absent.alternate = later;
    const tail = fiber(host);
    tail.child = {} as TestFiber;
    later.sibling = tail;
    const results = new FiberObservationCopy().resolve(root, [held, later]).results;
    expect(results).toEqual([
      resolveCurrentFiberForRoot(held, root),
      resolveCurrentFiberForRoot(later, root),
    ]);
    expect(results[0]).toMatchObject({ status: "mounted" });
    expect(results[1]).toMatchObject({ status: "invalid", detail: "invalid-fiber-links" });
  });

  it("preserves both-side priority, asymmetric and self alternate refusals", () => {
    const { root, host, held } = fixture();
    const other = fiber(host);
    held.alternate = other;
    other.alternate = held;
    held.sibling = other;
    expect(new FiberObservationCopy().resolve(root, [held]).results[0]).toEqual(
      resolveCurrentFiberForRoot(held, root),
    );
    other.alternate = null;
    expect(new FiberObservationCopy().resolve(root, [held]).results[0]).toMatchObject({
      status: "invalid",
      detail: "alternate-mismatch",
    });
    held.alternate = held;
    expect(new FiberObservationCopy().resolve(root, [held]).results[0]).toMatchObject({
      status: "invalid",
      detail: "fiber-membership-mismatch",
    });
  });

  it("does not invoke accessors or reuse a removed target on a later observation", () => {
    const { root, host, held } = fixture();
    expect(new FiberObservationCopy().resolve(root, [held]).results[0]?.status).toBe("mounted");
    host.child = null;
    expect(new FiberObservationCopy().resolve(root, [held]).results[0]).toEqual({
      status: "unmounted",
    });
    host.child = held;
    let getterCalls = 0;
    Object.defineProperty(held, "child", {
      get() {
        getterCalls++;
        return null;
      },
    });
    expect(new FiberObservationCopy().resolve(root, [held]).results[0]?.status).toBe("invalid");
    expect(getterCalls).toBe(0);
  });

  it("shares structural descriptor reads across one root's 32 targets", () => {
    const { root, host } = fixture();
    let descriptors = 0;
    const nodes = Array.from(
      { length: 128 },
      () =>
        new Proxy(fiber(host), {
          getOwnPropertyDescriptor(target, key) {
            descriptors++;
            return Reflect.getOwnPropertyDescriptor(target, key);
          },
        }),
    );
    nodes.forEach((node, index) => {
      node.sibling = nodes[index + 1] ?? null;
    });
    host.child = nodes[0] ?? null;
    const targets = nodes.slice(0, 32);
    const results = new FiberObservationCopy().resolve(root, targets).results;
    expect(results.every((result) => result.status === "mounted")).toBe(true);
    expect(descriptors).toBeLessThan(128 * 8);
    expect(descriptors).toBeGreaterThan(32 * 6);
  });

  it("isolates separate root groups inside the same copied unit", () => {
    const first = fixture(),
      second = fixture();
    const absent = fiber(first.host);
    first.held.alternate = absent;
    absent.alternate = first.held;
    first.held.sibling = first.held;
    const copy = new FiberObservationCopy();
    expect(copy.resolve(first.root, [first.held]).results[0]).toMatchObject({
      status: "invalid",
      detail: "fiber-cycle",
    });
    expect(copy.resolve(second.root, [second.held]).results[0]).toEqual({
      status: "mounted",
      fiber: second.held,
    });
  });

  it("retains finite cycle and 20000-node evidence refusals for missing alternates", () => {
    const { root, host, held } = fixture();
    const alternate = fiber(host);
    held.alternate = alternate;
    alternate.alternate = held;
    held.sibling = held;
    expect(new FiberObservationCopy().resolve(root, [held]).results[0]).toMatchObject({
      status: "invalid",
      detail: "fiber-cycle",
    });
    held.sibling = null;
    let tail = held;
    for (let index = 0; index < MAX_FIBER_NODES; index++) {
      const next = fiber(host);
      tail.sibling = next;
      tail = next;
    }
    expect(new FiberObservationCopy().resolve(root, [held]).results[0]).toMatchObject({
      status: "invalid",
      detail: "traversal-limit-exceeded",
    });
  });
});
