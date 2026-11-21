// @vitest-environment jsdom
/** Public local/React consumers: no Runtime facade or private host assembly. */
import { afterEach, expect, it, vi } from "vitest";
import { createElement, createRef } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { MessageChannel } from "node:worker_threads";
import { createMemoryIdeaStore } from "@dancingai/inspection-page/feedback-ui/ideas";
import type { ContextComposerPersistence, PromptDraft } from "@dancingai/inspection-page/feedback-ui/context-composer/local";
import { validateContextCapture, type ContextCapture } from "@dancingai/inspection-contracts/context";
import Inspection, { mountLocalInspectionPage, type LocalInspectionPageMount } from "../src/react/index.js";
import { BorrowedContextComposerPanel } from "../src/feedback-session/borrowed-composer.js";
import { ToolPanel } from "../src/v2/layouts/two-panel-layout.js";
import type { ContextComposer } from "../src/feedback-ui/context-composer/index.js";
import type { PageEditorPresentation } from "../src/feedback-session/presentation.js";

const mounts: LocalInspectionPageMount[] = [];
const dialogRestores: (() => void)[] = [];
afterEach(async () => {
  for (const mount of mounts.splice(0)) mount.dispose();
  await Promise.resolve();
  window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: false }));
  for (const restore of dialogRestores.splice(0).reverse()) restore();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

/** JSDOM transport binding only: actual MessagePorts, session coordinator, Page and editor. */
function browserSession(holdFirstConnect = false) {
  vi.stubGlobal("MessageChannel", MessageChannel);
  vi.stubGlobal("CSS", { supports: () => false });
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  const dialog = HTMLDialogElement.prototype;
  for (const [name, open] of [['showModal', true], ['close', false]] as const) {
    const original = Object.getOwnPropertyDescriptor(dialog, name);
    Object.defineProperty(dialog, name, {configurable: true, value: function (this: HTMLDialogElement) {this.open = open;}});
    dialogRestores.push(() => {if (original) Object.defineProperty(dialog, name, original); else Reflect.deleteProperty(dialog, name);});
  }
  const shadows = new WeakMap<Element, ShadowRoot>(), attach = Element.prototype.attachShadow;
  vi.spyOn(Element.prototype, "attachShadow").mockImplementation(function (this: Element, options) { const root = attach.call(this, options); shadows.set(this, root); return root; });
  let held: (() => void) | undefined;
  vi.spyOn(window, "postMessage").mockImplementation((message: unknown, target: string | WindowPostMessageOptions = "*", transfer?: Transferable[]) => {
    const deliver = () => window.dispatchEvent(new MessageEvent("message", { data: message, source: window, ports: (typeof target === "string" ? (transfer ?? []) : (target.transfer ?? [])) as MessagePort[] }));
    if (holdFirstConnect) { holdFirstConnect = false; held = deliver; } else queueMicrotask(deliver);
  });
  function body(host: HTMLElement): HTMLTextAreaElement | null {
    const local = shadows.get(host), ideas = local?.querySelector("[data-harness-ideas]"); const composer = ideas && (shadows.get(ideas) ?? ideas.shadowRoot)?.querySelector("[data-harness-page-context]");
    return composer ? ((shadows.get(composer) ?? composer.shadowRoot)?.querySelector('[aria-label="反馈正文"]') ?? null) : null;
  }
  function all<T extends Element>(host: Element | ShadowRoot, selector: string): T[] {
    const root = host instanceof Element ? (shadows.get(host) ?? host.shadowRoot ?? host) : host; const found = [...root.querySelectorAll<T>(selector)];
    for (const element of root.querySelectorAll("*")) { const nested = shadows.get(element) ?? element.shadowRoot; if (nested) found.push(...all<T>(nested, selector)); }
    return found;
  }
  return { body, all, hasPendingConnect: () => !!held, releaseConnect() { if (!held) throw new Error("No pending original handshake"); held(); held = undefined; } };
}

