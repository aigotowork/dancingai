import {afterEach, expect, it, vi} from 'vitest';
import {JSDOM} from 'jsdom';
import type {FeedbackClient} from '@dancingai/api/feedback';
import {exposePageFeedbackClient} from '../src/service-feedback/console-client.js';

const active = vi.hoisted(() => ({runtime: {}, namespace: undefined as Record<string, unknown> | undefined}));
vi.mock('@dancingai/inspection/client', () => ({getActiveDebugTools: () => active.runtime, getDancingaiNamespace: () => active.namespace}));

const windows: JSDOM[] = [];
afterEach(() => {for (const dom of windows.splice(0)) dom.window.close(); active.namespace = undefined;});
function fixture() {
  const dom = new JSDOM('', {url: 'https://example.test/page'});
  windows.push(dom);
  const namespace = {runtime: active.runtime} as Record<string, unknown>;
  active.namespace = namespace;
  Reflect.set(dom.window, 'dancingai', namespace);
  let current = true;
  const listeners = new Set<() => void>();
  const listFeedback = vi.fn(async () => ({items: [], complete: true}));
  const client = {discovery: {server: {id: 'test'}}, listFeedback} as unknown as FeedbackClient;
  const options = {client, isCurrent: () => current, subscribe(listener: () => void) {listeners.add(listener); return () => listeners.delete(listener);}};
  return {dom, namespace, client, options, listFeedback, withdraw() {current = false; listeners.forEach(listener => listener());}, listeners};
}

it('borrows the original client, copies discovery and revokes held methods with the host', async () => {
  const f = fixture();
  const release = exposePageFeedbackClient(f.dom.window.document, f.options);
  const client = f.namespace.feedback as FeedbackClient;
  const input = {spaceId: 'space'};
  await expect(client.listFeedback(input)).resolves.toEqual({items: [], complete: true});
  expect(f.listFeedback).toHaveBeenCalledExactlyOnceWith(input);
  expect(client.discovery).toEqual(f.client.discovery);
  expect(client.discovery).not.toBe(f.client.discovery);
  f.withdraw();
  expect(f.namespace.feedback).toBeUndefined();
  await expect(client.listFeedback(input)).rejects.toThrow('no longer available');
  expect(f.listFeedback).toHaveBeenCalledTimes(1);
  expect(f.namespace.runtime).toBe(active.runtime);
  expect(f.listeners.size).toBe(0);
  release();
});

it('fences late reads and preserves the original result of a dispatched write without replay', async () => {
  const f = fixture();
  let finishRead!: (value: unknown) => void, finishWrite!: (value: unknown) => void;
  f.options.client = {
    ...f.client,
    listFeedback: vi.fn(() => new Promise(resolve => {finishRead = resolve;})),
    createFeedback: vi.fn(() => new Promise(resolve => {finishWrite = resolve;})),
  } as FeedbackClient;
  const release = exposePageFeedbackClient(f.dom.window.document, f.options);
  const client = f.namespace.feedback as FeedbackClient;
  const read = client.listFeedback({spaceId: 'space'});
  const write = client.createFeedback({spaceId: 'space', requestId: 'original', body: 'example', contextRefs: [], attachments: []});
  f.withdraw();
  const receipt = {state: 'saved', serverId: 'test', spaceId: 'space', feedbackId: 'original'};
  const rejected = expect(read).rejects.toThrow('no longer available');
  finishRead({items: [], complete: true}); finishWrite(receipt);
  await rejected;
  await expect(write).resolves.toEqual(receipt);
  expect(f.options.client.createFeedback).toHaveBeenCalledTimes(1);
  release();
});

it('leaves foreign namespaces, existing clients and a replacement property alone', () => {
  const f = fixture();
  const existing = {};
  Reflect.set(f.namespace, 'feedback', existing);
  exposePageFeedbackClient(f.dom.window.document, f.options)();
  expect(f.namespace.feedback).toBe(existing);
  Reflect.deleteProperty(f.namespace, 'feedback');
  const release = exposePageFeedbackClient(f.dom.window.document, f.options);
  Object.defineProperty(f.namespace, 'feedback', {configurable: true, value: existing});
  release();
  expect(f.namespace.feedback).toBe(existing);
  Reflect.deleteProperty(f.namespace, 'feedback');
  Object.setPrototypeOf(f.namespace, {feedback: existing});
  exposePageFeedbackClient(f.dom.window.document, f.options)();
  expect(Object.hasOwn(f.namespace, 'feedback')).toBe(false);
  expect(f.namespace.feedback).toBe(existing);
  Object.setPrototypeOf(f.namespace, Object.prototype);
  active.namespace = undefined;
  exposePageFeedbackClient(f.dom.window.document, f.options)();
  expect(f.namespace.feedback).toBeUndefined();
});

it('withdraws on pagehide or a changed original URL without disposing the runtime', async () => {
  const f = fixture();
  exposePageFeedbackClient(f.dom.window.document, f.options);
  const client = f.namespace.feedback as FeedbackClient;
  f.dom.reconfigure({url: 'https://example.test/elsewhere'});
  expect(f.namespace.feedback).toBeUndefined();
  await expect(client.listFeedback({spaceId: 'space'})).rejects.toThrow('no longer available');
  f.dom.window.dispatchEvent(new f.dom.window.Event('pagehide'));
  expect(Object.hasOwn(f.namespace, 'feedback')).toBe(false);
  expect(f.namespace.runtime).toBe(active.runtime);
});
