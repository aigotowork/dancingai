import type { ComponentIndexRecord } from "@dancingai/inspection-contracts/values";
import { describe, expect, it } from "vitest";
import { installReactCommitBridge } from "../../../src/runtime/react/compatibility/react-19-1-1/bridge.js";
import { isSupportedReactDomVersion } from "../../../src/runtime/react/compatibility/renderer-policy.js";
import type { React19ComponentIndexDriver } from "../../../src/runtime/react/component/React19ComponentIndexDriver.js";
import { componentIndexCapability } from "../../../src/runtime/react/component/ReactComponentCapability.js";
import { ReactComponentIndexer } from "../../../src/runtime/react/component/ReactComponentIndexer.js";
import { ControlledPropsAnalyzer } from "../../../src/runtime/react/operation/ControlledPropsAnalyzer.js";
import { React19OperationDiscoveryDriver } from "../../../src/runtime/react/operation/React19OperationDiscoveryDriver.js";
import { ReactOperationDiscovery } from "../../../src/runtime/react/operation/ReactOperationDiscovery.js";
import { type HookRuntimeDriver, HookRuntimeReader } from "../../../src/runtime/react/state/HookRuntimeReader.js";
import { type HookSourceMap, HookSourceMapResolver } from "../../../src/runtime/react/state/HookSourceMapResolver.js";
import { HookStateMerger } from "../../../src/runtime/react/state/HookStateMerger.js";
import { React19HookRuntimeDriver } from "../../../src/runtime/react/state/React19HookRuntimeDriver.js";

describe("React renderer compatibility", () => {
  it("accepts stable patches in the tested release lines and rejects unverified evidence", () => {
    for (const version of ["18.2.0", "18.3.1", "19.0.0", "19.1.1", "19.2.0", "19.2.6", "19.3.0"]) {
      expect(isSupportedReactDomVersion(version, version)).toBe(true);
    }
    expect(isSupportedReactDomVersion("19.2.6", "19.2.5")).toBe(false);
    expect(isSupportedReactDomVersion("19.3.0", "19.2.6")).toBe(false);
    for (const version of [
      undefined,
      null,
      19,
      "",
      "17.0.2",
      "18.1.0",
      "19.4.0",
      "20.0.0",
      "19.2",
      "19.2.6-canary",
      "19.3.0-canary-test",
      "019.2.6",
      "19.02.6",
      "19.2.06",
      "19.2.6\n",
    ]) {
      expect(isSupportedReactDomVersion(version, version)).toBe(false);
    }
  });

  it("admits only the exact browser-tested Next renderer and matching reconciler", () => {
    const version = "19.2.0-canary-0bdb9206-20250818";
    expect(isSupportedReactDomVersion(version, version)).toBe(true);
    expect(isSupportedReactDomVersion(version, "19.2.0")).toBe(false);
    for (const other of [
      "19.2.0-canary-other-20250818",
      `${version}\n`,
      "19.2.0-canary-0bdb9206-20250819",
    ]) {
      expect(isSupportedReactDomVersion(other, other)).toBe(false);
    }
  });

  it.each(["19.2.6", "19.3.0", "19.2.0-canary-0bdb9206-20250818", "19.3.0-canary-278794d7-20261002"])(
    "advertises a live React %s renderer after evidence injection",
    (version) => {
      const globalObject = globalThis as typeof globalThis & {
        __REACT_DEVTOOLS_GLOBAL_HOOK__?: {
          inject?: (internals: unknown) => string | number;
        };
      };
      const previous = globalObject.__REACT_DEVTOOLS_GLOBAL_HOOK__;
      Reflect.deleteProperty(globalObject, "__REACT_DEVTOOLS_GLOBAL_HOOK__");
      const bridge = installReactCommitBridge(
        () => undefined,
        () => undefined,
        fakeDocument() as unknown as Document,
      );
      const hook = globalObject.__REACT_DEVTOOLS_GLOBAL_HOOK__;
      if (hook?.inject === undefined) throw new Error("expected cooperative hook");
      try {
        hook.inject({
          rendererPackageName: "react-native",
          version,
          reconcilerVersion: version,
        });
        hook.inject({
          rendererPackageName: "react-dom",
          version,
          reconcilerVersion: "19.1.1",
        });
        expect(bridge.hasSupportedRenderer).toBe(false);
        hook.inject({
          rendererPackageName: "react-dom",
          version,
          reconcilerVersion: version,
        });
        expect(bridge.hasSupportedRenderer).toBe(true);
        expect(bridge.supportedReactVersions).toEqual([version]);
        for (const capability of [
          componentIndexCapability({ bridge, disposed: false }),
          new React19HookRuntimeDriver({ bridge }).capability,
          new React19OperationDiscoveryDriver({ bridge }).capability,
        ]) {
          expect(capability).toMatchObject({ status: "supported", reactVersions: [version] });
        }
      } finally {
        bridge.dispose();
        if (previous === undefined)
          Reflect.deleteProperty(globalObject, "__REACT_DEVTOOLS_GLOBAL_HOOK__");
        else globalObject.__REACT_DEVTOOLS_GLOBAL_HOOK__ = previous;
      }
    },
  );
});

function component(id = "dialog"): ComponentIndexRecord {
  return {
    id,
    useSiteId: "dus_00000000000000000000000000000001",
    displayName: "Dialog",
    childrenIds: [],
    flags: {},
    lastSeenAt: 1,
  };
}

describe("React runtime capability boundary", () => {
  it("reports unconfigured Fiber capabilities instead of returning empty observations", () => {
    expect(new ReactComponentIndexer().refreshIndex()).toEqual({
      capability: "component-indexing",
      status: "unsupported",
      reason: "driver-not-configured",
    });
    expect(new HookRuntimeReader().readHookValues("dialog")).toEqual({
      capability: "hook-runtime-reading",
      status: "unsupported",
      reason: "driver-not-configured",
    });
    expect(new ReactOperationDiscovery().discoverOperations(component())).toEqual({
      capability: "operation-discovery",
      status: "unsupported",
      reason: "driver-not-configured",
    });
  });

  it("isolates driver failures without leaking private thrown details", () => {
    const driver: HookRuntimeDriver = {
      capability: {
        capability: "hook-runtime-reading",
        status: "supported",
        implementation: "test-driver",
      },
      readHookValues() {
        throw new Error("private Fiber detail");
      },
      readHookValuesFromFiber() {
        throw new Error("private Fiber detail");
      },
    };

    expect(new HookRuntimeReader(driver).readHookValues("dialog")).toEqual({
      capability: "hook-runtime-reading",
      status: "error",
      reason: "driver-failure",
    });
  });
});

