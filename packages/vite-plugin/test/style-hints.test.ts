import { describe, expect, it } from "vitest";
import { analyzeStyleHints } from "../src/styles/analyze-style-hints.js";
import { createStyleHintRegistry } from "../src/styles/virtual-source.js";
import { analyzeJsx } from "../src/transform/analyze-jsx.js";

const FILE = "src/Button.tsx";

function analyze(source: string) {
  const jsx = analyzeJsx({
    file: FILE,
    source,
    includeMeta: true,
    isEligibleComponent: () => true,
    isExcludedComponent: () => false,
  });
  return analyzeStyleHints({ file: FILE, source, useSites: jsx.useSites });
}

describe("style hint analysis", () => {
  it("extracts direct and composed Tailwind utilities", () => {
    const result = analyze(`
      import { clsx } from "clsx";
      export const view = <Panel className="p-4 gap-2" />;
      export const composed = <Panel className={clsx("text-sm", ["font-bold"], { underline: true })} />;
      export const binary = <Panel className={"leading-" + "6"} />;
    `);
    const hints = result.useSites.flatMap((site) => site.hints);
    expect(hints.filter((hint) => hint.kind === "tailwind").map((hint) => hint.className)).toEqual([
      "p-4",
      "gap-2",
      "text-sm",
      "font-bold",
      "underline",
      "leading-6",
    ]);
    expect(hints.every((hint) => hint.source?.file === FILE && hint.source.line > 0)).toBe(true);
  });

  it("extracts CSS Module local names from default and namespace imports", () => {
    const result = analyze(`
      import styles, * as ns from "./Button.module.css";
      export const view = <Panel className={styles.button} />;
      export const other = <Panel className={ns["active"]} />;
    `);
    expect(result.useSites.flatMap((site) => site.hints)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "css-module",
          className: "button",
          moduleName: "./Button.module.css",
        }),
        expect.objectContaining({
          kind: "css-module",
          className: "active",
          moduleName: "./Button.module.css",
        }),
      ]),
    );
  });

  it("omits dynamic expressions and bounds hints", () => {
    const classes = Array.from({ length: 80 }, (_, index) => `u-${index}`).join(" ");
    const result = analyze(`
      const dynamic = getClasses();
      export const view = <Panel className={dynamic} />;
      export const bounded = <Panel className="${classes}" />;
    `);
    expect(result.useSites[0]?.hints).toEqual([]);
    expect(result.diagnostics.some((diagnostic) => diagnostic.code === "DYNAMIC_CLASS_NAME")).toBe(
      true,
    );
    expect(result.useSites[1]?.hints).toHaveLength(64);
    expect(result.diagnostics.some((diagnostic) => diagnostic.code === "STYLE_HINT_LIMIT")).toBe(
      true,
    );
  });
});

describe("style hint registry", () => {
  it("replaces modules atomically, coalesces unchanged payloads, and removes stale hints", () => {
    const registry = createStyleHintRegistry();
    const updates: number[] = [];
    registry.subscribe((snapshot) => updates.push(snapshot.generation));
    registry.register({
      moduleId: "src/Button.tsx",
      moduleRevision: "one",
      useSites: [{ useSiteId: "dus_button", hints: [{ kind: "tailwind", className: "p-4" }] }],
    });
    registry.register({
      moduleId: "src/Button.tsx",
      moduleRevision: "one",
      useSites: [{ useSiteId: "dus_button", hints: [{ kind: "tailwind", className: "p-4" }] }],
    });
    expect(registry.getStyleSourceHints("dus_button")).toEqual([
      expect.objectContaining({ className: "p-4" }),
    ]);
    registry.register({
      moduleId: "src/Button.tsx",
      moduleRevision: "two",
      useSites: [{ useSiteId: "dus_button", hints: [{ kind: "tailwind", className: "gap-2" }] }],
    });
    expect(registry.getStyleSourceHints("dus_button")).toEqual([
      expect.objectContaining({ className: "gap-2" }),
    ]);
    registry.remove("src/Button.tsx");
    expect(registry.getStyleSourceHints("dus_button")).toEqual([]);
    expect(updates).toEqual([1, 2, 3]);
  });
});
