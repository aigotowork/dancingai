/** @aiPurpose Verify independent layout and immediate picking with actual page DOM, Runtime RPC and business clicks. */
import assert from "node:assert/strict";
import { join } from "node:path";
import { writeFile } from "node:fs/promises";
import { createBrowserDevtoolsTransport } from "../../api/dist/inspection/transport/index.js";

export async function installSelectionLayoutProbe(page) {
  await page.addInitScript(() => {
    globalThis.pickProbe = { requests: [], measurements: [], samples: [], started: 0 };
    const OriginalSocket = globalThis.WebSocket;
    globalThis.WebSocket = class extends OriginalSocket {
      constructor(...args) {
        super(...args);
        this.addEventListener("message", event => {
          try { const data = JSON.parse(event.data); if (data.type === "request") pickProbe.requests.push(data.method); } catch {}
        });
      }
    };
    const rect = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function () {
      if (this.closest("main")) pickProbe.measurements.push(this.localName);
      return rect.call(this);
    };
    document.addEventListener("pointermove", event => {
      if (event.target.closest?.("article")) pickProbe.started = performance.now();
    }, true);
  });
}

export async function verifySelectionLayout({ page, session, port, evidenceDir }) {
  const v = css => page.locator(`v2=${css}`);
  const overview = page.locator("[data-dancingai-component-overview]");
  const transport = createBrowserDevtoolsTransport({ url: `ws://127.0.0.1:${port}/client` });
  await transport.connect();
  try {
    // Initial enabled inputs precede async default-draft admission. Wait for the
    // host's selection completion/focus before borrowing Inspect from outside it.
    await page.waitForFunction(() => globalThis.inspectionClosedRoots.some(root =>
      root.querySelector('.dv-shell') && root.activeElement?.getAttribute('aria-label') === '反馈正文'));
    await v('[aria-label="收起面板"]').click();
    await page.evaluate(() => { pickProbe.requests = []; pickProbe.measurements = []; });
    await transport.request({ method: "overlay.set_inspect_mode", sessionId: session.id, params: { enabled: true } });
    assert.equal(await overview.count(), 0, "Inspect creates no global overview");
    const entryMeasurements = await page.evaluate(() => pickProbe.measurements.length);
    assert.equal(entryMeasurements, 0, "Inspect entry measures no business DOM");
    await page.evaluate(() => {
      const root = document.querySelector("[data-dancingai-overlay-root]").shadowRoot;
      new MutationObserver(() => {
        if (!pickProbe.started) return;
        const boxes = [...root.querySelectorAll('[data-dancingai-overlay-box="component"]')];
        if (!boxes.length) return;
        pickProbe.samples.push({ elapsedMs: performance.now() - pickProbe.started,
          ids: [...new Set(boxes.map(box => box.dataset.dancingaiComponentId))], boxes: boxes.length });
        pickProbe.started = 0;
      }).observe(root, { childList: true, subtree: true, attributes: true });
    });
    for (const index of [0, 1]) {
      const box = await page.locator("article").nth(index).boundingBox();
      await page.mouse.move(box.x + 30, box.y + 30);
      await page.waitForFunction(count => pickProbe.samples.length >= count, index + 1);
      const sample = await page.evaluate(() => pickProbe.samples.at(-1));
      assert.equal(sample.ids.length, 1, "Hover draws one component identity");
      assert(sample.elapsedMs < 250, `No former 300ms delay: ${JSON.stringify(sample)}`);
    }
    const samples = await page.evaluate(() => pickProbe.samples);
    assert.notEqual(samples[0].ids[0], samples[1].ids[0], "Pointer picks the actual instance");
    assert.equal(await page.evaluate(() => pickProbe.requests.filter(method => method === "get_component_exploration").length), 0);
    await page.screenshot({ path: join(evidenceDir, "00-hover-only.png") });
    await v('[aria-label="展开面板"]').hover();
    await page.waitForFunction(() => !document.querySelector("[data-dancingai-overlay-root]")?.shadowRoot.querySelector('[data-dancingai-overlay-box="component"]'));
    await transport.request({ method: "overlay.set_inspect_mode", sessionId: session.id, params: { enabled: false } });
    await v('[aria-label="组件布局"]').click();
    await overview.locator(".box").first().waitFor();
    const layoutBoxes = await overview.locator(".box").count();
    assert(layoutBoxes >= 3, `Observed App and two OrderCards: ${layoutBoxes}`);
    assert.match(await overview.locator(".bar").innerText(), /全部已读取节点/);
    await page.getByRole("button", { name: "处理订单 0" }).first().click();
    await page.getByRole("button", { name: "处理订单 1" }).waitFor();
    await overview.locator(".box").first().waitFor();
    // Playwright's caret-hiding stylesheet invalidates the observed page geometry.
    // Capture the compositor directly so the witness does not change its subject.
    const cdp = await page.context().newCDPSession(page);
    try {
      await overview.locator(".box").first().waitFor();
      const shot = await cdp.send("Page.captureScreenshot", { format: "png" });
      await writeFile(join(evidenceDir, "00-layout.png"), Buffer.from(shot.data, "base64"));
    } finally { await cdp.detach(); }
    await v('[title="选择对象 (S)"]').click();
    await v(".dv-selection-note").waitFor();
    assert.equal(await overview.count(), 0, "Picking synchronously removes layout");
    await page.getByRole("button", { name: "处理订单 1" }).click();
    await v(".dv-selection-note").waitFor({ state: "detached" });
    assert.equal(await page.getByRole("button", { name: "处理订单 1" }).count(), 1, "Pick blocks business click");
    await v('[aria-label="组件布局"]').click();
    await overview.locator(".box").first().waitFor();
    await page.keyboard.press("Escape");
    await overview.waitFor({ state: "detached" });
    // Re-enter with the original fixture's empty draft/business count for the full v2 suite.
    await page.reload();
    await v('textarea[aria-label="反馈正文"]').waitFor();
    await page.waitForFunction(() => globalThis.inspectionClosedRoots.some(root => root.querySelector('textarea[aria-label="反馈正文"]')?.disabled === false));
    assert.equal(await overview.count(), 0, "Layout is not persisted across reload");
    return { scene: "selection-layout", entryMeasurements, samples, layoutBoxes,
      pickingReadsInventory: false, layoutPreservesBusinessClicks: true, pickingBlocksBusinessClicks: true,
      toolHoverClearsFrame: true, layoutEndsOnPickAndEscape: true, layoutNotPersisted: true };
  } finally { transport.dispose(); }
}