describe("HookStateMerger", () => {
  it("orders, names, and preserves once-serialized runtime previews", () => {
    const merger = new HookStateMerger();
    const result = merger.merge(
      [
        { index: 1, preview: { accessToken: { $type: "redacted" }, ready: true } },
        { index: 0, preview: "pending" },
      ],
      [
        { index: 0, name: "status", kind: "useState", source: { file: "Form.tsx", line: 10 } },
        { index: 1, name: "request", kind: "useReducer", source: { file: "Form.tsx", line: 11 } },
      ],
    );

    expect(result).toEqual({
      complete: true,
      diagnostics: [],
      hooks: [
        {
          index: 0,
          name: "status",
          kind: "useState",
          value: "pending",
          source: { file: "Form.tsx", line: 10 },
        },
        {
          index: 1,
          name: "request",
          kind: "useReducer",
          value: { accessToken: { $type: "redacted" }, ready: true },
          source: { file: "Form.tsx", line: 11 },
        },
      ],
    });
  });

  it("keeps Shared marker previews unchanged instead of serializing them as user records", () => {
    const result = new HookStateMerger().merge(
      [{ index: 0, preview: { $type: "unsupported" } }],
      [{ index: 0, name: "privateState", kind: "useState" }],
    );

    expect(result.hooks).toEqual([
      {
        index: 0,
        name: "privateState",
        kind: "useState",
        value: { $type: "unsupported" },
      },
    ]);
  });

  it("keeps available runtime values and diagnoses source-map mismatches", () => {
    const result = new HookStateMerger().merge(
      [{ index: 0, preview: false }],
      [{ index: 1, name: "missing", kind: "useState" }],
    );

    expect(result.complete).toBe(false);
    expect(result.hooks).toEqual([{ index: 0, kind: "unknown", value: false }]);
    expect(result.diagnostics).toEqual([
      { code: "missing-source-info", index: 0 },
      { code: "missing-runtime-value", index: 1 },
    ]);
  });

  it("bounds Hook entry counts and reports truncation", () => {
    const result = new HookStateMerger({ maxHooks: 1 }).merge(
      [
        { index: 0, preview: "kept" },
        { index: 1, preview: "dropped" },
      ],
      [
        { index: 0, name: "kept" },
        { index: 1, name: "dropped" },
      ],
    );

    expect(result.hooks).toEqual([{ index: 0, name: "kept", kind: "unknown", value: "kept" }]);
    expect(result.diagnostics).toEqual([
      { code: "runtime-limit-exceeded" },
      { code: "source-limit-exceeded" },
    ]);
  });
});

describe("React 19.1.1 Hook linked-list reader", () => {
  it("reads ordered state, reducer, memo, ref, and unknown values without private functions", () => {
    function basicStateReducer(state: unknown, action: unknown): unknown {
      return action ?? state;
    }
    function reducer(state: unknown, action: unknown): unknown {
      return action ?? state;
    }
    const scope = createHookFiberFixture([
      hookNode(
        { token: "visible", dispatch: () => undefined },
        {
          lastRenderedReducer: basicStateReducer,
        },
      ),
      hookNode({ count: 2 }, { lastRenderedReducer: reducer }),
      hookNode(["computed", ["token"]], null),
      hookNode({ current: "input" }, null),
      hookNode({ create: () => undefined, deps: null }, null),
    ]);
    const driver = new React19HookRuntimeDriver({
      bridge: { hasSupportedRenderer: true },
      resolveFiber: (componentId) => (componentId === "form" ? scope.component : undefined),
    });

    const result = driver.readHookValues("form");
    expect(result.status).toBe("ok");
    if (result.status !== "ok") throw new Error("expected supported Hook fixture");
    expect(result.value.map(({ index, kind }) => ({ index, kind }))).toEqual([
      { index: 0, kind: "useState" },
      { index: 1, kind: "useReducer" },
      { index: 2, kind: "useMemo" },
      { index: 3, kind: "useRef" },
      { index: 4, kind: "unknown" },
    ]);
    const serialized = JSON.stringify(result.value);
    expect(serialized).not.toContain("basicStateReducer");
    expect(serialized).not.toContain("dispatch");
    expect(serialized).not.toContain("create");
  });

  it("fails closed on cycles, malformed nodes, and unverified renderer evidence", () => {
    const cycle = hookNode("cycle", null);
    const fixture = createHookFiberFixture([]);
    cycle.next = cycle;
    fixture.component.memoizedState = cycle;
    const driver = new React19HookRuntimeDriver({
      bridge: { hasSupportedRenderer: true },
    });
    expect(driver.readHookValuesFromFiber({})).toEqual({
      capability: "hook-runtime-reading",
      status: "unavailable",
      reason: "fiber-not-found",
    });
    expect(driver.readHookValuesFromFiber(fixture.component)).toEqual({
      capability: "hook-runtime-reading",
      status: "unsupported",
      reason: "unsupported-fiber-layout",
      detail: "hook-cycle",
    });

    const malformed = createHookFiberFixture([{ memoizedState: "bad", queue: null, next: null }]);
    expect(driver.readHookValuesFromFiber(malformed.component)).toMatchObject({
      capability: "hook-runtime-reading",
      status: "unsupported",
      reason: "unsupported-fiber-layout",
      detail: "hook-node-invalid",
    });

    const unsupported = new React19HookRuntimeDriver({
      bridge: { hasSupportedRenderer: false },
    });
    expect(unsupported.readHookValuesFromFiber(fixture.component)).toMatchObject({
      capability: "hook-runtime-reading",
      status: "unsupported",
      reason: "unsupported-react-version",
    });
  });
});

