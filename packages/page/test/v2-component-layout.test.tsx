/** @aiPurpose Verify explicit layout lifetime, bounded coverage and stale-response cleanup with the real neutral overlay. */
// @vitest-environment jsdom
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useComponentLayout } from "../src/v2/component-layout.js";
import type { PageV2Scope } from "../src/v2/contracts.js";

vi.mock("@dancingai/inspection/overlay", () => import("../../inspection/src/overlay/index.js"));
let container: HTMLDivElement, root: ReturnType<typeof createRoot>;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  // jsdom has no native top layer; these cases exercise layout lifetime, not popovers.
  const query = Element.prototype.querySelector;
  vi.spyOn(Element.prototype, "querySelector").mockImplementation(function(selector: string) {
    return selector === ":popover-open" ? null : query.call(this, selector);
  });
  container = document.createElement("div"); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
function Harness({ scope, selecting = false }: { scope: PageV2Scope | null; selecting?: boolean }) {
  const layout = useComponentLayout(scope, document, selecting);
  return <button disabled={!layout.available || selecting} aria-pressed={layout.enabled} onClick={layout.toggle}>布局</button>;
}
function fixture(result: unknown = inventory(2)) {
  const request = vi.fn(async () => result);
  const scope = { key: "one", session: { id: "session-one" }, capabilities: ["component-exploration"], isCurrent: () => true, transport: { request } } as unknown as PageV2Scope;
  return { request, scope };
}
function inventory(count: number, truncated = false) {
  return { kind: "inventory", truncated,
    components: Array.from({ length: count }, (_, index) => ({ id: `component-${index}`, useSiteId: `dus_${"a".repeat(32)}`, displayName: `Tiny${index}`, childCount: 0, flags: {}, lastSeenAt: 1 })),
    // Distinct in-viewport ranges prove the drawing bound, rather than coincident wrappers.
    boxes: Array.from({ length: count }, (_, index) => ({ componentId: `component-${index}`, box: { x: 10 + index % 12 * 30, y: 10 + Math.floor(index / 12) * 30, width: 20, height: 20 } })),
  };
}
function overviewHost() { return document.querySelector<HTMLElement>("[data-dancingai-component-overview]"); }
function overview() { return overviewHost()?.shadowRoot; }
async function toggle() { await act(async () => container.querySelector("button")!.click()); }

it("does no eager work, defaults to fresh semantic nodes, and suspends the same surface while picking", async () => {
  const f = fixture();
  await act(async () => root.render(<StrictMode><Harness scope={f.scope} /></StrictMode>));
  expect(f.request).not.toHaveBeenCalled(); expect(overview()).toBeUndefined();
  await toggle();
  expect(f.request).toHaveBeenCalledWith({ method: "get_component_exploration", sessionId: "session-one", params: { kind: "inventory", technical: false } });
  const surface = overviewHost();
  expect(surface).not.toBeNull();
  expect(overview()?.querySelectorAll(".box")).toHaveLength(2);
  await act(async () => root.render(<StrictMode><Harness scope={f.scope} selecting /></StrictMode>));
  expect(overviewHost()).toBe(surface);
  expect(surface!.style.display).toBe("none");
  expect(overview()?.querySelectorAll(".box")).toHaveLength(0);
  expect(f.request).toHaveBeenCalledTimes(1);
  await act(async () => root.render(<StrictMode><Harness scope={f.scope} /></StrictMode>));
  expect(container.querySelector("button")?.getAttribute("aria-pressed")).toBe("true");
  expect(overviewHost()).toBe(surface);
  expect(surface!.style.display).toBe("block");
  expect(f.request).toHaveBeenCalledTimes(2);
  expect(overview()?.querySelectorAll(".box")).toHaveLength(2);
  await toggle();
  expect(overview()).toBeUndefined();
});
it("draws more than the former 100 limit and tells the user when reads were truncated", async () => {
  const f = fixture(inventory(120, true));
  await act(async () => root.render(<Harness scope={f.scope} />)); await toggle();
  expect(overview()?.querySelectorAll(".box:not([data-coincident])")).toHaveLength(120);
  expect(overview()?.textContent).toContain("读取已截断");
  await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
  expect(overview()).toBeUndefined();
});
it("does not recreate a surface from a late reply after scope withdrawal or rebind", async () => {
  let resolve!: (value: unknown) => void;
  const f = fixture(); f.request.mockImplementation(() => new Promise(done => { resolve = done; }));
  await act(async () => root.render(<Harness scope={f.scope} />)); await toggle();
  await act(async () => root.render(<Harness scope={null} />));
  await act(async () => resolve(inventory(2)));
  expect(overview()).toBeUndefined();
  await act(async () => root.render(<Harness scope={{ ...f.scope, key: "two" }} />));
  expect(f.request).toHaveBeenCalledTimes(1); expect(overview()).toBeUndefined();
});
it("rejects invalid geometry and exposes unavailable capability without making requests", async () => {
  const f = fixture({ ...inventory(1), boxes: [{ componentId: "missing", box: { x: 0, y: 0, width: 20, height: 20 } }] });
  await act(async () => root.render(<Harness scope={f.scope} />)); await toggle();
  expect(overview()?.textContent).toContain("组件读取暂不可用");
  expect(overview()?.querySelectorAll(".box")).toHaveLength(0);
  await act(async () => root.render(<Harness scope={{ ...f.scope, capabilities: [] }} />));
  expect(overview()).toBeUndefined(); expect(container.querySelector("button")?.disabled).toBe(true);
  expect(f.request).toHaveBeenCalledTimes(1);
});