function localResources() {
  let draft: PromptDraft = { revision: 0, body: "Retained local comment", references: [], nextId: 1 };
  const persistence: ContextComposerPersistence = { async request(input) { if (input.operation === "write-draft") draft = { ...structuredClone(input.content), revision: draft.revision + 1 }; return { ok: true, draft: structuredClone(draft) }; } };
  return { service: false as const, initiallyOpen: true, persistence, ideas: createMemoryIdeaStore() };
}
it("lends the original local editor presentation while real session additions keep the local panel hidden", async () => {
  const ui = browserSession(), options = localResources(); const borrowed: { port?: PageEditorPresentation } = {}; const onShow = vi.fn(), onBrowse = vi.fn(), onClose = vi.fn();
  const first = mountLocalInspectionPage({
    ...options,
    enhancements: [
      {
        id: "borrow-editor",
        label: "完整检查",
        async open(host) {
          expect(await host.editor()).not.toBeNull();
          const port = host.editorPresentation();
          expect(port).not.toBeNull();
          borrowed.port = port!;
          const release = host.takePresentation(), full = document.createElement("div");
          host.container.append(full);
          const container = document.createElement("div");
          full.attachShadow({ mode: "closed" }).append(container);
          const unbind = port!.bind({ onShow, onBrowse, onClose });
          const root = createRoot(container), composer = createRef<ContextComposer>();
          root.render(createElement(ToolPanel, {
            surface: "feedback", name: "反馈", document, subject: false, open: true, onClose,
            children: createElement(BorrowedContextComposerPanel, {port: port!, presentation: "standard", composer, onMounted: () => {}}),
          }));
          return () => { unbind(); root.unmount(); release(); full.remove(); };
        },
      },
    ],
  });
  mounts.push(first);
  await vi.waitFor(() => expect(ui.body(first.element)?.disabled).toBe(false), {timeout: 5000});
  const body = ui.body(first.element)!; const panel = ui.all<HTMLElement>(first.element, '[data-surface="feedback"]')[0]!; const localPresentation = ui.all<HTMLElement>(first.element, ".dv-tools")[0]!.parentElement!; const editor = panel.querySelector(".inspection-local-editor")!, home = editor.parentNode;
  const history = ui.all<HTMLButtonElement>(first.element, '.dv-tool-heading [aria-label="反馈记录"]')[0]!;
  expect(panel.contains(history)).toBe(true);
  const connection = ui.all<HTMLButtonElement>(first.element, '[aria-label="反馈连接"]')[0]!;
  connection.click();
  await vi.waitFor(() => expect(ui.all(first.element, '.dv-feedback-connection')).toHaveLength(1));
  const enhancement = ui.all<HTMLButtonElement>(first.element, "button").find((button) => button.textContent === "完整检查")!;
  enhancement.click();
  await vi.waitFor(() => expect(editor.parentNode).not.toBe(home));
  expect(panel.contains(history)).toBe(false);
  expect(history.closest('.dv-tool-heading')).not.toBeNull();
  expect(localPresentation.hidden).toBe(true);
  const capture: ContextCapture = { snapshot: { kind: "element", basis: "dom-derived", page: { url: document.location.href, title: "" }, capturedAt: "2026-11-13T00:00:00Z", element: { tag: "button", text: "Original owner capture" }, children: [], locators: [], gaps: [], viewport: { width: 800, height: 600, scrollX: 0, scrollY: 0 } } };
  validateContextCapture(structuredClone(capture));
  expect(await first.addLocalCapture(capture)).toBe(true);
  expect(onShow).toHaveBeenCalledOnce();
  expect(localPresentation.hidden).toBe(true);
  expect(ui.all<HTMLTextAreaElement>(first.element, '[aria-label="反馈正文"]')).toEqual([body]);
  expect(body.value).toContain("[#1]");
  const content = borrowed.port!.composer.getContent();
  ui.all<HTMLButtonElement>(first.element, '[aria-label="添加上下文"]')[0]!.click();
  expect(onBrowse).toHaveBeenCalledOnce();
  body.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", bubbles: true}));
  expect(onClose).toHaveBeenCalledOnce();
  first.open();
  await vi.waitFor(() => expect(localPresentation.hidden).toBe(false));
  expect(editor.parentNode).toBe(home);
  expect(history.closest('.dv-tool-heading')).toBe(panel.querySelector('.dv-tool-heading'));
  expect(ui.body(first.element)).toBe(body);
  expect(borrowed.port!.composer.getContent()).toEqual(content);
});
it("has no SSR resource effects and allows an explicit fully local consumer", async () => {
  const fetcher = vi.fn(), socket = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  vi.stubGlobal("WebSocket", socket);
  expect(renderToString(createElement(Inspection))).toBe("");
  const mount = mountLocalInspectionPage({ service: false });
  mounts.push(mount);
  await mount.ready;
  await Promise.resolve();
  expect(fetcher).not.toHaveBeenCalled();
  expect(socket).not.toHaveBeenCalled();
});

