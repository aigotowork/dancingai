// @vitest-environment node
/** Discovery uses native fetch/abort objects; the finite Document comes from jsdom. */
import { JSDOM } from "jsdom";
import { afterEach, expect, it, vi } from "vitest";
import { mountLocalFeedbackService } from "../src/service-feedback/local/index.js";
import type { InspectionFeedbackServiceOptions, InspectionServiceState } from "../src/local/index.js";

const cleanups: Array<() => void> = [];
afterEach(() => { for (const cleanup of cleanups.splice(0).reverse()) cleanup(); });

function setup(fetcher: typeof fetch, options: InspectionFeedbackServiceOptions = {}) {
  const dom = new JSDOM("<!doctype html><body>", { url: "https://feedback.test/app" });
  const { document } = dom.window;
  const states: InspectionServiceState[] = [], lifetime = new AbortController();
  const editor = vi.fn(async () => null);
  const mount = mountLocalFeedbackService({ document, signal: lifetime.signal, editor, guardSwitch: () => () => {} }, {
    autoConnect: false, fetch: fetcher, onStateChange: (state) => states.push(state), ...options,
  });
  cleanups.push(() => { lifetime.abort(); mount.dispose(); dom.window.close(); });
  return { states, document, editor, mount };
}
const descriptor = (endpoint: string) => ({ protocol: "feedback-service/v5", endpoint, profile: "feedback-only", server: { id: "server", name: "Server" }, capabilities: { feedback: true, context: true, inspection: false, observeCurrent: false } });

it("locates once without rendering controls or acquiring an editor", async () => {
  const calls: string[] = [];
  const ui = setup(async (input) => {
    const request = input as Request;
    calls.push(request.url);
    return request.url.endsWith("/.well-known/inspection") ? new Response(null, { status: 404 }) : Response.json(descriptor("https://feedback.test/_inspection/"));
  });
  await vi.waitFor(() => expect(ui.states.at(-1)?.state).toBe("found"));
  expect(calls).toEqual(["https://feedback.test/.well-known/inspection", "https://feedback.test/_inspection/service.json"]);
  expect(ui.document.body.childElementCount).toBe(0);
  expect(ui.editor).not.toHaveBeenCalled();
  expect(ui.mount.isConnected()).toBe(false);
});

it.each([401, 403])("reports HTTP %s without a settings surface", async (status) => {
  const calls: string[] = [];
  const ui = setup(async (input) => { calls.push((input as Request).url); return new Response("Sign in", { status }); }, { endpoint: "https://feedback.test/team/" });
  await vi.waitFor(() => expect(ui.states.at(-1)?.state).toBe("unauthorized"));
  expect(calls).toEqual(["https://feedback.test/team/service.json"]);
  expect(ui.document.body.textContent).toBe("");
});

it("rejects an incompatible locator without probing a guessed service", async () => {
  const calls: string[] = [];
  const ui = setup(async (input) => { calls.push((input as Request).url); return Response.json({ protocol: "wrong/v1", endpoints: [] }); });
  await vi.waitFor(() => expect(ui.states.at(-1)?.state).toBe("incompatible"));
  expect(calls).toEqual(["https://feedback.test/.well-known/inspection"]);
});

it("leaves ambiguous service selection to the host's explicit endpoint configuration", async () => {
  const calls: string[] = [], endpoints = ["https://feedback.test/a/", "https://feedback.test/b/"];
  const ui = setup(async (input) => { calls.push((input as Request).url); return Response.json({ protocol: "inspection-locator/v1", endpoints }); });
  await vi.waitFor(() => expect(ui.states.at(-1)).toEqual({ state: "selection-required", endpoints }));
  expect(calls).toEqual(["https://feedback.test/.well-known/inspection"]);
  expect(ui.document.body.childElementCount).toBe(0);
});
