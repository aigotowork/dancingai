// @vitest-environment jsdom
import {afterEach, expect, it, vi} from 'vitest';
import {createFeedbackSessionCoordinator} from '@dancingai/inspection-page/feedback-ui/session';
import type {ContextComposer, ContextCapture} from '@dancingai/inspection-page/feedback-ui/context-composer';
const bridge = vi.hoisted(() => ({connect: vi.fn(), install: vi.fn(() => ({dispose: vi.fn(), releaseOwner: vi.fn(() => true)}))}));
vi.mock('../src/feedback-ui/feedback-session/browser.js', () => ({installFeedbackSessionBridge: bridge.install, connectFeedbackSessionBridge: bridge.connect}));
import {createPageFeedbackSession} from '../src/feedback-session/adapter.js';
const closes: (() => void)[] = [];
afterEach(() => {closes.splice(0).forEach(close => close()); vi.clearAllMocks();});
const capture: ContextCapture = {snapshot: {kind: 'component', basis: 'runtime', page: {url: 'https://example.test/', title: 'Original'}, capturedAt: new Date().toISOString(), component: {id: 'a', displayName: 'A'}, scope: {sessionId: 'original'}, gaps: []}};
const retained = {state: 'saved' as const, reference: {resourceAddress: 'context/a.yaml', readUrl: 'http://localhost/read/a', summary: {kind: 'component' as const, basis: 'runtime' as const, page: capture.snapshot.page, capturedAt: capture.snapshot.capturedAt, label: 'A', lanes: ['snapshot' as const]}}, steps: []};
function coordinator() {const c = createFeedbackSessionCoordinator({documentGeneration: 'doc', namespace: 'tools'}); closes.push(() => c.dispose()); bridge.connect.mockImplementation(async ({owner, handler}) => c.connect(owner, handler)); return c;}
function page(isolated = false) {const session = createPageFeedbackSession(document, isolated); closes.push(session.dispose); const composer = {ready: Promise.resolve(true), show: vi.fn(() => true), addRetainedCapture: vi.fn(() => true), addLocalCapture: vi.fn(() => true)} as unknown as ContextComposer; const mount = vi.fn(() => session.mount.attach(composer)); session.mount.setOpen(mount); return {session, composer, mount};}
it('does not claim or instantiate until explicit intent; page-first stays the sole handler', async () => {
  const c = coordinator(), a = page(), b = page();
  expect(bridge.connect).not.toHaveBeenCalled(); expect(a.mount).not.toHaveBeenCalled();
  expect((await a.session.show()).state).toBe('accepted');
  const result = await b.session.addRetained(capture, retained);
  expect(result.state).toBe('accepted'); expect(a.composer.addRetainedCapture).toHaveBeenCalledTimes(1); expect(b.mount).not.toHaveBeenCalled();
  const extension = c.connect({ownerId: 'extension', host: 'extension'}, {show: vi.fn(async () => true), addRetainedCapture: vi.fn(async () => true), addLocalCapture: vi.fn(async () => true)});
  expect((await extension.currentOwner())?.host).toBe('page');
});
it('extension-first routes Page requests without reading or mounting its composer', async () => {
  const c = coordinator(), add = vi.fn(async () => true), show = vi.fn(async () => true), local = vi.fn(async () => true);
  c.connect({ownerId: 'extension', host: 'extension'}, {show, addRetainedCapture: add, addLocalCapture: local});
  const a = page(); await a.session.show(); await a.session.addRetained(capture, retained);
  expect(show).toHaveBeenCalledTimes(1); expect(add).toHaveBeenCalledTimes(1); expect(a.mount).not.toHaveBeenCalled();
  expect(await a.session.addLocal(capture)).toBe(true); expect(local).toHaveBeenCalledOnce(); expect(a.composer.addLocalCapture).not.toHaveBeenCalled();
});
it('subject uses a pure isolated owner without installing or connecting the Document bridge', async () => {
  coordinator(); const a = page(true), b = page(true); await a.session.show(); await b.session.show();
  expect(a.mount).toHaveBeenCalledTimes(1); expect(b.mount).toHaveBeenCalledTimes(1); expect(bridge.install).not.toHaveBeenCalled(); expect(bridge.connect).not.toHaveBeenCalled();
});
it('Notes observations reuse the current editor without showing it or interrupting its capture', async () => {
  coordinator(); const a = page();
  const note = {version: {draftId: 'draft', revision: 1}, content: {body: '', references: [], nextId: 1}, writable: true, persistence: {revision: 0, dirty: false, pending: false, blocked: false}, submission: 'idle'};
  const read = vi.fn(async () => note);
  a.composer.api = {read} as unknown as NonNullable<ContextComposer['api']>;
  expect(await a.session.callNotes('read', {})).toEqual(note);
  expect(a.mount).toHaveBeenCalledTimes(1);
  expect(a.composer.show).not.toHaveBeenCalled();
  expect(await a.session.callNotes('read', {})).toEqual(note);
  expect(a.mount).toHaveBeenCalledTimes(1);
  expect(a.composer.show).not.toHaveBeenCalled();
  await a.session.show();
  expect(a.composer.show).toHaveBeenCalledTimes(1);
});
it('duplicate request and query preserve original outcome without second append', async () => {
  coordinator(); const a = page(); const request = {requestId: 'same', operation: 'add-retained' as const, capture, retention: retained};
  await a.session.request(request); await a.session.request(request);
  expect(a.composer.addRetainedCapture).toHaveBeenCalledTimes(1); expect((await a.session.outcome('same')).state).toBe('accepted');
  await a.session.acknowledge('same'); await a.session.request(request); expect(a.composer.addRetainedCapture).toHaveBeenCalledTimes(1);
});
it('connection failure stays unknown and never mounts a fallback editor', async () => {
  bridge.connect.mockRejectedValue(new Error('bridge missing')); const a = page();
  const first = await a.session.show(); expect(first).toMatchObject({state: 'unknown'});
  expect(await a.session.addRetained(capture, retained)).toEqual(first);
  expect(bridge.connect).toHaveBeenCalledTimes(1); expect(a.mount).not.toHaveBeenCalled();
});

it('child Document uses its own local coordinator without the top-world bridge', async () => {
  const frame = document.createElement('iframe'); document.body.append(frame); closes.push(() => frame.remove());
  const session = createPageFeedbackSession(frame.contentDocument!, false); closes.push(session.dispose);
  const composer = {ready: Promise.resolve(true), show: () => true} as ContextComposer;
  session.mount.setOpen(() => session.mount.attach(composer));
  expect((await session.show()).state).toBe('accepted'); expect(bridge.install).not.toHaveBeenCalled(); expect(bridge.connect).not.toHaveBeenCalled();
});

it('repeated explicit adds of the same frozen capture reuse the original ID even before completion', async () => {
  coordinator(); const a = page();
  vi.mocked(a.composer.addRetainedCapture).mockImplementationOnce(() => {throw new Error('outcome uncertain');});
  const first = await a.session.addRetained(capture, retained);
  expect(first.state).toBe('unknown');
  expect(await a.session.addRetained(capture, retained)).toEqual(first);
  expect(a.composer.addRetainedCapture).toHaveBeenCalledTimes(1);
});