it("uses one toolbar to open panels and preserves the editor when collapsing without Runtime", async () => {
  const ui = browserSession(), options = localResources(), fetcher = vi.fn(), socket = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  vi.stubGlobal("WebSocket", socket);
  const key = "dancingai.page-tools.v2.preferences", before = localStorage.getItem(key);
  localStorage.removeItem(key);
  try {
    const mount = mountLocalInspectionPage({ ...options, initiallyOpen: false });
    mounts.push(mount);
    await mount.ready;
    expect(ui.all(mount.element, ".inspection-local-toolbar,.inspection-local-panel")).toHaveLength(0);
    expect(ui.all(mount.element, ".dv-light-ring")).toHaveLength(1);
    expect(ui.all(mount.element, '[aria-label="Runtime Inspection"]')).toHaveLength(0);
    expect(ui.body(mount.element)).toBeNull();
    mount.open();
    await vi.waitFor(() => expect(ui.body(mount.element)?.disabled).toBe(false));
    const body = ui.body(mount.element)!, grip = ui.all<HTMLButtonElement>(mount.element, '[aria-label="移动想法面板"]')[0]!; const tools = ui.all<HTMLElement>(mount.element, ".dv-tools")[0]!;
    expect(tools.dataset.mode).toBe("lightweight");
    expect(grip.getAttribute("aria-keyshortcuts")).toContain("ArrowRight");
    ui.all<HTMLButtonElement>(mount.element, '.dv-tool-launcher [aria-label="HTML Inspection"]')[0]!.click();
    await vi.waitFor(() => expect(tools.dataset.mode).toBe("standard"));
    expect(ui.body(mount.element)).toBe(body);
    expect(ui.all(mount.element, '[aria-label="移动想法面板"]')).toEqual([grip]);
    expect(ui.all(mount.element, '[aria-label="HTML Inspection"]')).not.toHaveLength(0);
    expect(ui.all(mount.element, '[aria-label="Runtime Inspection"]')).toHaveLength(0);
    ui.all<HTMLButtonElement>(mount.element, '[aria-label="收起 Inspection"]')[0]!.click();
    await vi.waitFor(() => expect(tools.dataset.mode).toBe("lightweight"));
    expect(ui.all(mount.element, '.dv-tool-launcher button')).toHaveLength(1);
    expect(ui.all<HTMLElement>(mount.element, '[data-surface="html"]')[0]!.hidden).toBe(true);
    mount.open();
    await vi.waitFor(() => expect(ui.body(mount.element)).toBe(body));
    expect(body.value).toBe("Retained local comment");
    expect(ui.all(mount.element, '[aria-label="反馈正文"]')).toEqual([body]);
    expect(fetcher).not.toHaveBeenCalled();
    expect(socket).not.toHaveBeenCalled();
  } finally {
    if (before === null) localStorage.removeItem(key); else localStorage.setItem(key, before);
  }
});

