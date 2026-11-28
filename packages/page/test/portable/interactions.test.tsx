// @vitest-environment jsdom
import { act, createRef, useRef, useEffect, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { COMPONENT_INVENTORY_OBSERVATION_CAPABILITY, type InventoryGeometryObservationV1 } from "@dancingai/inspection-contracts/protocol";
import {InspectionStudioPanel} from "../../src/context-workspace/studio-panel.js";
import {useComponentLayout} from "../../src/v2/component-layout.js";
import {InventoryObservationDetails} from "../../src/context-workspace/inventory-observation/details.js";
import { InspectionPanel } from "../../src/context-workspace/inspection-panel.js";
import type { PageV2Scope } from "../../src/v2/contracts.js";
import type { PageInspectionController } from "@dancingai/inspection-page/inspection-ui/control";
import type { PageControlSnapshotAdapter } from "@dancingai/inspection-page/inspection-ui/presentation";
import type { ContextCapture } from "@dancingai/inspection-contracts/context";
import { ProviderCopyActions } from "../../src/context-workspace/copy-actions.js";
import type { InspectionPickHandle } from "../../src/context-workspace/interaction.js";

const explorer = vi.hoisted(() => ({ native: false, select: undefined as undefined | ((id: string) => void), reference: undefined as undefined | ((id: string) => void), locate: undefined as undefined | ((id: string) => void), create: vi.fn(), dispose: vi.fn(), enabled: vi.fn(), compact: vi.fn() }));
vi.mock("@dancingai/inspection/overlay", async (original) => {
  const actual = await original<typeof import("@dancingai/inspection/overlay")>();
  return {
    ...actual,
    createStructurePreview: vi.fn(() => {preview.create();return {update:preview.update,dispose:preview.dispose};}),
    createBrowserComponentExploration(options: Parameters<typeof actual.createBrowserComponentExploration>[0]) {
      if (explorer.native) return actual.createBrowserComponentExploration(options);
      explorer.create();
      explorer.select = options.onSelect;
      explorer.reference = options.onReference;
      explorer.locate = options.onLocate;
      return { setEnabled: explorer.enabled, setSelected() {}, setCompact: explorer.compact, dispose: explorer.dispose, focus() {} };
    },
  };
});
const capture = vi.hoisted(() => ({ capture: vi.fn(), structure: vi.fn() }));
vi.mock("../../src/context-workspace/provider.js", async (original) => {
  const actual = await original<typeof import("../../src/context-workspace/provider.js")>();
  return {
    createRuntimeInspectionProvider: (scope: PageV2Scope) => ({ kind: "runtime", scopeId: scope.key, capture: capture.capture, readStructure: capture.structure, isCurrent: scope.isCurrent }),
    readRuntimeExploration: (...args: Parameters<typeof actual.readRuntimeExploration>) => (explorer.native ? actual.readRuntimeExploration(...args) : args[0].transport.request({ method: "get_component_exploration", sessionId: args[0].session.id, params: args[1] })),
  };
});
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
Object.assign(HTMLDialogElement.prototype, { showModal() { this.setAttribute("open", ""); }, close() { this.removeAttribute("open"); } });
const cleanup: Array<() => void> = [];
afterEach(async () => { await act(async () => cleanup.splice(0).forEach((fn) => fn())); explorer.native = false; vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.clearAllMocks(); });
const component = { id: "a", displayName: "Cart", childCount: 0, useSiteId: `dus_${"a".repeat(32)}`, flags: {}, lastSeenAt: 1, source: { file: "src/Cart.tsx", line: 4, column: 9 } };
const detail = (componentId: string) => ({
  kind: "detail",
  componentId,
  capturedAt: 1,
  props: { status: "found", value: { label: `Props ${componentId}`, children: { $type: "react-element" } } },
  dom: { status: "found", value: { roots: [{ tag: "section", role: "region", name: `Rendered ${componentId}`, description: "Native description", text: `Own content ${componentId}` }], truncated: true, gaps: ["Native bounded gap"] } },
});
const frozen: ContextCapture = {
  snapshot: { kind: "component", basis: "runtime", page: { url: "http://fixture/", title: "Fixture" }, capturedAt: "2026-10-30T12:00:00Z", component, scope: { sessionId: "original" }, state: { cart: 3 }, gaps: [] },
  structure: { basis: "runtime", capturedAt: "2026-10-30T12:00:00Z", nodes: [{ id: "app", label: "App" }, { id: "a", parentId: "app", label: "Cart" }], gaps: [] },
  visual: ["selected", "parent", "page"].map((role) => ({ role: role as "selected" | "parent" | "page", basis: "runtime", capturedAt: "2026-10-30T12:00:00Z", mediaType: "image/png", base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==" })),
};

vi.mock("../../src/v2/investigation/presentation/workspace.js", () => ({RuntimeWorkspace: () => <div>Native advanced capabilities</div>}));
const preview = vi.hoisted(() => ({create: vi.fn(), update: vi.fn(), dispose: vi.fn()}));
vi.mock("../../src/context-workspace/studio-capture.js", () => ({captureStudioRuntimeScreenshot: (...args: unknown[]) => studio.image(...args)}));
const studio = vi.hoisted(() => ({image: vi.fn()}));
async function mount(initialCompact = false, acquireComponentPresentation?: PageV2Scope["acquireComponentPresentation"], subscribeComponentChanges?: PageV2Scope['subscribeComponentChanges']) {
  let current = true;
  const request = vi.fn(async ({method, params}) => method === 'get_component_summary' ? {component: {...component,id:params.componentId}} : method === 'get_component_state' ? {status:'found',componentId:params.componentId,snapshot:{componentId:params.componentId,capturedAt:1,hooks:[{index:0,value:'live-state'}]},cacheStatus:'miss',adapterErrors:[]} : method === 'get_component_exploration' ? detail(params.componentId) : {componentId:params?.componentId});
  const scope = {key:'original',session:{id:'original',projectId:'project'},capabilities:['component-exploration','hook-state'],isCurrent:()=>current,transport:{request},acquireComponentPresentation,subscribeComponentChanges} as unknown as PageV2Scope;
  const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
  cleanup.push(()=>{root.unmount();host.remove();});
  let snapshot={componentId:null,component:null,task:'idle',canStartInspect:true};const listeners=new Set<()=>void>();
  const publishSnapshot=(patch:Partial<ReturnType<PageInspectionController['getSnapshot']>>)=>{snapshot={...snapshot,...patch} as typeof snapshot;listeners.forEach(listener=>listener());};
  const startInspect=vi.fn(async()=>{});
  const controller={getSnapshot:()=>snapshot,startInspect,cancelReview(){},async selectComponent(id:string){publishSnapshot({componentId:id,component:{...component,id},task:'inspect-result',canStartInspect:true});}} as unknown as PageInspectionController;
  const adapter={getSnapshot:()=>snapshot,subscribe(listener:()=>void){listeners.add(listener);return()=>listeners.delete(listener);}} as unknown as PageControlSnapshotAdapter;
  const retain=vi.fn(),add=vi.fn(async()=>true),addRetained=vi.fn(),structure=vi.fn(),picker=createRef<InspectionPickHandle>();
  capture.capture.mockResolvedValue(structuredClone(frozen));
  capture.structure.mockResolvedValue({basis:'runtime',capturedAt:frozen.snapshot.capturedAt,nodes:[{id:'app',label:'App'},...['a','b','chosen'].map(id=>({id,parentId:'app',label:`Cart ${id}`}))],gaps:[],truncated:false});
  studio.image.mockImplementation(async (_scope,_doc,id,role)=>({...structuredClone(frozen),snapshot:{...frozen.snapshot,component:{...component,id}},visual:frozen.visual!.filter(image=>image.role===role)}));
  let visible=true;
  const render=async(active=true,open=true,compact=initialCompact)=>{visible=active&&open&&!compact;await act(async()=>root.render(<InspectionPanel ref={picker} controller={controller} adapter={adapter} scope={scope} document={document} open={open} active={active} compact={compact} retain={retain} onAddLocal={add} onComponentStructure={structure} onAddRetained={addRetained}/>));};
  await render();
  const click=async(name:string)=>{const button=[...host.querySelectorAll<HTMLButtonElement>('button')].find(button=>(button.getAttribute('aria-label')||button.textContent)===name);expect(button,name).toBeTruthy();await act(async()=>button!.click());};
  const node=async(id:string)=>{await click('浏览页面结构');const button=[...host.querySelectorAll<HTMLButtonElement>('[aria-label="页面结构导航"] button')].find(button=>button.textContent===`Cart ${id}`);expect(button,id).toBeTruthy();return button!;};
  const select=async(id:string)=>{if(!visible||controller.getSnapshot().task==='inspect-selecting')await act(async()=>controller.selectComponent(id,'inspect'));else {const button=await node(id);await act(async()=>button.click());}};
  const locate=async(id:string)=>{const button=await node(id);await act(async()=>button.dispatchEvent(new FocusEvent('focusin',{bubbles:true})));await click('关闭结构导航');};
  return {host,scope,controller,request,retain,add,addRetained,structure,click,select,locate,render,startInspect,picker,publishSnapshot,async setTask(task:string){await act(async()=>publishSnapshot({task} as never));},revoke(){current=false;}};
}
it("withdraws old capture work when the provider and selected node change", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  cleanup.push(() => { root.unmount(); host.remove(); });
  let resolveOld!: (value: ContextCapture) => void, oldSignal!: AbortSignal;
  const old = { isCurrent: () => true, capture: vi.fn((_id: string, signal: AbortSignal) => { oldSignal = signal; return new Promise<ContextCapture>((resolve) => { resolveOld = resolve; }); }), readStructure: vi.fn(), dispose() {} };
  const nextValue = { ...structuredClone(frozen), snapshot: { ...frozen.snapshot, component: { ...component, id: "b", displayName: "Fresh B" } } };
  const next = { ...old, capture: vi.fn(async () => nextValue) };
  const add = vi.fn(async () => true), retain = vi.fn(async () => ({ state: "saved" as const, reference: { resourceAddress: "b", readUrl: "http://fixture/b" }, steps: [] }));
  const render = async (provider: typeof old | typeof next, nodeId: string) => act(async () => root.render(<ProviderCopyActions provider={provider as never} document={document} nodeId={nodeId} onAddLocal={add} retain={retain} onAddRetained={() => {}} />));
  const click = async (label: string) => act(async () => [...host.querySelectorAll("button")].find((button) => button.textContent === label)!.click());
  await render(old, "a");
  await click("读取截图");
  await render(next, "b");
  expect(oldSignal.aborted).toBe(true);
  await click("读取截图");
  await act(async () => resolveOld(structuredClone(frozen)));
  await click("添加到反馈");
  await click("保存上下文");
  expect(next.capture).toHaveBeenCalledOnce();
  expect(add.mock.calls[0]![0]).toBe(nextValue);
  expect(retain.mock.calls[0]![0]).toBe(nextValue);
  expect(host.textContent).not.toContain("Cart");
});

it("borrows Runtime picking while closed and keeps native details lazy", async () => {
  const f = await mount();
  await f.render(false, false);
  const outside = document.createElement("button");
  document.body.append(outside);
  cleanup.push(() => outside.remove());
  outside.focus();
  const selected = vi.fn(), finished = vi.fn();
  f.startInspect.mockImplementation(async () => { await f.setTask("inspect-selecting"); });
  await act(async () => f.picker.current!.startPick({ onSelect: selected, onFinish: finished }));
  await f.select("chosen");
  expect(selected).toHaveBeenCalledWith("chosen");
  expect(finished).toHaveBeenCalledOnce();
  expect(f.request.mock.calls.filter(([input]) => input.method === "get_component_state" || input.method === "get_component_exploration")).toHaveLength(0);
  expect(f.add).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(outside);
});

/** Hold only the controller port's documented idle -> pending summary -> result
 * transition. The actual Panel owns cancellation, disabled controls and focus.
 */
async function deferredPickFocus() {
  const f = await mount(true), enclosure = document.createElement("div");
  document.body.append(enclosure);
  const shadow = enclosure.attachShadow({ mode: "closed" });
  shadow.append(f.host);
  cleanup.push(() => enclosure.remove());
  await f.select("a");
  f.startInspect.mockImplementation(async () => { f.publishSnapshot({ task: "inspect-selecting", componentId: null, component: null, canStartInspect: false, busy: false }); });
  vi.spyOn(f.controller, "cancelReview").mockImplementation(() => { f.publishSnapshot({ task: "idle", componentId: null, component: null, canStartInspect: true, busy: false }); });
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  cleanup.push(() => release());
  const restore = vi.spyOn(f.controller, "selectComponent").mockImplementation(async (id) => { expect(id).toBe("a"); f.publishSnapshot({ task: "idle", canStartInspect: false, busy: true }); await pending; f.publishSnapshot({ task: "inspect-result", componentId: id, component, canStartInspect: true, busy: false }); });
  await f.click("选择 Runtime 组件");
  const cancel = f.host.querySelector<HTMLButtonElement>('[aria-label="取消组件选择"]')!;
  await act(async () => cancel.focus());
  expect(shadow.activeElement).toBe(cancel);
  await act(async () => { cancel.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true, cancelable: true })); });
  expect(restore).toHaveBeenCalledWith("a", "inspect");
  const pick = f.host.querySelector<HTMLButtonElement>('[aria-label="选择 Runtime 组件"]')!;
  expect(pick.disabled).toBe(true);
  // Cancel and pick now reuse one DOM button; track explicit focus return after enable.
  const focus = vi.spyOn(pick, "focus");
  return { ...f, shadow, enclosure, pick, focus, summaryRestore: restore, async finish() { await act(async () => { release(); await restore.mock.results[0]!.value; }); } };
}

