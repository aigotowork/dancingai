import { expect, it } from "vitest";
import {
  type ComponentDetailResult,
  isComponentExplorationParams,
  isComponentExplorationResult,
} from "../../../src/protocol/index.js";

const params = { kind: "detail", componentId: "component_selected" } as const;
const detail = (): ComponentDetailResult => ({
  ...params,
  capturedAt: 1,
  props: { status: "found", value: { title: "Selected", children: { $type: "max-depth" } } },
  dom: {
    status: "found",
    value: {
      roots: [{ tag: "section", role: "region", name: "Selected", text: "Direct content" }],
      truncated: false,
      gaps: [],
    },
  },
});

it("correlates independent detail lanes with exact mounted identity and no caller-supplied authority", () => {
  expect(isComponentExplorationParams(params)).toBe(true);
  expect(isComponentExplorationParams({ ...params, document: {} })).toBe(false);
  expect(isComponentExplorationResult(detail(), params)).toBe(true);
  expect(
    isComponentExplorationResult({ ...detail(), componentId: "component_other" }, params),
  ).toBe(false);
  expect(
    isComponentExplorationResult(
      { ...detail(), props: { status: "unavailable", reason: "unsupported/props" } },
      params,
    ),
  ).toBe(true);
  expect(
    isComponentExplorationResult(
      { ...detail(), dom: { status: "unavailable", reason: "dom-root-not-found" } },
      params,
    ),
  ).toBe(true);
});

it("rejects unbounded, missing, cyclic and executable detail values without throwing", () => {
  const cyclic: Record<string, unknown> = {};
  cyclic.self = cyclic;
  for (const props of [
    { status: "found" },
    { status: "found", value: cyclic },
    { status: "found", value: () => {} },
    { status: "found", value: "x".repeat(32_769) },
    { status: "unavailable", reason: "x".repeat(257) },
  ]) {
    expect(isComponentExplorationResult({ ...detail(), props }, params)).toBe(false);
  }
  const value = detail();
  if (value.dom.status === "found") value.dom.value.roots[0]!.text = "x".repeat(4001);
  expect(isComponentExplorationResult(value, params)).toBe(false);
});
