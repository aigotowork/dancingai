/** @aiPurpose Verify inspectable Page rendering, ordinary tool exclusion, isolated scratch and owned cleanup with the actual controller. */
// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PROTOCOL_VERSION } from "@dancingai/inspection-contracts/protocol";
import { createPageInspectionController, type PageInspectionHostBridge, type PageInspectionTransport } from "@dancingai/inspection-page/inspection-ui/control";
import { mountInspectionPageExperience, type InspectionPageExperienceMount } from "../src/experience/index.js";
import { createPageV2Root } from "../src/v2/root.js";
import { readDraft, saveDraft, readPreferences, savePreferences } from "../src/v2/preferences.js";

const cleanups: Array<() => void> = [];
// JSDOM lacks native modal APIs; keep visibility/focus lifetime explicit here.
Object.assign(HTMLDialogElement.prototype, {
	showModal() { this.setAttribute("open", ""); },
	close() { this.removeAttribute("open"); },
});
beforeEach(() => {
	Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
	window.localStorage.clear();
	window.sessionStorage.clear();
	document.title = "Page subject scenario";
});
afterEach(async () => {
	await act(async () => { for (const cleanup of cleanups.splice(0).reverse()) cleanup(); });
	document.body.replaceChildren();
	vi.restoreAllMocks();
});

function ports() {
	const subscriptions = new Set<unknown>();
	function subscribe(listener: unknown) { subscriptions.add(listener); return () => { subscriptions.delete(listener); }; }
	const bridge: PageInspectionHostBridge = {
		getSnapshot: () => ({ status: "ready", sessionEpoch: 1, sessionId: "subject-session" }),
		subscribe,
		acquireInteractionControl: vi.fn(), releaseInteractionControl: vi.fn(),
	};
	const transport: PageInspectionTransport = {
		getConnectionSnapshot: () => ({ status: "connected", failure: null }),
		connect: vi.fn(async () => {}), disconnect: vi.fn(async () => {}),
		subscribeConnection: subscribe, subscribeEvents: subscribe,
		request: vi.fn(async request => {
			if (request.method === "server.set_event_association") return { association: { status: "associated", sessionId: "subject-session" } };
			if (request.method === "server.list_sessions") return { sessions: [{ id: "subject-session", projectId: "subject", appName: "Subject", connectedAt: 1 }] };
			if (request.method === "get_runtime_info") return { protocolVersion: PROTOCOL_VERSION, appName: "Subject", componentCount: 0, capabilities: ["review-issues", "interaction-control", "overlay-inspect"] };
			throw new Error(`Scenario does not provide ${request.method}`);
		}),
	};
	return { bridge, transport, subscriptions };
}
async function mount(initiallyOpen = true, onRemove?: () => void) {
	const f = ports(), parent = document.createElement("section");
	document.body.append(parent);
	let subject!: InspectionPageExperienceMount;
	await act(async () => { subject = mountInspectionPageExperience(parent, { ...f, initiallyOpen, ...(onRemove ? {onRemove} : {}) }); await subject.ready; });
	cleanups.push(subject.dispose);
	return { ...f, parent, subject, shadow: subject.element.shadowRoot! };
}

function panel(f: Awaited<ReturnType<typeof mount>>, name: string) {return f.shadow.querySelector<HTMLElement>(`.dv-tool-panel[aria-label="${name}"]`)!;}
async function click(f: Awaited<ReturnType<typeof mount>>, label: string) {await act(async () => {const button = [...f.shadow.querySelectorAll('button')].find(node => node.textContent === label || node.getAttribute('aria-label') === label); expect(button).toBeTruthy(); button!.click();});}
function editor(f: Awaited<ReturnType<typeof mount>>) {return f.shadow.querySelector('[data-harness-page-context]')!.shadowRoot!.querySelector<HTMLTextAreaElement>('textarea[aria-label="反馈正文"]')!;}

