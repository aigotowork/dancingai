/** Verify actual MV3 sidepanel -> Worker/Document proof -> real instrumented React component reading. */
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer as httpServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createDebugServer } from "@dancingai/server";
import { chromium, expect } from "@playwright/test";
import { attachTarget } from "../cdp-target.mjs";

const root = resolve(import.meta.dirname, "../../../.."),
  app = join(root, "apps/browser");
const exampleRequire = createRequire(
  join(root, ".tools/inspection-development/examples/react-basic/package.json"),
);
const { createServer } = await import(pathToFileURL(exampleRequire.resolve("vite")));
const { default: react } = await import(
  pathToFileURL(exampleRequire.resolve("@vitejs/plugin-react"))
);
const { debugToolsPlugin } = await import(
  pathToFileURL(join(root, "capabilities/inspection/vite-plugin/dist/index.js"))
);
const directory = await mkdtemp(join(tmpdir(), "toto-browser-issue-run-"));
const evidence = process.env.BROWSER_ISSUE_EVIDENCE ?? join(app, ".docs/issue-composition");
await mkdir(evidence, { recursive: true });
const checks = [],
  errors = [],
  hashes = {},
  runtimeRequests = [],
  workerRequests = [],
  workerReplies = [];
async function click(expression) {
  const point = await panel.evaluate(
    `(()=>{const el=${expression};el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`,
  );
  await panel.send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    button: "left",
    clickCount: 1,
    ...point,
  });
  await panel.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    button: "left",
    clickCount: 1,
    ...point,
  });
}
const button = (text) =>
  `[...document.querySelectorAll('button')].find(el=>el.textContent.trim()===${JSON.stringify(text)})`;
