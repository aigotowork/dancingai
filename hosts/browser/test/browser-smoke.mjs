import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = resolve(root, "dist");
const startedAt = new Date().toISOString();
const artifacts = process.env.DANCINGAI_EXTENSION_SMOKE_OUTPUT
  ? resolve(process.env.DANCINGAI_EXTENSION_SMOKE_OUTPUT)
  : resolve(root, ".artifacts", `panel-smoke-${startedAt.replaceAll(/[:.]/g, "-")}`);
const panelOnly = process.argv[2] === "--panel-only" ? process.argv[3] : undefined;
const consumed = new Map();
const fingerprint = (bytes) => createHash("sha256").update(bytes).digest("hex");
await mkdir(artifacts, { recursive: true });
console.log(`Smoke artifacts: ${artifacts}`);
const fixture =
  '<!doctype html><html lang="en"><head><title>Development task board</title><meta name="description" content="A development fixture"><style>body{font:16px system-ui;background:#f7f8f9;color:#202426;padding:32px}h1{font-size:26px}main{max-width:620px}button{background:#087f8c;color:white;border:0;padding:12px 20px;border-radius:4px}article{padding:20px 0;border-top:1px solid #ccc}p{line-height:1.6}</style></head><body><main><h1>Development task board</h1><article><h2>Review package evidence</h2><p>Chrome extension baseline</p><button data-dancingai-use-site-id="fixture-use-site">Mark reviewed</button></article><p id="count">Pending</p></main><script>document.querySelector("button").onclick=()=>document.querySelector("#count").textContent="Reviewed"</script></body></html>';
