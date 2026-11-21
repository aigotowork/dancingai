import { installReact19ComponentIdentity } from "../../../../src/runtime/react/index.js";

/** One real-renderer acceptance scenario shared by every compatibility matrix row. */
export async function runCompatibilityFixture() {
  const checks = [];
  function check(condition, label, value) {
    if (!condition) throw new Error(`${label}: ${JSON.stringify(value)}`);
    checks.push(label);
  }
  const names = ["Page", "Counter", "Control", "Form"];
  const definitions = names.map((displayName, index) => ({
    useSiteId: `dus_${String(index + 1).padStart(32, "0")}`,
    displayName,
    source: { file: "fixture.js", line: index + 1, column: 0 },
  }));
  const marker = (name) => ({
    __dancingaiUseSiteId: definitions.find((entry) => entry.displayName === name).useSiteId,
  });
  const maps = new WeakMap();
  const producer = installReact19ComponentIdentity({
    scope: document,
    definitions: { generation: 0, definitions },
    hookSourceMapLookup: (type) => maps.get(type),
  });
  // React DOM must evaluate after producer installation, as in the Vite entry.
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { createPortal, flushSync } = await import("react-dom");
  const { createElement: h, useState, useReducer, useMemo, useRef, useImperativeHandle } = React;
  let setValue;
  let focusCalls = 0;
  let submitted = 0;
  const controlled = [];
  const onOpenChange = (value) => controlled.push(value);
  function Counter({ label }) {
    const [value, set] = useState("");
    const [count] = useReducer((state) => state + 1, 2);
    const doubled = useMemo(() => count * 2, [count]);
    const anchor = useRef("anchor");
    if (label === "a") setValue = set;
    return h("span", { "data-counter": label }, `${value}:${doubled}:${anchor.current}`);
  }
  maps.set(Counter, {
    displayName: "Counter",
    source: { file: "fixture.js", line: 2, column: 0 },
    complete: true,
    diagnostics: [],
    hooks: ["useState", "useReducer", "useMemo", "useRef"].map((kind, index) => ({
      index,
      kind,
      name: ["value", "count", "doubled", "anchor"][index],
      source: { file: "fixture.js", line: index + 10, column: 0 },
    })),
  });
  const Control = React.memo(
    React.forwardRef(function Control(_props, ref) {
      useImperativeHandle(
        ref,
        () => ({
          focus() {
            focusCalls++;
          },
        }),
        [],
      );
      return h("input", { "data-control": true });
    }),
  );
  const controlRef = React.createRef();
  function Form() {
    return h(
      "form",
      {
        onSubmit(event) {
          event.preventDefault();
          submitted++;
        },
      },
      h("button", { type: "submit" }, "Submit"),
    );
  }
  const [container, other, portal] = ["root", "other", "portal"].map((id) => {
    const element = document.createElement("div");
    element.id = id;
    document.body.append(element);
    return element;
  });
  const counter = (label, key = label) =>
    h(Counter, {
      ...marker("Counter"),
      key,
      label,
      open: false,
      onOpenChange,
    });
  function Page({ remount = false }) {
    return h(
      "section",
      null,
      counter("a", remount ? "replacement" : "a"),
      counter("b"),
      createPortal(counter("portal"), portal),
      h(Control, { ...marker("Control"), ref: controlRef }),
      h(Form, marker("Form")),
    );
  }
  const root = createRoot(container);
  const secondRoot = createRoot(other);
  const render = (remount = false) =>
    flushSync(() => {
      root.render(h(React.StrictMode, null, h(Page, { ...marker("Page"), remount })));
    });
  let invalidations = 0;
  const unsubscribe = producer.subscribeInvalidation(() => invalidations++);
  let generation = 0;
  let definitionGeneration = 0;
  let records;
  const lease = producer.acquireProviderPorts();
  const signal = new AbortController().signal;
  async function refresh() {
    // Let MutationObserver invalidation run before publishing the captured view.
    await Promise.resolve();
    const result = producer.refresh({ generation: ++generation, definitionGeneration });
    check(result.status === "ok", "capture", result);
    records = result.value.records;
    return records;
  }
  const context = (component) => ({
    component,
    componentRevision: 0,
    registryGeneration: generation,
    signal,
  });
  function fromElement(selector) {
    const result = lease.association.resolveComponentFromElement(document.querySelector(selector));
    check(result.status === "ok", "DOM association", result);
    return records.find((entry) => entry.id === result.value.id);
  }
  function hooks(component) {
    return lease.hookState.collect(component.id, { component, signal });
  }
  async function invoke(component, name, args = []) {
    const ctx = context(component);
    const discovery = lease.operationDiscovery.discover(ctx);
    check(discovery.status === "ok", "operation discovery", discovery);
    const operation = discovery.value.operations.find((entry) => entry.name === name);
    check(operation !== undefined, `operation ${name}`, discovery);
    const result = await lease.invocation.invoke(
      {
        componentId: component.id,
        operation,
        args,
        discoveryRevision: "browser-fixture",
      },
      ctx,
    );
    check(result.status === "ok", `invoke ${name}`, result);
  }
  try {
    render();
    flushSync(() => secondRoot.render(counter("other")));
    await refresh();
    const renderers = [...globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__.renderers.values()];
    const renderer = renderers.find((entry) => entry.rendererPackageName === "react-dom");
    check(renderer?.version === React.version, "real renderer evidence", renderer?.version);
    check(
      renderer?.reconcilerVersion === React.version,
      "matching reconciler evidence",
      renderer?.reconcilerVersion,
    );
    const counters = records.filter((entry) => entry.displayName === "Counter");
    check(
      counters.length === 4 && new Set(counters.map((entry) => entry.id)).size === 4,
      "repeated components, portal and multiple roots",
      records,
    );
    const parent = records.find((entry) => entry.displayName === "Page");
    check(parent.childrenIds.length === 5, "nested hierarchy and wrapper collapse", parent);
    const counterDefinition = definitions.find((entry) => entry.displayName === "Counter");
    check(
      counters.every(
        (entry) =>
          entry.useSiteId === counterDefinition.useSiteId &&
          JSON.stringify(entry.source) === JSON.stringify(counterDefinition.source),
      ),
      "repeated instances share exact use-site source, not instance ID",
      counters,
    );
    let selected = fromElement('[data-counter="a"]');
    const originalElement = document.querySelector('[data-counter="a"]');
    const initialId = selected.id;
    const domRoots = [];
    const borrowed = lease.association.withComponentDomRoots(initialId, (element) =>
      domRoots.push(element),
    );
    check(
      borrowed.status === "ok" && domRoots.length === 1 && domRoots[0] === originalElement,
      "selected instance borrows its exact DOM root",
      borrowed,
    );
    const state = hooks(selected);
    check(
      state.status === "ok" &&
        state.value.hooks[0].value === "" &&
        state.value.hooks[1].value === 2,
      "named Hook state and reducer (including empty string)",
      state,
    );
    check(
      state.value.hooks[2].kind === "useMemo" && state.value.hooks[3].kind === "useRef",
      "memo/ref Hook layout",
      state,
    );
    await invoke(selected, "open");
    check(controlled[0] === true, "controlled callback executes", controlled);
    await invoke(fromElement("[data-control]"), "focus");
    check(focusCalls === 1, "memo/forwardRef public method executes", focusCalls);
    await invoke(
      records.find((entry) => entry.displayName === "Form"),
      "submit",
    );
    check(submitted === 1, "native form operation executes", submitted);
    const staleContext = context(selected);
    const staleDiscovery = lease.operationDiscovery.discover(staleContext);
    const beforeUpdate = invalidations;
    flushSync(() => setValue("updated"));
    check(invalidations > beforeUpdate, "commit invalidation");
    check(
      lease.association.resolveComponentFromElement(originalElement).status === "stale",
      "commit revokes old DOM association before refresh",
    );
    check(
      hooks(selected).value.hooks[0].value === "updated",
      "Hook read resolves current alternate",
    );
    const staleInvocation = await lease.invocation.invoke(
      {
        componentId: selected.id,
        operation: staleDiscovery.value.operations[0],
        args: [],
        discoveryRevision: "stale-browser-fixture",
      },
      staleContext,
    );
    check(
      staleInvocation.status === "stale",
      "stale operation blocked before refresh",
      staleInvocation,
    );
    await refresh();
    selected = fromElement('[data-counter="a"]');
    check(selected.id === initialId, "identity survives alternate flip");
    check(hooks(selected).value.hooks[0].value === "updated", "Hook update observed");
    maps.delete(Counter);
    check(hooks(selected).status === "unsupported", "missing Hook map isolated to Hook request");
    await refresh();
    check(
      records.some((entry) => entry.id === initialId),
      "index survives unsupported Hook request",
    );
    await invoke(selected, "close");
    render(true);
    await refresh();
    check(fromElement('[data-counter="a"]').id !== initialId, "remount has new identity");
    check(
      lease.association.resolveComponentFromElement(originalElement).status !== "ok",
      "detached element cannot select the replacement instance",
    );
    check(hooks(selected).status === "not-found", "old instance unavailable");
    const remounted = fromElement('[data-counter="a"]');
    const movedSource = { file: "changed-fixture.js", line: 42, column: 7 };
    producer.replaceDefinitions({
      generation: ++definitionGeneration,
      definitions: definitions.map((entry) =>
        entry === counterDefinition ? { ...entry, source: movedSource } : entry,
      ),
    });
    check(
      lease.association.resolveComponentFromElement(document.querySelector('[data-counter="a"]'))
        .status === "stale",
      "definition replacement revokes old source association",
    );
    await refresh();
    const moved = fromElement('[data-counter="a"]');
    check(
      moved.id === remounted.id && JSON.stringify(moved.source) === JSON.stringify(movedSource),
      "definition refresh updates exact source without remounting",
      moved,
    );
    const released = producer.acquireProviderPorts();
    check(released === lease, "producer retains one shared provider lease");
    released.release();
    check(
      released.association.resolveComponentFromElement(document.querySelector('[data-counter="a"]'))
        .status === "released",
      "released lease cannot resolve an element",
    );
    let releasedVisits = 0;
    const releasedBorrow = released.association.withComponentDomRoots(
      moved.id,
      () => releasedVisits++,
    );
    check(
      releasedBorrow.status === "released" && releasedVisits === 0,
      "released lease cannot borrow DOM roots",
    );
    check(
      lease.association.resolveComponentFromElement(document.querySelector('[data-counter="a"]'))
        .status === "released",
      "release revokes the shared provider lease",
    );
    root.unmount();
    secondRoot.unmount();
    await refresh();
    check(records.length === 0, "unmount clears index", records);
    producer.dispose();
    check(
      producer.refresh({ generation: ++generation, definitionGeneration }).status === "unsupported",
      "disposal is terminal",
    );
    check(globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__ === undefined, "bridge restored on disposal");
    check(
      lease.association.resolveComponentFromElement(originalElement).status === "released",
      "terminal lease stays released after disposal",
    );
    return { version: React.version, checks: [...new Set(checks)] };
  } finally {
    unsubscribe();
    producer.dispose();
  }
}