describe("Hook source-map boundary", () => {
  it("resolves direct component maps and delegates complete indexes to HookStateMerger", () => {
    const componentType = function Panel(): null {
      return null;
    };
    const fixture = createHookFiberFixture([]);
    fixture.component.type = componentType;
    fixture.component.elementType = componentType;
    const map = hookSourceMap([
      { index: 0, name: "status", kind: "useState" },
      { index: 1, name: "request", kind: "useReducer" },
    ]);
    const resolver = new HookSourceMapResolver({
      lookup: (candidate) => (candidate === componentType ? map : undefined),
    });

    expect(resolver.resolveFromComponent(componentType)).toMatchObject({
      status: "ok",
      candidate: "direct",
    });
    const providerMap = {
      ...map,
      hooks: map.hooks.map((entry) => ({ ...entry, setterName: `set${entry.name}` })),
    };
    const stripped = new HookSourceMapResolver({
      lookup: () => providerMap,
    }).resolveFromComponent(componentType);
    expect(JSON.stringify(stripped)).not.toContain("setterName");
    const merged = resolver.mergeFromFiber(fixture.component, [
      { index: 1, preview: { ready: true }, kind: "useReducer" },
      { index: 0, preview: "pending", kind: "useState" },
    ]);
    expect(merged).toMatchObject({ status: "ok", candidate: "direct" });
    if (merged.status !== "ok") throw new Error("expected complete Hook source map");
    expect(merged.value).toEqual({
      complete: true,
      diagnostics: [],
      hooks: [
        {
          index: 0,
          name: "status",
          kind: "useState",
          value: "pending",
          source: { file: "src/Panel.tsx", line: 10, column: 0 },
        },
        {
          index: 1,
          name: "request",
          kind: "useReducer",
          value: { ready: true },
          source: { file: "src/Panel.tsx", line: 11, column: 0 },
        },
      ],
    });
  });

  it("accepts memo and forwardRef wrapper candidates by object identity", () => {
    const memoInner = function MemoInner(): null {
      return null;
    };
    const memoWrapper = { $$typeof: Symbol.for("react.memo"), type: memoInner };
    const memoFixture = createHookFiberFixture([]);
    memoFixture.component.tag = 14;
    memoFixture.component.type = memoInner;
    memoFixture.component.elementType = memoWrapper;
    const forwardRender = function ForwardRender(): null {
      return null;
    };
    const forwardWrapper = { $$typeof: Symbol.for("react.forward_ref"), render: forwardRender };
    const forwardFixture = createHookFiberFixture([]);
    forwardFixture.component.tag = 11;
    forwardFixture.component.type = forwardRender;
    forwardFixture.component.elementType = forwardWrapper;
    const map = hookSourceMap([]);
    const resolver = new HookSourceMapResolver({
      lookup: (candidate) =>
        candidate === memoWrapper || candidate === forwardWrapper ? map : undefined,
    });

    expect(resolver.resolveFromFiber(memoFixture.component)).toMatchObject({
      status: "ok",
      candidate: "memo-wrapper",
    });
    expect(resolver.resolveFromFiber(forwardFixture.component)).toMatchObject({
      status: "ok",
      candidate: "forward-ref-wrapper",
    });
  });

  it("reports incomplete, missing, wrapper-mismatch, and provider failures explicitly", () => {
    const componentType = function Incomplete(): null {
      return null;
    };
    const incomplete = hookSourceMap([], {
      complete: false,
      diagnostics: [
        {
          code: "custom-hook-call",
          hookName: "useFeature",
          source: { file: "src/Incomplete.tsx", line: 4, column: 2 },
        },
      ],
    });
    expect(
      new HookSourceMapResolver({ lookup: () => incomplete }).resolveFromComponent(componentType),
    ).toMatchObject({
      status: "mismatch",
      reason: "source-map-incomplete",
      diagnostics: [{ code: "custom-hook-call", hookName: "useFeature" }],
    });
    expect(
      new HookSourceMapResolver({ lookup: () => undefined }).resolveFromComponent(componentType),
    ).toEqual({ status: "missing", reason: "source-map-not-found" });

    const wrapper = { $$typeof: Symbol.for("react.memo"), type: componentType };
    const fixture = createHookFiberFixture([]);
    fixture.component.tag = 14;
    fixture.component.type = componentType;
    fixture.component.elementType = wrapper;
    expect(
      new HookSourceMapResolver({ lookup: () => undefined }).resolveFromFiber(fixture.component),
    ).toMatchObject({
      status: "mismatch",
      reason: "source-map-wrapper-mismatch",
    });
    expect(
      new HookSourceMapResolver({
        lookup: () => {
          throw new Error("private provider detail");
        },
      }).resolveFromComponent(componentType),
    ).toEqual({ status: "error", reason: "source-map-provider-failure" });
  });

  it("rejects over-limit source-map metadata before returning a normalized map", () => {
    const componentType = function Hostile(): null {
      return null;
    };
    const longText = "x".repeat(100_000);
    const base = hookSourceMap([{ index: 0, name: "state", kind: "useState" }]);
    const baseHook = base.hooks[0];
    if (baseHook === undefined) throw new Error("expected Hook source-map fixture");
    const variants: readonly HookSourceMap[] = [
      { ...base, displayName: longText },
      { ...base, source: { ...base.source, file: longText } },
      {
        ...base,
        hooks: [{ ...baseHook, name: longText }],
      },
      {
        ...base,
        hooks: [{ ...baseHook, source: { ...baseHook.source, file: longText } }],
      },
      {
        ...base,
        diagnostics: [
          {
            code: longText,
            source: { file: "src/Panel.tsx", line: 10, column: 0 },
          },
        ],
      },
      {
        ...base,
        diagnostics: [
          {
            code: "custom-hook-call",
            hookName: longText,
            source: { file: "src/Panel.tsx", line: 10, column: 0 },
          },
        ],
      },
      {
        ...base,
        diagnostics: [
          {
            code: "custom-hook-call",
            source: { file: longText, line: 10, column: 0 },
          },
        ],
      },
    ];

    for (const map of variants) {
      expect(
        new HookSourceMapResolver({ lookup: () => map }).resolveFromComponent(componentType),
      ).toMatchObject({ status: "mismatch", reason: "source-map-invalid" });
    }
  });
});

