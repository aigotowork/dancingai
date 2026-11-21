/** Real React fixture for stable location clues, mounted identity and Browser marker recovery. */
import { installReact19ComponentIdentity } from "../../../../src/runtime/react/index.js";
import { locateSavedIssues } from "../../../../../apps/browser/src/markers/locations.ts";
import { mountIssueMarkers } from "../../../../../apps/browser/src/content/issue-markers.ts";
import { MARKERS } from "../../../../../apps/browser/src/markers/contracts.ts";

const definitions = ["Page", "Card", "Unkeyed"].map((displayName, index) => ({
  useSiteId: `dus_${String(index + 1).padStart(32, "0")}`,
  displayName, source: { file: "identity-fixture.js", line: index + 1, column: 0 },
}));
const producer = installReact19ComponentIdentity({ scope: document, definitions: { generation: 0, definitions } });
const React = await import("react");
const { createRoot } = await import("react-dom/client");
const { flushSync } = await import("react-dom");
const h = React.createElement;
const marker = (name) => ({ __dancingaiUseSiteId: definitions.find((entry) => entry.displayName === name).useSiteId });
const mount = document.createElement("main");
document.body.append(mount);
const root = createRoot(mount);
let generation = 0, definitionsGeneration = 0, records = [], order = ["a", "b"], unkeyed = true;
let activeIssue, originalSelected, lastLocations;
function Card({ label }) { return h("article", { "data-card": label, style: { width: 240, height: 110, margin: 16, padding: 16, background: "#e2e8f0" } }, `Card ${label}`); }
function Page() { return h("section", null, order.map((key) => h(Card, { ...marker("Card"), key, label: key })), unkeyed ? [h(Card, { ...marker("Unkeyed"), label: "duplicate-a" }), h(Card, { ...marker("Unkeyed"), label: "duplicate-b" })] : null); }
const ref = { workerInstanceId: "fixture", targetId: "target", targetRevision: 1, selectionRevision: 1 };
const identity = { contentDocumentId: crypto.randomUUID(), contentGeneration: 1 };
const scope = { projectId: "fixture-project", sessionId: crypto.randomUUID() };
const lease = producer.acquireProviderPorts();
let automatic = true;
const markers = mountIssueMarkers(document, () => identity, (message) => {
  if (message.action === "refresh" && automatic) void refreshMarkers();
  if (message.action === "select") originalSelected = message.issueId;
});
async function refreshRecords() {
  await new Promise((resolve) => setTimeout(resolve, 20));
  const result = producer.refresh({ generation: ++generation, definitionGeneration: definitionsGeneration });
  if (result.status !== "ok") throw new Error(JSON.stringify(result));
  records = result.value.records;
}
function component(label) {
  const result = lease.association.resolveComponentFromElement(document.querySelector(`[data-card="${label}"]`));
  if (result.status !== "ok") throw new Error(JSON.stringify(result));
  return records.find((record) => record.id === result.value.id);
}
async function locate(id) {
  const record = records.find((entry) => entry.id === id);
  if (!record) return { status: "unavailable", reason: "not-mounted" };
  let element;
  for (const candidate of document.querySelectorAll("[data-card]")) {
    const resolved = lease.association.resolveComponentFromElement(candidate);
    if (resolved.status === "ok" && resolved.value.id === id) element = candidate;
  }
  if (!element) return { status: "unavailable", reason: "geometry-unavailable" };
  const box = element.getBoundingClientRect();
  return { status: "located", geometry: { componentId: id, capturedAt: Date.now(), box: { id, x: box.x, y: box.y, width: box.width, height: box.height, visible: true } } };
}
async function refreshMarkers() {
  const measured = markers.handle({ type: MARKERS.measure, requestId: "measure", expected: identity, ref });
  lastLocations = await locateSavedIssues(activeIssue ? [activeIssue] : [], scope, locate, { url: location.href, components: records, truncated: false });
  markers.handle({ type: MARKERS.render, requestId: "render", expected: identity, ref, layoutRevision: measured.layoutRevision, locations: lastLocations });
  return lastLocations;
}
async function render() { flushSync(() => root.render(h(Page, marker("Page")))); await refreshRecords(); await refreshMarkers(); }
await render();
globalThis.identityFixture = {
  version: React.version,
  component,
  records: () => records,
  markerCount: () => markers.root.querySelectorAll(".marker").length,
  async save() {
    const selected = component("a");
    activeIssue = { id: "issue-original", revision: 1, type: "manual_review", scope: { ...scope, url: location.href }, target: { type: "component", componentId: selected.id }, component: selected, annotation: { content: "Original Card a opinion", severity: "suggestion" } };
    await refreshMarkers(); return activeIssue;
  },
  async restore(issue) { activeIssue = issue; await refreshMarkers(); },
  async order(value) { order = value; await render(); },
  async hmr() { producer.replaceDefinitions({ generation: ++definitionsGeneration, definitions }); await refreshRecords(); await refreshMarkers(); },
  async unkeyed(value) { unkeyed = value; await render(); },
  async layout() {
    mount.style.paddingTop = "1000px";
    await new Promise((resolve) => setTimeout(resolve, 50));
    await refreshMarkers();
  },
  automatic(value) { automatic = value; },
  refresh: refreshMarkers,
  locations: () => lastLocations,
  click() { markers.root.querySelector(".marker")?.click(); return originalSelected; },
};