it("returns owned picker focus inside its closed root after the original summary enables the control", async () => {
  const f = await deferredPickFocus();
  expect(f.focus).not.toHaveBeenCalled();
  await f.finish();
  expect(f.pick.disabled).toBe(false);
  expect(f.focus).toHaveBeenCalledOnce();
  expect(f.shadow.activeElement).toBe(f.pick);
  expect(document.activeElement).toBe(f.enclosure);
  expect(explorer.create).not.toHaveBeenCalled();
  expect(explorer.dispose).not.toHaveBeenCalled();
});

it.each(["closed", "inactive", "retired"])("withdraws a pending picker focus return when the panel is %s", async (reason) => {
  const f = await deferredPickFocus();
  if (reason === "closed") await f.render(true, false);
  else if (reason === "inactive") await f.render(false, true); else { f.revoke(); await f.render(); }
  await f.finish();
  expect(f.focus).not.toHaveBeenCalled();
  expect(f.pick.disabled || f.focus.mock.calls.length === 0).toBe(true);
});

it("keeps deliberate user focus while the original picker summary is pending", async () => {
  const f = await deferredPickFocus(), outside = document.createElement("button");
  document.body.append(outside);
  cleanup.push(() => outside.remove());
  await act(async () => outside.focus());
  await f.finish();
  expect(document.activeElement).toBe(outside);
  expect(f.focus).not.toHaveBeenCalled();
});