describe("ControlledPropsAnalyzer", () => {
  it("returns semantic operations without returning or invoking public callbacks", () => {
    let calls = 0;
    const onOpenChange = (): void => {
      calls += 1;
    };
    const onClick = (): void => {
      calls += 1;
    };

    const result = new ControlledPropsAnalyzer().inferOperations(component(), {
      open: false,
      onOpenChange,
      onClick,
    });

    expect(result.status).toBe("ok");
    if (result.status !== "ok") throw new Error("expected supported analysis");
    expect(
      result.value.map(({ id, name, source, safety }) => ({ id, name, source, safety })),
    ).toEqual([
      {
        id: "dialog:controlled-props:open",
        name: "open",
        source: "controlled-props",
        safety: "local-state",
      },
      {
        id: "dialog:controlled-props:close",
        name: "close",
        source: "controlled-props",
        safety: "local-state",
      },
    ]);
    expect(calls).toBe(0);
    expect(JSON.stringify(result.value)).not.toContain("onOpenChange");
    expect(JSON.stringify(result.value)).not.toContain("onClick");
  });

  it("does not reinterpret raw handlers or malformed controlled props", () => {
    const analyzer = new ControlledPropsAnalyzer();
    let accessorReads = 0;
    const accessorProps = { open: false } as Record<string, unknown>;
    Object.defineProperty(accessorProps, "onOpenChange", {
      get() {
        accessorReads += 1;
        return () => undefined;
      },
    });

    expect(analyzer.inferOperations(component(), { onClick() {} })).toMatchObject({
      status: "ok",
      value: [],
    });
    expect(analyzer.inferOperations(component(), { open: "yes", onOpenChange() {} })).toMatchObject(
      { status: "ok", value: [] },
    );
    expect(analyzer.inferOperations(component(), accessorProps)).toMatchObject({
      status: "ok",
      value: [],
    });
    expect(accessorReads).toBe(0);
  });

  it("normalizes custom descriptors and rejects unbounded parameter schemas", () => {
    const valid = new ControlledPropsAnalyzer({
      protocols: [
        {
          id: "level",
          valueProp: "level",
          changeProp: "onLevelChange",
          valueType: "any",
          operations: [
            {
              name: "setLevel",
              safety: "local-state",
              parameters: [{ name: "level", type: "number", required: true }],
            },
          ],
        },
      ],
    }).inferOperations(component(), { level: 1, onLevelChange() {} });
    expect(valid).toMatchObject({
      status: "ok",
      value: [
        {
          name: "setLevel",
          parameters: [{ name: "level", type: "number", required: true }],
        },
      ],
    });

    const rejected = new ControlledPropsAnalyzer({
      protocols: [
        {
          id: "level",
          valueProp: "level",
          changeProp: "onLevelChange",
          valueType: "any",
          operations: [
            {
              name: "setLevel",
              safety: "local-state",
              parameters: Array.from({ length: 9 }, (_, index) => ({
                name: `value${index}`,
                type: "unknown" as const,
              })),
            },
          ],
        },
      ],
    }).inferOperations(component(), { level: 1, onLevelChange() {} });
    expect(rejected).toMatchObject({ status: "ok", value: [] });
  });
});

