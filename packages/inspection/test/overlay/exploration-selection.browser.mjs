/** Focused actual-Chrome fixture for host-confirmed selection entering a fresh supplied graph. */
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";

const requireTool = createRequire(
  new URL("../../../../.tools/inspection-development/package.json", import.meta.url),
);
const { chromium } = requireTool("@playwright/test");
const requireUi = createRequire(new URL("../../../ui/package.json", import.meta.url));
const { build } = requireUi("esbuild");
const uiSource = process.env.OVERLAY_EXPLORATION_UI_SOURCE === "1";
const bundle = await build({
  entryPoints: [new URL("../../src/overlay/exploration/adapters.js", import.meta.url).pathname],
  bundle: true,
  write: false,
  format: "esm",
  platform: "browser",
  alias: uiSource
    ? { "@dancingai/ui/dom": new URL("../../../ui/src/dom/index.js", import.meta.url).pathname }
    : {},
});
const evidence = new URL(`../.local/exploration-selection-${Date.now()}/`, import.meta.url);
await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ headless: true, channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 780, height: 560 } });
page.setDefaultTimeout(4000);
const checkpoints = [];
try {
  await page.setContent(
    "<main>Isolated supplied-graph fixture; no application capture or storage.</main>",
  );
  await page.addScriptTag({
    type: "module",
    content: `${bundle.outputFiles[0].text}\nwindow.facades={component:createBrowserComponentExploration,structure:createBrowserStructureExploration};`,
  });
  await page.waitForFunction(() => window.facades);
  for (const kind of ["component", "structure"]) {
    await page.evaluate((kind) => {
      const panel = document.createElement("section");
      panel.id = "selection-panel";
      panel.style.cssText = "width:620px";
      document.body.append(panel);
      window.providerSelected = "left-leaf";
      window.branchLeaf = false;
      window.reads = [];
      window.focuses = [];
      window.pendingReads = [];
      window.holdRead = false;
      const base = [
        { id: "left", label: "Left" },
        { id: "left-child", parentId: "left", label: "Left child" },
        { id: "left-leaf", parentId: "left-child", label: "Left leaf" },
        { id: "right", label: "Right" },
        { id: "right-child", parentId: "right", label: "Right child" },
        ...Array.from({ length: 18 }, (_, i) => ({
          id: `item-${i}`,
          parentId: "right-child",
          label: `Item ${i}`,
        })),
      ];
      function supplied(selected) {
        const nodes = [
          ...base.filter((node) => !window.branchLeaf || node.parentId !== "right-child"),
          ...(selected === "picked-wrapper"
            ? [{ id: selected, parentId: "right-child", label: "Picked wrapper" }]
            : []),
        ];
        return kind === "component"
          ? {
              components: nodes.map((node) => ({
                ...node,
                displayName: node.label,
                childCount: nodes.filter((child) => child.parentId === node.id).length,
                ...(node.id === "picked-wrapper" ? {} : { meta: { role: "layout" } }),
              })),
              boxes: [],
              truncated: false,
            }
          : {
              basis: "dom-derived",
              capturedAt: new Date().toISOString(),
              truncated: false,
              gaps: [],
              nodes: nodes.map((node) => ({ ...node, provenance: "dom-derived" })),
            };
      }
      function read(technical) {
        const selected = window.providerSelected;
        window.reads.push({ technical, selected });
        const result = supplied(selected);
        if (window.holdRead)
          return new Promise((resolve) => window.pendingReads.push({ resolve, result }));
        return Promise.resolve(result);
      }
      const options = {
        document,
        container: panel,
        selectedId: "left-leaf",
        initialFocusId: "left",
        onFocus: (id) => window.focuses.push(id),
        cancel() {},
      };
      window.explorer =
        kind === "component"
          ? window.facades.component({
              ...options,
              readInventory: read,
              readSummary: async (id) => ({ componentId: id, state: [], events: [] }),
            })
          : window.facades.structure({ ...options, readStructure: read });
      window.explorer.setEnabled(true);
    }, kind);
    const section = page.locator("#selection-panel [data-dancingai-exploration-section]");
    await section.locator('[data-tree-node-id="left-leaf"][data-selected="true"]').waitFor();
    await section.getByRole("button", { name: "深度 +", exact: true }).click();
    await section.getByRole("button", { name: "深度 +", exact: true }).click();
    assert.match(await section.locator(".exploration-toolbar strong").innerText(), /3/);
    await page.evaluate(() => {
      window.providerSelected = "picked-wrapper";
      window.explorer.setSelected("picked-wrapper");
      window.explorer.setSelected("picked-wrapper");
    });
    await page.waitForFunction(() => window.reads.length === 2);
    const picked = section.locator('[data-tree-node-id="picked-wrapper"][data-selected="true"]');
    await picked.waitFor();
    const completeRows = await section.locator("[data-tree-node-id]").count();
    assert.equal(completeRows, 24, "selected ancestry exposes the complete supplied expanded tree");
    assert.equal(
      await section.locator("button.exploration-actions").count(),
      completeRows,
      "all rows keep discoverable actions",
    );
    assert.equal(
      await section.locator('[role="menu"]').count(),
      0,
      "selection/reveal alone does not prepare every hidden menu",
    );
    assert.equal(
      await picked.locator("button:not(.exploration-actions)[aria-expanded]").count(),
      0,
      "new selected leaf has no hidden expand control",
    );
    await page.waitForFunction(() => {
      const row = document.querySelector('[data-tree-node-id="picked-wrapper"]'),
        tree = document.querySelector(".exploration-tree");
      if (!row || !tree) return false;
      const r = row.getBoundingClientRect(),
        t = tree.getBoundingClientRect();
      return r.top >= t.top && r.bottom <= t.bottom + 1;
    });
    assert.equal(await section.locator(".exploration-breadcrumbs button").count(), 1);
    assert.equal(await section.locator('[data-tree-node-id="left-leaf"]').count(), 1);
    assert.equal(
      await section
        .getByRole("button", { name: "显示全部节点", exact: true })
        .getAttribute("aria-pressed"),
      "false",
    );
    assert.match(await section.locator(".exploration-toolbar strong").innerText(), /3/);
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 400)));
    assert.deepEqual(await page.evaluate(() => window.reads), [
      { technical: false, selected: "left-leaf" },
      { technical: false, selected: "picked-wrapper" },
    ]);
    checkpoints.push(
      await picked.evaluate(
        (row, kind) => ({
          kind,
          selected: row.dataset.treeNodeId,
          row: row.getBoundingClientRect().toJSON(),
          tree: row.closest(".exploration-tree").getBoundingClientRect().toJSON(),
          depth: document.querySelector(".exploration-toolbar strong").textContent,
          reads: window.reads.slice(),
          focuses: window.focuses.slice(),
        }),
        kind,
      ),
    );
    await page.screenshot({ path: new URL(`${kind}-picked-wrapper.png`, evidence).pathname });
    await section.getByRole("button", { name: "全部深度", exact: true }).click();
    await page.evaluate(() => {
      window.explorer.focus("right");
      window.providerSelected = "left-leaf";
      window.explorer.setSelected("left-leaf");
    });
    await section.locator('[data-tree-node-id="left-leaf"][data-selected="true"]').waitFor();
    assert.equal(await section.locator(".exploration-breadcrumbs button").count(), 1);
    assert.equal(
      await section
        .getByRole("button", { name: "全部深度", exact: true })
        .getAttribute("aria-pressed"),
      "true",
    );
    assert.equal(await page.evaluate(() => window.reads.length), 2);
    // A supplied omission gets one read, never an invented row or an automatic retry loop.
    await page.evaluate(() => {
      window.providerSelected = "absent";
      window.explorer.setSelected("absent");
    });
    await page.waitForFunction(() => window.reads.length === 3);
    await page.evaluate(() => {
      window.explorer.setSelected("absent");
      window.explorer.setSelected("absent");
    });
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 400)));
    assert.equal(await page.evaluate(() => window.reads.length), 3);
    assert.equal(await section.locator('[data-selected="true"]').count(), 0);
    // A change to an already-known ID while the old selected projection is in flight invalidates it.
    await page.evaluate(() => {
      window.holdRead = true;
      window.providerSelected = "picked-wrapper";
      window.explorer.setSelected("picked-wrapper");
    });
    await page.waitForFunction(() => window.pendingReads.length === 1);
    await page.evaluate(() => {
      window.providerSelected = "left-leaf";
      window.explorer.setSelected("left-leaf");
      window.holdRead = false;
      window.pendingReads[0].resolve(window.pendingReads[0].result);
    });
    await page.waitForFunction(() => window.reads.length === 5);
    await section.locator('[data-tree-node-id="left-leaf"][data-selected="true"]').waitFor();
    assert.equal(await section.locator('[data-tree-node-id="picked-wrapper"]').count(), 0);
    // A surviving branch can become a leaf and regain children without replacing its control.
    const branch = section.locator('[data-tree-node-id="right-child"]');
    const branchExpand = branch.locator("button:not(.exploration-actions)[aria-expanded]");
    await branchExpand.waitFor();
    await branch.evaluate((row) => {
      window.branchOriginal = {
        row,
        expand: row.querySelector("button:not(.exploration-actions)[aria-expanded]"),
      };
    });
    await page.evaluate(() => {
      window.branchLeaf = true;
      document.querySelector("main").setAttribute("data-row-phase", "leaf");
    });
    await branchExpand.waitFor({ state: "hidden" });
    assert.equal(
      await branch.evaluate(
        (row) =>
          row === window.branchOriginal.row &&
          row.querySelector("button:not(.exploration-actions)[aria-expanded]") ===
            window.branchOriginal.expand,
      ),
      true,
    );
    assert.equal(await section.locator("[data-tree-node-id]").count(), 5);
    await page.evaluate(() => {
      window.branchLeaf = false;
      document.querySelector("main").setAttribute("data-row-phase", "branch");
    });
    await branchExpand.waitFor();
    assert.equal(
      await branch.evaluate(
        (row) =>
          row === window.branchOriginal.row &&
          row.querySelector("button:not(.exploration-actions)[aria-expanded]") ===
            window.branchOriginal.expand,
      ),
      true,
    );
    assert.equal(await section.locator("[data-tree-node-id]").count(), 23);
    assert.equal(
      await section.locator('[data-selected="true"]').getAttribute("data-tree-node-id"),
      "left-leaf",
    );
    assert.equal(
      await section.locator('[role="menu"]').count(),
      0,
      "branch changes do not prepare unused actions",
    );
    await page.evaluate(() => {
      window.explorer.dispose();
      document.querySelector("#selection-panel").remove();
    });
  }
  await writeFile(
    new URL("result.json", evidence),
    JSON.stringify(
      {
        passed: true,
        basis: uiSource ? "Overlay/current UI DOM source" : "Overlay source with adopted public UI",
        checkpoints,
      },
      null,
      2,
    ),
  );
  console.log(
    `PASS selected inventory refresh, focus exit, reveal, retained depth/expansion/filter, no repeat read and stale read rejection: ${evidence.pathname}`,
  );
} catch (error) {
  await page.screenshot({ path: new URL("failure.png", evidence).pathname });
  await writeFile(
    new URL("result.json", evidence),
    JSON.stringify(
      {
        passed: false,
        error: String(error),
        checkpoints,
        reads: await page.evaluate(() => window.reads),
      },
      null,
      2,
    ),
  );
  console.error(`Retained selection failure: ${evidence.pathname}`);
  throw error;
} finally {
  await browser.close();
}
