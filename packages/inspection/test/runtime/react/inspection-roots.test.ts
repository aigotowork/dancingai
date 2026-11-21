// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { installReactCommitBridge } from "../../../src/runtime/react/compatibility/react-19-1-1/bridge.js";
import { ReactRootDiscovery } from "../../../src/runtime/react/component/ReactRootDiscovery.js";
import { inspectionContains, inspectionParent } from "../../../src/runtime/react/dom/InspectionRoots.js";
import {
  inspectionElementFromPoint,
  observeInspectionRoots,
  registerInspectionShadowRoot,
} from "../../../src/runtime/react/index.js";

const cleanup: Array<() => void> = [];
afterEach(() => {
  for (const dispose of cleanup.splice(0).reverse()) dispose();
  document.body.replaceChildren();
  Reflect.deleteProperty(globalThis, "__REACT_DEVTOOLS_GLOBAL_HOOK__");
  vi.restoreAllMocks();
});

function shadow(mode: ShadowRootMode = "open", parent: ParentNode = document.body) {
  const host = document.createElement("div");
  parent.append(host);
  return host.attachShadow({ mode });
}

function rootMarker(container: ShadowRoot | Element) {
  const current = {
    tag: 3,
    return: null,
    child: null,
    sibling: null,
    alternate: null,
    stateNode: {},
  };
  const root = { current, containerInfo: container };
  current.stateNode = root;
  Object.defineProperty(container, "__reactContainer$nested", { value: current });
  return root;
}

describe("same-Document business roots", () => {
  it("discovers root markers directly on nested ShadowRoots and reference-counts closed enrollment", () => {
    const open = shadow();
    const nested = shadow("open", open);
    const closed = shadow("closed", nested);
    const openRoot = rootMarker(open),
      nestedRoot = rootMarker(nested),
      closedRoot = rootMarker(closed);
    const discovery = new ReactRootDiscovery({ evidence: [], hasSupportedRenderer: true });
    expect(discovery.discover(document).roots.map((value) => value.root)).toEqual([
      openRoot,
      nestedRoot,
    ]);
    const release = registerInspectionShadowRoot(closed);
    const other = registerInspectionShadowRoot(closed);
    cleanup.push(release, other);
    expect(inspectionContains(document, closed)).toBe(true);
    expect(discovery.discover(document).roots.map((value) => value.root)).toEqual([
      openRoot,
      nestedRoot,
      closedRoot,
    ]);
    release();
    release();
    expect(discovery.discover(document).roots).toHaveLength(3);
    other();
    expect(discovery.discover(document).roots).toHaveLength(2);
    expect(inspectionContains(document, closed)).toBe(false);
    expect(inspectionContains(open, nested)).toBe(true);
    expect(inspectionContains(nested, open)).toBe(false);
  });

  it("observes roots attached to existing hosts, added subtrees and removal; restores the platform on final unsubscribe", async () => {
    const original = Element.prototype.attachShadow;
    const listener = vi.fn();
    const stop = observeInspectionRoots(document, listener);
    cleanup.push(stop);
    const host = document.createElement("div");
    document.body.append(host);
    await Promise.resolve();
    const root = host.attachShadow({ mode: "open" });
    expect(listener).toHaveBeenLastCalledWith([document, root]);
    const detached = document.createElement("div");
    const addedRoot = detached.attachShadow({ mode: "open" });
    root.append(detached);
    await Promise.resolve();
    expect(listener).toHaveBeenLastCalledWith([document, root, addedRoot]);
    host.remove();
    await Promise.resolve();
    expect(listener).toHaveBeenLastCalledWith([document]);
    stop();
    stop();
    expect(Element.prototype.attachShadow).toBe(original);
    const count = listener.mock.calls.length;
    shadow();
    await Promise.resolve();
    expect(listener).toHaveBeenCalledTimes(count);
  });

  it("deep-picks registered roots, crosses their ancestry and excludes tool/sandbox trees", () => {
    const open = shadow();
    const closed = shadow("closed", open);
    const button = document.createElement("button");
    closed.append(button);
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: () => open.host,
    });
    Object.defineProperty(open, "elementFromPoint", { value: () => closed.host });
    Object.defineProperty(closed, "elementFromPoint", { value: () => button });
    expect(inspectionElementFromPoint(document, 10, 10)).toBe(closed.host);
    const release = registerInspectionShadowRoot(closed);
    cleanup.push(release, () => Reflect.deleteProperty(document, "elementFromPoint"));
    expect(inspectionElementFromPoint(document, 10, 10)).toBe(button);
    expect(inspectionParent(button)).toBe(closed.host);
    release();
    expect(inspectionParent(button)).toBeNull();
    expect(inspectionElementFromPoint(document, 10, 10)).toBe(closed.host);
    open.host.setAttribute("data-dancingai-overlay-root", "");
    expect(inspectionElementFromPoint(document, 10, 10)).toBeNull();
    expect(() => registerInspectionShadowRoot(closed)).toThrow("tool roots");
    const sandbox = shadow();
    sandbox.host.setAttribute("data-dancingai-screenshot-sandbox", "");
    rootMarker(sandbox);
    const discovery = new ReactRootDiscovery({ evidence: [], hasSupportedRenderer: true });
    expect(discovery.discover(document).roots).toEqual([]);
  });

  it("observes admitted commits and internal mutations, then disconnects withdrawn closed roots", async () => {
    const closed = shadow("closed");
    const root = rootMarker(closed);
    const onCommit = vi.fn();
    const bridge = installReactCommitBridge(onCommit, () => {}, document);
    cleanup.push(() => bridge.dispose());
    const hook = Reflect.get(globalThis, "__REACT_DEVTOOLS_GLOBAL_HOOK__");
    hook.onCommitFiberRoot(1, root);
    expect(onCommit).not.toHaveBeenCalled();
    const release = registerInspectionShadowRoot(closed);
    cleanup.push(release);
    onCommit.mockClear();
    hook.onCommitFiberRoot(1, root);
    expect(onCommit).toHaveBeenCalledWith({ rendererId: 1, root });
    onCommit.mockClear();
    closed.append(document.createElement("span"));
    await Promise.resolve();
    expect(onCommit).toHaveBeenCalledWith(undefined);
    release();
    onCommit.mockClear();
    hook.onCommitFiberRoot(1, root);
    closed.append(document.createElement("span"));
    await Promise.resolve();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("does not silently publish a partial root list past the root bound", () => {
    for (let index = 0; index < 257; index++) shadow();
    expect(() => observeInspectionRoots(document, () => {})).toThrow("root limit");
  });
});