let context, server, vite, panel, result;
async function record(path, prefix) {
  for (const item of await readdir(path, { withFileTypes: true })) {
    const file = join(path, item.name),
      label = prefix + "/" + item.name;
    if (item.isDirectory()) await record(file, label);
    else
      hashes[label] = createHash("sha256")
        .update(await readFile(file))
        .digest("hex");
  }
}
try {
  await cp(join(app, "dist"), join(directory, "extension"), { recursive: true });
  await record(join(directory, "extension"), "extension");
  context = await chromium.launchPersistentContext(join(directory, "profile"), {
    executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: false,
    args: ["--enable-unsafe-extension-debugging", "--disable-background-networking"],
    ignoreDefaultArgs: ["--disable-extensions"],
  });
  const browser = context.browser(),
    cdp = await browser.newBrowserCDPSession();
  const extension = await cdp.send("Extensions.loadUnpacked", {
    path: join(directory, "extension"),
  });
  server = createDebugServer({
    port: 0,
    storageMode: "persistent",
    storageDir: join(directory, "store"),
  });
  const address = await server.start();
  const reserve = httpServer();
  reserve.listen(0, "127.0.0.1");
  await once(reserve, "listening");
  const port = reserve.address().port;
  await new Promise((done) => reserve.close(done));
  vite = await createServer({
    root: join(import.meta.dirname, "../inspection-composition/fixture"),
    configFile: false,
    cacheDir: join(directory, "cache"),
    logLevel: "error",
    plugins: [
      react(),
      debugToolsPlugin({
        serverUrl: address.runtimeWsUrl,
        wrapper: false,
        include: ["src/**/*.tsx"],
        exclude: [],
      }),
    ],
    resolve: { dedupe: ["react", "react-dom"] },
    server: { host: "127.0.0.1", port, strictPort: true, fs: { allow: [root] } },
  });
  await vite.listen();
  const observe = (page) =>
    page.on("websocket", (socket) =>
      socket.on("framereceived", ({ payload }) => {
        try {
          const frame = JSON.parse(payload);
          if (frame.method) runtimeRequests.push(frame);
        } catch {}
      }),
    );
  const page = await context.newPage();
  observe(page);
  const url = `http://127.0.0.1:${port}/`;
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(url);
  await expect(page.getByRole("heading", { name: "Browser inspection sample" })).toBeVisible();
  const targets = await cdp.send("Target.getTargets", {
    filter: [{ type: "tab", exclude: false }, { exclude: true }],
  });
  const target = targets.targetInfos.find((item) => item.url === url);
  assert(target);
  await cdp.send("Extensions.triggerAction", { id: extension.id, targetId: target.targetId });
  let panelTarget;
  await expect
    .poll(async () => {
      panelTarget = (await cdp.send("Target.getTargets")).targetInfos.find(
        (item) => item.url === `chrome-extension://${extension.id}/sidepanel/index.html`,
      );
      return !!panelTarget;
    })
    .toBe(true);
  panel = await attachTarget(cdp, panelTarget.targetId);
  await panel.wait(
    "[...document.querySelectorAll('button')].some(el=>el.textContent==='Development inspection')",
    "sidepanel mount",
  );
  await panel.clickText("Development inspection");
  await panel.wait("document.querySelector('.connection-setup')", "inspection mount");
  await panel.wait(
    "[...document.querySelectorAll('.connection-setup button')].some(el=>el.textContent==='Use profile' && !el.disabled)",
    "initial connection snapshot",
  );
  await panel.evaluate(
    `(()=>{document.querySelector('.connection-setup').open=true;const label=[...document.querySelectorAll('.connection-setup label')].find(el=>el.textContent.startsWith('Server endpoint'));label.querySelector('input').value=${JSON.stringify(address.clientWsUrl)};})()`,
  );
  await panel.clickText("Use profile");
  await panel.wait(
    `document.querySelector('.connection-setup input').value===${JSON.stringify(address.clientWsUrl)}`,
    "selected local profile",
  );
  await expect
    .poll(async () => {
      const connection = await panel.evaluate(
        "chrome.runtime.sendMessage({type:'dancingai.connection.request',action:'snapshot',requestId:crypto.randomUUID()})",
      );
      return connection?.state?.profile?.endpoint;
    })
    .toBe(address.clientWsUrl);
  await panel.wait(
    "!document.querySelector('.connection-setup button').disabled",
    "configuration response",
  );
  await panel.clickText("Connect");
  await panel.wait(
    "document.querySelector('.connection-summary-status')?.textContent.includes('connected')",
    "actual listener connection",
  );
  await panel.clickText("Discover pages");
  await panel.wait(
    `([...document.querySelectorAll('.target-discovery option')].some(el=>el.textContent.includes(':${port}')))`,
    "real page candidate",
  );
  await panel.evaluate(
    `(()=>{const select=document.querySelector('.target-discovery select');select.value=[...select.options].find(el=>el.textContent.includes(':${port}')).value;select.dispatchEvent(new Event('change',{bubbles:true}));})()`,
  );
  await panel.evaluate("document.querySelectorAll('.target-discovery select')[1].value='pinned'");
  await panel.clickText("Register and read");
  await panel.wait(
    "document.querySelector('.target-status')?.textContent.includes('Ready')",
    "actual exact Document proof",
  );
  await panel.wait(
    "[...document.querySelectorAll('.component-name')].some(el=>el.textContent==='InspectionSample')",
    "shared root",
  );
  const initial = await panel.evaluate(
    "chrome.runtime.sendMessage({type:'dancingai.sidepanel.targets.request',requestId:crypto.randomUUID(),action:'snapshot'})",
  );
  const binding = initial.state.registry.targets.find(
    (item) => item.targetId === initial.state.registry.selectedTargetId,
  )?.binding;
  assert(binding?.chromeDocumentId);
  assert(binding?.contentDocumentId);
  assert.equal(initial.state.view.snapshot.componentReading.session.id, binding.runtimeSessionId);
  await panel.clickText("Expand InspectionSample");
  await panel.wait(
    "[...document.querySelectorAll('.component-name')].some(el=>el.textContent==='InspectionChild')",
    "shared direct children",
  );
  await click(
    "[...document.querySelectorAll('.component-row')].find(el=>el.querySelector('.component-name')?.textContent==='InspectionChild').querySelector('[data-component-id]')",
  );
  await panel.wait(
    "document.querySelector('.state-facts')?.textContent.includes('reviewCount')",
    "real named Hook state",
  );
  await panel.wait(
    "[...document.querySelectorAll('button')].some(el=>el.textContent==='View component source')",
    "shared source read",
  );
  checks.push(
    "Actual built MV3 explicit registration and exact Chrome/Content/Runtime binding; shared roots/children/source and explicit named state",
  );
  const snapshot = () =>
    panel.evaluate(
      "chrome.runtime.sendMessage({type:'dancingai.sidepanel.targets.request',requestId:crypto.randomUUID(),action:'snapshot'})",
    );
  const evidenceReads = () =>
    workerReplies.filter(
      ({ message, reply }) =>
        reply.type === "dancingai.sidepanel.snapshot.result" ||
        (reply.type === "dancingai.sidepanel.workflow.result" &&
          ["issues", "trace", "context"].includes(message.action)),
    ).length +
    runtimeRequests.filter((item) =>
      [
        "get_page_snapshot",
        "dive_into_component",
        "get_component_state",
        "get_component_source",
        "get_issues",
        "get_issue_trace",
        "get_review_context",
      ].includes(item.method),
    ).length;
  const refFrom = (value) => value.state.view.ref;
  const refuse = async (ref, issueId) => {
    const before = evidenceReads();
    const response = await panel.evaluate(
      `chrome.runtime.sendMessage(${JSON.stringify({ type: "dancingai.sidepanel.workflow.request", requestId: randomUUID(), target: ref, action: "trace", params: { issueId, limit: 20 } })})`,
    );
    assert.equal(response.type, "dancingai.error");
    assert.equal(evidenceReads(), before);
    return response.reason;
  };

  await panel.send("Runtime.enable");
  await panel.send("Runtime.addBinding", { name: "__recordInspectionRequest" });
  await panel.send("Runtime.addBinding", { name: "__recordInspectionReply" });
  panel.on("Runtime.bindingCalled", (event) => {
    if (event.name === "__recordInspectionRequest") workerRequests.push(JSON.parse(event.payload));
    if (event.name === "__recordInspectionReply") workerReplies.push(JSON.parse(event.payload));
  });
  // Record real replies and deliberately lose one saved-context delivery after its real read.
  await panel.evaluate(
    `(()=>{const original=chrome.runtime.sendMessage.bind(chrome.runtime);globalThis.__wire=[];chrome.runtime.sendMessage=async message=>{globalThis.__recordInspectionRequest(JSON.stringify(message));const reply=await original(message);globalThis.__recordInspectionReply(JSON.stringify({message,reply}));__wire.push({message,reply});if(globalThis.__loseContext && message.action==='context'){globalThis.__loseContext=false;throw new Error('controlled saved-context delivery loss');}return reply;};})()`,
  );
  await click(button("Record Issue"));
  await panel.wait(
    "[...document.querySelectorAll('button')].some(el=>el.textContent==='Create Issue' && !el.disabled===false)",
    "pinned original draft",
  );
  await click("document.querySelector('.workflow-field textarea')");
  await panel.send("Input.insertText", { text: "Saved browser Issue with original evidence" });
  await panel.wait(
    "[...document.querySelectorAll('button')].some(el=>el.textContent==='Create Issue' && !el.disabled)",
    "actual capture plan admission",
  );
  const beforeCreate = runtimeRequests.filter(
    (item) => item.method === "create_review_issue_capture",
  ).length;
  await click(button("Create Issue"));
  await panel.wait(
    "document.querySelector('.workflow-detail h2')?.textContent==='Issue created'",
    "canonical original creation",
  );
  const receipt = await panel.evaluate(
    "__wire.find(entry=>entry.message.action==='create').reply.result",
  );
  assert.equal(receipt.status, "confirmed");
  const issue = receipt.value.issue;
  assert.equal(issue.scope.sessionId, binding.runtimeSessionId);
  assert.equal(issue.evidence.screenshot.status, "not-requested");
  assert.equal(
    runtimeRequests.filter((item) => item.method === "create_review_issue_capture").length,
    beforeCreate + 1,
  );
  await panel.evaluate("globalThis.__loseContext=true");
  await click(button("Read saved Issue"));
  await panel.wait(
    "document.querySelector('.panel-workflow')?.getAttribute('aria-busy')==='false' && document.body.innerText.includes('Evidence read failed')",
    "real context delivery loss visible independently of trace",
  );
  assert.equal(
    await panel.evaluate("document.querySelector('.workflow-detail h2')?.textContent"),
    issue.annotation.content,
  );
  const afterCreate = runtimeRequests.filter(
    (item) => item.method === "create_review_issue_capture",
  ).length;
  await click(button("Read saved evidence again"));
  await panel.wait(
    "document.querySelectorAll('.saved-section').length>0 && document.querySelector('.panel-workflow')?.getAttribute('aria-busy')==='false'",
    "original saved context read recovery",
  );
  assert.equal(
    runtimeRequests.filter((item) => item.method === "create_review_issue_capture").length,
    afterCreate,
  );
  const readsAfterDetail = evidenceReads();
  await panel.evaluate(
    "globalThis.__copy=null;Object.defineProperty(navigator.clipboard,'writeText',{configurable:true,value:async value=>{globalThis.__copy=value;}})",
  );
  await click(button("Copy loaded evidence"));
  const copy = JSON.parse(await panel.evaluate("globalThis.__copy"));
  assert.equal(copy.issueId, issue.id);
  assert.equal(copy.detail.trace.value.trace.issue.id, issue.id);
  assert.equal(copy.detail.context.value.context.issueId, issue.id);
  assert.equal(evidenceReads(), readsAfterDetail);
  await panel.send("Emulation.setDeviceMetricsOverride", {
    width: 360,
    height: 850,
    deviceScaleFactor: 1,
    mobile: false,
  });
  assert.equal(await panel.evaluate("document.documentElement.scrollWidth<=innerWidth+1"), true);
  await click(button("Read saved section"));
  await panel.wait(
    "[...document.querySelectorAll('button')].some(el=>el.textContent==='Back to saved Issue')",
    "saved source",
  );
  await click(button("Back to saved Issue"));
  await panel.wait(
    "document.activeElement?.textContent==='Read saved section'",
    "source focus return",
  );
  assert.equal(evidenceReads(), readsAfterDetail);
  await panel.screenshot(join(evidence, "saved-issue-360.png"));
  await click(button("Back to saved Issues"));
  await click(button("Read Issue list"));
  await panel.wait(
    `!!document.querySelector('[data-issue-id="${issue.id}"]')`,
    "same canonical queue",
  );
  await click(`document.querySelector('[data-issue-id="${issue.id}"]')`);
  await panel.wait(
    "document.querySelectorAll('.saved-section').length>0 && document.querySelector('.panel-workflow')?.getAttribute('aria-busy')==='false'",
    "same Issue open",
  );
  await click(button("Back to saved Issues"));
  await panel.wait(
    `document.activeElement?.dataset.issueId===${JSON.stringify(issue.id)}`,
    "queue focus return",
  );
  checks.push(
    "Original explicit Review creates exactly one canonical Issue; source/trace/context use its ID; controlled loss after genuine saved-context read recovers without another create",
  );
  checks.push(
    "Shared canonical queue/20-event trace/saved context; loaded-only copy callback, saved source and 360px back/focus collect nothing",
  );
  const originalRef = refFrom(await snapshot()),
    beforeOther = evidenceReads();
  const other = await context.newPage();
  observe(other);
  await other.goto(url + "?other");
  await expect(other.getByRole("heading", { name: "Browser inspection sample" })).toBeVisible();
  await panel.evaluate("dispatchEvent(new Event('focus'))");
  await snapshot();
  assert.equal(evidenceReads(), beforeOther);
  const otherTab = await panel.evaluate(
    `chrome.tabs.query({}).then(tabs=>tabs.find(tab=>tab.url===${JSON.stringify(url + "?other")}).id)`,
  );
  const register = async () => {
    await panel.evaluate(
      "document.querySelector('.target-management').open=true;document.querySelector('.target-discovery').open=true",
    );
    await panel.clickText("Discover pages");
    await panel.wait(
      `!![...document.querySelector('.target-discovery select').options].find(el=>el.value===${JSON.stringify(String(otherTab))})`,
      "second candidate",
    );
    await panel.evaluate(
      `(()=>{const select=document.querySelector('.target-discovery select');select.value=${JSON.stringify(String(otherTab))};select.dispatchEvent(new Event('change',{bubbles:true}));document.querySelectorAll('.target-discovery select')[1].value='pinned';})()`,
    );
    await panel.clickText("Register and read");
    await panel.wait(
      "document.querySelector('.target-status')?.textContent.includes('Ready')",
      "new exact admission",
    );
    await panel.wait(
      "!document.querySelector('.issue-row') && !document.querySelector('.saved-section')",
      "new Document has no old saved Issue",
    );
  };
  await register();
  const second = await snapshot();
  assert.notEqual(second.state.registry.selectedTargetId, originalRef.targetId);
  assert.equal(second.state.view.snapshot.issueReading.issues.length, 0);
  const switched = await refuse(originalRef, issue.id);
  const currentForeign = await refuse(refFrom(second), issue.id);
  assert.equal(currentForeign, "operation-unavailable");
  // A known created draft remains original, even while the current target cannot read it.
  await click(button("View created Issue · InspectionChild"));
  await panel.wait(
    "document.body.innerText.includes('Original target changed')",
    "created draft stays pinned",
  );
  assert.equal(
    await panel.evaluate(
      "[...document.querySelectorAll('button')].find(el=>el.textContent==='Read saved Issue').disabled",
    ),
    true,
  );
  await click(button("Back to inspection"));
  checks.push(
    "Other tab/focus cannot read/select; explicit second Document clears shared Issue facts, refuses old ref " +
      switched +
      " and current foreign Issue " +
      currentForeign +
      "; created draft stays pinned",
  );
  const beforeNavigation = evidenceReads(),
    oldRef = refFrom(second);
  await other.reload();
  await panel.wait(
    "document.querySelector('.target-status')?.textContent.includes('pinned document changed')",
    "navigation withdraws",
  );
  await panel.evaluate("dispatchEvent(new Event('focus'))");
  await snapshot();
  assert.equal(evidenceReads(), beforeNavigation);
  await refuse(oldRef, issue.id);
  await panel.clickText("Rebind and read");
  await panel.wait(
    "document.querySelector('.target-status')?.textContent.includes('Ready')",
    "explicit Document rebind",
  );
  const rebound = await snapshot();
  assert.notEqual(
    rebound.state.registry.targets.find(
      (item) => item.targetId === rebound.state.registry.selectedTargetId,
    ).binding.chromeDocumentId,
    second.state.registry.targets.find(
      (item) => item.targetId === second.state.registry.selectedTargetId,
    ).binding.chromeDocumentId,
  );
  const beforeDisconnect = evidenceReads(),
    prior = refFrom(rebound);
  await panel.clickText("Disconnect");
  await panel.wait(
    "!document.querySelector('.issue-row') && !document.querySelector('.saved-section')",
    "disconnect withdraws",
  );
  await refuse(prior, issue.id);
  await panel.clickText("Connect");
  await panel.wait(
    "document.querySelector('.connection-summary-status')?.textContent.includes('connected')",
    "reconnect without replay",
  );
  await snapshot();
  assert.equal(evidenceReads(), beforeDisconnect);
  await register();
  const oldWorker = await snapshot(),
    beforeRestart = evidenceReads();
  await panel.send("ServiceWorker.enable");
  await panel.send("ServiceWorker.stopAllWorkers");
  const restarted = await snapshot();
  assert.notEqual(
    restarted.state.registry.workerInstanceId,
    oldWorker.state.registry.workerInstanceId,
  );
  assert.equal(restarted.state.registry.targets.length, 0);
  await refuse(refFrom(oldWorker), issue.id);
  await panel.evaluate("dispatchEvent(new Event('focus'))");
  await panel.wait(
    "!document.querySelector('.issue-row') && !document.querySelector('.saved-section')",
    "old Worker facts revoked",
  );
  assert.equal(evidenceReads(), beforeRestart);
  checks.push(
    "Actual pinned navigation, disconnect/reconnect and Chrome Worker restart refuse original authority; no notification/focus replay",
  );
  await panel.evaluate("dispatchEvent(new PageTransitionEvent('pagehide'))");
  await panel.close();
  panel = undefined;
  await cdp.send("Target.closeTarget", { targetId: panelTarget.targetId });
  await page.getByRole("button", { name: "Increment review count" }).click();
  await expect(page.getByText("Review count: 8")).toBeVisible();
  assert.equal(
    runtimeRequests.filter((item) => item.method === "create_review_issue_capture").length,
    1,
  );
  assert.equal(
    runtimeRequests.filter((item) =>
      ["get_component_state", "get_component_source"].includes(item.method),
    ).length,
    2,
  );
  assert.deepEqual(errors, []);
  checks.push(
    "Actual Panel disposal leaves the genuine React business page usable; exactly one create, no additional component evidence collection during saved reads",
  );
  result = {
    status: "pass",
    chrome: browser.version(),
    node: process.version,
    extensionId: extension.id,
    binding,
    issue,
    copy,
    checks,
    runtimeRequests,
    workerRequests,
    workerReplies,
    hashes,
    errors,
  };
} catch (error) {
  result = {
    status: "fail",
    error: String(error),
    checks,
    errors,
    hashes,
    runtimeRequests,
    workerRequests,
    workerReplies,
  };
  await panel?.screenshot(join(evidence, "failure.png")).catch(() => {});
  throw error;
} finally {
  await panel?.close().catch(() => {});
  await context?.close();
  await vite?.close();
  await server?.stop();
  await rm(directory, { recursive: true, force: true });
  await writeFile(
    join(evidence, "browser-result.json"),
    JSON.stringify({ ...result, cleanup: { directory, closed: true, removed: true } }, null, 2),
  );
  console.log(JSON.stringify({ status: result?.status, checks, directory, closed: true }));
}
