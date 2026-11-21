import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({
  resolve(specifier, context, next) {
    const r = next(specifier, context);
    if (
      /feedback-native\/dist\/(?:actions\/|session\.js|contracts\.js|native\/(?:host|configuration|main)\.js)/.test(
        r.url,
      ) ||
      /(?:feedback\/application|@harness\/feedback)\/dist\/(?:application|journal|node\/|index\.js)/.test(r.url)
    )
      throw Error("Old native writer import: " + r.url);
    return r;
  },
});
test("default public Native entries expose current files and independent readonly recovery", async () => {
  const browser = await import("../../dist/browser.js"),
    node = await import("@dancingai/feedback-native/node");
  assert.equal(typeof browser.createBrowserFileHostPort, "function");
  assert.equal(typeof browser.createBrowserRecoveryPort, "function");
  assert.equal(browser.createBrowserProjectHostPort, undefined);
  assert.equal(node.serveNativeProject, undefined);
  assert.equal(typeof node.serveNativeFiles, "function");
  assert.equal(typeof node.serveNativeRecovery, "function");
  assert.match(import.meta.resolve("@dancingai/feedback-native/stdio"), /\/current\/main.js$/);
});
