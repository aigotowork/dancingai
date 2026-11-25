/** @aiPurpose Check portable context facts and explicit-copy effect/lifetime boundaries. */
// @vitest-environment jsdom
import {act} from "react";
import {createRoot} from "react-dom/client";
import {afterEach, expect, it, vi} from "vitest";
import type {PageInspectionController, PageInspectionSnapshot} from "@dancingai/inspection-page/inspection-ui/control";
import type {ReviewCapturePreview} from "@dancingai/inspection-contracts/protocol";
import type {PageV2Scope} from "../src/v2/contracts.js";
import {formatPageAgentContext, type PageAgentContext} from "../src/context/index.js";
import {PageContextCopy} from "../src/context/view.js";
Object.assign(globalThis, {IS_REACT_ACT_ENVIRONMENT: true});
const selection = {selectionId: "selection", target: {type: "component" as const, componentId: "root"}, selectedAt: 1};
const component = {id: "root", displayName: "Cart", useSiteId: "site", childCount: 0, flags: {}, lastSeenAt: 1, source: {file: "src/Cart.tsx", line: 4, column: 12}};
const input: PageAgentContext = {page: {url: "http://localhost/cart", title: "Cart"}, annotation: "Total is wrong", severity: "bug", preparedAt: 10, selection, component};
const preview: ReviewCapturePreview = {id: "preview", scope: {projectId: "project", sessionId: "session"}, selection, capturedAt: 2, expiresAt: 300002, facts: {state: {status: "captured", capturedAt: 3, value: {count: 2, missing: {$type: "undefined"}}}, visual: {status: "unavailable", reason: "not-supported"}, timeline: {status: "unavailable", reason: "not-requested"}}, screenshots: []};
it("keeps actionable original source, selection identity and actual facts without generic tail sections", () => {
  const text = formatPageAgentContext({...input, preview});
  for (const expected of ["Total is wrong", "Component: Cart", "Original source: src/Cart.tsx:4:12", "Component ID: root", "Use site ID: site", '"selectionId": "selection"', '"count": 2', '"$type": "undefined"', "### visual\nUnavailable: not-supported"]) expect(text).toContain(expected);
  for (const omitted of ["现场缺口", "图片与使用边界", "Workbench", "服务端专属组件", "未请求截图", "### timeline", "dancingai file", "icomment file"]) expect(text).not.toContain(omitted);
  expect(formatPageAgentContext({...input, selection: {...selection, target: {type: "component", componentId: "other"}}})).not.toContain("src/Cart.tsx");
});
it("text-only copy centers the description and source without empty evidence or image notices", () => {
  const text = formatPageAgentContext(input);
  expect(text).toMatch(/^# Page issue context\n\n## User description\nTotal is wrong/);
  expect(text).toContain("Original source: src/Cart.tsx:4:12");
  for (const omitted of ["原始现场", "现场缺口", "图片", "未创建", "权限", "CLI", "redacted"]) expect(text).not.toContain(omitted);
  expect(formatPageAgentContext({...input, component: {...component, source: {file: "src/Cart.tsx", line: 4}}})).toContain("Original source: src/Cart.tsx:4\n");
});
it("does not invent source, selection or facts when original metadata is absent or mismatched", () => {
  const {source: _source, ...withoutSource} = component;
  expect(formatPageAgentContext({...input, component: withoutSource})).toContain("Source: not provided for this component.");
  const mismatch = formatPageAgentContext({...input, selection: {...selection, target: {type: "component", componentId: "other"}}});
  expect(mismatch).toContain("no component data matched the selected ID"); expect(mismatch).not.toContain("Component: Cart");
  const noSelection = formatPageAgentContext({...input, selection: null});
  expect(noSelection).toContain("No object selected"); expect(noSelection).not.toContain('"type": "page"');
});
it("keeps requested capture failures and original partial coverage beside their affected evidence", () => {
  const failed = formatPageAgentContext({...input, unavailableReason: "现场采集失败：timeout；未重试。"});
  expect(failed).toContain("## Original evidence\n现场采集失败：timeout；未重试。");
  expect(failed).not.toContain("现场缺口");
  const text = formatPageAgentContext({...input, preview: {...preview, facts: {...preview.facts, state: {status: "captured", capturedAt: 3, value: {count: 2}, coverage: {partial: true, truncated: true, limitations: ["node-limit"]}}}, screenshots: [{status: "unavailable", role: "component", reason: "capture-failed"}]}});
  expect(text).toContain('"truncated": true'); expect(text).toContain('"node-limit"');
  expect(text).toContain("component: unavailable (capture-failed).");
});
it("bounds oversized facts with explicit truncation and omits image bytes", () => {
  const text = formatPageAgentContext({...input, preview: {...preview, facts: {...preview.facts, state: {status: "captured", capturedAt: 3, value: "x".repeat(15000)}}, screenshots: [{status: "captured", role: "component", capturedAt: 4, width: 1, height: 1, mimeType: "image/png", base64: "SECRET_BYTES"}]}});
  expect(text).toContain("this item is truncated"); expect(text).not.toContain("SECRET_BYTES"); expect(text).toContain('"width": 1'); expect(text.length).toBeLessThan(14000);
  expect(text).toContain("### Screenshots (attach originals separately)");
});
it("lists actual reference metadata as separate attachments without pixel data", () => {
  const text = formatPageAgentContext({...input, references: [{name: "target.png", mediaType: "image/png", width: 50, height: 20}]});
  expect(text).toContain("## Reference images (attach originals separately)"); expect(text).toContain('"name":"target.png"');
  expect(text).not.toContain("Original evidence"); expect(text).not.toContain("图片与使用边界");
});
const cleanup: Array<() => void> = [];
afterEach(async () => {await act(async () => {cleanup.splice(0).forEach(close => close());}); vi.restoreAllMocks();});
async function fixture(reply: () => Promise<unknown> = async () => ({status: "captured", preview}), includeScreenshot = false) {
  let current = true;
  let snapshot = {annotation: input.annotation, severity: "bug", selection, component, includeScreenshot, task: "review-draft"} as PageInspectionSnapshot;
  const controller = {getSnapshot: () => snapshot, getReferenceImageDrafts: () => []} as unknown as PageInspectionController;
  const request = vi.fn(reply), clipboard = vi.fn(async (_text: string) => {});
  Object.defineProperty(navigator, "clipboard", {configurable: true, value: {writeText: clipboard}});
  const scope = {session: {id: "session", projectId: "project"}, key: "scope", isCurrent: () => current, transport: {request}} as unknown as PageV2Scope;
  const container = document.createElement("div"); document.body.append(container); const root = createRoot(container);
  cleanup.push(() => {root.unmount(); container.remove();});
  const render = async (admission: PageV2Scope | null = scope) => {await act(async () => {root.render(<PageContextCopy controller={controller} snapshot={snapshot} scope={admission} document={document} disabled={false}/>);});};
  await render();
  const click = async (label: string) => {await act(async () => {const button = [...container.querySelectorAll("button")].find(node => node.textContent === label); expect(button).toBeTruthy(); button!.click();});};
  return {container, request, clipboard, render, click, revoke: () => {current = false;}, edit: async () => {snapshot = {...snapshot, annotation: "changed"}; await render();}};
}
it("mount collects nothing; disconnected text copy works and clipboard denial exposes manual text", async () => {
  const f = await fixture(); expect(f.request).not.toHaveBeenCalled(); await f.render(null);
  f.clipboard.mockRejectedValueOnce(new Error("denied")); await f.click("仅复制文字与对象");
  expect(f.request).not.toHaveBeenCalled(); expect(f.container.textContent).toContain("手动复制全文");
  expect(f.container.querySelector("textarea")?.value).toContain("Total is wrong");
  expect(f.container.querySelector("textarea")?.value).not.toContain("Original evidence");
  await f.click("选择全文"); expect(f.container.querySelector("textarea")?.selectionStart).toBe(0);
});
it("explicit capture copies validated preview once without any save request", async () => {
  const f = await fixture(); await f.click("采集现场并复制给 Agent");
  expect(f.request).toHaveBeenCalledTimes(1); expect(f.request).toHaveBeenCalledWith({method: "capture_review_preview", sessionId: "session", params: {selection, includeScreenshot: false}});
  expect(f.clipboard).toHaveBeenCalledTimes(1); expect(f.clipboard.mock.calls[0]?.[0]).toContain('"count": 2');
  expect(f.container.textContent).toContain("已复制，可直接粘贴给 Agent。");
  expect(f.container.textContent).not.toContain("图片请单独附加");
});
it("keeps captured images downloadable and shows the image hint only when images exist", async () => {
  const f = await fixture(async () => ({status: "captured", preview: {...preview, screenshots: [{status: "captured", role: "component", capturedAt: 4, width: 1, height: 1, mimeType: "image/png", base64: "AQID"}, {status: "unavailable", role: "parent", reason: "not-supported"}, {status: "unavailable", role: "page", reason: "not-supported"}]}}), true);
  await f.click("采集现场并复制给 Agent");
  expect(f.container.querySelector('a[download="screenshot-component.png"]')?.getAttribute("href")).toBe("data:image/png;base64,AQID");
  expect(f.container.textContent).toContain("图片请单独附加");
  expect(f.clipboard.mock.calls[0]?.[0]).not.toContain("AQID");
});
it.each(["edit", "revoke", "cancel"])("%s fences late capture and never retries", async reason => {
  let resolve!: (result: unknown) => void; const f = await fixture(() => new Promise(done => {resolve = done;}));
  await f.click("采集现场并复制给 Agent");
  if (reason === "edit") await f.edit(); else if (reason === "revoke") f.revoke(); else await f.click("停止等待采集");
  await act(async () => {resolve({status: "captured", preview});});
  expect(f.clipboard).not.toHaveBeenCalled(); expect(f.request).toHaveBeenCalledTimes(1); expect(f.container.querySelector("textarea")).toBeNull();
});
it("wrong-scope evidence is excluded while useful draft survives as a clearly limited copy", async () => {
  const f = await fixture(async () => ({status: "captured", preview: {...preview, scope: {projectId: "other", sessionId: "session"}}}));
  await f.click("采集现场并复制给 Agent");
  const text = f.container.querySelector("textarea")!.value;
  expect(text).toContain("The evidence did not match the original object or page scope"); expect(text).toContain("Total is wrong"); expect(text).not.toContain('"count": 2'); expect(f.request).toHaveBeenCalledTimes(1);
});