it('opens independent Feedback without starting a review or selecting a target', async () => {
  const f = await mount();
  expect(panel(f, '反馈').hidden).toBe(false); expect(panel(f, 'Runtime Inspection').hidden).toBe(true);
  expect(f.shadow.querySelector('.dv-task-nav')).toBeNull();
  expect(f.subject.controller.getSnapshot().selection).toBeNull();
  expect(editor(f)).toBeTruthy();
  expect(f.subject.element.matches('[data-inspection-page-subject]')).toBe(true);
});
it('keeps both tools open independently and preserves the same editor through inspection and close', async () => {
  const f = await mount(); const body = editor(f);
  await act(async () => {body.value = 'Feedback survives inspection'; body.dispatchEvent(new Event('input'));});
  await click(f, 'Inspection');
  expect(panel(f, '反馈').hidden).toBe(false); expect(panel(f, 'Runtime Inspection').hidden).toBe(false);
  await click(f, '关闭Runtime Inspection'); expect(panel(f, '反馈').hidden).toBe(false);
  await click(f, 'Inspection'); await click(f, '关闭反馈');
  expect(panel(f, 'Runtime Inspection').hidden).toBe(false);
  await click(f, 'Feedback'); expect(editor(f)).toBe(body); expect(body.value).toBe('Feedback survives inspection');
});
it('subject composer never overwrites observer draft or preferences and disposes owned resources', async () => {
  const original = {annotation: 'Observer scratch', severity: 'bug' as const, includeScreenshot: true, savedAt: 1};
  saveDraft(document, original); savePreferences(document, {side: 'left', density: 'detailed', shortcuts: false, selectionDestination: 'details'});
  const f = await mount(); await act(async () => {editor(f).value = 'Subject only'; editor(f).dispatchEvent(new Event('input'));});
  await act(async () => f.subject.dispose());
  expect(readDraft(document)).toEqual(original); expect(readPreferences(document).side).toBe('left');
  expect(f.subscriptions.size).toBe(0); expect(f.parent.childElementCount).toBe(0);
});
it('ordinary tool exposes old scratch recovery without claiming or mounting a composer', async () => {
  saveDraft(document, {annotation: 'Recover old text', severity: 'bug', includeScreenshot: false, savedAt: 1, uncertain: true});
  const f = ports(), host = document.createElement('div'); document.body.append(host);
  const attach = vi.spyOn(host, 'attachShadow'); const controller = createPageInspectionController(f.bridge, f.transport); cleanups.push(controller.dispose); await controller.ready;
  let root!: ReturnType<typeof createPageV2Root>;
  await act(async () => {root = createPageV2Root(host, controller, f.bridge, f.transport, {document, restoreFocus: null, onRemove() {}});}); cleanups.push(root.dispose);
  expect(host.shadowRoot).toBeNull(); const shadow = attach.mock.results[0]!.value as ShadowRoot;
  expect(shadow.querySelector<HTMLTextAreaElement>('[aria-label="原站点草稿"]')!.value).toBe('Recover old text');
  expect(shadow.textContent).toContain('原提交结果待核对');
  expect(shadow.querySelector('[data-harness-page-context]')).toBeNull();
});
it('launcher opens hidden Feedback and teardown releases subscriptions once', async () => {
  const f = await mount(false); expect(panel(f, '反馈').hidden).toBe(true);
  await act(async () => f.subject.open()); expect(panel(f, '反馈').hidden).toBe(false);
  await act(async () => {f.subject.dispose(); f.subject.dispose(); f.subject.open();});
  expect(f.subscriptions.size).toBe(0); expect(f.parent.childElementCount).toBe(0);
});
it('pagehide releases both panel lifetimes', async () => {
  const f = await mount(); await click(f, 'Inspection');
  await act(async () => window.dispatchEvent(new Event('pagehide')));
  expect(f.parent.childElementCount).toBe(0); expect(f.subscriptions.size).toBe(0);
});

it('opens Inspection first without constructing composer or reading its draft storage', async () => {
  const reads = vi.spyOn(Storage.prototype, 'getItem');
  const f = await mount(false);
  await click(f, 'Inspection');
  expect(f.shadow.querySelector('[data-harness-page-context]')).toBeNull();
  expect(reads.mock.calls.some(([key]) => key === 'harness:inspection-page:context-draft:1')).toBe(false);
  expect(panel(f, 'Runtime Inspection').hidden).toBe(false);
  await click(f, 'Feedback'); expect(editor(f)).toBeTruthy();
});

it('mounts a cooperating child Document with isolated feedback and preserves parent tool lifetime', async () => {
  const frame = document.createElement('iframe'); document.body.append(frame); cleanups.push(() => frame.remove());
  const child = frame.contentDocument!, host = child.createElement('div'); child.body.append(host);
  const f = ports(), controller = createPageInspectionController(f.bridge, f.transport); cleanups.push(controller.dispose); await controller.ready;
  let root!: ReturnType<typeof createPageV2Root>; const attach = vi.spyOn(host, 'attachShadow');
  await act(async () => {root = createPageV2Root(host, controller, f.bridge, f.transport, {document: child, restoreFocus: null, onRemove() {}, initiallyOpen: true});}); cleanups.push(root.dispose);
  const shadow = attach.mock.results[0]!.value as ShadowRoot;
  expect(shadow.querySelector('[data-harness-page-context]')).toBeTruthy();
  expect(shadow.querySelector<HTMLElement>('[aria-label="反馈"].dv-tool-panel')!.hidden).toBe(false);
  await act(async () => {root.dispose(); controller.dispose();}); expect(f.subscriptions.size).toBe(0);
});
