/** Source-only browser contract check; no package output is written. */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";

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
  alias: uiSource ? {"@dancingai/ui/dom": new URL("../../../ui/src/dom/index.js", import.meta.url).pathname} : {},
});
const script = bundle.outputFiles[0].text;
const embeddedOnly = process.env.OVERLAY_EXPLORATION_EMBEDDED_ONLY === "1";
const evidence = embeddedOnly ? new URL(`../.local/exploration-embedded-${Date.now()}/`, import.meta.url) : undefined;
if (evidence) await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ headless: true, channel: "chrome" });
let page;
const menuCheckpoints = [];
try {
  page = await browser.newPage();
  await page.setContent("<main>Business content</main>");
  await page.addScriptTag({
    type: "module",
    content: `${script}\nwindow.createExplorer = createBrowserComponentExploration; window.createStructureExplorer = createBrowserStructureExploration;`,
  });
  await page.waitForFunction(() => window.createExplorer);
  const root = page.locator("[data-dancingai-component-overview]");
  if (!embeddedOnly) {
  await page.evaluate(() => {
    const components = [
      { id: "a", displayName: "App", childCount: 1 },
      { id: "wrapper", displayName: "Wrapper", parentId: "a", childCount: 1 },
      {
        id: "b",
        displayName: "Body",
        parentId: "wrapper",
        childCount: 1,
        meta: { role: "layout" },
      },
      { id: "c", displayName: "Card", parentId: "b", childCount: 0, meta: { role: "business" } },
      { id: "orphan", displayName: "Orphan", parentId: "missing", childCount: 0 },
    ];
    window.inventory = {
      components,
      boxes: components
        .filter((c) => c.id !== "orphan")
        .map((c, i) => ({
          componentId: c.id,
          box: { x: 20 + i * 10, y: 20 + i * 10, width: 350 - i * 30, height: 250 - i * 30 },
        })),
      truncated: true,
    };
    window.references = [];
    window.focuses = [];
    window.selections = [];
    window.locations = [];
    window.reads = [];
    window.summaries = [];
    window.explorer = window.createExplorer({
      document,
      readInventory: async (technical) => {
        window.reads.push(technical);
        return window.inventory;
      },
      readSummary: async (id) => {
        window.summaries.push(id);
        return { componentId: id, state: ["safe"], events: [] };
      },
      cancel: () => window.explorer.setEnabled(false),
      onFocus: (id) => window.focuses.push(id),
      onSelect: (id) => {
        window.selections.push(id);
        window.explorer.setSelected(id);
      },
      onLocate: (id) => window.locations.push(id),
      onReference: (id) => window.references.push(id),
    });
    window.explorer.setEnabled(true);
  });
  const rows = root.locator("[data-tree-component-id]");
  const boxes = root.locator("[data-component-id]:not([data-preview-only])");
  const ids = (locator) =>
    locator.evaluateAll((nodes) =>
      nodes.map((n) => n.dataset.componentId ?? n.dataset.treeComponentId),
    );
  await page.waitForFunction(() => window.reads.length === 1);
  assert.deepEqual(await ids(boxes), ["a"]);
  assert.deepEqual(await ids(rows), ["a", "orphan"]);
  assert.match(await root.locator(".bar").innerText(), /读取已截断/);
  await rows
    .filter({ has: page.getByRole("button", { name: "App", exact: true }) })
    .getByRole("button", { name: "展开", exact: true })
    .click();
  assert.deepEqual(await ids(rows), ["a", "b", "orphan"]);
  assert.deepEqual(await ids(boxes), ["a"]);
  await root.getByRole("button", { name: "深度 +", exact: true }).click();
  assert.deepEqual(await ids(boxes), ["a", "b"]);
  await root.getByRole("button", { name: "全部深度", exact: true }).click();
  assert.deepEqual(await ids(boxes), ["a", "b", "c"]);
  await root.getByRole("button", { name: "显示全部节点", exact: true }).click();
  await page.waitForFunction(() => window.reads.at(-1) === true);
  assert.deepEqual(await ids(boxes), ["a", "wrapper", "b", "c"]);
  await root.getByRole("button", { name: "只看业务 / 布局", exact: true }).click();
  await page.waitForFunction(() => window.reads.length === 3);
  await root.getByRole("button", { name: "深度 −", exact: true }).click();
  assert.deepEqual(await ids(boxes), ["a"]);
  const bodyRow = root.locator('[data-tree-component-id="b"]');
  await bodyRow.hover();
  assert.equal(await root.locator('[data-hover-component-id="b"]').count(), 1);
  assert.deepEqual(await page.evaluate(() => window.references), []);
  await bodyRow.getByRole("button", { name: "引用", exact: true }).click();
  assert.deepEqual(await page.evaluate(() => window.references), ["b"]);
  await bodyRow.getByRole("button", { name: "Body", exact: true }).click();
  assert.deepEqual(await page.evaluate(() => window.selections), ["b"]);
  assert.deepEqual(await page.evaluate(() => window.focuses), []);
  assert.deepEqual(await ids(boxes), ["a"]);
  assert.equal(await root.locator('[data-tree-component-id="b"][data-selected="true"]').count(), 1);
  await root.getByRole("button", { name: "定位 Body", exact: true }).click();
  assert.deepEqual(await page.evaluate(() => window.locations), ["b"]);
  assert.deepEqual(await page.evaluate(() => window.focuses), []);
  await root.getByRole("button", { name: "聚焦 Body", exact: true }).click();
  assert.deepEqual(await page.evaluate(() => window.selections), ["b"]);

  assert.deepEqual(await ids(boxes), ["b"]);
  assert.equal(
    await root
      .getByRole("navigation", { name: "组件路径" })
      .getByRole("button", { name: "Wrapper", exact: true })
      .count(),
    1,
  );
  await page.evaluate(() => window.dispatchEvent(new Event("resize")));
  await page.waitForFunction(() => window.reads.length === 4);
  assert.deepEqual(await ids(boxes), ["b"]);
  await root.getByRole("button", { name: "根目录", exact: true }).click();
  assert.deepEqual(await ids(rows), ["a", "b", "orphan"]);
  await page.evaluate(() => {
    window.explorer.focus("c");
    window.inventory = {
      ...window.inventory,
      components: window.inventory.components.filter((c) => c.id !== "c"),
    };
    window.dispatchEvent(new Event("resize"));
  });
  await page.waitForFunction(() => window.reads.length === 5);
  assert.match(await root.locator(".bar").innerText(), /已返回根目录/);
  assert.deepEqual(await ids(boxes), ["a"]);
  assert.deepEqual(await page.evaluate(() => window.references), ["b"]);
  await page.evaluate(() => {
    window.explorer.dispose();
    window.explorer.dispose();
    window.explorer.setEnabled(true);
    window.explorer.focus("b");
  });
  assert.equal(await root.count(), 0);
  // A queued new lifetime must win over an older unresolved read.
  await page.evaluate(() => {
    window.pendingReads = [];
    window.explorer = window.createExplorer({
      document,
      initialFocusId: "wrapper",
      readInventory: () => new Promise((resolve) => window.pendingReads.push(resolve)),
      readSummary: async (id) => ({ componentId: id, state: [], events: [] }),
      cancel() {},
    });
    window.explorer.setEnabled(true);
    window.explorer.setEnabled(false);
    window.explorer.setEnabled(true);
    window.pendingReads[0](window.inventory);
  });
  await page.waitForFunction(() => window.pendingReads.length === 2);
  assert.deepEqual(await ids(boxes), []);
  await page.evaluate(() => window.pendingReads[1](window.inventory));
  await page.waitForFunction(() =>
    document
      .querySelector("[data-dancingai-component-overview]")
      .shadowRoot.querySelector("[data-component-id]"),
  );
  assert.deepEqual(await ids(boxes), ["wrapper"]);
  await page.evaluate(() => window.explorer.focus("unknown"));
  assert.deepEqual(await ids(boxes), ["wrapper"]);
  await page.evaluate(() => window.explorer.dispose());
  // Late inventory and summary results cannot republish after lifetime withdrawal.
  await page.evaluate(() => {
    window.explorer = window.createExplorer({
      document,
      readInventory: () =>
        new Promise((resolve) => {
          window.resolveInventory = resolve;
        }),
      readSummary: async (id) => ({ componentId: id, state: [], events: [] }),
      cancel() {},
    });
    window.explorer.setEnabled(true);
    window.explorer.dispose();
    window.resolveInventory(window.inventory);
  });
  assert.equal(await root.count(), 0);
  await page.evaluate(() => {
    window.explorer = window.createExplorer({
      document,
      readInventory: async () => window.inventory,
      readSummary: (id) =>
        new Promise((resolve) => {
          window.resolveSummary = () => resolve({ componentId: id, state: ["late"], events: [] });
        }),
      cancel() {},
    });
    window.explorer.setEnabled(true);
  });
  await root.locator('[data-tree-component-id="a"]').hover();
  await page.waitForFunction(() => window.resolveSummary);
  await page.evaluate(() => {
    window.explorer.setEnabled(false);
    window.resolveSummary();
  });
  assert.equal(await root.locator('[aria-label="组件检查摘要"]').isVisible(), false);
  await page.evaluate(() => window.explorer.dispose());
  await page.evaluate(() => {
    window.references = [];
    window.selections = [];
    window.focuses = [];
    window.explorer = window.createStructureExplorer({
      placement: "right",
      onSelect: (id) => {
        window.selections.push(id);
        window.explorer.setSelected(id);
      },
      onFocus: (id) => window.focuses.push(id),
      document,
      cancel() {},
      onReference: (id) => window.references.push(id),
      readStructure: async (technical) => ({
        basis: "dom-derived",
        capturedAt: new Date().toISOString(),
        truncated: false,
        gaps: ["HTML fixture"],
        nodes: [
          {
            id: "html-root",
            label: "<main>",
            provenance: "dom-derived",
            box: { x: 10, y: 10, width: 300, height: 300 },
          },
          {
            id: "html-child",
            parentId: "html-root",
            label: "<button>",
            provenance: "dom-derived",
            box: { x: 20, y: 20, width: 100, height: 50 },
          },
          ...(technical
            ? [
                {
                  id: "html-technical",
                  parentId: "html-root",
                  label: "<div>",
                  provenance: "dom-derived",
                },
              ]
            : []),
        ],
      }),
    });
    window.explorer.setEnabled(true);
  });
  await root.locator('[data-tree-node-id="html-root"]').waitFor();
  assert.match(await root.locator(".bar").innerText(), /结构/);
  assert.equal(await root.locator(".bar").evaluate((el) => getComputedStyle(el).right), "12px");
  assert.equal(await root.locator("[data-component-id]").count(), 0);
  await root.getByRole("button", { name: "展开", exact: true }).click();
  await root.getByRole("button", { name: "<button>", exact: true }).click();
  assert.equal(await root.locator('[data-node-id="html-child"]:not([data-preview-only])').count(), 0);
  assert.deepEqual(await page.evaluate(() => window.focuses), []);
  assert.deepEqual(await page.evaluate(() => window.selections), ["html-child"]);
  await root.getByRole("button", { name: "聚焦 <button>", exact: true }).click();
  assert.equal(await root.locator('[data-node-id="html-child"]').count(), 1);
  assert.deepEqual(await page.evaluate(() => window.selections), ["html-child"]);
  assert.deepEqual(await page.evaluate(() => window.references), []);
  await root
    .locator('[data-tree-node-id="html-child"]')
    .getByRole("button", { name: "引用", exact: true })
    .click();
  assert.deepEqual(await page.evaluate(() => window.references), ["html-child"]);
  await root.getByRole("button", { name: "根目录", exact: true }).click();
  await page.evaluate(() => window.explorer.setSelected("html-technical"));
  await root.getByRole("button", { name: "显示全部节点", exact: true }).click();
  await root.locator('[data-tree-node-id="html-technical"][data-selected="true"]').waitFor();
  assert.equal(await root.locator('[data-node-id="html-root"]').count(), 1);
  assert.deepEqual(await page.evaluate(() => window.selections), ["html-child"]);
  await root.getByRole("button", { name: "<button>", exact: true }).focus();
  await page.keyboard.press("Enter");
  assert.deepEqual(await page.evaluate(() => window.selections), ["html-child", "html-child"]);
  await page.evaluate(() => window.explorer.setSelected(undefined));
  assert.equal(await root.locator('[data-selected="true"]').count(), 0);

  await page.evaluate(() => window.explorer.dispose());
  // Both public facades embed their own section while leaving panel ownership to the host.
  } else {
    await page.evaluate(() => {window.inventory = {
      components: [{id: "a", displayName: "App", childCount: 0}, {id: "b", displayName: "Body", childCount: 0}],
      boxes: [], truncated: false,
    };});
  }
  if (evidence) await page.evaluate(() => {
    window.menuEvents = [];
    for (const type of ['keydown', 'pointerdown', 'mousedown', 'focusout', 'focusin', 'mouseup', 'click', 'toggle']) {
      document.addEventListener(type, event => {
        const describe = node => node instanceof Element ? `${node.tagName} ${node.getAttribute('role') ?? ''} ${node.getAttribute('aria-label') ?? node.textContent?.slice(0, 25) ?? ''}` : String(node);
        window.menuEvents.push({type, target: describe(event.target), related: describe(event.relatedTarget), active: describe(document.activeElement), key: event.key, references: window.references?.slice(), menus: document.querySelectorAll(':popover-open').length});
      }, true);
    }
  });
  for (const kind of ["component", "structure"]) {
    await page.evaluate((kind) => {
      window.panel = document.createElement("section");
      window.panel.id = "inspection-panel";
      const heading = document.createElement("h2");
      heading.textContent = "Host Inspection";
      window.panel.append(heading);
      document.body.append(window.panel);
      window.references = [];
      window.cancelled = 0;
      window.summaries = [];
      const options = {
        document,
        container: window.panel,
        overlayZIndex: 100,
        cancel: () => window.cancelled++,
        onReference: (id) => window.references.push(id),
      };
      window.explorer =
        kind === "component"
          ? window.createExplorer({
              ...options,
              readInventory: async () => window.inventory,
              readSummary: async (id) => {
                window.summaries.push(id);
                return { componentId: id, state: [], events: [] };
              },
            })
          : window.createStructureExplorer({
              ...options,
              readStructure: async () => ({
                basis: "dom-derived",
                capturedAt: new Date().toISOString(),
                truncated: false,
                gaps: [],
                nodes: [
                  {
                    id: "embedded",
                    label: "<main>",
                    provenance: "dom-derived",
                    box: { x: 10, y: 10, width: 100, height: 100 },
                  },
                ],
              }),
            });
      window.explorer.setEnabled(true);
    }, kind);
    const section = page.locator("#inspection-panel [data-dancingai-exploration-section]");
    await section.locator("[data-tree-node-id]").first().waitFor();
    assert.equal(await section.evaluate((el) => el.shadowRoot), null);
    assert.equal(await section.evaluate((el) => el.classList.contains("hui-root")), true);
    assert.equal(await section.locator("button:not(.hui-button)").count(), 0);
    assert.ok((await section.locator(".hui-icon-button svg").count()) > 0);
    assert.equal(await section.locator(".hui-badge").count(), 1);
    assert.equal(await section.evaluate((el) => getComputedStyle(el).position), "static");
    assert.equal(
      await section.getByRole("button", { name: "结束（Esc）", exact: true }).count(),
      0,
    );
    assert.equal(await root.locator(".bar,.card").count(), 0);
    assert.equal(await root.evaluate((el) => getComputedStyle(el).zIndex), "100");
    await page.keyboard.press("Escape");
    assert.equal(await page.evaluate(() => window.cancelled), 0);
    const menuTrigger = section.locator("button.exploration-actions").first();
    await menuTrigger.focus();
    await page.keyboard.press("ArrowDown");
    assert.equal(await menuTrigger.getAttribute("aria-expanded"), "true");
    assert.equal(await section.locator('[role="menu"]:popover-open').count(), 1);
    await page.keyboard.press("Escape");
    assert.equal(await menuTrigger.evaluate((node) => node === node.getRootNode().activeElement), true);
    assert.equal(await section.locator('[role="menu"]:popover-open').count(), 0);
    await page.keyboard.press("Enter");
    if (evidence) {
      menuCheckpoints.push(await section.locator('[role="menu"]:popover-open').evaluate((panel, kind) => ({kind, role: panel.getAttribute('role'), name: panel.getAttribute('aria-label'), rect: panel.getBoundingClientRect().toJSON(), active: document.activeElement?.getAttribute('aria-label'), actions: [...panel.querySelectorAll('[role="menuitem"]')].map(action => action.textContent)}), kind));
      await page.screenshot({path: new URL(`${kind}-menu.png`, evidence).pathname});
    }
    await section.getByRole("menuitem", { name: "引用", exact: true }).first().click();
    assert.equal((await page.evaluate(() => window.references)).length, 1);
    assert.equal(await section.locator('[role="menu"]:popover-open').count(), 0);
    await menuTrigger.click();
    await page.getByRole("heading", { name: "Host Inspection" }).click();
    await page.waitForFunction(() => !document.querySelector('#inspection-panel [role="menu"]:popover-open'));
    await page.mouse.move(25, 25);
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 350)));
    assert.deepEqual(await page.evaluate(() => window.summaries), []);
    await menuTrigger.click();
    await page.evaluate(() => window.explorer.setEnabled(false));
    assert.equal(await section.isVisible(), false);
    assert.equal(await page.locator('[role="menu"]:popover-open').count(), 0);
    await page.evaluate(() => {
      window.explorer.dispose();
      window.explorer.dispose();
    });
    assert.equal(await page.locator("#inspection-panel").count(), 1);
    assert.equal(await page.locator("#inspection-panel h2").innerText(), "Host Inspection");
    assert.equal(await section.count(), 0);
    assert.equal(await root.count(), 0);
    await page.evaluate(() => window.panel.remove());
  }
  console.log(
    embeddedOnly ? "PASS focused embedded menus: component/structure actions, keyboard, outside close and withdrawal" : "PASS explorer browser contract: depth/filter/tree independence, omitted ancestors, focus/breadcrumb/recovery, explicit references, hover, stale inventory/summary, terminal disposal",
  );
  if (evidence) await writeFile(new URL('result.json', evidence), JSON.stringify({passed: true, uiBasis: uiSource ? 'isolated UI DOM source' : 'adopted public UI artifacts', menuCheckpoints, events: await page.evaluate(() => window.menuEvents)}, null, 2));
} catch (error) {
  if (evidence && page) {
    await page.screenshot({path: new URL('failure.png', evidence).pathname});
    await writeFile(new URL('result.json', evidence), JSON.stringify({passed: false, uiBasis: uiSource ? 'isolated UI DOM source' : 'adopted public UI artifacts', error: String(error), menuCheckpoints, events: await page.evaluate(() => window.menuEvents)}, null, 2));
    console.error(`Retained embedded failure: ${evidence.pathname}`);
  }
  throw error;
} finally {
  await browser.close();
}