describe("React 19.1.1 public operation discovery", () => {
  it("combines public ref, controlled-prop, and explicit form UI operations", () => {
    let callbackCalls = 0;
    let methodCalls = 0;
    const change = (): void => {
      callbackCalls += 1;
    };
    const handle = {
      validate(): boolean {
        methodCalls += 1;
        return true;
      },
      setValue(_value: unknown): void {
        methodCalls += 1;
      },
      customAction(): void {
        methodCalls += 1;
      },
    };
    const ref = { current: handle };
    const fixture = createHookFiberFixture([]);
    fixture.component.memoizedProps = { open: false, onOpenChange: change, onClick: change };
    fixture.component.ref = ref;
    const form = hostFiber("form", {}, fixture.component);
    const submit = hostFiber("button", { type: "submit", onClick: change }, form);
    const reset = hostFiber("input", { type: "reset" }, form);
    form.child = submit;
    submit.sibling = reset;
    fixture.component.child = form;

    const result = new React19OperationDiscoveryDriver({
      bridge: { hasSupportedRenderer: true },
      resolveFiber: (componentId) => (componentId === "panel" ? fixture.component : undefined),
    }).discoverOperations(component("panel"));

    expect(result.status).toBe("ok");
    if (result.status !== "ok") throw new Error("expected public operation discovery");
    expect(
      result.value.operations.map(({ name, safety, source }) => ({ name, safety, source })),
    ).toEqual([
      { name: "setValue", safety: "local-state", source: "ref" },
      { name: "validate", safety: "read", source: "ref" },
      { name: "close", safety: "local-state", source: "controlled-props" },
      { name: "open", safety: "local-state", source: "controlled-props" },
      { name: "reset", safety: "local-state", source: "ui" },
      { name: "submit", safety: "mutation", source: "ui" },
    ]);
    expect(result.value.diagnostics).toContainEqual({
      code: "ref-method-not-allowlisted",
      source: "ref",
    });
    expect(result.value.operations.find(({ name }) => name === "setValue")?.parameters).toEqual([
      { name: "value", type: "unknown", required: true },
    ]);
    expect(callbackCalls).toBe(0);
    expect(methodCalls).toBe(0);
    expect(fixture.component.ref).toBe(ref);
    expect(ref.current).toBe(handle);
    expect(JSON.stringify(result.value)).not.toContain("onClick");
    expect(JSON.stringify(result.value)).not.toContain("onOpenChange");
  });

  it("discovers bounded class methods but excludes lifecycle and parameterized methods", () => {
    class PublicPanel {
      render(): null {
        return null;
      }

      submit(): void {}

      setValue(_value: unknown, _options: unknown): void {}

      _private(): void {}
    }
    const fixture = createHookFiberFixture([]);
    fixture.component.tag = 1;
    const instance = new PublicPanel();
    const classRef = { current: instance };
    fixture.component.stateNode = instance;
    fixture.component.ref = classRef;
    fixture.component.memoizedProps = {};
    const result = new React19OperationDiscoveryDriver({
      bridge: { hasSupportedRenderer: true },
    }).discoverOperationsFromFiber(component("class-panel"), fixture.component);

    expect(result).toMatchObject({
      status: "ok",
      value: {
        operations: [
          {
            id: "class-panel:class-instance:submit",
            name: "submit",
            source: "class-instance",
            safety: "mutation",
          },
        ],
        diagnostics: [{ code: "class-method-parameters-unsupported", source: "class-instance" }],
      },
    });
    expect(fixture.component.ref).toBe(classRef);
    expect(classRef.current).toBe(instance);

    const unreferenced = createHookFiberFixture([]);
    unreferenced.component.tag = 1;
    unreferenced.component.stateNode = new PublicPanel();
    unreferenced.component.memoizedProps = {};
    expect(
      new React19OperationDiscoveryDriver({
        bridge: { hasSupportedRenderer: true },
      }).discoverOperationsFromFiber(component("private-class"), unreferenced.component),
    ).toMatchObject({ status: "ok", value: { operations: [], diagnostics: [] } });
  });

  it("rejects inherited DOM ref identity without invoking accessors or methods", () => {
    let nodeTypeReads = 0;
    let methodCalls = 0;
    const domPrototype = {};
    Object.defineProperty(domPrototype, "nodeType", {
      get() {
        nodeTypeReads += 1;
        return 1;
      },
    });
    const domHandle = Object.assign(Object.create(domPrototype) as object, {
      submit(): void {
        methodCalls += 1;
      },
    });
    const ref = { current: domHandle };
    const fixture = createHookFiberFixture([]);
    fixture.component.memoizedProps = {};
    fixture.component.ref = ref;

    const result = new React19OperationDiscoveryDriver({
      bridge: { hasSupportedRenderer: true },
    }).discoverOperationsFromFiber(component("custom-element-ref"), fixture.component);

    expect(result).toMatchObject({
      status: "ok",
      value: {
        operations: [],
        diagnostics: [{ code: "ref-handle-private", source: "ref" }],
      },
    });
    expect(nodeTypeReads).toBe(0);
    expect(methodCalls).toBe(0);
    expect(fixture.component.ref).toBe(ref);
    expect(ref.current).toBe(domHandle);
  });

  it("fails closed for callback refs, DOM handles, ambiguous forms, and malformed UI links", () => {
    let callbackCalls = 0;
    const callbackRef = (): void => {
      callbackCalls += 1;
    };
    const callbackFixture = createHookFiberFixture([]);
    callbackFixture.component.memoizedProps = { onClick() {} };
    callbackFixture.component.ref = callbackRef;
    const callbackResult = new React19OperationDiscoveryDriver({
      bridge: { hasSupportedRenderer: true },
    }).discoverOperationsFromFiber(component("callback"), callbackFixture.component);
    expect(callbackResult).toMatchObject({
      status: "ok",
      value: {
        operations: [],
        diagnostics: [{ code: "ref-callback-unobservable", source: "ref" }],
      },
    });
    expect(callbackCalls).toBe(0);
    expect(callbackFixture.component.ref).toBe(callbackRef);
    expect(
      new React19OperationDiscoveryDriver({
        bridge: { hasSupportedRenderer: false },
      }).discoverOperationsFromFiber(component("unsupported"), callbackFixture.component),
    ).toMatchObject({
      status: "unsupported",
      reason: "unsupported-react-version",
    });

    const domFixture = createHookFiberFixture([]);
    domFixture.component.memoizedProps = {};
    const domHandle = fakeElement();
    domFixture.component.ref = { current: domHandle };
    const domResult = new React19OperationDiscoveryDriver({
      bridge: { hasSupportedRenderer: true },
    }).discoverOperationsFromFiber(component("dom-ref"), domFixture.component);
    expect(domResult).toMatchObject({
      status: "ok",
      value: { diagnostics: [{ code: "ref-handle-private", source: "ref" }] },
    });

    const ambiguousFixture = createHookFiberFixture([]);
    ambiguousFixture.component.memoizedProps = {};
    const firstForm = hostFiber("form", {}, ambiguousFixture.component);
    const firstSubmit = hostFiber("button", { type: "submit" }, firstForm);
    const secondForm = hostFiber("form", {}, ambiguousFixture.component);
    const secondSubmit = hostFiber("button", { type: "submit" }, secondForm);
    firstForm.child = firstSubmit;
    firstForm.sibling = secondForm;
    secondForm.child = secondSubmit;
    ambiguousFixture.component.child = firstForm;
    const ambiguous = new React19OperationDiscoveryDriver({
      bridge: { hasSupportedRenderer: true },
    }).discoverOperationsFromFiber(component("forms"), ambiguousFixture.component);
    expect(ambiguous).toMatchObject({
      status: "ok",
      value: { operations: [], diagnostics: [{ code: "ui-target-ambiguous", source: "ui" }] },
    });

    const malformedFixture = createHookFiberFixture([]);
    malformedFixture.component.memoizedProps = {};
    malformedFixture.component.child = malformedFixture.component;
    const malformed = new React19OperationDiscoveryDriver({
      bridge: { hasSupportedRenderer: true },
    }).discoverOperationsFromFiber(component("malformed"), malformedFixture.component);
    expect(malformed).toMatchObject({
      status: "ok",
      value: {
        operations: [],
        diagnostics: [{ code: "ui-fiber-layout-unsupported", source: "ui" }],
      },
    });
  });

  it("caps one React provider result at the Core boundary with an explicit diagnostic", () => {
    const protocols = Array.from({ length: 9 }, (_, protocolIndex) => ({
      id: `protocol${protocolIndex}`,
      valueProp: `value${protocolIndex}`,
      changeProp: `onValue${protocolIndex}Change`,
      valueType: "any" as const,
      operations: Array.from({ length: 8 }, (_, operationIndex) => ({
        name: `operation${protocolIndex}_${operationIndex}`,
        safety: "local-state" as const,
      })),
    }));
    const props: Record<string, unknown> = {};
    for (let index = 0; index < protocols.length; index += 1) {
      props[`value${index}`] = index;
      props[`onValue${index}Change`] = () => undefined;
    }
    const fixture = createHookFiberFixture([]);
    fixture.component.memoizedProps = props;
    const result = new React19OperationDiscoveryDriver({
      bridge: { hasSupportedRenderer: true },
      controlledPropsAnalyzer: new ControlledPropsAnalyzer({ protocols }),
    }).discoverOperationsFromFiber(component("bounded"), fixture.component);

    expect(result.status).toBe("ok");
    if (result.status !== "ok") throw new Error("expected bounded operation discovery");
    expect(result.value.operations).toHaveLength(64);
    expect(new Set(result.value.operations.map(({ id }) => id)).size).toBe(64);
    expect(new Set(result.value.operations.map(({ name }) => name)).size).toBe(64);
    expect(result.value.diagnostics).toContainEqual({
      code: "operation-limit-exceeded",
      source: "operation-discovery",
    });
  });

  it("keeps explicit UI operations inside the selected component boundary", () => {
    const fixture = createHookFiberFixture([]);
    fixture.component.memoizedProps = {};
    const child: FakeFiber = {
      tag: 0,
      memoizedProps: {},
      memoizedState: null,
      stateNode: null,
      return: fixture.component,
      child: null,
      sibling: null,
      alternate: null,
    };
    const form = hostFiber("form", {}, child);
    const submit = hostFiber("button", { type: "submit" }, form);
    child.child = form;
    form.child = submit;
    fixture.component.child = child;
    const driver = new React19OperationDiscoveryDriver({
      bridge: { hasSupportedRenderer: true },
      componentIdForFiber: (fiber) => {
        if (fiber === fixture.component) return "parent";
        if (fiber === child) return "child";
        return undefined;
      },
    });

    expect(
      driver.discoverOperationsFromFiber(component("parent"), fixture.component),
    ).toMatchObject({
      status: "ok",
      value: { operations: [] },
    });
    expect(driver.discoverOperationsFromFiber(component("child"), child)).toMatchObject({
      status: "ok",
      value: { operations: [{ name: "submit", source: "ui", safety: "mutation" }] },
    });
  });

  it("respects form-owner overrides and disabled fieldset inheritance", () => {
    const externalOwnerFixture = createHookFiberFixture([]);
    externalOwnerFixture.component.memoizedProps = {};
    const ownedForm = hostFiber("form", { id: "owned" }, externalOwnerFixture.component);
    const externalSubmit = hostFiber("button", { type: "submit", form: "external" }, ownedForm);
    ownedForm.child = externalSubmit;
    externalOwnerFixture.component.child = ownedForm;

    const driver = new React19OperationDiscoveryDriver({
      bridge: { hasSupportedRenderer: true },
    });
    expect(
      driver.discoverOperationsFromFiber(
        component("external-owner"),
        externalOwnerFixture.component,
      ),
    ).toMatchObject({ status: "ok", value: { operations: [], diagnostics: [] } });

    const explicitOwnerFixture = createHookFiberFixture([]);
    explicitOwnerFixture.component.memoizedProps = {};
    const explicitForm = hostFiber("form", { id: "target" }, explicitOwnerFixture.component);
    const explicitSubmit = hostFiber("button", { type: "submit", form: "target" }, explicitForm);
    explicitForm.child = explicitSubmit;
    explicitOwnerFixture.component.child = explicitForm;
    expect(
      driver.discoverOperationsFromFiber(
        component("explicit-owner"),
        explicitOwnerFixture.component,
      ),
    ).toMatchObject({
      status: "ok",
      value: { operations: [{ name: "submit", source: "ui", safety: "mutation" }] },
    });

    const disabledFixture = createHookFiberFixture([]);
    disabledFixture.component.memoizedProps = {};
    const disabledForm = hostFiber("form", {}, disabledFixture.component);
    const disabledFieldset = hostFiber("fieldset", { disabled: true }, disabledForm);
    const disabledSubmit = hostFiber("button", { type: "submit" }, disabledFieldset);
    disabledForm.child = disabledFieldset;
    disabledFieldset.child = disabledSubmit;
    disabledFixture.component.child = disabledForm;
    expect(
      driver.discoverOperationsFromFiber(component("disabled-fieldset"), disabledFixture.component),
    ).toMatchObject({ status: "ok", value: { operations: [], diagnostics: [] } });

    const legendFixture = createHookFiberFixture([]);
    legendFixture.component.memoizedProps = {};
    const legendForm = hostFiber("form", {}, legendFixture.component);
    const legendFieldset = hostFiber("fieldset", { disabled: true }, legendForm);
    const firstLegend = hostFiber("legend", {}, legendFieldset);
    const enabledSubmit = hostFiber("button", { type: "submit" }, firstLegend);
    const disabledReset = hostFiber("button", { type: "reset" }, legendFieldset);
    legendForm.child = legendFieldset;
    legendFieldset.child = firstLegend;
    firstLegend.child = enabledSubmit;
    firstLegend.sibling = disabledReset;
    legendFixture.component.child = legendForm;
    expect(
      driver.discoverOperationsFromFiber(component("legend-exception"), legendFixture.component),
    ).toMatchObject({
      status: "ok",
      value: {
        operations: [{ name: "submit", source: "ui", safety: "mutation" }],
        diagnostics: [],
      },
    });
  });
});