it("restores readable selection after picker cancellation without renewing its old highlight", async () => {
  const f = await deferredPickFocus();
  const highlights = () => f.request.mock.calls.filter(([input]) => input.method === "overlay.highlight_component");
  f.request.mockClear();
  await f.finish();
  expect(f.controller.getSnapshot().componentId).toBe("a");
  expect(f.controller.getSnapshot().component?.displayName).toBe("Cart");
  expect(f.shadow.activeElement).toBe(f.pick);
  expect(highlights()).toHaveLength(0);
  // Closing/reopening readable details does not revive the dismissed painting.
  await f.render(true, false);
  await f.render();
  expect(f.controller.getSnapshot().componentId).toBe("a");
  expect(highlights()).toHaveLength(0);
  // Expanding details permits deliberate navigation; readable restoration alone does not paint.
  await f.render(true, true, false);
  await f.locate("a");
  expect(highlights()).toHaveLength(0);
  expect(f.host.textContent).toContain("当前 Runtime 不支持可撤销高亮");
  f.request.mockClear();
  f.summaryRestore.mockRestore();
  await f.select("b");
  expect(highlights()).toHaveLength(0);
});

it("cancels an acquiring picker and restores only the original readable object before a same-ID repick", async () => {
  const native = nativePresentations(); const f = await mount(false, native.acquire);
  await f.select("a");
  expect(native.resources[0]!.highlightComponent).toHaveBeenCalledWith("a");
  let release!: () => void;
  const acquisition = new Promise<void>((resolve) => { release = resolve; });
  cleanup.push(() => release());
  f.startInspect.mockImplementation(async () => { f.publishSnapshot({ task: "idle", componentId: null, component: null, busy: true, canStartInspect: false }); await acquisition; });
  const originalSelect = f.controller.selectComponent.bind(f.controller);
  vi.spyOn(f.controller, "selectComponent").mockImplementation(originalSelect);
  vi.spyOn(f.controller, "cancelReview").mockImplementation(() => { f.publishSnapshot({ task: "idle", componentId: null, component: null, busy: false, canStartInspect: true }); });
  const selected = vi.fn(), finished = vi.fn();
  const highlights = () => f.request.mock.calls.filter(([input]) => input.method === "overlay.highlight_component");
  f.request.mockClear();
  await act(async () => f.picker.current!.startPick({ onSelect: selected, onFinish: finished }));
  expect(native.resources[0]!.dispose).toHaveBeenCalledOnce();
  const escape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  await act(async () => window.dispatchEvent(escape));
  expect(escape.defaultPrevented).toBe(true);
  expect(f.controller.selectComponent).toHaveBeenCalledWith("a", "inspect");
  expect(f.controller.getSnapshot().componentId).toBe("a");
  expect(highlights()).toHaveLength(0);
  expect(native.acquire).toHaveBeenCalledOnce();
  expect(selected).not.toHaveBeenCalled();
  expect(finished).toHaveBeenCalledOnce();
  // The cancelled start completion cannot finish a later gesture or repaint A.
  await act(async () => { release(); await f.startInspect.mock.results[0]!.value; });
  expect(finished).toHaveBeenCalledOnce();
  expect(highlights()).toHaveLength(0);
  f.startInspect.mockImplementation(async () => { f.publishSnapshot({ task: "inspect-selecting", componentId: null, component: null, busy: false, canStartInspect: false }); });
  await f.click("选择 Runtime 组件");
  await act(async () => f.controller.selectComponent("a", "inspect"));
  expect(highlights()).toHaveLength(0);
  expect(native.resources).toHaveLength(2);
  expect(native.resources[1]!.highlightComponent).toHaveBeenCalledWith("a");
});

/** Only the documented native host resource is observed; the real Panel owns
 * selection intent, cancellation and error publication. Overlay races live with its owner. */
function nativePresentations() {
  const resources: Array<{ highlightComponent: ReturnType<typeof vi.fn<(id: string) => Promise<void>>>; dispose: ReturnType<typeof vi.fn<() => void>> }> = [];
  const acquire = vi.fn(() => {
    const resource = { highlightComponent: vi.fn(async (_id: string) => {}), dispose: vi.fn() };
    resources.push(resource);
    return resource;
  });
  return { acquire, resources };
}

it.each(["Escape", "button"])("withdraws the old native presentation at repick and restores only readable data on %s cancellation", async (action) => {
  const native = nativePresentations(), f = await mount(false, native.acquire);
  await f.select("a");
  f.request.mockClear();
  f.startInspect.mockImplementation(async () => { f.publishSnapshot({ task: "inspect-selecting", componentId: null, component: null, canStartInspect: false }); });
  vi.spyOn(f.controller, "cancelReview").mockImplementation(() => { f.publishSnapshot({ task: "idle", componentId: null, component: null, canStartInspect: true }); });
  await f.click("选择 Runtime 组件");
  expect(native.resources[0]!.dispose).toHaveBeenCalledOnce();
  if (action === "button") await f.click("取消组件选择"); else await act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true })));
  expect(f.controller.getSnapshot().componentId).toBe("a");
  expect(f.host.textContent).toContain("Cart");
  expect(native.acquire).toHaveBeenCalledOnce();
  expect(f.request.mock.calls.some(([input]) => input.method === "overlay.highlight_component")).toBe(false);
  await f.click("选择 Runtime 组件");
  await act(async () => f.controller.selectComponent("a", "inspect"));
  expect(native.resources).toHaveLength(2);
  expect(native.resources[1]!.highlightComponent).toHaveBeenCalledWith("a");
  await act(async () => f.host.dispatchEvent(new Event("pointerleave")));
  expect(native.resources[1]!.dispose).not.toHaveBeenCalled();
  expect(explorer.create).not.toHaveBeenCalled();
});