it("expands the ring without opening panels, then picks a real local reference and discloses URL withdrawal without another shell", async () => {
  const ui = browserSession(), options = localResources(), originalUrl = window.location.href; const target = document.createElement("button");
  target.textContent = "Shared local target";
  document.body.append(target);
  const key = "dancingai.page-tools.v2.preferences", before = localStorage.getItem(key);
  localStorage.removeItem(key);
  const mount = mountLocalInspectionPage({ ...options, initiallyOpen: false });
  mounts.push(mount);
  try {
    await mount.ready;
    ui.all<HTMLButtonElement>(mount.element, ".dv-light-ring")[0]!.click();
    await vi.waitFor(() => expect(ui.all(mount.element, '.dv-tool-launcher [aria-label="选择 HTML 元素"]')).toHaveLength(1));
    expect(ui.body(mount.element)).toBeNull();
    expect(ui.all<HTMLElement>(mount.element, '.dv-tools')[0]!.dataset.picking).toBe("false");
    expect(ui.all(mount.element, '[aria-label="切换标准模式"],[aria-label="切换精简模式"]')).toHaveLength(0);
    ui.all<HTMLButtonElement>(mount.element, '.dv-tool-launcher [aria-label="选择 HTML 元素"]')[0]!.click();
    await vi.waitFor(() => expect(ui.all<HTMLElement>(mount.element, '.dv-tools')[0]!.dataset.picking).toBe("true"));
    await vi.waitFor(() => expect(ui.all<HTMLElement>(mount.element, '[data-surface="html"]')[0]!.classList.contains("dv-tool-panel-picking")).toBe(true));
    target.click();
    await vi.waitFor(() => expect(ui.body(mount.element)?.value).toContain("[#1]"));
    const body = ui.body(mount.element)!, content = body.value;
    expect(ui.all(mount.element, ".dv-inline-target strong")[0]!.textContent).toContain("Shared local target");
    window.history.pushState({}, "", "#shared-shell-url-withdrawal");
    await vi.waitFor(() => expect(ui.all<HTMLElement>(mount.element, '[role="status"]').some(node => node.textContent?.includes("页面地址已变化"))).toBe(true));
    expect(ui.body(mount.element)).toBe(body);
    expect(body.value).toBe(content);
    expect(ui.all(mount.element, ".inspection-local-panel")).toHaveLength(0);
  } finally {
    mount.dispose();
    await Promise.resolve();
    window.history.replaceState({}, "", originalUrl);
    if (before === null) localStorage.removeItem(key); else localStorage.setItem(key, before);
  }
});
it("does not hold local ready behind a pending locator and aborts that lifetime at final release", async () => {
  // JSDOM supplies DOM AbortSignals while Node supplies Request. Preserve the
  // browser signal on this finite fetch port instead of handing it to undici.
  const NodeRequest = Request;
  vi.stubGlobal('Request', class extends NodeRequest {
    constructor(input: RequestInfo | URL, init?: RequestInit) {
      const {signal, ...rest} = init ?? {}; super(input, rest);
      if (signal) Object.defineProperty(this, 'signal', {value: signal});
    }
  });
  let request: Request | undefined;
  const states: unknown[] = [];
  const fetcher: typeof fetch = async (input) => { request = input instanceof Request ? input : new Request(input); return new Promise((_resolve, reject) => request!.signal.addEventListener("abort", () => reject(request!.signal.reason), { once: true })); };
  const socket = vi.fn();
  vi.stubGlobal("WebSocket", socket);
  const mount = mountLocalInspectionPage({ service: { fetch: fetcher, onStateChange: state=>states.push(state) } });
  mounts.push(mount);
  await mount.ready;
  expect(mount.element.isConnected).toBe(true);
  await vi.waitFor(() => expect(request, JSON.stringify(states)).toBeDefined());
  expect(new URL(request!.url).pathname).toBe("/.well-known/inspection");
  expect(socket).not.toHaveBeenCalled();
  mount.dispose();
  await Promise.resolve();
  expect(request!.signal.aborted).toBe(true);
});
it("reuses the Document owner across same-turn effect cleanup without replacing another live lease", async () => {
  const first = mountLocalInspectionPage({ service: false }), element = first.element; const borrowed = mountLocalInspectionPage();
  mounts.push(borrowed);
  first.dispose();
  const strictRemount = mountLocalInspectionPage({ service: false });
  mounts.push(strictRemount);
  await strictRemount.ready;
  expect(strictRemount.element).toBe(element);
  expect(() => mountLocalInspectionPage({ service: { endpoint: "https://other.test/" } })).toThrow(/different local resources/);
  strictRemount.dispose();
  await Promise.resolve();
  expect(element.isConnected).toBe(true);
  borrowed.dispose();
  await Promise.resolve();
  expect(element.isConnected).toBe(false);
});
it("opens the original editor again after the final lease has removed the previous host", async () => {
  const ui = browserSession(), options = localResources(); const first = mountLocalInspectionPage(options);
  mounts.push(first);
  await vi.waitFor(() => expect(ui.body(first.element)?.disabled).toBe(false));
  expect(ui.body(first.element)!.value).toBe("Retained local comment");
  // A completed explicit intent ensures this is the idle, known-result retirement branch.
  const capture: ContextCapture = { snapshot: { kind: "element", basis: "dom-derived", page: { url: document.location.href, title: "" }, capturedAt: "2026-11-12T12:00:00Z", element: { tag: "button", text: "Lifecycle capture" }, children: [], viewport: { width: 800, height: 600, scrollX: 0, scrollY: 0 }, gaps: [], locators: [] } };
  // Fixture precondition: Page clones before sending. Diagnose schema/clone-realm errors here,
  // rather than waiting for a malformed wire request that the real receiver must ignore.
  validateContextCapture(structuredClone(capture));
  expect(await first.addLocalCapture(capture)).toBe(true);
  first.dispose();
  await vi.waitFor(() => expect(first.element.isConnected).toBe(false));
  const second = mountLocalInspectionPage(options);
  mounts.push(second);
  expect(second.element).not.toBe(first.element);
  await vi.waitFor(() => expect(ui.body(second.element)?.disabled).toBe(false));
  expect(ui.body(second.element)!.value).toContain("Retained local comment");
  expect(await second.addLocalCapture(capture)).toBe(true);
});
it("does not let a disposed Page handshake claim the next mount or dispatch a late show", async () => {
  const ui = browserSession(true), options = localResources(); const first = mountLocalInspectionPage(options);
  mounts.push(first);
  await vi.waitFor(() => expect(ui.hasPendingConnect()).toBe(true));
  first.dispose();
  await vi.waitFor(() => expect(first.element.isConnected).toBe(false));
  const second = mountLocalInspectionPage(options);
  mounts.push(second);
  ui.releaseConnect();
  await vi.waitFor(() => expect(ui.body(second.element)?.disabled).toBe(false));
  expect(ui.body(first.element)).toBeNull();
  expect(ui.body(second.element)!.value).toBe("Retained local comment");
});

