/** Real Chrome regression: stable siblings stay connected around a live target, including its menu/focus lifetime. */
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
const evidence = new URL(`../.local/menu-lifecycle-${Date.now()}/`, import.meta.url);
await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({ headless: true, channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
page.setDefaultTimeout(4000);
const checkpoints = [];
// These are33 actual DOM siblings through the public neutral provider, not a Runtime graph.
async function coldPreparationCases() {
  for (const kind of ["complete", "disable", "dispose"]) {
    await page.evaluate((kind) => {
      const subject = document.createElement("main");
      const container = document.createElement("div");
      container.dataset.fixtureTool = "preparation";
      for (let index = 0; index < 33; index++) {
        const node = document.createElement("section");
        node.id = `prepared-${index}`;
        node.textContent = `Prepared ${index}`;
        subject.append(node);
      }
      const business = document.createElement("button");
      business.textContent = "Business action during preparation";
      const state = { reads: 0, businessClicks: 0, selected: [], done: false, duringRows: -1 };
      business.onclick = () => {
        state.businessClicks++;
      };
      document.body.append(subject, business, container);
      const explorer = window.makeExplorer({
        document,
        container,
        isToolUiTarget: (target) =>
          target instanceof Element && !!target.closest("[data-fixture-tool]"),
        readStructure: async () => {
          state.reads++;
          return {
            basis: "dom-derived",
            capturedAt: new Date().toISOString(),
            truncated: false,
            gaps: [],
            nodes: [...subject.children].map((node) => ({
              id: node.id,
              label: node.textContent,
              provenance: "dom-derived",
            })),
          };
        },
        onSelect: (id) => state.selected.push(id),
        cancel() {},
      });
      window.coldPreparation = { subject, container, business, explorer, state };
      // Queue a real business task before the async read settles. Cold creation must
      // offer it a turn, without publishing the first32 rows as a complete inventory.
      setTimeout(() => {
        state.duringRows = container.querySelectorAll("[data-tree-node-id]").length;
        business.click();
        if (kind === "disable") explorer.setEnabled(false);
        if (kind === "dispose") explorer.dispose();
        state.done = true;
      }, 0);
      explorer.setEnabled(true);
    }, kind);
    await page.waitForFunction(() => window.coldPreparation.state.done);
    if (kind === "complete") {
      await page.waitForFunction(
        () =>
          window.coldPreparation.container.querySelectorAll("[data-tree-node-id]").length === 33,
      );
      await page.evaluate(() =>
        window.coldPreparation.container.querySelector(".exploration-name").click(),
      );
    } else {
      await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0)));
      assert.equal(
        await page.evaluate(
          () => window.coldPreparation.container.querySelectorAll("[data-tree-node-id]").length,
        ),
        0,
        `${kind}: no detached preparation may publish late`,
      );
      if (kind === "disable") {
        await page.evaluate(() => window.coldPreparation.explorer.setEnabled(true));
        await page.waitForFunction(
          () =>
            window.coldPreparation.container.querySelectorAll("[data-tree-node-id]").length === 33,
        );
      } else {
        await page.evaluate(() => window.coldPreparation.explorer.setEnabled(true));
      }
    }
    const result = await page.evaluate(() => {
      const { container, state } = window.coldPreparation;
      return {
        ...state,
        borrowedContainerConnected: container.isConnected,
        ids: [...container.querySelectorAll("[data-tree-node-id]")].map(
          (row) => row.dataset.treeNodeId,
        ),
      };
    });
    assert.equal(result.duringRows, 0, `${kind}: never expose a partial cold tree between tasks`);
    assert.equal(
      result.businessClicks,
      1,
      `${kind}: actual business input retains its task opportunity`,
    );
    assert.equal(result.borrowedContainerConnected, true);
    assert.deepEqual(
      result.ids,
      kind === "dispose" ? [] : Array.from({ length: 33 }, (_, index) => `prepared-${index}`),
    );
    assert.equal(
      result.reads,
      kind === "disable" ? 2 : 1,
      `${kind}: no extra producer reads from row preparation`,
    );
    assert.deepEqual(result.selected, kind === "complete" ? ["prepared-0"] : []);
    checkpoints.push({ phase: `cold preparation ${kind}`, ...result });
    await page.evaluate(() => {
      const { subject, container, business, explorer } = window.coldPreparation;
      explorer.dispose();
      subject.remove();
      container.remove();
      business.remove();
    });
  }
}
async function observeRows() {
  await page.evaluate(() => {
    const tree = window.original.row.parentElement;
    const initial = [...tree.children];
    const ids = new Map(initial.map((row) => [row, row.dataset.treeNodeId]));
    // Observe stable row presentation only; anchored-menu placement may legitimately update.
    const presentation = new Map(
      initial.flatMap((row) =>
        [row, row.querySelector(".exploration-name"), row.firstElementChild].map((node) => [
          node,
          ids.get(row),
        ]),
      ),
    );
    const removals = [],
      writes = [];
    const collect = (records) => {
      for (const record of records) {
        if (record.type === "childList" && record.target === tree) {
          for (const node of record.removedNodes) if (ids.has(node)) removals.push(ids.get(node));
        } else if (presentation.has(record.target)) {
          writes.push({
            id: presentation.get(record.target),
            field: record.attributeName ?? "children",
          });
        }
      }
    };
    const observer = new MutationObserver(collect);
    observer.observe(tree, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [
        "style",
        "hidden",
        "aria-label",
        "aria-expanded",
        "aria-current",
        "title",
        "data-selected",
      ],
    });
    const active = document.activeElement;
    window.rowObservation = () => {
      collect(observer.takeRecords());
      observer.disconnect();
      return {
        removals,
        writes,
        identityChanges: initial
          .filter(
            (row) =>
              [...tree.children].find(
                (candidate) => candidate.dataset.treeNodeId === ids.get(row),
              ) !== row,
          )
          .map((row) => ids.get(row)),
        order: [...tree.children].map((row) => row.dataset.treeNodeId),
        sameTarget:
          window.original.row.isConnected &&
          window.original.trigger === window.original.row.querySelector(".exploration-actions") &&
          window.original.panel === window.original.row.querySelector('[role="menu"]'),
        sameFocus: document.activeElement === active,
        menuOpen: window.original.panel.matches(":popover-open"),
        openMenus: document.querySelectorAll('[role="menu"]:popover-open').length,
        selected: tree.querySelector('[data-selected="true"]')?.dataset.treeNodeId,
      };
    };
  });
}
async function expectStableRows(
  phase,
  order,
  { removed = [], moves = [], menuOpen = true, renamed = false } = {},
) {
  const observed = await page.evaluate(() => window.rowObservation());
  checkpoints.push({ phase, ...observed });
  assert.deepEqual(
    observed.removals.filter((id) => !removed.includes(id) && !moves.includes(id)),
    [],
    `${phase}: existing siblings must stay connected`,
  );
  if (!renamed)
    assert.deepEqual(
      observed.writes.filter((write) => !removed.includes(write.id)),
      [],
      `${phase}: unchanged row presentation must not be rewritten`,
    );
  assert.deepEqual(
    observed.identityChanges.filter((id) => !removed.includes(id)),
    [],
    `${phase}: preserve surviving row identities`,
  );
  assert.equal(
    observed.sameTarget && observed.sameFocus,
    true,
    `${phase}: preserve target controls, menu and focus identity`,
  );
  assert.deepEqual(observed.order, order, `${phase}: exact row order`);
  assert.equal(observed.menuOpen, menuOpen, `${phase}: preserve menu state`);
  assert.equal(observed.openMenus, Number(menuOpen), `${phase}: no extra open menu`);
  assert.equal(observed.selected, "target", `${phase}: preserve confirmed selection`);
}
try {
  await page.setContent(
    '<main id="subject"><section id="target">Target</section><section id="other">Other</section></main><div id="panel" data-fixture-tool style="width:420px"></div>',
  );
  await page.addScriptTag({
    type: "module",
    content: `${bundle.outputFiles[0].text}\nwindow.makeExplorer=createBrowserStructureExploration;`,
  });
  await page.waitForFunction(() => window.makeExplorer);
  await coldPreparationCases();
  await page.evaluate(() => {
    window.reads = 0;
    window.actions = { focus: [], locate: [], reference: [] };
    window.closes = [];
    const hide = HTMLElement.prototype.hidePopover;
    HTMLElement.prototype.hidePopover = function (...args) {
      if (this.getAttribute("role") === "menu") window.closes.push(new Error().stack);
      return hide.apply(this, args);
    };
    window.explorer = window.makeExplorer({
      document,
      container: document.querySelector("#panel"),
      selectedId: "target",
      isToolUiTarget: (target) =>
        target instanceof Element && !!target.closest("[data-fixture-tool]"),
      readStructure: async () => {
        window.reads++;
        return {
          basis: "dom-derived",
          capturedAt: new Date().toISOString(),
          truncated: false,
          gaps: ["Isolated controlled DOM fixture"],
          nodes: [...document.querySelector("#subject").children].map((element) => ({
            id: element.id,
            label: element.textContent,
            provenance: "dom-derived",
            box: element.getBoundingClientRect().toJSON(),
          })),
        };
      },
      onFocus: (id) => window.actions.focus.push(id),
      onLocate: (id) => window.actions.locate.push(id),
      onReference: (id) => window.actions.reference.push(id),
      cancel() {},
    });
    window.explorer.setEnabled(true);
  });
  const row = page.locator('[data-tree-node-id="target"]'),
    trigger = row.locator("button.exploration-actions");
  await row.waitFor();
  assert.equal(
    await page.locator("[data-tree-node-id]").count(),
    2,
    "cold read keeps every supplied row",
  );
  assert.equal(
    await page.locator("button.exploration-actions").count(),
    2,
    "every cold row has its action entry",
  );
  assert.equal(
    await page.locator('[role="menu"]').count(),
    0,
    "unvisited rows must not prepare hidden menus",
  );
  assert.equal(await trigger.getAttribute("aria-haspopup"), "menu");
  assert.equal(await trigger.getAttribute("aria-expanded"), "false");
  assert.equal(
    await row.locator("button:not(.exploration-actions)[aria-expanded]").count(),
    0,
    "leaf rows do not allocate hidden expand controls",
  );
  // Rename before first use: deferred actions must use the latest supplied label.
  await page.evaluate(() => {
    document.querySelector("#other").textContent = "Other before menu";
  });
  const otherTrigger = page.getByRole("button", { name: "Other before menu 操作", exact: true });
  await otherTrigger.waitFor();
  assert.equal(await page.locator('[role="menu"]').count(), 0);
  // Native button.click without focus exercises first activation without event replay.
  await otherTrigger.evaluate((node) => node.click());
  const otherMenu = page.locator('[role="menu"]:popover-open');
  await otherMenu.waitFor();
  assert.equal(await page.locator('[role="menu"]').count(), 1);
  assert.equal(
    await otherTrigger.getAttribute("aria-controls"),
    await otherMenu.getAttribute("id"),
  );
  assert.equal(await otherMenu.getAttribute("aria-label"), "Other before menu 操作");
  await page.keyboard.press("ArrowUp");
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), "引用");
  await page.keyboard.press("Home");
  assert.equal(
    await page.evaluate(() => document.activeElement?.getAttribute("aria-label")),
    "聚焦 Other before menu",
  );
  await page.keyboard.press("End");
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), "引用");
  await page.keyboard.press("Escape");
  assert.equal(
    await otherTrigger.evaluate((node) => node.getRootNode().activeElement === node),
    true,
  );
  await trigger.focus();
  assert.equal(
    await page.locator('[role="menu"]').count(),
    2,
    "focus prepares only that row for first keyboard activation",
  );
  await page.keyboard.press("ArrowDown");
  await page.locator('[role="menu"]:popover-open').waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await trigger.evaluate((node) => node.getRootNode().activeElement === node), true);
  await page.keyboard.press("Enter");
  await page.locator('[role="menu"]:popover-open').waitFor();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Space");
  await page.locator('[role="menu"]:popover-open').waitFor();
  await page.evaluate(() => {
    window.original = {
      row: document.querySelector('[data-tree-node-id="target"]'),
      trigger: document.querySelector('[data-tree-node-id="target"] .exploration-actions'),
      panel: document.querySelector('[role="menu"]:popover-open'),
      active: document.activeElement,
    };
  });
  // Sample idle before any screenshot or deliberate mutation can change page styles.
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 450)));
  assert.equal(
    await page.evaluate(
      () => window.original.panel.isConnected && window.original.panel.matches(":popover-open"),
    ),
    true,
    "idle must retain the same open panel",
  );
  const beforeOwned = await page.evaluate(() => window.reads);
  await page.evaluate(() => {
    for (const kind of ["known", "host"]) {
      const paint = document.createElement("div");
      paint.setAttribute(
        kind === "known" ? "data-dancingai-overlay-root" : "data-fixture-tool",
        "highlight",
      );
      document.documentElement.append(paint);
      paint.style.left = "10px";
      paint.remove();
    }
  });
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 400)));
  assert.equal(
    await page.evaluate(() => window.reads),
    beforeOwned,
    "owned paint must not invalidate subject inventory",
  );
  assert.equal(await page.evaluate(() => window.original.panel.matches(":popover-open")), true);
  // Ordinary leaf changes on either side must not move existing siblings around the open menu.
  await observeRows();
  await page.evaluate(() => {
    const leaf = document.createElement("section");
    leaf.id = "before-leaf";
    leaf.textContent = "Before leaf";
    document.querySelector("#target").before(leaf);
  });
  await page.locator('[data-tree-node-id="before-leaf"]').waitFor();
  await expectStableRows("insert before open target", ["before-leaf", "target", "other"]);
  await observeRows();
  await page.evaluate(() => {
    const leaf = document.createElement("section");
    leaf.id = "after-leaf";
    leaf.textContent = "After leaf";
    document.querySelector("#target").after(leaf);
  });
  await page.locator('[data-tree-node-id="after-leaf"]').waitFor();
  await expectStableRows("insert after open target", [
    "before-leaf",
    "target",
    "after-leaf",
    "other",
  ]);
  await observeRows();
  await page.evaluate(() => document.querySelector("#before-leaf").remove());
  await page.locator('[data-tree-node-id="before-leaf"]').waitFor({ state: "detached" });
  await expectStableRows("remove before open target", ["target", "after-leaf", "other"], {
    removed: ["before-leaf"],
  });
  await observeRows();
  await page.evaluate(() => document.querySelector("#after-leaf").remove());
  await page.locator('[data-tree-node-id="after-leaf"]').waitFor({ state: "detached" });
  await expectStableRows("remove after open target", ["target", "other"], {
    removed: ["after-leaf"],
  });
  const beforeSubject = await page.evaluate(() => window.reads);
  await observeRows();
  await page.evaluate(() => {
    document.querySelector("#other").textContent = "Other changed";
    document.querySelector("#target").textContent = "Target updated";
    document.querySelector("#subject").append(document.querySelector("#target"));
  });
  await page.waitForFunction((before) => window.reads > before, beforeSubject);
  await row.locator(".exploration-name").filter({ hasText: "Target updated" }).waitFor();
  assert.equal(
    await page.evaluate(() => {
      const o = window.original;
      return (
        o.row.isConnected &&
        o.row === document.querySelector('[data-tree-node-id="target"]') &&
        o.trigger === o.row.querySelector(".exploration-actions") &&
        o.panel.matches(":popover-open") &&
        document.activeElement === o.active
      );
    }),
    true,
    "real refresh/reorder must retain panel, trigger, row and focus",
  );
  assert.deepEqual(
    await page
      .locator("[data-tree-node-id]")
      .evaluateAll((nodes) => nodes.map((n) => n.dataset.treeNodeId)),
    ["other", "target"],
  );
  assert.equal(await trigger.getAttribute("aria-label"), "Target updated 操作");
  // The real reorder may move other, while the live target itself must never detach.
  await expectStableRows("real reorder around open target", ["other", "target"], {
    moves: ["other"],
    renamed: true,
  });
  await page.evaluate(() => {
    document.querySelector("#panel").style.width = "360px";
  });
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  assert.equal(
    await page.evaluate(() => window.original.panel.matches(":popover-open")),
    true,
    "selected container resize must retain the menu",
  );
  assert.equal(
    await page.evaluate(() => {
      const o = window.original,
        p = o.panel.getBoundingClientRect(),
        a = o.trigger.getBoundingClientRect();
      return Math.abs(p.right - a.right) < 1 && Math.abs(p.top - a.bottom - 6) < 1;
    }),
    true,
    "retained menu follows its moved/resized original anchor",
  );
  checkpoints.push(
    await page.evaluate(() => ({
      phase: "same target after idle/owned paint/subject refresh/reorder/resize",
      reads: window.reads,
      selected: document.querySelector("[data-selected]")?.dataset.treeNodeId,
      row: window.original.row.getBoundingClientRect().toJSON(),
      panel: window.original.panel.getBoundingClientRect().toJSON(),
      closes: window.closes.slice(),
    })),
  );
  await page.screenshot({ path: new URL("stable-menu.png", evidence).pathname });
  // Even screenshot caret repaint may trigger a legitimate inventory refresh; keep the actionable target.
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 300)));
  assert.equal(await page.evaluate(() => window.original.panel.matches(":popover-open")), true);
  await page.getByRole("menuitem", { name: "定位 Target updated", exact: true }).click();
  assert.deepEqual(await page.evaluate(() => window.actions.locate), ["target"]);
  assert.equal(await page.locator('[role="menu"]:popover-open').count(), 0);
  // Exercise the focus-only pin independently of an open native popover.
  await trigger.focus();
  await observeRows();
  await page.evaluate(() => {
    const leaf = document.createElement("section");
    leaf.id = "focus-leaf";
    leaf.textContent = "Focus leaf";
    document.querySelector("#target").before(leaf);
  });
  await page.locator('[data-tree-node-id="focus-leaf"]').waitFor();
  await expectStableRows("insert before focused target", ["other", "focus-leaf", "target"], {
    menuOpen: false,
  });
  await observeRows();
  await page.evaluate(() => document.querySelector("#focus-leaf").remove());
  await page.locator('[data-tree-node-id="focus-leaf"]').waitFor({ state: "detached" });
  await expectStableRows("remove before focused target", ["other", "target"], {
    removed: ["focus-leaf"],
    menuOpen: false,
  });
  await trigger.click();
  await page.getByRole("menuitem", { name: "引用", exact: true }).click();
  assert.deepEqual(await page.evaluate(() => window.actions.reference), ["target"]);
  await trigger.click();
  await page.getByRole("menuitem", { name: "聚焦 Target updated", exact: true }).click();
  assert.deepEqual(await page.evaluate(() => window.actions.focus), ["target"]);
  await trigger.click();
  await page.evaluate(() => {
    window.staleReference = window.original.panel.querySelector('[role="menuitem"]:last-child');
    document.querySelector("#target").remove();
  });
  await row.waitFor({ state: "detached" });
  assert.equal(await page.locator('[role="menu"]:popover-open').count(), 0);
  await page.evaluate(() => window.staleReference.click());
  assert.deepEqual(await page.evaluate(() => window.actions.reference), ["target"]);
  // Floating rows keep their original visible actions, rather than deferring them as menus.
  await page.evaluate(() => {
    window.floatingActions = [];
    window.floating = window.makeExplorer({
      document,
      readStructure: async () => ({
        basis: "dom-derived",
        capturedAt: new Date().toISOString(),
        truncated: false,
        gaps: [],
        nodes: [{ id: "floating", label: "Floating", provenance: "dom-derived" }],
      }),
      onLocate: (id) => window.floatingActions.push(id),
      onReference() {},
      cancel() {},
    });
    window.floating.setEnabled(true);
  });
  const floatingLocate = page.getByRole("button", { name: "定位 Floating", exact: true });
  await floatingLocate.waitFor();
  await page.getByRole("button", { name: "聚焦 Floating", exact: true }).waitFor();
  await floatingLocate.click();
  assert.deepEqual(await page.evaluate(() => window.floatingActions), ["floating"]);
  await floatingLocate.evaluate((button) => {
    window.staleFloatingLocate = button;
  });
  await page.evaluate(() => {
    window.floating.setEnabled(false);
    window.staleFloatingLocate.click();
    window.floating.dispose();
  });
  assert.deepEqual(
    await page.evaluate(() => window.floatingActions),
    ["floating"],
    "disabled floating row cannot dispatch stale actions",
  );
  await writeFile(
    new URL("result.json", evidence),
    JSON.stringify(
      {
        passed: true,
        uiBasis: uiSource ? "isolated UI DOM source" : "adopted public UI",
        checkpoints,
        actions: await page.evaluate(() => window.actions),
        reads: await page.evaluate(() => window.reads),
      },
      null,
      2,
    ),
  );
  console.log(
    `PASS stable sibling insertion/removal, open-menu and focus-only identity, reorder/resize, callbacks and target withdrawal: ${evidence.pathname}`,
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
        state: await page.evaluate(() => ({
          reads: window.reads,
          closes: window.closes,
          actions: window.actions,
        })),
      },
      null,
      2,
    ),
  );
  console.error(`Retained menu lifecycle failure: ${evidence.pathname}`);
  throw error;
} finally {
  await browser.close();
}