it("dismisses idle native paint without swallowing editor Escape and permits a deliberate same-ID selection", async () => {
  const native = nativePresentations(), f = await mount(false, native.acquire);
  await f.select("a");
  // A cloned summary publication is data, not a fresh paint request.
  await act(async () => f.publishSnapshot({ component: { ...component } }));
  expect(native.acquire).toHaveBeenCalledOnce();
  const editor = document.createElement("textarea");
  editor.value = "Original draft [#1]";
  f.host.append(editor);
  editor.focus();
  const escape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true, cancelable: true }); const received = vi.fn();
  editor.addEventListener("keydown", received);
  await act(async () => editor.dispatchEvent(escape));
  expect(received).toHaveBeenCalledOnce();
  expect(escape.defaultPrevented).toBe(false);
  expect(document.activeElement).toBe(editor);
  expect(editor.value).toBe("Original draft [#1]");
  expect(f.controller.getSnapshot().componentId).toBe("a");
  expect(native.resources[0]!.dispose).toHaveBeenCalledOnce();
  await f.render();
  expect(native.acquire).toHaveBeenCalledOnce();
  await f.select("a");
  expect(native.resources.length).toBeGreaterThan(1);
  expect(native.resources.at(-1)!.highlightComponent).toHaveBeenCalledWith("a");
});

it.each(["closed", "inactive"])("withdraws native paint on %s without replaying it when readable details return", async (reason) => {
  const native = nativePresentations(), f = await mount(false, native.acquire);
  await f.select("a");
  if (reason === "closed") await f.render(true, false); else await f.render(false, true);
  expect(native.resources[0]!.dispose).toHaveBeenCalledOnce();
  await f.render();
  expect(f.controller.getSnapshot().componentId).toBe("a");
  expect(native.acquire).toHaveBeenCalledOnce();
  await f.locate("a");
  expect(native.resources).toHaveLength(2);
  expect(native.resources[1]!.highlightComponent).toHaveBeenCalledWith("a");
  expect(f.host.textContent).not.toContain("高亮请求已处理");
});

it("fences an old native highlight failure across a same-ID hover successor and idle withdrawal", async () => {
  const native = nativePresentations(), releases: Array<{ resolve(): void; reject(error: Error): void }> = [];
  native.acquire.mockImplementation(() => { const resource = { highlightComponent: vi.fn((_id: string) => new Promise<void>((resolve, reject) => releases.push({ resolve, reject }))), dispose: vi.fn() }; native.resources.push(resource); return resource; });
  const f = await mount(false, native.acquire);
  await f.select("a");
  await f.locate("a");
  expect(native.resources[0]!.dispose).toHaveBeenCalledOnce();
  await act(async () => releases[0]!.reject(new Error("Old query denied")));
  expect(f.host.textContent).not.toContain("Old query denied");
  expect(native.resources[1]!.dispose).not.toHaveBeenCalled();
  await act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
  expect(native.resources[1]!.dispose).toHaveBeenCalledOnce();
  await act(async () => releases[1]!.resolve());
  expect(f.host.textContent).not.toContain("高亮请求已处理");
  expect(f.controller.getSnapshot().componentId).toBe("a");
});

it("does not turn a withdrawn panel selection read into paint after foreground re-entry", async () => {
  const native = nativePresentations(), f = await mount(false, native.acquire);
  await f.select("a");
  let release!: () => void;
  vi.spyOn(f.controller, "selectComponent").mockImplementationOnce(async (id) => { await new Promise<void>((resolve) => { release = resolve; }); f.publishSnapshot({ task: "inspect-result", componentId: id, component: { ...component, id } }); });
  await f.select("b");
  expect(native.resources[0]!.dispose).toHaveBeenCalledOnce();
  await f.render(false, true);
  // Re-enter before the original summary reply: current A must not grant B paint.
  await f.render();
  await act(async () => release());
  await f.render();
  expect(f.controller.getSnapshot().componentId).toBe("b");
  expect(native.acquire).toHaveBeenCalledOnce();
  await f.locate("b");
  expect(native.resources).toHaveLength(2);
  expect(native.resources[1]!.highlightComponent).toHaveBeenCalledWith("b");
});

it("does not downgrade a declined native presentation to the old ID-only RPC", async () => {
  const acquire = vi.fn(() => undefined), f = await mount(false, acquire);
  await f.select("a");
  expect(acquire).toHaveBeenCalledOnce();
  expect(f.request.mock.calls.some(([input]) => input.method === "overlay.highlight_component")).toBe(false);
  expect(f.host.textContent).toContain("无法取得组件呈现权限");
  expect(f.controller.getSnapshot().componentId).toBe("a");
});

it("does not repaint a just-published confirmation when Escape dismisses it before the Panel commit", async () => {
  const native = nativePresentations(), f = await mount(false, native.acquire);
  await f.select("a");
  f.startInspect.mockImplementation(async () => { f.publishSnapshot({ task: "inspect-selecting", componentId: null, component: null }); });
  const selected = vi.fn(), finished = vi.fn();
  await act(async () => f.picker.current!.startPick({ onSelect: selected, onFinish: finished }));
  await act(async () => {
    // Like the real controller, cancelReview is a no-op after confirmation; Page
    // still owns dismissal before React observes that confirmed publication.
    const confirmed = f.controller.selectComponent("b", "inspect");
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
    await confirmed;
  });
  expect(f.controller.getSnapshot().componentId).toBe("b");
  expect(native.acquire).toHaveBeenCalledOnce();
  expect(selected).not.toHaveBeenCalled();
  expect(finished).toHaveBeenCalledOnce();
});

/** Exercise selection admission through the actual Page reader and Overlay surface.
 * Only the transport reply and host controller snapshot are controlled here.
 */
