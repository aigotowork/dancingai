/** Actual isolated MV3 readonly UI with a disclosed native adapter to production framed Node. */
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { fixture, configuration, hashes } from "./fixture.mjs";
const { chromium, expect } = createRequire(new URL("../../../browser/package.json", import.meta.url))(
  "@playwright/test",
);
const candidate = resolve(process.argv[2]),
  evidence = resolve(process.argv[3]);
await mkdir(evidence, { recursive: true });
const f = await fixture("sqlite", process.env.NATIVE_RECOVERY_MAIN);
let context, page;
const report = {
  kind: "isolated-Chrome-MV3-readonly-v2-disclosed-stdio-adapter",
  installedLookup: "not-tested",
  candidate,
  checkpoints: [],
};
try {
  const before = await hashes(f.root);
  context = await chromium.launchPersistentContext(join(f.root, "chrome"), {
    executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: false,
    viewport: { width: 1100, height: 900 },
    args: ["--enable-unsafe-extension-debugging", "--disable-background-networking"],
    ignoreDefaultArgs: ["--disable-extensions"],
  });
  const cdp = await context.browser().newBrowserCDPSession(),
    extension = await cdp.send("Extensions.loadUnpacked", { path: candidate });
  assert.equal(extension.id, configuration.extensionId);
  page = await context.newPage();
  const ports = new Map();
  let next = 0;
  await page.exposeBinding("__nativeTest", async (_, op, arg) => {
    if (op === "connect") {
      const id = ++next,
        c = f.start();
      ports.set(id, c);
      c.port.onMessage.addListener(
        (packet) =>
          void page
            .evaluate(({ id, packet }) => globalThis.__nativeDeliver(id, packet), { id, packet })
            .catch(() => {}),
      );
      c.port.onDisconnect.addListener(
        () => void page.evaluate((id) => globalThis.__nativeDisconnected(id), id).catch(() => {}),
      );
      return id;
    }
    if (op === "send") ports.get(arg.id).port.postMessage(arg.packet);
    if (op === "disconnect") ports.get(arg)?.port.disconnect();
  });
  await page.addInitScript(() => {
    const ports = new Map(),
      event = () => {
        const s = new Set();
        return {
          addListener: (f) => s.add(f),
          removeListener: (f) => s.delete(f),
          emit: (v) => {
            for (const f of s) f(v);
          },
        };
      };
    globalThis.__nativeDeliver = (id, p) => ports.get(id)?.onMessage.emit(p);
    globalThis.__nativeDisconnected = (id) => ports.get(id)?.onDisconnect.emit();
    chrome.runtime.connectNative = () => {
      const onMessage = event(),
        onDisconnect = event(),
        ready = globalThis.__nativeTest("connect").then((id) => {
          ports.set(id, { onMessage, onDisconnect });
          return id;
        });
      return {
        onMessage,
        onDisconnect,
        postMessage: (p) => void ready.then((id) => globalThis.__nativeTest("send", { id, packet: p })),
        disconnect: () => void ready.then((id) => globalThis.__nativeTest("disconnect", id)),
      };
    };
  });
  await page.goto(`chrome-extension://${extension.id}/extension/legacy-recovery.html`);
  await page.locator("#discover").click();
  await expect(page.locator("#profiles option")).toHaveCount(1);
  await page.locator("#connect").click();
  await expect(page.locator("#pending")).toBeEnabled();
  await page.locator("#operation").selectOption("review");
  await page.locator("#pending").click();
  await expect(page.locator("#result")).toContainText(f.reference);
  await page.locator("#reference").fill(f.reference);
  await page.locator("#recover").click();
  await expect(page.locator("#result")).toContainText("recorded");
  await expect(page.locator("#result")).toContainText("dispatched");
  await page.screenshot({ path: join(evidence, "original-observation.png"), fullPage: true });
  const text = await page.locator("#result").textContent();
  const result = JSON.parse(text);
  assert.equal(result.value.record.inspection.outcome, undefined);
  assert.equal(result.value.provider.state, "recorded");
  report.checkpoints.push({ url: page.url(), dom: await page.locator("main").ariaSnapshot(), state: result });
  await page.locator("#close").click();
  await expect(page.locator("#result")).toContainText("true");
  await context.close();
  context = undefined;
  for (const c of f.children) assert.equal((await c.exited).code, 0);
  const after = await hashes(f.root);
  for (const [p, digest] of Object.entries(before)) assert.equal(after[p], digest, p);
  report.originalCopiesUnchanged = true;
  report.result = "passed";
} catch (error) {
  report.result = "failed";
  report.error = String(error.stack ?? error);
  process.exitCode = 1;
  await page?.screenshot({ path: join(evidence, "failed.png"), fullPage: true }).catch(() => {});
} finally {
  await context?.close();
  await f.close();
  report.processes = await Promise.all(f.children.map((c) => c.exited));
  report.cleanup = "Owned Chrome/profile/Node children/copies removed";
  await writeFile(join(evidence, "browser.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
}
