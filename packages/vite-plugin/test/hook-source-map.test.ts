import { describe, expect, it } from "vitest";
import { analyzeHooks } from "../src/hooks/analyze-hooks.js";
import { createHookSourceMapRegistry } from "../src/hooks/virtual-source.js";

describe("Hook source map analysis", () => {
  it("maps state and reducer calls with imported aliases and stable source order", async () => {
    const result = await analyzeHooks({
      file: "src/Panel.tsx",
      source: [
        'import { memo as cache, useReducer as reduce, useState as state } from "react";',
        "export function Panel() {",
        "  const [count, setCount] = state(0);",
        "  const [model, dispatch] = reduce(reducer, initialModel);",
        "  return <div>{count}{model.value}</div>;",
        "}",
        "export const MemoPanel = cache(() => {",
        "  const [open, setOpen] = state(false);",
        "  return <div>{String(open)}</div>;",
        "});",
      ].join("\n"),
    });

    expect(result.registrations).toHaveLength(2);
    const panel = result.registrations.find(({ bindingName }) => bindingName === "Panel");
    expect(panel?.sourceMap).toEqual({
      displayName: "Panel",
      source: expect.objectContaining({ file: "src/Panel.tsx", line: 2 }),
      complete: true,
      diagnostics: [],
      hooks: [
        {
          index: 0,
          name: "count",
          setterName: "setCount",
          kind: "useState",
          source: { file: "src/Panel.tsx", line: 3, column: 28 },
        },
        {
          index: 1,
          name: "model",
          setterName: "dispatch",
          kind: "useReducer",
          source: { file: "src/Panel.tsx", line: 4, column: 28 },
        },
      ],
    });
    expect(
      result.registrations.find(({ bindingName }) => bindingName === "MemoPanel")?.sourceMap,
    ).toMatchObject({
      complete: true,
      hooks: [
        {
          index: 0,
          name: "open",
          setterName: "setOpen",
          kind: "useState",
          source: { file: "src/Panel.tsx", line: 8, column: 26 },
        },
      ],
    });
  });

  it("diagnoses dynamic, conditional, custom, and nested Hook calls", async () => {
    const result = await analyzeHooks({
      file: "src/Dynamic.tsx",
      source: [
        'import { useReducer, useState } from "react";',
        "export function Dynamic({ ready }: { ready: boolean }) {",
        "  const selected = ready ? useState : useReducer;",
        "  const [value, setValue] = selected(0);",
        "  if (ready) useState(1);",
        "  useFeature();",
        "  const nested = () => useReducer(reducer, initialValue);",
        "  return <div>{String(value)}{String(setValue)}</div>;",
        "}",
      ].join("\n"),
    });

    const map = result.registrations[0]?.sourceMap;
    expect(map?.complete).toBe(false);
    expect(map?.diagnostics.map(({ code }) => code)).toEqual(
      expect.arrayContaining([
        "dynamic-hook-reference",
        "conditional-hook-call",
        "custom-hook-call",
        "nested-hook-call",
      ]),
    );
  });

  it("diagnoses state calls that do not expose a stable destructured binding", async () => {
    const result = await analyzeHooks({
      file: "src/Unbound.tsx",
      source:
        'import { useState } from "react"; export function Unbound() { useState(0); return null; }',
    });

    expect(result.registrations[0]?.sourceMap).toMatchObject({
      complete: false,
      diagnostics: [{ code: "unsupported-hook-binding", hookName: "useState" }],
      hooks: [{ index: 0, kind: "useState", source: { file: "src/Unbound.tsx", line: 1 } }],
    });
  });

  it("keeps direct Hook order when callbacks returned by Hooks are called normally", async () => {
    const result = await analyzeHooks({
      file: "src/RefundCasePage.tsx",
      source: [
        'import { useCallback, useEffect, useReducer, useRef } from "react";',
        "export function RefundCasePage() {",
        "  const [refundState, dispatchRefund] = useReducer(reducer, initialState);",
        "  const validationTimerRef = useRef<number | null>(null);",
        "  const clearValidationTimer = useCallback(() => {",
        "    if (validationTimerRef.current !== null) {",
        "      window.clearTimeout(validationTimerRef.current);",
        "      validationTimerRef.current = null;",
        "    }",
        "  }, []);",
        "  useEffect(() => {",
        "    clearValidationTimer();",
        "    return clearValidationTimer;",
        "  }, [clearValidationTimer]);",
        "  const validateRefund = useCallback(() => {",
        "    clearValidationTimer();",
        '    dispatchRefund({ type: "validate" });',
        "  }, [clearValidationTimer]);",
        "  function submitAfterValidation() {",
        "    validateRefund();",
        "  }",
        "  return <button onClick={submitAfterValidation}>Submit</button>;",
        "}",
      ].join("\n"),
    });

    expect(result.registrations[0]?.sourceMap).toMatchObject({
      complete: true,
      diagnostics: [],
      hooks: [
        { index: 0, kind: "useReducer", name: "refundState", setterName: "dispatchRefund" },
        { index: 1, kind: "useRef", name: "validationTimerRef" },
        { index: 2, kind: "unknown", name: "clearValidationTimer" },
        { index: 3, kind: "unknown" },
        { index: 4, kind: "unknown", name: "validateRefund" },
      ],
    });
  });
});

