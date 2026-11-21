/** @aiPurpose Exercise actual token-entry DOM, persistence, replacement, outages and cancellation. */
// @vitest-environment jsdom
// @vitest-environment-options {"url":"http://localhost:15298"}
import { afterEach, expect, it, vi } from "vitest";
import { createTokenBrowserSource } from "../src/trusted-host/token-browser.js";
import { createClientEntrySource } from "../src/client-entry/generated-source.js";
const binding = {role: "runtime", profile: "durable-v1", projectId: "project", reviewSessionId: "review", origin: "http://localhost:15298"} as const;
const options = {binding, deadlineMs: 15000, tokenStorageOrigin: "https://central.example"};
const key = "dancingai:token:https://central.example:project";
const token = "test-project-token-value";
const cleanups: (() => void)[] = [];
afterEach(() => {cleanups.splice(0).forEach(fn => fn()); vi.useRealTimers();});
function fixture(saved?: string) {
  const win = window;
  document.body.replaceChildren(); localStorage.clear();
  if (saved) win.localStorage.setItem(key, saved);
  const fetcher = vi.fn(async () => new Response(JSON.stringify({ticket: "short-lived", expiresAt: Date.now() + 30000}), {headers: {"content-type": "application/json"}}));
  vi.stubGlobal("fetch", fetcher);
  const access = new Function(createTokenBrowserSource(options) + "\nreturn __dancingaiTokenAccess;")() as {acquire(path: string, id: string, signal: AbortSignal, timeout: number): Promise<unknown>; dispose(): void};
  cleanups.push(() => {access.dispose(); document.body.replaceChildren(); localStorage.clear(); vi.unstubAllGlobals();});
  const start = () => access.acquire("/__dancingai/connection-ticket", "document", new AbortController().signal, 1000);
  const enter = (value: string) => {win.document.querySelector("input")!.value = value; win.document.querySelector("form")!.dispatchEvent(new Event("submit", {bubbles: true, cancelable: true}));};
  const click = (label: string) => {const button = [...win.document.querySelectorAll("button")].find(item => item.textContent === label)!; expect(button).toBeDefined(); button.click();};
  return {win, access, fetcher, start, enter, click};
}
it("waits without a human deadline, persists entered token and reuses it for both roles and reload", async () => {
  vi.useFakeTimers(); const f = fixture(); const pending = f.start();
  await vi.advanceTimersByTimeAsync(60000); expect(f.fetcher).not.toHaveBeenCalled();
  f.enter(token); await pending;
  expect(f.win.localStorage.getItem(key)).toBe(token);
  await f.access.acquire("/__dancingai/client-ticket", "other-document", new AbortController().signal, 1000);
  expect(f.fetcher).toHaveBeenLastCalledWith("/__dancingai/client-ticket", expect.objectContaining({headers: expect.objectContaining({Authorization: `Bearer ${token}`})}));
  expect(f.win.document.body.textContent).not.toContain(token);
  const saved = f.win.localStorage.getItem(key)!; f.access.dispose(); const reload = fixture(saved); await reload.start(); expect(reload.fetcher).toHaveBeenCalledOnce();
});
it("replaces a rejected stored token without reloading", async () => {
  const f = fixture("wrong-stored-token-value");
  f.fetcher.mockResolvedValueOnce(new Response("{}", {status: 403}));
  const pending = f.start();
  await vi.waitFor(() => expect(f.win.document.querySelector("input")).not.toBeNull());
  expect(f.win.localStorage.getItem(key)).toBeNull(); f.enter(token); await pending;
  expect(f.fetcher).toHaveBeenCalledTimes(2); expect(f.win.localStorage.getItem(key)).toBe(token);
});
it("retains valid token on outage and retries only on explicit action", async () => {
  const f = fixture(token); f.fetcher.mockRejectedValueOnce(new Error("offline"));
  const pending = f.start(); await vi.waitFor(() => expect(f.win.document.body.textContent).toContain("重试连接"));
  expect(f.win.localStorage.getItem(key)).toBe(token); expect(f.fetcher).toHaveBeenCalledOnce();
  f.click("重试连接"); await pending; expect(f.fetcher).toHaveBeenCalledTimes(2);
});
it("clears only this project token and cancels an outstanding entry on disposal", async () => {
  const f = fixture(); f.win.localStorage.setItem("unrelated", "keep");
  const pending = f.start(); const rejected = expect(pending).rejects.toThrow("cancelled");
  f.click("清除令牌"); expect(f.win.localStorage.getItem(key)).toBeNull();
  expect(f.win.localStorage.getItem("unrelated")).toBe("keep"); f.access.dispose(); await rejected;
  expect(f.win.document.querySelector("aside")).toBeNull();
});
it("prepares token before Runtime installation and never serializes configured credentials", () => {
  const source = createClientEntrySource({authentication: options, hookSourceMaps: false, styleHints: false, e2eInstallationOracle: false});
  expect(source.indexOf("await __dancingaiAuthenticationLifecycle.prepare()")).toBeLessThan(source.indexOf("const __dancingaiInstallation = installDebugTools"));
  expect(source).not.toContain(token); expect(source).not.toContain("DANCINGAI_TOKEN");
});