describe("React 19.1.1 component identity producer", () => {
  it("requires renderer evidence and captures a complete repeated tree", async () => {
    const useSiteId = "dus_00000000000000000000000000000002";
    const scope = fakeDocument();
    const container = fakeElement();
    const firstHost = fakeElement();
    const secondHost = fakeElement();
    const componentType = function WorkItem(): null {
      return null;
    };
    const root: FakeFiberRoot = { containerInfo: container, current: undefined };
    const hostRoot: FakeFiber = {
      tag: 3,
      stateNode: root,
      return: null,
      child: undefined,
      sibling: null,
      alternate: null,
    };
    const first: FakeFiber = {
      tag: 0,
      type: componentType,
      elementType: componentType,
      memoizedProps: {
        __dancingaiUseSiteId: useSiteId,
        "data-dancingai-use-site-id": useSiteId,
      },
      stateNode: null,
      memoizedState: null,
      return: hostRoot,
      child: undefined,
      sibling: undefined,
      alternate: null,
    };
    const second: FakeFiber = {
      ...first,
      return: hostRoot,
      sibling: null,
      alternate: null,
    };
    first.sibling = second;
    const firstHostFiber: FakeFiber = {
      tag: 5,
      stateNode: firstHost,
      return: first,
      child: null,
      sibling: null,
      alternate: null,
    };
    const secondHostFiber: FakeFiber = {
      tag: 5,
      stateNode: secondHost,
      return: second,
      child: null,
      sibling: null,
      alternate: null,
    };
    first.child = firstHostFiber;
    second.child = secondHostFiber;
    hostRoot.child = first;
    root.current = hostRoot;
    Object.defineProperty(container, "__reactContainer$fixture", {
      value: hostRoot,
      enumerable: true,
    });
    Object.defineProperty(firstHost, "__reactFiber$fixture", {
      value: firstHostFiber,
      enumerable: true,
    });
    Object.defineProperty(secondHost, "__reactFiber$fixture", {
      value: secondHostFiber,
      enumerable: true,
    });
    scope.nodes = [container, firstHost, secondHost];

    const producer = (await import("../../../src/runtime/react/index.js")).installReact19ComponentIdentity({
      scope: scope as unknown as Document,
      definitions: {
        generation: 0,
        definitions: [
          {
            useSiteId,
            displayName: "WorkItem",
            source: { file: "src/WorkItemList.tsx", line: 19, column: 4 },
          },
        ],
      },
      createInstanceId: (() => {
        let sequence = 0;
        return () => `component_fixture_${++sequence}`;
      })(),
    }) as unknown as React19ComponentIndexDriver;
    expect(producer.indexer.capability).toMatchObject({
      capability: "component-indexing",
      status: "unsupported",
      reason: "unsupported-react-version",
    });
    const unsupported = producer.refresh({ generation: 1, definitionGeneration: 0 });
    expect(unsupported).toMatchObject({
      status: "unsupported",
      reason: "unsupported-react-version",
    });

    const hook = (
      globalThis as typeof globalThis & { __REACT_DEVTOOLS_GLOBAL_HOOK__?: FixtureHook }
    ).__REACT_DEVTOOLS_GLOBAL_HOOK__;
    if (!hook || typeof hook.inject !== "function") throw new Error("expected cooperative hook");
    const rendererId = hook.inject({
      rendererPackageName: "react-dom",
      version: "19.1.1",
      reconcilerVersion: "19.1.1",
    });
    expect(producer.indexer.capability).toEqual({
      capability: "component-indexing",
      status: "supported",
      implementation: "react-dom-fiber-driver",
      reactVersions: ["19.1.1"],
    });
    hook.onCommitFiberRoot?.(rendererId, root);

    (first.memoizedProps as Record<string, unknown>)["data-dancingai-use-site-id"] =
      "dus_00000000000000000000000000000003";
    expect(producer.refresh({ generation: 1, definitionGeneration: 0 })).toEqual({
      capability: "component-indexing",
      status: "unsupported",
      reason: "unsupported-fiber-layout",
      detail: "ambiguous-use-site-marker",
    });
    (first.memoizedProps as Record<string, unknown>)["data-dancingai-use-site-id"] = useSiteId;

    const result = producer.refresh({ generation: 2, definitionGeneration: 0, reason: "initial" });
    expect(result.status).toBe("ok");
    if (result.status !== "ok") throw new Error("expected complete snapshot");
    expect(result.value.generation).toBe(2);
    expect(result.value.records).toHaveLength(2);
    expect(result.value.records[0]?.useSiteId).toBe(useSiteId);
    expect(result.value.records[0]?.source).toEqual({
      file: "src/WorkItemList.tsx",
      line: 19,
      column: 4,
    });
    expect(result.value.records[0]?.id).not.toBe(result.value.records[1]?.id);
    expect(result.value.records[0]?.id.startsWith("dus_")).toBe(false);

    Object.defineProperty(firstHost, "__reactFiber$ambiguous", {
      value: secondHostFiber,
      enumerable: true,
      configurable: true,
    });
    expect(producer.indexer.resolveComponentFromDom(firstHost)).toEqual({
      capability: "component-indexing",
      status: "unavailable",
      reason: "component-not-found",
      detail: "ambiguous-dom-fiber-association",
    });
    Reflect.deleteProperty(firstHost, "__reactFiber$ambiguous");

    const hookResult = producer.hookDriver.readHookValues(result.value.records[0]?.id ?? "");
    expect(hookResult).toEqual({
      capability: "hook-runtime-reading",
      status: "ok",
      value: [],
    });
    expect(
      producer.operationDriver.discoverOperations(result.value.records[0] as ComponentIndexRecord),
    ).toMatchObject({ status: "ok" });

    const resolved = producer.indexer.resolveComponentFromDom(firstHost);
    expect(resolved.status).toBe("ok");

    const heldDeletedFiber = firstHostFiber;
    hostRoot.child = second;
    hook.onCommitFiberRoot?.(rendererId, root);
    expect(producer.indexer.resolveComponentFromFiber(heldDeletedFiber)).toEqual({
      capability: "component-indexing",
      status: "unavailable",
      reason: "unmounted",
    });
    const afterDeletion = producer.refresh({
      generation: 3,
      definitionGeneration: 0,
      reason: "commit",
    });
    expect(afterDeletion.status).toBe("ok");
    if (afterDeletion.status === "ok") expect(afterDeletion.value.records).toHaveLength(1);

    producer.replaceDefinitions({ generation: 1, definitions: [] });
    expect(producer.refresh({ generation: 4, definitionGeneration: 1 })).toEqual({
      capability: "component-indexing",
      status: "unavailable",
      reason: "component-not-found",
      detail: "stale-use-site-marker",
    });

    producer.dispose();
    expect(producer.indexer.capability).toMatchObject({
      capability: "component-indexing",
      status: "unsupported",
      reason: "capability-disabled",
    });
    expect(producer.refresh({ generation: 4, definitionGeneration: 0 })).toMatchObject({
      status: "unsupported",
      reason: "capability-disabled",
    });
    expect(producer.hookDriver.readHookValues("component_fixture_1")).toMatchObject({
      status: "unsupported",
      reason: "capability-disabled",
    });
    expect(
      producer.operationDriver.discoverOperations(component("component_fixture_1")),
    ).toMatchObject({
      status: "unsupported",
      reason: "capability-disabled",
    });
  });

  it("preserves nested hierarchy and nearest DOM association while collapsing only same-site wrappers", async () => {
    const parentUseSiteId = "dus_00000000000000000000000000000010";
    const childUseSiteId = "dus_00000000000000000000000000000011";
    const scope = fakeDocument();
    const container = fakeElement();
    const parentHost = fakeElement();
    const firstChildHost = fakeElement();
    const secondChildHost = fakeElement();
    const parentType = function Parent(): null {
      return null;
    };
    const childType = function Child(): null {
      return null;
    };
    const root: FakeFiberRoot = { containerInfo: container, current: undefined };
    const hostRoot: FakeFiber = {
      tag: 3,
      stateNode: root,
      return: null,
      child: null,
      sibling: null,
      alternate: null,
    };
    const parent: FakeFiber = {
      tag: 0,
      type: parentType,
      elementType: parentType,
      memoizedProps: { __dancingaiUseSiteId: parentUseSiteId },
      stateNode: null,
      return: hostRoot,
      child: null,
      sibling: null,
      alternate: null,
    };
    const firstChild: FakeFiber = {
      tag: 0,
      type: childType,
      elementType: childType,
      memoizedProps: { __dancingaiUseSiteId: childUseSiteId },
      stateNode: null,
      return: parent,
      child: null,
      sibling: null,
      alternate: null,
    };
    const secondChild: FakeFiber = {
      ...firstChild,
      return: parent,
      sibling: null,
    };
    const parentHostFiber = hostFiber("section", {}, parent);
    const firstChildHostFiber = hostFiber("article", {}, firstChild);
    const secondChildHostFiber = hostFiber("article", {}, secondChild);
    parentHostFiber.stateNode = parentHost;
    firstChildHostFiber.stateNode = firstChildHost;
    secondChildHostFiber.stateNode = secondChildHost;
    parent.child = parentHostFiber;
    parentHostFiber.child = firstChild;
    parentHostFiber.sibling = null;
    firstChild.child = firstChildHostFiber;
    firstChild.sibling = secondChild;
    secondChild.child = secondChildHostFiber;
    hostRoot.child = parent;
    root.current = hostRoot;
    Object.defineProperty(container, "__reactContainer$nested", {
      value: hostRoot,
      enumerable: true,
    });
    Object.defineProperty(parentHost, "__reactFiber$nested", {
      value: parentHostFiber,
      enumerable: true,
    });
    Object.defineProperty(firstChildHost, "__reactFiber$nested", {
      value: firstChildHostFiber,
      enumerable: true,
    });
    Object.defineProperty(secondChildHost, "__reactFiber$nested", {
      value: secondChildHostFiber,
      enumerable: true,
    });
    scope.nodes = [container, parentHost, firstChildHost, secondChildHost];

    const producer = (await import("../../../src/runtime/react/index.js")).installReact19ComponentIdentity({
      scope: scope as unknown as Document,
      definitions: {
        generation: 0,
        definitions: [
          {
            useSiteId: parentUseSiteId,
            displayName: "Parent",
            source: { file: "src/Parent.tsx", line: 8, column: 2 },
          },
          {
            useSiteId: childUseSiteId,
            displayName: "Child",
            source: { file: "src/Child.tsx", line: 12, column: 4 },
          },
        ],
      },
      createInstanceId: (() => {
        let sequence = 0;
        return () => `nested_fixture_${++sequence}`;
      })(),
    });
    const hook = (
      globalThis as typeof globalThis & { __REACT_DEVTOOLS_GLOBAL_HOOK__?: FixtureHook }
    ).__REACT_DEVTOOLS_GLOBAL_HOOK__;
    if (!hook || typeof hook.inject !== "function") throw new Error("expected cooperative hook");
    const rendererId = hook.inject({
      rendererPackageName: "react-dom",
      version: "19.1.1",
      reconcilerVersion: "19.1.1",
    });
    hook.onCommitFiberRoot?.(rendererId, root);

    const result = producer.refresh({ generation: 1, definitionGeneration: 0 });
    expect(result.status).toBe("ok");
    if (result.status !== "ok") throw new Error("expected nested snapshot");
    expect(result.value.records).toHaveLength(3);
    const parentRecord = result.value.records.find(
      (record) => record.useSiteId === parentUseSiteId,
    );
    const childRecords = result.value.records.filter(
      (record) => record.useSiteId === childUseSiteId,
    );
    expect(parentRecord).toBeDefined();
    expect(childRecords).toHaveLength(2);
    expect(new Set(childRecords.map((record) => record.id)).size).toBe(2);
    expect(parentRecord?.childrenIds).toEqual(childRecords.map((record) => record.id));

    const resolved = producer.indexer.resolveComponentFromDom(firstChildHost);
    expect(resolved).toMatchObject({ status: "ok", value: { useSiteId: childUseSiteId } });
    const parentResolved = producer.indexer.resolveComponentFromDom(parentHost);
    expect(parentResolved).toMatchObject({ status: "ok", value: { useSiteId: parentUseSiteId } });

    // A same-site wrapper lineage is the only duplicate that may collapse.
    const wrapperType = { $$typeof: Symbol.for("react.memo"), type: childType };
    const wrapper: FakeFiber = {
      ...firstChild,
      type: wrapperType,
      elementType: wrapperType,
      child: firstChild,
      return: parent,
    };
    firstChild.return = wrapper;
    firstChild.sibling = null;
    parentHostFiber.child = wrapper;
    wrapper.sibling = secondChild;
    secondChild.return = parent;
    hook.onCommitFiberRoot?.(rendererId, root);
    const wrapped = producer.refresh({ generation: 2, definitionGeneration: 0 });
    expect(wrapped.status).toBe("ok");
    if (wrapped.status === "ok") {
      expect(
        wrapped.value.records.filter((record) => record.useSiteId === childUseSiteId),
      ).toHaveLength(2);
    }
    producer.dispose();
  });

  it("rejects definition-generation drift without replacing the previous view", async () => {
    const scope = fakeDocument();
    const producer = (await import("../../../src/runtime/react/index.js")).installReact19ComponentIdentity({
      scope: scope as unknown as Document,
      definitions: { generation: 0, definitions: [] },
    });
    expect(producer.refresh({ generation: 1, definitionGeneration: 1 })).toEqual({
      capability: "component-indexing",
      status: "error",
      reason: "definition-generation-mismatch",
    });
    producer.dispose();
  });
});