describe("custom Hook expansion", () => {
  it("flattens repeated local Hooks and aliases in call evaluation order", async () => {
    const result = await analyzeHooks({
      file: "src/Panel.tsx",
      source: [
        'import {useRef, useState} from "react";',
        "function useInner() { const [value, setValue] = useState(0); return value; }",
        "const useOuter = (initial) => { const ref = useRef(initial); return ref; };",
        "const read = useOuter;",
        "export function Panel() { read(useInner()); useInner(); return null; }",
      ].join("\n"),
    });
    expect(result.registrations[0]?.sourceMap).toMatchObject({
      complete: true,
      diagnostics: [],
      hooks: [
        { index: 0, kind: "useState", name: "value", setterName: "setValue", source: { line: 2 } },
        { index: 1, kind: "useRef", name: "ref", source: { line: 3 } },
        { index: 2, kind: "useState", name: "value", setterName: "setValue", source: { line: 2 } },
      ],
    });
  });

  it("resolves imported aliases, default and namespace Hooks with definition provenance", async () => {
    const result = await analyzeHooks({
      file: "src/Panel.tsx",
      source: [
        'import {usePanelLayout as layout} from "./layout.js";',
        'import useDefault from "./default.js";',
        'import * as hooks from "./layout.js";',
        "export function Panel() { layout(); useDefault(); hooks.usePanelLayout(); return null; }",
      ].join("\n"),
      loadImport: async (specifier) =>
        specifier === "./layout.js"
          ? {
              file: "src/layout.ts",
              source:
                'import {useRef, useEffect} from "react"; const useLayout = () => { const release = useRef(null); useEffect(() => () => release.current?.(), []); }; export {useLayout as usePanelLayout};',
            }
          : {
              file: "src/default.ts",
              source:
                'import {useRef} from "react"; export default function() { const ref = useRef(null); }',
            },
    });
    expect(result.registrations[0]?.sourceMap).toMatchObject({
      complete: true,
      diagnostics: [],
      hooks: [
        { index: 0, kind: "useRef", name: "release", source: { file: "src/layout.ts" } },
        { index: 1, kind: "unknown", source: { file: "src/layout.ts" } },
        { index: 2, kind: "useRef", name: "ref", source: { file: "src/default.ts" } },
        { index: 3, kind: "useRef", name: "release", source: { file: "src/layout.ts" } },
        { index: 4, kind: "unknown", source: { file: "src/layout.ts" } },
      ],
    });
  });

  it("includes unconditional returned Hooks without inventing a custom-call slot", async () => {
    const { registrations } = await analyzeHooks({
      file: "src/Panel.tsx",
      source:
        'import {useRef} from "react"; function useFeature() { return useRef(null); } export function Panel() { useFeature(); return null; }',
    });
    expect(registrations[0]?.sourceMap).toMatchObject({
      complete: true,
      diagnostics: [],
      hooks: [{ index: 0, kind: "useRef" }],
    });
  });

  it.each([
    [
      "conditional caller",
      "function useFeature() { const ref = useRef(null); }",
      "if (ready) useFeature();",
      "conditional-hook-call",
    ],
    [
      "conditional definition",
      "function useFeature() { if (ready) useRef(null); }",
      "useFeature();",
      "conditional-hook-call",
    ],
    [
      "early return",
      "function useFeature() { if (ready) return; const ref = useRef(null); }",
      "useFeature();",
      "conditional-hook-call",
    ],
    [
      "early throw",
      "function useFeature() { if (ready) throw Error(); const ref = useRef(null); }",
      "useFeature();",
      "conditional-hook-call",
    ],
    [
      "renamed non-Hook React import",
      'import {memo as useFeature} from "react";',
      "useFeature();",
      "custom-hook-call",
    ],
    [
      "default argument",
      "function useFeature(ref = useRef(null)) {}",
      "useFeature();",
      "conditional-hook-call",
    ],
    [
      "dynamic target",
      "const useFeature = ready ? useRef : useState;",
      "useFeature();",
      "dynamic-hook-reference",
    ],
    [
      "mutable target",
      "let useFeature = () => useRef(null); useFeature = other;",
      "useFeature();",
      "dynamic-hook-reference",
    ],
    [
      "recursive definition",
      "function useFeature() { useFeature(); }",
      "useFeature();",
      "custom-hook-call",
    ],
    [
      "nested definition",
      "function useFeature() { const later = () => useRef(null); }",
      "useFeature();",
      "nested-hook-call",
    ],
    [
      "async definition",
      "async function useFeature() { const ref = useRef(null); }",
      "useFeature();",
      "custom-hook-call",
    ],
    ["unresolved target", "", "useFeature();", "custom-hook-call"],
  ])("keeps %s incomplete", async (_name, definition, call, code) => {
    const { registrations } = await analyzeHooks({
      file: "src/Panel.tsx",
      source: `import {useRef, useState} from "react"; ${definition} export function Panel() { ${call} return null; }`,
    });
    expect(registrations[0]?.sourceMap.complete).toBe(false);
    expect(registrations[0]?.sourceMap.diagnostics).toEqual(
      expect.arrayContaining([expect.objectContaining({ code })]),
    );
  });

  it("keeps imported cycles and unresolved exports incomplete", async () => {
    for (const importedSource of [
      'import {useLayout as useFeature} from "./layout.js"; export function useLayout() { useFeature(); }',
      'export {useLayout} from "./unresolved.js";',
    ]) {
      const { registrations } = await analyzeHooks({
        file: "src/Panel.tsx",
        source: 'import {useLayout} from "./layout.js"; export function Panel() { useLayout(); }',
        loadImport: async () => ({ file: "src/layout.ts", source: importedSource }),
      });
      expect(registrations[0]?.sourceMap).toMatchObject({
        complete: false,
        diagnostics: [expect.objectContaining({ code: "custom-hook-call" })],
      });
    }
  });

  it("bounds flattened slots, expansion depth and zero-slot repeated calls", async () => {
    const bodies = [
      `function useFeature() { ${Array.from({ length: 101 }, (_, i) => `const ref${i} = useRef(null);`).join(" ")} }`,
      Array.from(
        { length: 18 },
        (_, i) => `function useFeature${i}() { ${i === 17 ? "" : `useFeature${i + 1}();`} }`,
      ).join(" ") + " const useFeature = useFeature0;",
      "function useEmpty() {} function useFeature() { " + "useEmpty();".repeat(101) + " }",
    ];
    for (const body of bodies) {
      const { registrations } = await analyzeHooks({
        file: "src/Panel.tsx",
        source: `import {useRef} from "react"; ${body} export function Panel() { useFeature(); }`,
      });
      expect(registrations[0]?.sourceMap.complete).toBe(false);
      expect(registrations[0]?.sourceMap.hooks.length).toBeLessThanOrEqual(100);
      expect(registrations[0]?.sourceMap.diagnostics).toEqual(
        expect.arrayContaining([expect.objectContaining({ code: "hook-limit-exceeded" })]),
      );
    }
  });
});

describe("Hook source map registry", () => {
  it("associates and freezes maps by component value", () => {
    const registry = createHookSourceMapRegistry();
    const component = (): null => null;
    const sourceMap = {
      displayName: "Panel",
      source: { file: "src/Panel.tsx", line: 1, column: 0 },
      hooks: [],
      diagnostics: [],
      complete: true,
    } as const;

    registry.register(component, sourceMap);
    const resolved = registry.get(component);
    expect(resolved).toEqual(sourceMap);
    expect(Object.isFrozen(resolved)).toBe(true);
    expect(Object.isFrozen(resolved?.hooks)).toBe(true);
    expect(() => registry.register({}, sourceMap)).not.toThrow();
  });
});
