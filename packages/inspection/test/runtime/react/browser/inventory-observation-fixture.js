import { installReact19ComponentIdentity } from "../../../../src/runtime/react/index.js";

/** One real public producer scenario for the new observation path, independent of old matrix gates. */
export async function runInventoryObservationFixture() {
  const checks = [];
  const check = (value, label, detail) => {
    if (!value) {
      const suffix = detail === undefined ? "" : `: ${JSON.stringify(detail)}`;
      throw new Error(`${label}${suffix}`);
    }
    checks.push(label);
  };
  const definitions = ["Board", "Row"].map((displayName, index) => ({
    displayName,
    useSiteId: `dus_${String(index + 1).padStart(32, "0")}`,
    source: { file: "inventory-observation-fixture.js", line: index + 1, column: 0 },
  }));
  const producer = installReact19ComponentIdentity({
    scope: document,
    definitions: { generation: 0, definitions },
  });
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { flushSync } = await import("react-dom");
  const setters = new Map();
  let showB;
  function Row({ name }) {
    const [value, set] = React.useState(0);
    setters.set(name, set);
    return React.createElement("li", { "data-row": name }, `${name}:${value}`);
  }
  function Board() {
    const [visible, set] = React.useState(true);
    showB = set;
    return React.createElement(
      "ul",
      null,
      React.createElement(Row, { name: "a", __dancingaiUseSiteId: definitions[1].useSiteId }),
      visible &&
        React.createElement(Row, { name: "b", __dancingaiUseSiteId: definitions[1].useSiteId }),
    );
  }
  const container = document.createElement("main");
  document.body.append(container);
  const root = createRoot(container),
    lease = producer.acquireProviderPorts();
  const observe = lease.association.observeComponentDomCandidates;
  check(typeof observe === "function", "observation port is on the original producer lease");
  let generation = 0;
  const refresh = async () => {
    await Promise.resolve();
    const result = producer.refresh({ generation: ++generation, definitionGeneration: 0 });
    check(result.status === "ok", "real observation capture", {
      generation,
      status: result.status,
      reason: result.reason,
      detail: result.detail,
    });
    return result.value.records;
  };
  const fromRow = (name) => {
    const result = lease.association.resolveComponentFromElement(
      document.querySelector(`[data-row="${name}"]`),
    );
    check(result.status === "ok", "real row identity");
    return result.value.id;
  };
  let unmounted = false;
  try {
    flushSync(() =>
      root.render(React.createElement(Board, { __dancingaiUseSiteId: definitions[0].useSiteId })),
    );
    await refresh();
    const a = fromRow("a"),
      oldB = fromRow("b");
    let samples = 0;
    const measured = observe(
      [a, oldB],
      (_id, element, current) => {
        current();
        const rect = element.getBoundingClientRect();
        current();
        check(rect.width > 0 && rect.height > 0, "real candidate viewport rect");
        samples++;
      },
      () => {},
    );
    check(
      measured.status === "ok" && measured.value.rootGroups === 1 && samples === 2,
      "one real root group observes both direct candidates",
    );
    samples = 0;
    const stale = observe(
      [a, oldB],
      () => {
        samples++;
        flushSync(() => showB(false));
      },
      () => {},
    );
    check(
      stale.status === "ok" &&
        stale.value.geometry !== null &&
        samples === 1 &&
        stale.value.outcomes.every((target) => target.association.status === "stale"),
      "real commit stops sampling and retains stale geometry interval",
    );
    await refresh();
    const removed = observe(
      [oldB],
      () => {
        throw new Error("Removed row must not sample");
      },
      () => {},
    );
    check(
      removed.status === "ok" && removed.value.outcomes[0].association.status === "not-found",
      "removed original identity has an explicit observation gap",
    );
    flushSync(() => showB(true));
    await refresh();
    check(fromRow("b") !== oldB, "observation never transfers a remounted identity");
    flushSync(() => setters.get("a")(1));
    await refresh();
    check(fromRow("a") === a, "same identity survives a real alternate commit");
    const current = observe(
      [a],
      () => {},
      () => {},
    );
    check(
      current.status === "ok" && current.value.outcomes[0].association.status === "ok",
      "new observation copies the current alternate after capture",
    );
    const busy = observe(
      [a],
      () => {
        const nested = observe(
          [a],
          () => {
            throw new Error("Nested observation must not sample");
          },
          () => {},
        );
        check(
          nested.status === "error" && nested.detail === "observation-busy",
          "new observation reentry is bounded",
        );
        check(
          lease.association.withComponentDomRoots(a, () => {}).status === "ok",
          "old current borrowing remains independent",
        );
      },
      () => {},
    );
    check(busy.status === "ok", "outer observation completes after bounded reentry");
    samples = 0;
    const released = observe(
      [a, fromRow("b")],
      () => {
        samples++;
        lease.release();
      },
      () => {},
    );
    check(
      released.status === "released" && samples === 1,
      "release stops the real observation lease",
    );
    root.unmount();
    unmounted = true;
    const empty = await refresh();
    check(empty.length === 0, "observation producer unmount clears the index");
    producer.dispose();
    check(
      producer.refresh({ generation: ++generation, definitionGeneration: 0 }).status ===
        "unsupported",
      "observation producer disposal is terminal",
    );
    return { version: React.version, checks: [...new Set(checks)] };
  } finally {
    if (!unmounted) root.unmount();
    lease.release();
    producer.dispose();
    container.remove();
  }
}