it.each(["URL change", "non-persisted pagehide"] as const)("withdraws a real picker capture at %s and keeps the previously frozen material", async (withdrawal) => {
  const ui = browserSession(), options = localResources(), originalUrl = window.location.href;
  let mount = mountLocalInspectionPage(options);
  mounts.push(mount);
  const target = document.createElement("button");
  target.textContent = "First frozen HTML";
  document.body.append(target);
  async function pick() { mount.pick(); await vi.waitFor(() => expect(ui.all<HTMLButtonElement>(mount.element, '[aria-label="取消选择"]')).toHaveLength(1)); }
  try {
    await vi.waitFor(() => expect(ui.body(mount.element)?.disabled).toBe(false));
    await pick();
    target.click();
    await vi.waitFor(() => expect(ui.body(mount.element)!.value).toContain("[#1]"));
    ui.all<HTMLButtonElement>(mount.element, "button").find((button) => button.getAttribute("aria-label") === "收起 Inspection")!.click();
    await vi.waitFor(async () => { const saved = await options.ideas.request({ operation: "read-library" }); expect(saved.ok && saved.library.ideas.some((idea) => idea.content.references.length === 1)).toBe(true); });
    const originalBody = ui.body(mount.element)!.value;
    target.textContent = "Withdraw this in-flight HTML";
    await pick();
    // Native capture samples synchronously, then yields before its currentness check.
    // Withdraw in that same task, without replacing a provider or inventing a capture.
    target.click();
    if (withdrawal === "URL change") window.history.pushState({}, "", "#withdraw-old-local-capture"); else { window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: false })); await vi.waitFor(() => expect(mount.element.isConnected).toBe(false)); mount = mountLocalInspectionPage(options); mounts.push(mount); }
    await vi.waitFor(() => expect(ui.body(mount.element)?.disabled).toBe(false));
    expect(ui.body(mount.element)!.value).toBe(originalBody);
    target.textContent = "New current HTML";
    await pick();
    target.click();
    await vi.waitFor(() => expect(ui.body(mount.element)!.value).toContain("[#2]"));
    ui.all<HTMLButtonElement>(mount.element, "button").find((button) => button.getAttribute("aria-label") === "收起 Inspection")!.click();
    await vi.waitFor(async () => {
      const saved = await options.ideas.request({ operation: "read-library" });
      const content = saved.ok ? saved.library.ideas.find((idea) => idea.content.body.includes("[#2]"))?.content : undefined;
      expect(content?.references.map((reference) => (reference.context.kind === "element" ? reference.context.element.text : ""))).toEqual(["First frozen HTML", "New current HTML"]);
      expect(content?.references[0]?.context.page.url).toBe(originalUrl);
    });
  } finally { mount.dispose(); await Promise.resolve(); window.history.replaceState({}, "", originalUrl); }
});

