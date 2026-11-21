/** @aiPurpose Exercise deferred framework Page startup, expiry and disposal using generated browser code. */
import { afterEach, expect, it, vi } from "vitest";
import { createClientEntrySource } from "../src/client-entry/generated-source.js";

afterEach(() => vi.useRealTimers());
function fixture() {
  const source = createClientEntrySource({deferPageHost: true, reviewPageHostEntry: "/host.ts", hookSourceMaps: false, styleHints: false, e2eInstallationOracle: false});
  const begin = source.indexOf("let __dancingaiFrameworkPageStarted");
  // No authentication or providers in this fixture: the deferred export ends the generated module.
  const program = source.slice(begin).replace("export async function", "async function")
    .replace('await import("/host.ts")', "await load()").replaceAll("import.meta.hot", "hot");
  const state = {loads: 0, mounts: 0, disposed: false, global: {} as {__VINEXT_RSC_BOOTSTRAP_STATE__?: string}};
  const run = new Function("globalThis", "load", "mount", `
    let __dancingaiEntryDisposed = false, __dancingaiPageHostGeneration = 0, __dancingaiReviewPageHostLease;
    const __dancingaiReviewPageHostSearch = '?dancingai=true', hot = undefined;
    const isClientReviewPageHostActivation = () => true;
    const __dancingaiClosePageHost = () => {};
    const __dancingaiInstallation = {openReviewPageHost: ({mount: start}) => start({})};
    const __dancingaiDisposeEntry = () => {__dancingaiEntryDisposed = true;};
    ${program}
    return {start: startFrameworkPageHost, dispose: __dancingaiDisposeEntry, disposed: () => __dancingaiEntryDisposed};
  `)(state.global, async () => {state.loads++; return {default: () => {state.mounts++;}};}) as {start: (app: boolean) => Promise<void>; dispose(): void; disposed(): boolean};
  return {state, ...run};
}

it("does not evaluate Page before asynchronous document hydration and mounts once afterward", async () => {
  vi.useFakeTimers(); const f = fixture(); const pending = f.start(true);
  await vi.advanceTimersByTimeAsync(100); expect(f.state.loads).toBe(0);
  f.state.global.__VINEXT_RSC_BOOTSTRAP_STATE__ = "hydrated";
  await vi.advanceTimersByTimeAsync(25); await pending; await f.start(true);
  expect(f.state.loads).toBe(1); expect(f.state.mounts).toBe(1);
});
it("cancels pending Page startup on disposal", async () => {
  vi.useFakeTimers(); const f = fixture(); const pending = f.start(true);
  f.dispose(); await vi.advanceTimersByTimeAsync(25); await pending;
  expect(f.state.loads).toBe(0);
});
it("bounds unsupported or failed framework bootstrap and releases the owned entry", async () => {
  vi.useFakeTimers(); const f = fixture();
  const rejected = expect(f.start(true)).rejects.toThrow("vinext document bootstrap");
  await vi.advanceTimersByTimeAsync(15000); await rejected;
  expect(f.disposed()).toBe(true); expect(f.state.loads).toBe(0);
});
it("does not require the App Router marker for a Pages Router entry", async () => {
  const f = fixture(); await f.start(false); expect(f.state.mounts).toBe(1);
});