interface FakeFiber {
  tag?: number;
  return?: FakeFiber | null;
  child?: FakeFiber | null;
  sibling?: FakeFiber | null;
  alternate?: FakeFiber | null;
  stateNode?: unknown;
  memoizedProps?: unknown;
  memoizedState?: unknown;
  ref?: unknown;
  elementType?: unknown;
  type?: unknown;
}

function hookSourceMap(
  hooks: readonly Array<{ index: number; name: string; kind: "useState" | "useReducer" }>,
  overrides: Partial<HookSourceMap> = {},
): HookSourceMap {
  return {
    displayName: "Panel",
    source: { file: "src/Panel.tsx", line: 2, column: 0 },
    hooks: hooks.map(({ index, name, kind }) => ({
      index,
      name,
      kind,
      source: { file: "src/Panel.tsx", line: 10 + index, column: 0 },
    })),
    diagnostics: [],
    complete: true,
    ...overrides,
  };
}

function hookNode(
  memoizedState: unknown,
  queue: unknown,
  next: FakeHookNode | null = null,
): FakeHookNode {
  return { memoizedState, baseState: null, baseQueue: null, queue, next };
}

interface FakeHookNode {
  memoizedState: unknown;
  baseState: unknown;
  baseQueue: unknown;
  queue: unknown;
  next: FakeHookNode | null;
}

