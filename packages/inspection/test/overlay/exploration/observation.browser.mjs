/** Supplied historical positions: accepted metadata, no inferred current hit, terminal withdrawal. */
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const requireTool = createRequire(
  new URL("../../../../../.tools/inspection-development/package.json", import.meta.url),
);
const { chromium, expect } = requireTool("@playwright/test");
const requireUi = createRequire(new URL("../../../../ui/package.json", import.meta.url));
const { build } = requireUi("esbuild");
const bundle = await build({
  entryPoints: [new URL("../../../src/overlay/exploration/adapters.js", import.meta.url).pathname],
  bundle: true,
  write: false,
  format: "esm",
  platform: "browser",
  alias:
    process.env.OVERLAY_EXPLORATION_UI_SOURCE === "1"
      ? { "@dancingai/ui/dom": new URL("../../../../ui/src/dom/index.js", import.meta.url).pathname }
      : {},
});
const browser = await chromium.launch({ headless: true, channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  page.setDefaultTimeout(4000);
  await page.setContent(
    '<main style="position:absolute;left:40px;top:40px;width:200px;height:100px">Subject</main><div id="panel" style="position:absolute;left:500px;top:20px;width:400px"></div>',
  );
  await page.addScriptTag({
    type: "module",
    content: `${bundle.outputFiles[0].text}\nwindow.makeObservation=createBrowserComponentObservationExploration;`,
  });
  await page.waitForFunction(() => window.makeObservation);
  await page.evaluate(() => {
    window.accepted = [];
    window.summaries = 0;
    window.selected = [];
    window.observation = {
      semantics: "association-before-geometry/v1",
      observationId: "original",
      inventory: {
        components: [{ id: "target", displayName: "Target", childCount: 0 }],
        boxes: [
          {
            componentId: "target",
            box: { x: 40, y: 40, width: 200, height: 100 },
            basis: "component-dom",
          },
        ],
        truncated: false,
      },
      observation: {
        startedAt: 100,
        durationMs: 10,
        groups: [
          {
            unitIndex: 0,
            rootGroups: 1,
            association: { startMs: 1, endMs: 2 },
            geometry: { startMs: 3, endMs: 4 },
          },
        ],
      },
      geometry: {
        outcomes: [
          {
            componentId: "target",
            status: "mounted-candidate",
            reason: null,
            roots: { sampled: 1, measured: 1, truncated: false },
            rect: { x: 40, y: 40, width: 200, height: 100 },
          },
        ],
      },
      coverage: {
        initialComponentCount: 1,
        graphTruncated: false,
        targetLimitReached: false,
        unobservedComponents: 0,
        incompleteGroups: 0,
      },
    };
    window.surface = window.makeObservation({
      document,
      container: document.querySelector("#panel"),
      selectedId: "target",
      selectedHighlight: "host",
      readObservation: async () => window.observation,
      readSummary: async (componentId) => {
        window.summaries++;
        return { componentId, state: [], events: [] };
      },
      onObservationChange: (value) => window.accepted.push(value),
      onSelect: (id) => window.selected.push(id),
      cancel() {},
    });
    window.surface.setEnabled(true);
  });
  await page.getByText("位置观察 · 当前归属未知 · 目标缺口 0", { exact: true }).waitFor();
  await expect(page.getByRole("button", { name: "隐藏结构轮廓", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator('[data-dancingai-component-overview] .box')).toHaveCount(1);
  assert.equal(
    await page.evaluate(
      () =>
        window.surface.getObservation() === window.observation &&
        window.accepted.at(-1) === window.observation,
    ),
    true,
  );
  await page.mouse.move(41, 80);
  await page.waitForTimeout(350);
  assert.equal(
    await page.evaluate(() => window.summaries),
    0,
    "Candidate stroke must not infer a current hit",
  );
  await page.locator('[data-tree-node-id="target"] .exploration-name').click();
  assert.deepEqual(
    await page.evaluate(() => window.selected),
    ["target"],
    "Explicit tree selection goes to the host",
  );
  await page.evaluate(() => window.surface.setEnabled(false));
  assert.equal(
    await page.evaluate(
      () => window.surface.getObservation() === undefined && window.accepted.at(-1) === undefined,
    ),
    true,
  );
  await page.evaluate(() => {
    window.surface.dispose();
    window.resolvePending = null;
    window.lateAccepted = [];
    window.pendingSurface = window.makeObservation({
      document,
      container: document.querySelector("#panel"),
      readObservation: () =>
        new Promise((resolve) => {
          window.resolvePending = resolve;
        }),
      readSummary: async (componentId) => ({ componentId, state: [], events: [] }),
      onObservationChange: (value) => {
        if (value) window.lateAccepted.push(value);
      },
      cancel() {},
    });
    window.pendingSurface.setEnabled(true);
    window.pendingSurface.dispose();
    window.resolvePending(window.observation);
  });
  await page.evaluate(() => Promise.resolve());
  assert.equal(await page.evaluate(() => window.pendingSurface.getObservation()), undefined);
  assert.deepEqual(await page.evaluate(() => window.lateAccepted), []);
} finally {
  await browser.close();
}