const mime = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
};
const server = createServer(async (req, res) => {
  try {
    const pathname = new URL(req.url ?? "/", "http://localhost").pathname;
    if (pathname === "/fixture") {
      res.setHeader("Content-Type", "text/html");
      res.end(fixture);
      return;
    }
    const path = resolve(dist, `.${pathname}`);
    if (!path.startsWith(`${dist}${sep}`)) {
      res.writeHead(403);
      res.end();
      return;
    }
    res.setHeader("Content-Type", mime[extname(path)] ?? "application/octet-stream");
    const bytes = await readFile(path);
    const sha256 = fingerprint(bytes);
    assert(
      !consumed.has(pathname) || consumed.get(pathname).sha256 === sha256,
      "Bundle changed during smoke",
    );
    consumed.set(pathname, { path: pathname, sha256, bytes: bytes.length });
    res.end(bytes);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((resolveStarted, reject) => {
  server.once("error", reject);
  server.listen(0, "127.0.0.1", resolveStarted);
});
const address = server.address();
assert(address && typeof address !== "string");
const base = `http://127.0.0.1:${address.port}`;
let browser;
try {
  const manifest = JSON.parse(await readFile(resolve(dist, "manifest.json"), "utf8"));
  for (const entry of [
    manifest.background.service_worker,
    manifest.side_panel.default_path,
    ...manifest.content_scripts.flatMap((item) => item.js),
  ])
    await readFile(resolve(dist, entry));
  assert(!manifest.permissions.includes("storage"));
  assert(
    manifest.host_permissions.every((host) => !host.includes("*://") && !host.includes("http://*")),
  );
  browser = await chromium.launch({ headless: true });
  const errors = [];
  let screenshot;
  let contentEvidence;
  if (panelOnly) {
    const prior = JSON.parse(await readFile(resolve(panelOnly, "result.json"), "utf8"));
    const contentHash = fingerprint(await readFile(resolve(dist, "content.js")));
    assert(
      prior.consumedBundles.some(
        (entry) => entry.path === "/content.js" && entry.sha256 === contentHash,
      ),
      "Content changed; run full smoke instead",
    );
    const image = await readFile(resolve(panelOnly, "content-1280.png"));
    screenshot = `data:image/png;base64,${image.toString("base64")}`;
    contentEvidence = { reusedFrom: resolve(panelOnly, "result.json"), contentSha256: contentHash };
  } else {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => {
      const listeners = new Set();
      globalThis.chrome = {
        runtime: {
          id: "fixture",
          sendMessage: async () => undefined,
          onMessage: {
            addListener: (fn) => listeners.add(fn),
            removeListener: (fn) => listeners.delete(fn),
          },
        },
      };
      globalThis.deliverContent = (message) =>
        new Promise((resolveMessage) => {
          for (const listener of listeners) listener(message, { id: "fixture" }, resolveMessage);
        });
    });
    await page.goto(`${base}/fixture`);
    await page.addScriptTag({ url: `${base}/content.js` });
    await page.addScriptTag({ url: `${base}/content.js` });
    assert.equal(await page.locator("[data-dancingai-extension-overlay]").count(), 1);
    const status = await page.evaluate(() =>
      globalThis.deliverContent({ type: "dancingai.content.status.request", requestId: "status" }),
    );
    const identity = {
      contentDocumentId: status.status.contentDocumentId,
      contentGeneration: status.status.contentGeneration,
    };
    assert.equal(status.status.lifecycle, "active");
    const mode = await page.evaluate(
      (expected) =>
        globalThis.deliverContent({
          type: "dancingai.content.review-mode",
          requestId: "mode",
          expected,
          enabled: true,
        }),
      identity,
    );
    assert.equal(mode.result.value.enabled, true);
    await page.getByRole("button", { name: "Mark reviewed" }).click();
    assert.equal(await page.locator("#count").textContent(), "Reviewed");
    const audit = await page.evaluate(
      (expected) =>
        globalThis.deliverContent({
          type: "dancingai.content.audit.request",
          requestId: "audit",
          expected,
          maxFindings: 1,
        }),
      identity,
    );
    assert.equal(audit.type, "dancingai.content.audit.result");
    assert.notEqual(audit.result.state, "unavailable");
    const image = await page.screenshot({ path: resolve(artifacts, "content-1280.png") });
    screenshot = `data:image/png;base64,${image.toString("base64")}`;
    contentEvidence = { contentIife: "guarded", contentAudit: audit.result.state };
  }
  const states = [];
  for (const width of [360, 300]) {
    const panel = await browser.newPage({ viewport: { width, height: 900 } });
    panel.setDefaultTimeout(8000);
    panel.on("pageerror", (error) => errors.push(error.message));
    await panel.addInitScript(
      ({ capture, origin }) => {
        let enabled = false;
        globalThis.fixtureCopied = "";
        Object.defineProperty(navigator, "clipboard", {
          configurable: true,
          value: {
            writeText: async (value) => {
              globalThis.fixtureCopied = value;
            },
          },
        });
        let auditResult = { state: "unavailable", reason: "audit-not-requested" };
        const listeners = new Set();
        const registry = {
          workerInstanceId: "worker:fixture",
          registryRevision: 0,
          selectionRevision: 0,
          selectedTargetId: null,
          targets: [],
        };
        const candidate = { tabId: 11, windowId: 1, origin, active: false };
        const currentRef = () => {
          const target = registry.targets.find(
            (item) => item.targetId === registry.selectedTargetId,
          );
          return target
            ? {
                workerInstanceId: registry.workerInstanceId,
                targetId: target.targetId,
                targetRevision: target.revision,
                selectionRevision: registry.selectionRevision,
              }
            : null;
        };
        const evidenceScope = { projectId: "project:fixture", sessionId: "session:fixture" };
        const child = {
          id: "component:refund",
          parentId: "component:fixture",
          useSiteId: "dus_00000000000000000000000000000002",
          displayName: "RefundCasePage",
          childCount: 0,
          flags: { hasState: true },
          lastSeenAt: 1,
          source: { file: "src/RefundCasePage.tsx", line: 12 },
        };
        const laneNames = [
          "state",
          "visual",
          "screenshot",
          "operation",
          "browser",
          "anomaly",
          "diff",
          "timeline",
        ];
        const makeIssue = (id, annotation, createdAt) => ({
          id,
          revision: 1,
          scope: evidenceScope,
          type: "manual_review",
          target: { type: "component", componentId: child.id },
          component: { id: child.id, displayName: child.displayName, source: child.source },
          annotation,
          resolution: { status: "open" },
          createdAt,
          evidence: {
            ...Object.fromEntries(laneNames.map((name) => [name, { status: "not-requested" }])),
            state: {
              status: "captured",
              capturedAt: createdAt,
              references: [
                {
                  ...evidenceScope,
                  kind: "state-snapshot",
                  id: `state:${id}`,
                  componentId: child.id,
                  capturedAt: createdAt,
                },
              ],
              partial: false,
              truncated: false,
              limitations: [],
            },
            limitations: [],
          },
        });
        const savedIssues = [
          makeIssue("issue:saved", { content: "Refund failed earlier", severity: "bug" }, 3),
        ];
        let failCreatedRead = true;
        let unknownCreate = false;
        globalThis.fixtureUnknownCreate = () => {
          unknownCreate = true;
        };
        globalThis.fixtureAllowCreatedRead = () => {
          failCreatedRead = false;
        };
        const snapshot = () => ({
          readiness: {
            state: "found",
            value: { state: "found", tabUrl: origin, sessionId: "session:fixture" },
          },
          sessions: {
            state: "found",
            value: [{ id: "session:fixture", label: "Development task board", connected: true }],
          },
          components: {
            state: "found",
            value: [
              {
                id: "component:fixture",
                useSiteId: "dus_00000000000000000000000000000001",
                displayName: "TaskCard",
                childCount: 1,
                flags: {},
              },
            ],
          },
          issues: {
            state: "found",
            value: savedIssues.map((issue) => ({
              id: issue.id,
              title: issue.annotation.content,
              status: "open",
            })),
          },
          componentsCapturedAt: 1,
          readAt: Date.now(),
          audit: auditResult,
          reviewEnabled: enabled,
          captureEnabled: true,
          protocol: { available: false, methods: [] },
        });
        const state = () => ({
          registry: structuredClone(registry),
          view:
            currentRef() && registry.targets[0].state.status === "ready"
              ? { ref: currentRef(), snapshot: snapshot() }
              : null,
        });
        globalThis.fixtureRequests = [];
        globalThis.fixtureTargetState = (status, reason) => {
          registry.registryRevision += 1;
          registry.targets[0].revision += 1;
          registry.targets[0].state = status === "ready" ? { status } : { status, reason };
          registry.targets[0].policy = "pinned";
          const message = {
            type: "dancingai.sidepanel.targets.changed",
            requestId: crypto.randomUUID(),
            registry: structuredClone(registry),
          };
          for (const listener of listeners) listener(message, { id: "fixture" });
        };
        globalThis.chrome = {
          runtime: {
            id: "fixture",
            onMessage: {
              addListener: (listener) => listeners.add(listener),
              removeListener: (listener) => listeners.delete(listener),
            },
            async sendMessage(message) {
              globalThis.fixtureRequests.push(structuredClone(message));
              if (message.type === "dancingai.connection.request" && message.action === "snapshot")
                return {
                  type: "dancingai.connection.result",
                  requestId: message.requestId,
                  state: {
                    revision: 0,
                    profile: { mode: "local", endpoint: "ws://127.0.0.1:5177/client" },
                    status: "disconnected",
                    instanceId: null,
                    extensionOrigin: `chrome-extension://${"a".repeat(32)}`,
                    failure: null,
                  },
                };
              if (message.type === "dancingai.sidepanel.targets.request") {
                if (message.action === "register") {
                  registry.registryRevision += 1;
                  registry.selectionRevision += 1;
                  registry.selectedTargetId = "target:fixture";
                  registry.targets = [
                    {
                      targetId: "target:fixture",
                      tabId: 11,
                      windowId: 1,
                      approvedOrigin: origin,
                      observedOrigin: origin,
                      approvedProjectId: "project:fixture",
                      policy: message.policy,
                      revision: 0,
                      state: { status: "ready" },
                      binding: {
                        chromeDocumentId: "chrome:fixture",
                        contentDocumentId: "content:fixture",
                        contentGeneration: 0,
                        runtimeSessionId: "session:fixture",
                        projectId: "project:fixture",
                      },
                      recovery: { pending: false, lastError: null },
                    },
                  ];
                }
                return {
                  type: "dancingai.sidepanel.targets.result",
                  requestId: message.requestId,
                  action: message.action,
                  state: state(),
                  ...(message.action === "discover"
                    ? { candidates: [candidate], candidatesTruncated: false }
                    : {}),
                  ...(message.action === "register"
                    ? { registeredTargetId: "target:fixture" }
                    : {}),
                };
              }
              const scope = () => ({
                requestId: message.requestId,
                requestTarget: message.target,
                state: state(),
              });
              if (message.type === "dancingai.sidepanel.workflow.request") {
                let result;
                switch (message.action) {
                  case "children":
                    result = {
                      componentId: message.params.componentId,
                      children: [child],
                      truncated: false,
                    };
                    break;
                  case "state":
                    result = {
                      component: child,
                      state: {
                        status: "found",
                        componentId: child.id,
                        snapshot: {
                          componentId: child.id,
                          capturedAt: 2,
                          hooks: [
                            {
                              index: 0,
                              name: "refundState",
                              kind: "useState",
                              value: { phase: "failed", code: "UPSTREAM_UNAVAILABLE" },
                              source: { file: "src/RefundCasePage.tsx", line: 12 },
                            },
                          ],
                        },
                        cacheStatus: "hit",
                        adapterErrors: [],
                      },
                    };
                    break;
                  case "plan":
                    result = {
                      component: child,
                      plan: {
                        status: "available",
                        plan: {
                          policyRevision: "review-issue-capture/v1",
                          evaluatedAt: Date.now(),
                          target: { selectionKind: "component", componentId: child.id },
                          lanes: Object.fromEntries(
                            laneNames.map((name) => [
                              name,
                              {
                                intent: name === "screenshot" ? "not-requested" : "requested",
                                readiness: "ready",
                                semantics: ["state", "visual", "screenshot"].includes(name)
                                  ? "snapshot"
                                  : name === "operation"
                                    ? "recent-terminal-history"
                                    : ["anomaly", "diff"].includes(name)
                                      ? "derived-history"
                                      : "causal-history",
                              },
                            ]),
                          ),
                          history: {
                            mode: "causal-default",
                            anchor: "capture-start",
                            lookbackMs: 120000,
                            scope: "selected-component",
                            limit: 20,
                          },
                        },
                      },
                    };
                    break;
                  case "create": {
                    if (unknownCreate)
                      result = { status: "unknown", reason: "fixture-response-lost" };
                    else {
                      const issue = makeIssue(
                        "issue:created",
                        message.params.annotation,
                        Date.now(),
                      );
                      savedIssues.push(issue);
                      result = { status: "confirmed", value: { status: "created", issue } };
                    }
                    break;
                  }
                  case "detail": {
                    const issue = savedIssues.find((issue) => issue.id === message.params.issueId);
                    result = {
                      trace: {
                        status: "read",
                        value: {
                          status: "found",
                          trace: {
                            issue,
                            events: [],
                            partial: false,
                            truncated: false,
                            limitations: [],
                          },
                        },
                      },
                      context:
                        issue.id === "issue:created" && failCreatedRead
                          ? { status: "failed", reason: "fixture-context-offline" }
                          : {
                              status: "read",
                              value: {
                                status: "found",
                                context: {
                                  version: 1,
                                  scope: evidenceScope,
                                  issueId: issue.id,
                                  title: issue.annotation.content,
                                  summary: "Saved refund failure",
                                  sections: [
                                    {
                                      key: "state",
                                      title: "Saved state",
                                      content:
                                        "refundState.phase = failed\nrefundState.code = UPSTREAM_UNAVAILABLE",
                                    },
                                  ],
                                  limitations: [],
                                  generatedAt: 4,
                                  truncated: false,
                                },
                              },
                            },
                    };
                    break;
                  }
                  case "issues":
                    result = {
                      ...evidenceScope,
                      status: "found",
                      limit: 20,
                      issues: savedIssues.map((issue) => ({
                        id: issue.id,
                        revision: issue.revision,
                        scope: issue.scope,
                        type: issue.type,
                        target: issue.target,
                        component: issue.component,
                        annotation: issue.annotation,
                        status: "open",
                        evidenceStatus: "complete",
                        createdAt: issue.createdAt,
                      })),
                      truncated: false,
                    };
                    break;
                  default:
                    throw new Error(`Unhandled workflow ${message.action}`);
                }
                return {
                  type: "dancingai.sidepanel.workflow.result",
                  ...scope(),
                  scope: evidenceScope,
                  readAt: Date.now(),
                  action: message.action,
                  params: message.params,
                  result,
                };
              }
              if (message.type === "dancingai.sidepanel.snapshot.request")
                return {
                  type: "dancingai.sidepanel.snapshot.result",
                  ...scope(),
                  snapshot: snapshot(),
                };
              if (message.type === "dancingai.sidepanel.review-mode") {
                enabled = message.enabled;
                return {
                  type: "dancingai.operation.result",
                  ...scope(),
                  result: { state: "found", value: { enabled } },
                };
              }
              if (message.type === "dancingai.sidepanel.audit.request") {
                auditResult = {
                  state: "empty",
                  value: {
                    status: "empty",
                    url: origin,
                    findingCount: 0,
                    findings: [],
                    limitations: [],
                    truncated: false,
                  },
                };
                return { type: "dancingai.content.audit.result", ...scope(), result: auditResult };
              }
              if (message.type === "dancingai.sidepanel.screenshot.request")
                return {
                  type: "dancingai.sidepanel.screenshot.result",
                  ...scope(),
                  result: {
                    state: "found",
                    value: {
                      mimeType: "image/png",
                      dataUrl: capture,
                      byteLength: atob(capture.split(",")[1]).length,
                    },
                  },
                };
              throw new Error(`Unexpected fixture command: ${message.type}`);
            },
          },
        };
      },
      { capture: screenshot, origin: base },
    );
    await panel.goto(`${base}/sidepanel/index.html`);
    await panel.locator(".connection-setup > summary").click();
    await panel.getByText("Connection: disconnected", { exact: true }).waitFor();
    assert.equal(
      await panel.getByRole("button", { name: "Connect", exact: true }).isEnabled(),
      true,
    );
    await panel.locator(".connection-setup > summary").click();
    await panel
      .getByText("No target selected. Discover and register a development tab.", { exact: true })
      .waitFor();
    assert.equal(
      await panel.getByRole("button", { name: "Read this page", exact: true }).isDisabled(),
      true,
    );
    await panel.getByRole("button", { name: "Discover pages", exact: true }).click();
    await panel.getByRole("combobox", { name: /^Development page/ }).selectOption("11");
    await panel.getByRole("button", { name: "Register and read", exact: true }).click();
    await panel.getByRole("button", { name: "TaskCard", exact: true }).waitFor();
    const count = (action) =>
      panel.evaluate(
        (action) =>
          globalThis.fixtureRequests.filter((message) =>
            action === "snapshot"
              ? message.type === "dancingai.sidepanel.snapshot.request"
              : message.type === "dancingai.sidepanel.workflow.request" &&
                message.action === action,
          ).length,
        action,
      );
    assert.equal(await count("snapshot"), 1);
    await panel.evaluate(() => window.dispatchEvent(new Event("focus")));
    assert.equal(await count("snapshot"), 1);
    await panel.getByRole("button", { name: "Expand TaskCard", exact: true }).click();
    await panel.getByRole("button", { name: "View state", exact: true }).click();
    await panel.getByText("Captured", { exact: false }).first().waitFor();
    await panel.getByRole("button", { name: "View source · hooks[0].value", exact: true }).click();
    await panel.getByText("hooks[0].value · src/RefundCasePage.tsx:12", { exact: true }).waitFor();
    await panel.screenshot({
      path: resolve(artifacts, `state-source-${width}.png`),
      fullPage: true,
    });
    await panel.getByRole("button", { name: "Back to state", exact: true }).click();
    await panel.waitForFunction(
      () => document.activeElement?.textContent === "View source · hooks[0].value",
    );
    await panel.getByRole("button", { name: "Back to TaskCard", exact: true }).click();
    await panel.getByRole("tab", { name: "Saved Issues", exact: true }).click();
    await panel.getByRole("button", { name: /Refund failed earlier/ }).click();
    await panel.getByText("Saved refund failure", { exact: true }).waitFor();
    assert.equal(await count("state"), 1, "history must not collect current state");
    const historyReads = await count("detail");
    await panel.getByRole("button", { name: "Copy loaded evidence", exact: true }).click();
    assert.match(
      await panel.evaluate(() => globalThis.fixtureCopied),
      /refundState.phase = failed/,
    );
    assert.equal(await count("detail"), historyReads, "copy must not perform additional reads");
    await panel.getByRole("button", { name: "Back to saved Issues", exact: true }).click();
    await panel.getByRole("tab", { name: "Components", exact: true }).click();
    await panel.getByRole("button", { name: "View state", exact: true }).click();
    await panel.getByRole("button", { name: "Record Issue", exact: true }).click();
    await panel
      .getByRole("textbox", { name: "Feedback", exact: true })
      .fill("Refund retry is stuck");
    await panel.getByRole("button", { name: "Create Issue", exact: true }).click();
    await panel.getByRole("heading", { name: "Issue created", exact: true }).waitFor();
    assert.equal(await count("create"), 1);
    await panel.getByRole("button", { name: "Read saved Issue", exact: true }).click();
    await panel
      .getByText("Evidence read failed: fixture-context-offline", { exact: true })
      .waitFor();
    await panel.screenshot({
      path: resolve(artifacts, `created-read-failed-${width}.png`),
      fullPage: true,
    });
    await panel.evaluate(() => globalThis.fixtureAllowCreatedRead());
    await panel.getByRole("button", { name: "Read saved evidence again", exact: true }).click();
    await panel.getByText("Saved refund failure", { exact: true }).waitFor();
    assert.equal(await count("create"), 1, "reading a created Issue must not resubmit");
    await panel.getByRole("button", { name: /View created Issue ·/ }).click();
    await panel.getByRole("button", { name: "Finish", exact: true }).click();
    await panel.getByRole("tab", { name: "Components", exact: true }).click();
    await panel.getByRole("button", { name: "View state", exact: true }).click();
    await panel.getByRole("button", { name: "Record Issue", exact: true }).click();
    await panel
      .getByRole("textbox", { name: "Feedback", exact: true })
      .fill("Check this uncertain request");
    await panel.evaluate(() => globalThis.fixtureUnknownCreate());
    await panel.getByRole("button", { name: "Create Issue", exact: true }).click();
    await panel.getByRole("heading", { name: "Submission result unknown", exact: true }).waitFor();
    assert.equal(await panel.getByRole("button", { name: "Create Issue", exact: true }).count(), 0);
    await panel.getByRole("button", { name: "Check original Issue list", exact: true }).click();
    await panel.getByRole("button", { name: /View pending submission ·/ }).click();
    await panel.getByRole("heading", { name: "Submission result unknown", exact: true }).waitFor();
    assert.equal(await count("create"), 2);
    await panel.screenshot({ path: resolve(artifacts, `unknown-${width}.png`), fullPage: true });
    await panel.getByRole("button", { name: "Back to inspection", exact: true }).click();
    await panel.getByText("More tools", { exact: true }).click();
    await panel.getByRole("checkbox", { name: "Review mode" }).check();
    await panel.getByRole("button", { name: "Run Audit", exact: true }).click();
    await panel.getByText("0 findings", { exact: true }).waitFor();
    assert.equal(await panel.getByRole("button", { name: "Promote to Issue" }).isDisabled(), true);
    panel.once("dialog", (dialog) => dialog.accept());
    await panel.getByRole("button", { name: "Capture Screenshot", exact: true }).click();
    await panel.getByRole("img", { name: "Captured development viewport" }).waitFor();
    assert(await panel.locator("img").evaluate((img) => img.complete && img.naturalWidth > 0));
    assert(await panel.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await panel.waitForFunction(
      () => document.querySelector(".action-panel")?.getAttribute("aria-busy") === "false",
    );
    assert.equal(await panel.locator(".notice").getAttribute("data-status"), "idle");
    const clippedControls = await panel.locator(".action-panel").evaluate((card) => {
      const outer = card.getBoundingClientRect();
      return [...card.querySelectorAll("button:not([hidden]), input, label")]
        .filter((control) => {
          const rect = control.getBoundingClientRect();
          return rect.width && (rect.left < outer.left || rect.right > outer.right);
        })
        .map((control) => control.textContent || control.tagName);
    });
    assert.deepEqual(clippedControls, [], "Action controls must remain inside the card");
    await panel.screenshot({ path: resolve(artifacts, `sidepanel-${width}.png`), fullPage: true });
    states.push({
      width,
      explicitRegistration: true,
      firstReadCount: 1,
      stateSourceReturn: true,
      savedIssueRead: true,
      copyLoadedWithoutRead: true,
      sourceReturnFocus: true,
      confirmedCreateReadFailureRetry: true,
      unknownNoReplay: true,
      workflowCounts: Object.fromEntries(
        await Promise.all(
          ["snapshot", "children", "state", "plan", "create", "detail", "issues"].map(
            async (action) => [action, await count(action)],
          ),
        ),
      ),
      screenshotRendered: true,
      horizontalOverflow: false,
      clippedActionControls: false,
      completedBusyIndicator: "idle",
    });
    await panel.getByRole("button", { name: "Discard Screenshot" }).click();
    assert.equal(await panel.locator("img").count(), 0);
    await panel.getByText("Manage targets", { exact: true }).click();
    await panel.getByRole("combobox", { name: /^Selected target/ }).focus();
    await panel.evaluate(() => globalThis.fixtureTargetState("stale", "document-changed"));
    await panel
      .getByText("This pinned document changed. Rebind to use the new document.", { exact: true })
      .waitFor();
    assert.equal(
      await panel.getByRole("button", { name: "Rebind and read", exact: true }).isVisible(),
      true,
    );
    assert.equal(
      await panel
        .getByRole("combobox", { name: /^Selected target/ })
        .evaluate((control) => document.activeElement === control),
      true,
    );
    assert.equal(
      await panel.getByRole("button", { name: "Run Component Audit", exact: true }).isDisabled(),
      true,
    );
    assert(await panel.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (width === 300)
      await panel.screenshot({
        path: resolve(artifacts, "sidepanel-recovery-300.png"),
        fullPage: true,
      });
    await panel.close();
  }
  assert.deepEqual(errors, []);
  const result = {
    startedAt,
    completedAt: new Date().toISOString(),
    chromium: browser.version(),
    artifacts,
    consumedBundles: [...consumed.values()].sort((a, b) => a.path.localeCompare(b.path)),
    fixtureSha256: fingerprint(await readFile(fileURLToPath(import.meta.url))),
    evidence:
      "Current built bundles in Chromium with mocked Chrome transport; not installed-extension acceptance",
    manifestEntries: "pass",
    contentEvidence,
    sidepanel: states,
    pageErrors: errors,
  };
  await writeFile(resolve(artifacts, "result.json"), `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify(result));
} catch (error) {
  if (browser) {
    for (const [index, page] of browser
      .contexts()
      .flatMap((context) => context.pages())
      .entries()) {
      await page
        .screenshot({ path: resolve(artifacts, `failure-${index}.png`), fullPage: true })
        .catch(() => {});
      await writeFile(resolve(artifacts, `failure-${index}.html`), await page.content()).catch(
        () => {},
      );
      await writeFile(
        resolve(artifacts, `failure-${index}-accessibility.txt`),
        await page.locator("body").ariaSnapshot(),
      ).catch(() => {});
    }
  }
  throw error;
} finally {
  await writeFile(
    resolve(artifacts, "consumed-bundles.json"),
    `${JSON.stringify([...consumed.values()], null, 2)}\n`,
  );
  await browser?.close();
  await new Promise((resolveClosed) => server.close(resolveClosed));
}
