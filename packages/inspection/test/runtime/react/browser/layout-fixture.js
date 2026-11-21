import { installReactCommitBridge } from "../../../../src/runtime/react/compatibility/react-19-1-1/bridge.js";
import {
  probeFiberRoot,
  resolveCurrentFiberForRoot,
  validFiberLinks,
} from "../../../../src/runtime/react/compatibility/react-19-1-1/FiberLayout.js";

/** Observe real renderer invariants before asking the release policy to admit it. */
export async function runLayoutFixture() {
  const checks = [];
  const check = (condition, label) => {
    if (!condition) throw new Error(label);
    checks.push(label);
  };
  const roots = new Set();
  const evidence = [];
  const bridge = installReactCommitBridge(
    (signal) => {
      if (signal) roots.add(signal.root);
    },
    (renderer) => evidence.push(renderer),
    document,
  );
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { createPortal, flushSync } = await import("react-dom");
  const container = document.createElement("main");
  const portal = document.createElement("aside");
  document.body.append(container, portal);
  const root = createRoot(container);
  const marker = "dus_00000000000000000000000000000001";
  let update;
  function Counter() {
    const [count, setCount] = React.useState(0);
    update = setCount;
    return React.createElement("span", { "data-probe": true }, count);
  }
  const Forward = React.memo(
    React.forwardRef(function Forward(_props, ref) {
      return React.createElement("input", { ref });
    }),
  );
  const readTree = () => {
    const committedRoot = [...roots][0];
    const probe = probeFiberRoot(committedRoot);
    check(
      !("detail" in probe) && probe.container === container,
      "HostRoot current/backlink/container",
    );
    const stack = [probe.current];
    const seen = new Set();
    while (stack.length) {
      const fiber = stack.pop();
      check(!seen.has(fiber) && seen.size < 20000, "acyclic bounded committed tree");
      seen.add(fiber);
      check(validFiberLinks(fiber), "own data Fiber links and supported tags");
      if (fiber.alternate) check(fiber.alternate.alternate === fiber, "symmetric alternate pairs");
      if (fiber.child) stack.push(fiber.child);
      if (fiber.sibling) stack.push(fiber.sibling);
    }
    return { committedRoot, fibers: [...seen] };
  };
  try {
    flushSync(() =>
      root.render(
        React.createElement(
          React.StrictMode,
          null,
          React.createElement(Counter, { __dancingaiUseSiteId: marker }),
          React.createElement(Forward),
          createPortal(React.createElement("b", null, "portal"), portal),
        ),
      ),
    );
    const renderer = evidence.find((entry) => entry.rendererPackageName === "react-dom");
    check(
      renderer?.version === React.version && renderer?.reconcilerVersion === React.version,
      "real matching renderer/reconciler versions",
    );
    check(roots.size === 1, "real hook commit observed");
    const first = readTree();
    check(
      first.fibers.some((fiber) => fiber.tag === 4 && fiber.stateNode.containerInfo === portal),
      "HostPortal tag and container",
    );
    check(
      first.fibers.some((fiber) => fiber.tag === 11) &&
        first.fibers.some((fiber) => fiber.tag === 14),
      "forwardRef and memo tags",
    );
    const held = first.fibers.find((fiber) => fiber.type === Counter);
    check(
      held?.tag === 0 && held.memoizedProps.__dancingaiUseSiteId === marker,
      "function tag and own use-site props",
    );
    check(held.memoizedState.memoizedState === 0, "state Hook linked-list head");
    const element = container.querySelector("[data-probe]");
    const hostMarker = Object.getOwnPropertyNames(element).find((key) =>
      key.startsWith("__reactFiber$"),
    );
    const rootMarker = Object.getOwnPropertyNames(container).find((key) =>
      key.startsWith("__reactContainer$"),
    );
    check(
      first.fibers.includes(element[hostMarker]) &&
        container[rootMarker]?.stateNode === first.committedRoot,
      "DOM host/container markers reach the committed root",
    );
    flushSync(() => update(1));
    const second = readTree();
    const current = resolveCurrentFiberForRoot(held, second.committedRoot);
    check(
      current.status === "mounted" &&
        current.fiber === held.alternate &&
        current.fiber.memoizedState.memoizedState === 1,
      "held Fiber resolves updated current alternate",
    );
    root.unmount();
    check(
      resolveCurrentFiberForRoot(held, second.committedRoot).status === "unmounted",
      "deleted Fiber absent from committed tree",
    );
    return { version: React.version, renderer, checks: [...new Set(checks)] };
  } finally {
    root.unmount();
    bridge.dispose();
    container.remove();
    portal.remove();
  }
}