it("cancels a pending picker before its editor handshake completes", async () => {
  const ui = browserSession(true); const mount = mountLocalInspectionPage({ ...localResources(), initiallyOpen: false });
  mounts.push(mount);
  await mount.ready;
  mount.pick();
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  ui.releaseConnect();
  await vi.waitFor(() => expect(ui.all<HTMLElement>(mount.element, ".dv-tools")[0]!.dataset.picking).toBe("false"));
  const target = document.createElement("button"), clicked = vi.fn();
  target.addEventListener("click", clicked);
  document.body.append(target);
  target.click();
  expect(clicked).toHaveBeenCalledOnce();
  expect(ui.all(mount.element, '.dv-tool-launcher [aria-label="取消选择"]')).toHaveLength(0);
});

it("closing the full comment and reopening the tools never starts picking", async () => {
  const ui = browserSession(); const mount = mountLocalInspectionPage(localResources());
  mounts.push(mount);
  await vi.waitFor(() => expect(ui.body(mount.element)?.disabled).toBe(false));
  const body = ui.body(mount.element)!;
  expect((body.getRootNode() as ShadowRoot).host.getAttribute("data-presentation")).toBe("standard");
  expect(ui.all(mount.element, '.dv-tool-launcher [aria-label="关闭页面工具"],.dv-tool-launcher [aria-label="Open Sidebar"]')).toHaveLength(0);
  ui.all<HTMLButtonElement>(mount.element, '[data-surface="feedback"] button[aria-label="关闭反馈"]')[0]!.click();
  await vi.waitFor(() => expect(ui.all<HTMLElement>(mount.element, '[data-surface="feedback"]')[0]!.hidden).toBe(true));
  expect(ui.all<HTMLElement>(mount.element, ".dv-tools")[0]!.dataset.picking).toBe("false");
  ui.all<HTMLButtonElement>(mount.element, '[aria-label="收起 Inspection"]')[0]!.click();
  await vi.waitFor(() => expect(ui.all(mount.element, '[aria-label="展开 Inspection"]')).toHaveLength(1));
  ui.all<HTMLButtonElement>(mount.element, '[aria-label="展开 Inspection"]')[0]!.click();
  await vi.waitFor(() => expect(ui.all(mount.element, '.dv-tool-launcher [aria-label="选择 HTML 元素"]')).toHaveLength(1));
  expect(ui.all<HTMLElement>(mount.element, '[data-surface="feedback"]')[0]!.hidden).toBe(true);
  expect(ui.all<HTMLElement>(mount.element, ".dv-tools")[0]!.dataset.picking).toBe("false");
  mount.open();
  await vi.waitFor(() => expect(ui.all<HTMLElement>(mount.element, '[data-surface="feedback"]')[0]!.hidden).toBe(false));
  expect(ui.body(mount.element)).toBe(body);
  expect(body.value).toBe("Retained local comment");
});