function createHookFiberFixture(nodes: FakeHookNode[]): {
  root: FakeFiberRoot;
  hostRoot: FakeFiber;
  component: FakeFiber;
} {
  let head: FakeHookNode | null = null;
  for (let index = nodes.length - 1; index >= 0; index -= 1) {
    const node = nodes[index];
    if (node === undefined) continue;
    node.next = head;
    head = node;
  }
  const container = fakeElement();
  const root: FakeFiberRoot = { containerInfo: container, current: undefined };
  const hostRoot: FakeFiber = {
    tag: 3,
    stateNode: root,
    return: null,
    child: undefined,
    sibling: null,
    alternate: null,
  };
  const component: FakeFiber = {
    tag: 0,
    stateNode: null,
    return: hostRoot,
    child: null,
    sibling: null,
    alternate: null,
    memoizedState: head,
  };
  hostRoot.child = component;
  root.current = hostRoot;
  return { root, hostRoot, component };
}

function hostFiber(
  type: string,
  memoizedProps: Record<string, unknown>,
  parent: FakeFiber,
): FakeFiber {
  return {
    tag: 5,
    type,
    elementType: type,
    memoizedProps,
    stateNode: fakeElement(),
    return: parent,
    child: null,
    sibling: null,
    alternate: null,
  };
}

interface FakeFiberRoot {
  current?: FakeFiber;
  containerInfo: FakeElement;
}

interface FakeElement {
  nodeType: 1;
  parentElement: FakeElement | null;
  querySelectorAll?: (selector: string) => FakeElement[];
  nodes?: FakeElement[];
  [key: string]: unknown;
}

interface FixtureHook {
  inject?: (internals: unknown) => string | number;
  onCommitFiberRoot?: (...args: unknown[]) => unknown;
}

function fakeElement(): FakeElement {
  return { nodeType: 1, parentElement: null };
}

function fakeDocument(): FakeElement & {
  nodeType: 9;
  nodes: FakeElement[];
  contains: (value: unknown) => boolean;
} {
  const document = {
    nodeType: 9 as const,
    nodes: [] as FakeElement[],
    parentElement: null,
    contains(value: unknown): boolean {
      return this.nodes.includes(value as FakeElement);
    },
    querySelectorAll(): FakeElement[] {
      return this.nodes;
    },
  };
  return document;
}