function LayoutOwner({scope,controller,adapter,document,open}:{scope:PageV2Scope;controller:PageInspectionController;adapter:PageControlSnapshotAdapter;document:Document;open:boolean}) {
 const container=useRef<HTMLDivElement>(null);const snapshot=useSyncExternalStore(adapter.subscribe,adapter.getSnapshot,adapter.getSnapshot);
 const [mode,setMode]=useState<'fresh'|'observation'>('fresh');
 const layout=useComponentLayout(scope,document,snapshot.task==='inspect-selecting',{onSelect:id=>{void controller.selectComponent(id,'inspect');}},container,{selectedId:snapshot.componentId??undefined,inventoryMode:mode});
 useEffect(()=>{if(open)layout.open();else layout.stop();},[open]);
 return <><button aria-label="选择 Runtime 组件" onClick={()=>void controller.startInspect()}/><button className="dv-pick-cancel" onClick={()=>controller.cancelReview()}/><select aria-label="组件位置模式" value={mode} onChange={event=>setMode(event.target.value as typeof mode)}><option value="fresh"/><option value="observation"/></select><div aria-label="组件结构树" ref={container}/>{layout.observation&&<InventoryObservationDetails observation={layout.observation}/>}</>;
}
async function mountSelection() {
  explorer.native = true;
  // Advance the original 150ms follow-up scheduler, without faking React's tasks or frames.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  const query = Element.prototype.querySelector;
  vi.spyOn(Element.prototype, "querySelector").mockImplementation(function (selector: string) { return selector === ":popover-open" ? null : query.call(this, selector); });
  const nodes = ["a", "b"].map((id) => ({ ...component, id: `component_${id}`, displayName: `Cart ${id}` }));
  const reads: Array<{ method: string; observationId?: string; resolve(value: unknown): void }> = [];
  const request = vi.fn(async (input: { method: string; params?: Record<string, unknown> }): Promise<unknown> => {
    if (input.method === "get_component_inventory_observation" || (input.method === "get_component_exploration" && input.params?.kind === "inventory")) return new Promise((resolve) => reads.push({ method: input.method, observationId: input.params?.observationId as string | undefined, resolve }));
    if (input.method === "overlay.highlight_component") return { componentId: input.params?.componentId };
    throw new Error(`Unexpected selection request ${input.method}`);
  });
  let current = true;
  const scope = { key: "selection-original", session: { id: "selection-session" }, capabilities: ["component-exploration", COMPONENT_INVENTORY_OBSERVATION_CAPABILITY], isCurrent: () => current, transport: { request } } as unknown as PageV2Scope;
  const host = document.createElement("div");
  host.setAttribute("data-dancingai-page-tools", "test");
  document.body.append(host);
  const root = createRoot(host), listeners = new Set<() => void>();
  cleanup.push(() => { root.unmount(); host.remove(); });
  let snapshot = { componentId: nodes[0]!.id as string | null, component: nodes[0] as typeof component | null, task: "inspect-result", canStartInspect: true };
  function publish() { listeners.forEach((listener) => listener()); }
  const controller = {
    getSnapshot: () => snapshot,
    async startInspect() { snapshot = { ...snapshot, task: "inspect-selecting" }; publish(); },
    cancelReview() { snapshot = { ...snapshot, task: "inspect-result" }; publish(); },
    async selectComponent(id: string) { snapshot = { ...snapshot, componentId: id, component: nodes.find((node) => node.id === id) ?? null, task: "inspect-result" }; publish(); },
  } as unknown as PageInspectionController;
  const adapter = { getSnapshot: () => snapshot, subscribe(listener: () => void) { listeners.add(listener); return () => listeners.delete(listener); } } as unknown as PageControlSnapshotAdapter;
  const render = async (open = true) => act(async () => root.render(<LayoutOwner scope={scope} document={document} controller={controller} adapter={adapter} open={open}/>));
  await render();
  const tree = () => host.querySelector<HTMLElement>('[aria-label="组件结构树"]')!;
  const surface = () => tree().querySelector("[data-dancingai-exploration-section]");
  const row = (id: string) => tree().querySelector<HTMLElement>(`[data-tree-node-id="${id}"]`);
  const select = async (id: string) => act(async () => controller.selectComponent(id, "inspect"));
  const pick = async () => act(async () => host.querySelector<HTMLButtonElement>('[aria-label="选择 Runtime 组件"]')!.click());
  const cancel = async () => act(async () => host.querySelector<HTMLButtonElement>(".dv-pick-cancel")!.click());
  const advance = async () => act(async () => vi.advanceTimersByTimeAsync(151));
  async function reply(index: number, label: string) {
    const read = reads[index]!;
    const inventory = { kind: "inventory" as const, components: nodes.map((node) => ({ ...node, displayName: `${label} ${node.id}` })), boxes: [], truncated: false };
    const envelope: InventoryGeometryObservationV1 = {
      semantics: "association-before-geometry/v1",
      observationId: read.observationId ?? "unused-fresh",
      inventory,
      observation: { startedAt: 1_700_000_000_000, durationMs: 0, groups: [] },
      geometry: { outcomes: nodes.map((node) => ({ componentId: node.id, useSiteId: node.useSiteId, groupIndex: null, status: "not-observed", reason: "index-not-ready", roots: { sampled: 0, measured: 0, truncated: false }, rect: null })) },
      coverage: { initialComponentCount: nodes.length, graphTruncated: false, targetLimitReached: false, unobservedComponents: 0, incompleteGroups: 0 },
    };
    await act(async () => read.resolve(read.method === "get_component_inventory_observation" ? envelope : inventory));
  }
  const observe = async () => act(async () => { const control = host.querySelector<HTMLSelectElement>('[aria-label="组件位置模式"]')!; control.value = "observation"; control.dispatchEvent(new Event("change", { bubbles: true })); });
  return { host, scope, reads, request, render, surface, row, select, pick, cancel, reply, advance, observe, revoke() { current = false; } };
}

it("accepts the first cold-open and reopened inventory with the already confirmed selection", async () => {
  const f = await mountSelection();
  expect(f.reads).toHaveLength(1);
  await f.reply(0, "First");
  expect(f.row("component_a")?.querySelector('[aria-current="true"]')).toBeTruthy();
  await f.advance();
  expect(f.reads).toHaveLength(1);
  const mutations: MutationRecord[] = [], observer = new MutationObserver((records) => mutations.push(...records));
  observer.observe(f.row("component_a")!, { attributes: true, childList: true, subtree: true });
  cleanup.push(() => observer.disconnect());
  await f.render();
  expect(mutations).toHaveLength(0);
  expect(f.reads).toHaveLength(1);
  const first = f.surface();
  await f.render(false);
  expect(f.surface()).toBeNull();
  await f.render();
  expect(f.surface()).not.toBe(first);
  expect(f.reads).toHaveLength(2);
  await f.reply(1, "Reopened");
  expect(f.row("component_a")?.textContent).toContain("Reopened");
  expect(f.row("component_a")?.querySelector('[aria-current="true"]')).toBeTruthy();
  await f.advance();
  expect(f.reads).toHaveLength(2);
});

it.each(["cancel", "choose"])("accepts the first resumed reply after picker %s without replacing its surface", async (finish) => {
  const f = await mountSelection();
  await f.reply(0, "Before");
  const original = f.surface();
  await f.pick();
  expect(f.row("component_a")).toBeNull();
  expect(f.surface()).toBe(original);
  if (finish === "cancel") await f.cancel(); else await f.select("component_b");
  expect(f.reads).toHaveLength(2);
  await f.reply(1, "Resumed");
  expect(f.surface()).toBe(original);
  const selected = finish === "cancel" ? "component_a" : "component_b";
  expect(f.row(selected)?.querySelector('[aria-current="true"]')).toBeTruthy();
  expect(f.row(selected)?.textContent).toContain("Resumed");
  await f.advance();
  expect(f.reads).toHaveLength(2);
});

it("still discards a busy reply after a real changed selection and reads again on the same surface", async () => {
  const f = await mountSelection(), original = f.surface();
  await f.select("component_b");
  await f.reply(0, "Obsolete");
  expect(f.row("component_a")).toBeNull();
  expect(f.row("component_b")).toBeNull();
  await f.advance();
  expect(f.reads).toHaveLength(2);
  await f.reply(1, "Current");
  expect(f.surface()).toBe(original);
  expect(f.row("component_b")?.querySelector('[aria-current="true"]')).toBeTruthy();
  expect(f.host.textContent).not.toContain("Obsolete");
});

