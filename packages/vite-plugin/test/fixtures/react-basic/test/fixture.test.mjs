import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { debugToolsPlugin, VIRTUAL_DEFINITIONS_ID } from "@dancingai/vite-plugin";
import react from "@vitejs/plugin-react";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const exampleRoot = fileURLToPath(new URL("..", import.meta.url));

async function readSource(relativePath) {
  return readFile(new URL(relativePath, import.meta.url), "utf8");
}

test("the fixture keeps the approved Phase 2 oracle and ordinary source boundary", async () => {
  const [app, page, list, main, reviewState] = await Promise.all([
    readSource("../src/App.tsx"),
    readSource("../src/business/WorkQueuePage.tsx"),
    readSource("../src/business/WorkItemList.tsx"),
    readSource("../src/main.tsx"),
    readSource("../src/business/review-state.ts"),
  ]);

  assert.match(main.split("\n")[13], /<App \/>/);
  assert.match(app.split("\n")[32], /<WorkQueuePage \/>/);
  assert.match(page.split("\n")[12], /<QueueSummary \/>/);
  assert.match(page.split("\n")[13], /<WorkItemList \/>/);
  assert.match(list.split("\n")[18], /<WorkItemRow key=\{item\.id\} item=\{item\} \/>/);
  assert.equal((list.match(/<WorkItemRow\b/g) ?? []).length, 1);
  assert.match(list, /WORK_ITEMS\.map\(\(item\) =>/);
  assert.equal((list.match(/\{ id: /g) ?? []).length, 2);
  assert.doesNotMatch(
    `${app}\n${page}\n${list}\n${reviewState}`,
    /debug(Id|Name|Meta)|@dancingai\//,
  );
});

test("the real Vite transform registers every business source definition", async () => {
  const server = await createServer({
    appType: "custom",
    configFile: false,
    plugins: [debugToolsPlugin({ serverUrl: "ws://localhost:5177/runtime" }), react()],
    root: exampleRoot,
    server: { middlewareMode: true },
  });

  try {
    const { App } = await server.ssrLoadModule("/src/App.tsx");
    const { WorkItemRow } = await server.ssrLoadModule("/src/business/WorkItemList.tsx");
    try {
      await server.ssrLoadModule("/src/main.tsx");
    } catch {
      // main.tsx reaches the browser-only document lookup after its transform runs.
    }

    const { definitionSource } = await server.ssrLoadModule(VIRTUAL_DEFINITIONS_ID);
    const definitions = definitionSource.getSnapshot().definitions;
    const requiredNames = new Set([
      "App",
      "WorkQueuePage",
      "QueueSummary",
      "WorkItemList",
      "WorkItemRow",
    ]);
    assert.deepEqual(
      definitions
        .filter(({ displayName }) => requiredNames.has(displayName))
        .map(({ displayName, source }) => ({ displayName, source })),
      [
        { displayName: "WorkQueuePage", source: { file: "src/App.tsx", line: 33, column: 22 } },
        {
          displayName: "WorkItemRow",
          source: { file: "src/business/WorkItemList.tsx", line: 19, column: 10 },
        },
        {
          displayName: "QueueSummary",
          source: { file: "src/business/WorkQueuePage.tsx", line: 13, column: 8 },
        },
        {
          displayName: "WorkItemList",
          source: { file: "src/business/WorkQueuePage.tsx", line: 14, column: 8 },
        },
        { displayName: "App", source: { file: "src/main.tsx", line: 14, column: 4 } },
      ],
    );
    const requiredIds = definitions
      .filter(({ displayName }) => requiredNames.has(displayName))
      .map(({ useSiteId }) => useSiteId);
    assert.equal(new Set(requiredIds).size, requiredNames.size);

    const { getHookSourceMap } = await server.ssrLoadModule("virtual:dancingai-hook-source-maps");
    const appHookMap = getHookSourceMap(App);
    const rowHookMap = getHookSourceMap(WorkItemRow);
    assert.equal(appHookMap.complete, true);
    assert.deepEqual(
      appHookMap.hooks.slice(0, 2).map(({ kind, name }) => ({ kind, name })),
      [
        { kind: "useState", name: "reviewRound" },
        { kind: "useState", name: "queueMounted" },
      ],
    );
    assert.equal(rowHookMap.complete, true);
    assert.deepEqual(
      rowHookMap.hooks.map(({ kind, name }) => ({ kind, name })),
      [
        { kind: "useReducer", name: "reviewState" },
        { kind: "unknown", name: "fieldId" },
      ],
    );
  } finally {
    await server.close();
  }
});

test("the review reducer and SSR page expose deterministic business outcomes", async () => {
  const server = await createServer({
    appType: "custom",
    configFile: false,
    plugins: [react()],
    root: exampleRoot,
    server: { middlewareMode: true },
  });

  try {
    const { App } = await server.ssrLoadModule("/src/App.tsx");
    const { createInitialReviewState, reviewReducer } = await server.ssrLoadModule(
      "/src/business/review-state.ts",
    );
    const html = renderToStaticMarkup(React.createElement(App));
    const item = {
      id: "confirm-source",
      owner: "Client",
      status: "Queued",
      title: "Confirm source mapping",
    };
    const initial = createInitialReviewState(item);
    const edited = reviewReducer(initial, { type: "edit-note", note: "Confirm line 19." });
    const raised = reviewReducer(edited, { type: "set-risk", risk: "High" });
    const committed = reviewReducer(raised, { type: "commit" });
    const reset = reviewReducer(committed, { type: "reset", item });

    assert.match(html, /Deployment review workspace/);
    assert.match(html, /Readiness queue/);
    assert.match(html, /Review connection trace/);
    assert.match(html, /Confirm source mapping/);
    assert.match(html, /Advance review round/);
    assert.match(html, /Unmount work queue/);
    assert.equal((html.match(/<form\b/g) ?? []).length, 2);
    assert.equal((html.match(/Reset draft/g) ?? []).length, 2);
    assert.equal((html.match(/Commit review/g) ?? []).length, 2);
    assert.match(html, /60 checks linked/);
    assert.doesNotMatch(html, /local-review-.*-token/);

    assert.equal(initial.risk, "Medium");
    assert.equal(initial.envelope.evidence.length, 60);
    assert.match(initial.envelope.accessToken, /local-review-confirm-source-token/);
    assert.equal(initial.envelope.dependency.related?.related, initial.envelope.dependency);
    assert.deepEqual(
      { note: committed.note, outcome: committed.outcome, risk: committed.risk },
      { note: "Confirm line 19.", outcome: "Committed", risk: "High" },
    );
    assert.deepEqual(
      { note: reset.note, outcome: reset.outcome, risk: reset.risk },
      { note: initial.note, outcome: "Draft", risk: "Medium" },
    );
  } finally {
    await server.close();
  }
});

test("the page supplies bounded visual, operation, and accessibility inputs", async () => {
  const [app, list, styles] = await Promise.all([
    readSource("../src/App.tsx"),
    readSource("../src/business/WorkItemList.tsx"),
    readSource("../src/styles.css"),
  ]);

  assert.match(app, /Advance review round/);
  assert.match(app, /Unmount work queue/);
  assert.match(app, /Remount work queue/);
  assert.equal((list.match(/<form\b/g) ?? []).length, 1);
  assert.equal((list.match(/type="reset"/g) ?? []).length, 1);
  assert.equal((list.match(/type="submit"/g) ?? []).length, 1);
  assert.match(list, /Reset draft/);
  assert.match(list, /Commit review/);
  assert.match(list, /const \[reviewState, dispatchReviewAction\] = useReducer\(/);
  assert.match(list, /aria-labelledby=\{`\$\{fieldId\}-title`\}/);
  assert.match(list, /aria-live="polite"/);
  assert.match(list, /htmlFor=\{`\$\{fieldId\}-note`\}/);
  assert.match(list, /htmlFor=\{`\$\{fieldId\}-risk`\}/);

  assert.match(styles, /\.queue-grid\s*\{[^}]*display: grid/s);
  assert.match(styles, /\.work-item-list\s*\{[^}]*overflow-y: auto/s);
  assert.match(styles, /\.work-item-heading\s*\{[^}]*display: flex/s);
  assert.match(styles, /\.review-form\s*\{[^}]*display: grid/s);
  assert.match(styles, /scrollbar-gutter: stable/);
  assert.match(styles, /button\s*\{[^}]*min-width: 44px[^}]*min-height: 44px/s);
  assert.match(styles, /button:focus-visible/);
  assert.match(styles, /textarea:focus-visible/);
  assert.match(
    styles,
    /@media \(max-width: 420px\)[\s\S]*\.control-bar\s*\{[^}]*grid-template-columns: 1fr/s,
  );
  assert.match(
    styles,
    /@media \(max-width: 420px\)[\s\S]*\.review-actions\s*\{[^}]*grid-template-columns: 1fr/s,
  );
  assert.match(styles, /@media \(max-width: 540px\)/);
});
