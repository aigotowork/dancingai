/** @aiPurpose Verify ordinary Page/editor targets, shadow compatibility and independent presentation teardown. */
// @vitest-environment jsdom
import {act} from 'react';
import {afterEach, expect, it, vi} from 'vitest';
import {PROTOCOL_VERSION} from '@dancingai/inspection-contracts/protocol';
import {isHtmlTool} from '../src/context-workspace/html/targets.js';
import {mountInspectionPageExperience} from '../src/experience/index.js';
import type {PageInspectionHostBridge, PageInspectionTransport} from '../src/inspection-ui/control/index.js';

const cleanup: Array<() => void> = [];
Object.assign(globalThis, {IS_REACT_ACT_ENVIRONMENT: true});
// Geometry is exercised by the native browser suite; jsdom only owns mounting and lifetime here.
vi.stubGlobal('ResizeObserver', class {observe() {} unobserve() {} disconnect() {}});
afterEach(async () => {await act(async () => cleanup.splice(0).reverse().forEach(dispose => dispose())); document.body.replaceChildren(); vi.restoreAllMocks();});
async function mount(dom: 'document' | 'shadow', initialTask: 'feedback' | 'html' = 'feedback') {
  const subscriptions = new Set<unknown>();
  const subscribe = (listener: unknown) => {subscriptions.add(listener); return () => {subscriptions.delete(listener);};};
  const bridge: PageInspectionHostBridge = {getSnapshot: () => ({status: 'ready', sessionEpoch: 1, sessionId: 'development'}), subscribe, acquireInteractionControl: vi.fn(), releaseInteractionControl: vi.fn()};
  const transport: PageInspectionTransport = {
    getConnectionSnapshot: () => ({status: 'connected', failure: null}), connect: vi.fn(async () => {}), disconnect: vi.fn(async () => {}), subscribeConnection: subscribe, subscribeEvents: subscribe,
    request: vi.fn(async request => {
      if (request.method === 'server.set_event_association') return {association: {status: 'associated', sessionId: 'development'}};
      if (request.method === 'server.list_sessions') return {sessions: [{id: 'development', projectId: 'playground', appName: 'Development', connectedAt: 1}]};
      if (request.method === 'get_runtime_info') return {protocolVersion: PROTOCOL_VERSION, appName: 'Development', componentCount: 0, capabilities: ['review-issues', 'interaction-control', 'overlay-inspect']};
      throw Error(`Unexpected development request: ${request.method}`);
    }),
  };
  const parent = document.createElement('section'); document.body.append(parent);
  let mounted!: ReturnType<typeof mountInspectionPageExperience>;
  await act(async () => {mounted = mountInspectionPageExperience(parent, {bridge, transport, dom, initialTask}); await mounted.ready;});
  cleanup.push(mounted.dispose);
  return {parent, mounted, subscriptions};
}

it('makes the actual nested ideas and composer ordinary selectable page elements', async () => {
  const f = await mount('document');
  const body = f.parent.querySelector<HTMLTextAreaElement>('textarea[aria-label="反馈正文"]')!;
  expect(body).not.toBeNull();
  expect(body.getRootNode()).toBe(document);
  expect([...f.parent.querySelectorAll('*')].some(element => element.shadowRoot)).toBe(false);
  expect(isHtmlTool(body)).toBe(false);
  body.focus(); expect(document.activeElement).toBe(body);
  await act(async () => {body.value = 'Editable development scratch'; body.dispatchEvent(new Event('input'));});
  expect(body.value).toBe('Editable development scratch');
});

it('keeps the existing shadow presentation and disposes a document subject independently', async () => {
  const shadow = await mount('shadow'), ordinary = await mount('document');
  expect(shadow.mounted.element.shadowRoot).not.toBeNull();
  expect(shadow.parent.querySelector('textarea')).toBeNull();
  const owner = document.createElement('div'); owner.setAttribute('data-dancingai-page-tools', 'observer'); owner.innerHTML = '<button>Observer</button>'; document.body.append(owner);
  expect(isHtmlTool(owner.firstElementChild!)).toBe(true);
  await act(async () => {ordinary.mounted.dispose(); ordinary.mounted.dispose();});
  expect(ordinary.subscriptions.size).toBe(0);
  expect(ordinary.parent.childElementCount).toBe(0);
  expect(shadow.mounted.element.isConnected).toBe(true);
  expect(owner.isConnected).toBe(true);
});

it('opens a requested task without constructing a feedback editor or reading persistent scratch', async () => {
  const reads = vi.spyOn(Storage.prototype, 'getItem');
  const f = await mount('document', 'html');
  expect(f.parent.querySelector<HTMLElement>('[data-surface="html"]')!.hidden).toBe(false);
  expect(f.parent.querySelector('[data-harness-page-context]')).toBeNull();
  expect(reads.mock.calls.some(([key]) => String(key).includes('context-draft'))).toBe(false);
});