it("still refreshes an unknown selected ID instead of treating a prior graph as current evidence", async () => {
  const f = await mountSelection();
  await f.reply(0, "Initial");
  const original = f.surface();
  await f.select("component_missing");
  await f.advance();
  expect(f.reads).toHaveLength(2);
  await f.reply(1, "Checked");
  expect(f.surface()).toBe(original);
  expect(f.row("component_missing")).toBeNull();
  expect(f.row("component_a")?.querySelector('[aria-current="true"]')).toBeNull();
  expect(f.row("component_b")?.textContent).toContain("Checked");
});

it("initializes the optional observation surface with current selection and withdraws its late reply with scope", async () => {
  const f = await mountSelection();
  await f.reply(0, "Fresh");
  await f.select("component_b");
  const original = f.surface();
  await f.observe();
  expect(f.surface()).not.toBe(original);
  expect(f.reads).toHaveLength(2);
  expect(f.reads[1]!.method).toBe("get_component_inventory_observation");
  await f.reply(1, "Observation");
  expect(f.row("component_b")?.querySelector('[aria-current="true"]')).toBeTruthy();
  expect(f.host.querySelector('[aria-label="本轮位置观察"]')).not.toBeNull();
  await f.advance();
  expect(f.reads).toHaveLength(2);
  await f.pick();
  await f.select("component_a");
  expect(f.reads).toHaveLength(3);
  f.revoke();
  await f.render();
  await f.reply(2, "Revoked");
  expect(f.surface()).toBeNull();
  expect(f.host.querySelector('[aria-label="本轮位置观察"]')).toBeNull();
  expect(f.host.textContent).not.toContain("Revoked");
  expect(f.reads.map((read) => read.method)).toEqual(["get_component_exploration", "get_component_inventory_observation", "get_component_inventory_observation"]);
});

/** Studio behavior is tested at its provider boundary; Runtime picking above uses the real wrapper. */
async function mountStudio() {
  let current=true;
  const structure={basis:'runtime' as const,capturedAt:frozen.snapshot.capturedAt,nodes:[{id:'root',label:'Root'},{id:'a',parentId:'root',label:'Cart'},...Array.from({length:6},(_,i)=>({id:`d${i+1}`,parentId:i?`d${i}`:'a',label:`Descendant${i+1}`})),{id:'b',parentId:'root',label:'Other'}],gaps:[],truncated:false};
  const sample={...frozen.snapshot,props:{nativeProp:'original-prop'},rendered:{roots:[{tag:'p',text:'Original rendered text'}],truncated:false,gaps:[]}} as ContextCapture['snapshot'];
  const read=vi.fn(async (_id:string,_signal:AbortSignal)=>structuredClone(sample));
  const image=vi.fn(async (_id:string,role:'selected'|'parent'|'page',_signal:AbortSignal):Promise<ContextCapture>=>({snapshot:structuredClone(sample),visual:frozen.visual!.filter(value=>value.role===role)}));
  const provider={kind:'runtime' as const,scopeId:'studio-scope',isCurrent:()=>current,readStructure:vi.fn(async()=>structure),capture:vi.fn()};
  const add=vi.fn(async (_capture:ContextCapture)=>true),retain=vi.fn(),select=vi.fn(),actions=vi.fn();
  const host=document.createElement('div');document.body.append(host);const root=createRoot(host);cleanup.push(()=>{root.unmount();host.remove();});
  const render=async(active=true,nodeId='a')=>act(async()=>root.render(<InspectionStudioPanel document={document} provider={provider} nodeId={nodeId} active={active} onSelect={select} readSnapshot={read} captureImage={image} onAddLocal={add} onAddRetained={()=>{}} retain={retain} onStudioActions={actions}/>));
  await render();
  const click=async(label:string)=>{const button=[...host.querySelectorAll<HTMLButtonElement>('button')].find(button=>(button.getAttribute('aria-label')||button.textContent)===label);expect(button,label).toBeTruthy();await act(async()=>button!.click());};
  const clipboard=vi.fn(async(_text:string)=>{});Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:clipboard}});
  const depth=async(value:number)=>{const input=host.querySelector<HTMLInputElement>('input[aria-label="向下展示层数"]')!;await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(input,String(value));input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));});};
  return {host,provider,sample,structure,read,image,add,retain,select,actions,render,click,clipboard,depth,revoke(){current=false;}};
}
it.each(['概览','属性与状态','结构'])('copies and adds %s material with core React context without capture or retain',async tab=>{
  const f=await mountStudio();await f.click(tab);await f.click('复制当前面板内容');await f.click('加入当前面板上下文');
  expect(f.clipboard).toHaveBeenCalledOnce();expect(f.add).toHaveBeenCalledOnce();expect(f.retain).not.toHaveBeenCalled();expect(f.image).not.toHaveBeenCalled();expect(f.provider.capture).not.toHaveBeenCalled();
  const material=f.add.mock.calls[0]![0];
  if(tab==='结构'){expect(material.structure?.nodes.map(node=>node.id)).toEqual(['root','a','d1','b']);expect(f.clipboard.mock.calls[0]![0]).toContain('Descendant1');expect(f.clipboard.mock.calls[0]![0]).not.toContain('Descendant2');}
  else {expect(material.snapshot).toHaveProperty('props',{nativeProp:'original-prop'});expect(material.snapshot).toHaveProperty('state',{cart:3});expect(material.snapshot).toHaveProperty('rendered');expect(material.structure?.nodes.map(node=>node.id)).toEqual(['root','a','d1','b']);}
  expect(material.visual).toBeUndefined();
});
it('uses the same explicit focus/global root and depth greater than three for tree, copy and added material',async()=>{
 const f=await mountStudio();await f.click('结构');await f.click('聚焦所选组件');await f.depth(5);
 expect(f.host.querySelector<HTMLInputElement>('input[aria-label="向下展示层数"]')!.value).toBe('5');
 expect(f.host.querySelector('.dv-studio-tree')!.textContent).toContain('Descendant5');expect(f.host.querySelector('.dv-studio-tree')!.textContent).not.toContain('Descendant6');
 await f.click('复制当前面板内容');await f.click('加入当前面板上下文');
 expect(f.clipboard.mock.calls.at(-1)![0]).toContain('Descendant5');expect(f.add.mock.calls.at(-1)![0].structure!.nodes.map(node=>node.id)).toEqual(['a','d1','d2','d3','d4','d5']);
 await f.click('返回全局');await f.click('所有后代');await f.click('加入当前面板上下文');
 expect(f.host.querySelector('.dv-studio-tree')!.textContent).toContain('Other');expect(f.add.mock.calls.at(-1)![0].structure!.nodes).toHaveLength(9);
 await f.click('聚焦所选组件');await f.click('加入当前面板上下文');expect(f.add.mock.calls.at(-1)![0].structure!.nodes.map(node=>node.id)).toEqual(['a','d1','d2','d3','d4','d5','d6']);
 expect(f.provider.readStructure).toHaveBeenCalledOnce();expect(f.retain).not.toHaveBeenCalled();
});
it('keeps selection independent from the focused subtree until an explicit focus or global action',async()=>{
 const f=await mountStudio();await f.click('结构');
 const ids=()=>[...f.host.querySelectorAll('.dv-studio-tree button')].map(row=>row.textContent);
 expect(ids().join(' ')).toContain('Other');
 await f.render(true,'d1');expect(ids().join(' ')).toContain('Other');
 await f.render(true,'a');await f.click('聚焦所选组件');await f.click('所有后代');
 const focused=ids();await f.click('Descendant1');expect(f.select).toHaveBeenLastCalledWith('d1');
 await f.render(true,'d1');expect(ids()).toEqual(focused);
 await f.click('加入当前面板上下文');expect(f.add.mock.calls.at(-1)![0].structure!.nodes.map(node=>node.id)).toEqual(['a','d1','d2','d3','d4','d5','d6']);
 await f.click('聚焦所选组件');expect(ids().join(' ')).not.toContain('Cart');
 await f.click('返回全局');expect(ids().join(' ')).toContain('Other');
 expect(f.host.querySelector<HTMLButtonElement>('[aria-label="返回全局"]')!.disabled).toBe(true);
});
it('reads only new selected details while preserving focused tree rows and heading controls during the request',async()=>{
 const f=await mountStudio();await f.click('结构');await f.click('聚焦所选组件');
 const rows=[...f.host.querySelectorAll('.dv-studio-tree button')],navigation=f.host.querySelector('[aria-label="浏览页面结构"]');
 let finish!:(value:ContextCapture['snapshot'])=>void;
 f.read.mockImplementationOnce(async()=>new Promise(resolve=>{finish=resolve;}));
 const reads=f.provider.readStructure.mock.calls.length;
 await f.render(true,'d1');
 expect(f.provider.readStructure).toHaveBeenCalledTimes(reads);
 expect([...f.host.querySelectorAll('.dv-studio-tree button')]).toEqual(rows);
 expect(f.host.querySelector('[aria-label="浏览页面结构"]')).toBe(navigation);
 expect(f.host.querySelector('.subject-heading strong')!.textContent).toBe('Descendant1');
 expect(f.host.querySelector<HTMLButtonElement>('[aria-label="加入当前面板上下文"]')!.disabled).toBe(true);
 await act(async()=>finish({...f.sample,component:{...component,id:'d1',displayName:'Descendant1'}} as ContextCapture['snapshot']));
 expect([...f.host.querySelectorAll('.dv-studio-tree button')]).toEqual(rows);
 expect(f.provider.readStructure).toHaveBeenCalledTimes(reads);
 // Unrelated parent renders and structure controls do not sample again.
 await f.render(true,'d1');await f.click('增加一层');await f.click('返回全局');
 expect(f.read).toHaveBeenCalledTimes(2);expect(f.provider.readStructure).toHaveBeenCalledTimes(reads);
 await f.click('刷新当前检查');expect(f.provider.readStructure).toHaveBeenCalledTimes(reads+1);
});
it('exposes copied text when clipboard permission is denied',async()=>{
 const f=await mountStudio();f.clipboard.mockRejectedValueOnce(Error('denied'));await f.click('复制当前面板内容');
 expect(f.host.querySelector<HTMLTextAreaElement>('[aria-label="可复制的面板内容"]')!.value).toContain('nativeProp');expect(f.add).not.toHaveBeenCalled();expect(f.retain).not.toHaveBeenCalled();
});
it('captures only the requested image scope and copies/adds the original bytes without retain',async()=>{
 const f=await mountStudio();expect(f.image).not.toHaveBeenCalled();await f.click('截图并预览');
 expect(f.image.mock.calls.map(call=>call[1])).toEqual(['selected']);expect(f.host.querySelector('img')!.alt).toBe('当前对象截图');
 await f.click('父级');expect(f.image.mock.calls.map(call=>call[1])).toEqual(['selected','parent']);expect(f.host.querySelectorAll('img')).toHaveLength(1);
 const write=vi.fn(async(_items:unknown[])=>{});class Item {constructor(readonly data:Record<string,Blob>) {}}
 Object.defineProperty(window,'ClipboardItem',{configurable:true,value:Item});Object.defineProperty(navigator,'clipboard',{configurable:true,value:{write}});
 await f.click('复制截图');const item=write.mock.calls[0]![0][0] as Item;const blob=item.data['image/png']!;
 const bytes=await new Promise<ArrayBuffer>(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result as ArrayBuffer);reader.readAsArrayBuffer(blob);});
 expect([...new Uint8Array(bytes)]).toEqual([...Uint8Array.from(atob(frozen.visual![1]!.base64),char=>char.charCodeAt(0))]);
 await f.click('加入反馈');expect(f.add.mock.calls[0]![0].visual?.map(image=>image.role)).toEqual(['parent']);expect(f.retain).not.toHaveBeenCalled();expect(f.host.querySelector('dialog')?.open).toBe(false);
 await f.click('截图并预览');await f.click('页面');expect(f.image.mock.calls.at(-1)![1]).toBe('page');
});
it.each(['selection','closed','scope'])('rejects late snapshot/state after %s changes',async reason=>{
 const f=await mountStudio();let resolve!:(value:ContextCapture['snapshot'])=>void;let signal!:AbortSignal;
 f.read.mockImplementationOnce(async(_id,abort)=>{signal=abort;return new Promise(done=>{resolve=done;});});
 await f.click('刷新当前检查');
 if(reason==='selection')await f.render(true,'b');else if(reason==='closed')await f.render(false);else {f.revoke();}
 await act(async()=>resolve({...f.sample,component:{...component,displayName:'OBSOLETE snapshot'},state:{secret:'OBSOLETE state'}} as never));
 if(reason!=='scope')expect(signal.aborted).toBe(true);
 expect(f.host.textContent).not.toContain('OBSOLETE');await f.click('属性与状态');expect(f.host.textContent).not.toContain('OBSOLETE');expect(f.add).not.toHaveBeenCalled();
});
it.each(['selection','closed','scope','role'])('rejects pending screenshot after %s changes',async reason=>{
 const f=await mountStudio();let resolve!:(value:ContextCapture)=>void;let signal!:AbortSignal;
 f.image.mockImplementationOnce(async(_id,_role,abort)=>{signal=abort;return new Promise(done=>{resolve=done;});});
 await f.click('截图并预览');
 if(reason==='selection')await f.render(true,'b');else if(reason==='closed')await f.render(false);else if(reason==='scope')f.revoke();else await f.click('父级');
 await act(async()=>resolve({snapshot:f.sample,visual:[{...frozen.visual![0]!,base64:'OLD_IMAGE_BYTES'}]}));
 if(reason!=='scope')expect(signal.aborted).toBe(true);
 expect(f.host.querySelector('img')?.src??'').not.toContain('OLD_IMAGE_BYTES');expect(f.add).not.toHaveBeenCalled();
});
it('uses the displayed range for boundary paint and releases the preview on tab departure',async()=>{
 const f=await mountStudio();await f.click('结构');await f.click('聚焦所选组件');await f.depth(5);await f.click('显示结构边界');
 expect(preview.update.mock.calls.at(-1)![0].nodes.map((node:{id:string})=>node.id)).toEqual(['a','d1','d2','d3','d4','d5']);
 await f.click('返回全局');expect(preview.update.mock.calls.at(-1)![0].nodes.some((node:{id:string})=>node.id==='b')).toBe(true);
 const disposals=preview.dispose.mock.calls.length;await f.click('概览');expect(preview.dispose).toHaveBeenCalledTimes(disposals+1);
});
it('keeps advanced capability content separate from the current material add action',async()=>{
 const f=await mount(false,nativePresentations().acquire);await f.select('a');await f.click('能力');
 expect(f.host.querySelector('[role="tabpanel"]')!.textContent).toContain('Native advanced capabilities');
 expect(f.host.querySelector<HTMLButtonElement>('[aria-label="加入当前面板上下文"]')!.disabled).toBe(true);
 expect(f.add).not.toHaveBeenCalled();expect(f.retain).not.toHaveBeenCalled();
});
it('selects straight into inline Props while the Hook read is pending or fails', async () => {
  const fixture = await mount();
  let rejectHooks!: (error: Error) => void;
  fixture.request.mockImplementation(({method, params}) => method === 'get_component_state'
    ? new Promise((_resolve, reject) => {rejectHooks = reject;})
    : Promise.resolve({...detail(params.componentId), props: {status:'found', value:{article:{paragraphs:['read it here']}, missing:{$type:'undefined'}}}}));
  await fixture.select('a');
  expect(fixture.host.querySelector('#dancingai-runtime-tab-state')?.getAttribute('aria-selected')).toBe('true');
  const reader = fixture.host.querySelector('#dancingai-runtime-reader')!;
  expect(reader.textContent).toContain('undefined');
  expect(reader.textContent).not.toContain('$type');
  expect(reader.querySelector('[aria-label="Hook 状态"]')?.getAttribute('aria-busy')).toBe('true');
  expect(fixture.request.mock.calls.some(([input]) => input.method === 'get_component_summary')).toBe(false);
  const expand = async (element: HTMLDetailsElement) => {
    await act(async () => {element.open = true; element.dispatchEvent(new Event('toggle'));});
  };
  await expand(reader.querySelector('details')!);
  expect(reader.textContent).toContain('paragraphs');
  await expand(reader.querySelector('details details')!);
  expect(reader.textContent).toContain('read it here');
  expect(reader.querySelector('dialog[open]')).toBeNull();
  await act(async () => rejectHooks(Error('Hook provider unavailable')));
  expect(reader.textContent).toContain('Hook provider unavailable');
  expect(reader.textContent).toContain('read it here');
});

it('coalesces producer changes and ignores prior-component values and closed-panel updates', async () => {
  vi.useFakeTimers();
  const listeners = new Set<() => void>();
  const fixture = await mount(false, undefined, listener => {listeners.add(listener);return () => {listeners.delete(listener);};});
  let resolveOld!: (result: ReturnType<typeof detail>) => void;
  let version = 0;
  fixture.request.mockImplementation(({method, params}) => method === 'get_component_exploration'
    ? params.componentId === 'a' ? new Promise(resolve => {resolveOld = resolve;}) : Promise.resolve({...detail('b'), props:{status:'found', value:{version:`version-${version}`}}})
    : Promise.resolve({status:'not-found',componentId:params.componentId}));
  await fixture.select('a');
  await fixture.select('b');
  await act(async () => resolveOld(detail('a')));
  const reader = fixture.host.querySelector('#dancingai-runtime-reader')!;
  expect(reader.textContent).toContain('version-0');
  expect(reader.textContent).not.toContain('Props a');
  fixture.request.mockClear();
  version = 1;
  for (const listener of listeners) {listener(); listener(); listener();}
  await act(async () => vi.advanceTimersByTimeAsync(200));
  expect(reader.textContent).toContain('version-1');
  expect(fixture.request.mock.calls.map(([input]) => input.params.componentId)).toEqual(['b','b']);
  for (const listener of listeners) listener();
  await fixture.render(false, false);
  expect(listeners.size).toBe(0);
  await act(async () => vi.advanceTimersByTimeAsync(200));
  expect(fixture.request).toHaveBeenCalledTimes(2);
});

it('retries an invalidated value lane once and does not retry terminal Hook absence', async () => {
  const fixture = await mount();
  fixture.request.mockImplementation(({method, params}) => Promise.resolve(method === 'get_component_exploration'
    ? {...detail(params.componentId), props:{status:'unavailable', reason:'stale/association-invalidated'}}
    : {status:'unavailable', componentId:params.componentId, reason:'collector-not-registered'}));
  await fixture.select('a');
  const reads = fixture.request.mock.calls.map(([input]) => input.method);
  expect(reads.filter(method => method === 'get_component_exploration')).toHaveLength(2);
  expect(reads.filter(method => method === 'get_component_state')).toHaveLength(1);
  expect(fixture.host.textContent).toContain('组件正在更新，请稍后重试');
  expect(fixture.host.textContent).toContain('当前 Runtime 未提供状态采集器');
});

it('keeps the structure navigator open and describes rejected selection', async () => {
  const fixture = await mount();
  vi.spyOn(fixture.controller,'selectComponent').mockImplementation(async () => {
    fixture.publishSnapshot({task:'command-error', retryMode:'inspect', message:'Component no longer mounted'});
  });
  await fixture.select('a');
  const navigator = fixture.host.querySelector('[aria-label="页面结构导航"]')!;
  expect(navigator.hasAttribute('hidden')).toBe(false);
  expect(navigator.querySelector('[role="alert"]')?.textContent).toContain('Component no longer mounted');
});
it('aborts an image request when its preview is explicitly cancelled',async()=>{
 const f=await mountStudio();let resolve!:(value:ContextCapture)=>void;let signal!:AbortSignal;
 f.image.mockImplementationOnce(async(_id,_role,abort)=>{signal=abort;return new Promise(done=>{resolve=done;});});
 await f.click('截图并预览');const dialog=[...f.host.querySelectorAll<HTMLDialogElement>('dialog')].find(dialog=>dialog.open)!;
 await act(async()=>dialog.dispatchEvent(new Event('cancel',{cancelable:true,bubbles:true})));
 expect(signal.aborted).toBe(true);expect(dialog.open).toBe(false);
 await act(async()=>resolve({snapshot:f.sample,visual:[{...frozen.visual![0]!,base64:'CANCELLED_IMAGE'}]}));
 expect(dialog.querySelector('img')).toBeNull();expect(f.add).not.toHaveBeenCalled();expect(f.retain).not.toHaveBeenCalled();
});
