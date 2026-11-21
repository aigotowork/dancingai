// @vitest-environment jsdom
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {act} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {readElementContext, readElementFeedbackAnchor} from '@icomment/sources/browser/context';
import {matchFeedbackElements, PageFeedbackMarkers} from '../../src/service-feedback/page-markers.js';
import {createFeedbackServiceAdapter} from '../../src/feedback-ui/context-composer/service/index.js';
import type {FeedbackClient} from '@dancingai/api/feedback';
import type {PromptContent} from '../../src/feedback-ui/context-composer/contracts.js';

const resize = {observe: vi.fn(), disconnect: vi.fn(), unobserve: vi.fn()};
let root: Root | undefined;
beforeEach(() => {
  history.replaceState({}, '', '/orders?id=42#details');
  document.body.innerHTML = '<button id="refund:42">Refund</button><button id="help">Help</button><button>No ID</button>';
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('ResizeObserver', class {observe = resize.observe; disconnect = resize.disconnect; unobserve = resize.unobserve;});
});
afterEach(async () => {if (root) await act(async () => root!.unmount()); root = undefined; vi.unstubAllGlobals(); document.body.innerHTML = '';});
const anchor = () => ({pageUrl: document.URL, domId: 'refund:42'});

it('captures only the unique selected DOM ID and exact URL, omitting parent, duplicate, frame and selector-only targets', () => {
  const button = document.getElementById('refund:42')!;
  expect(readElementFeedbackAnchor(button, document)).toEqual(anchor());
  const snapshot = readElementContext(button, {document, isPagePermitted: () => true});
  expect(snapshot.feedbackAnchor).toEqual(anchor());
  expect(snapshot.locators.length).toBeGreaterThan(0);
  const child = document.createElement('span'); button.append(child);
  expect(readElementFeedbackAnchor(child, document)).toBeUndefined();
  const duplicate = button.cloneNode(true); document.body.append(duplicate);
  expect(readElementFeedbackAnchor(button, document)).toBeUndefined();
  expect(matchFeedbackElements(document, new Set(['refund:42']))).toEqual(new Map());
  duplicate.remove();
  expect(matchFeedbackElements(document, new Set(['refund:42'])).get('refund:42')).toBe(button);
  const frame = document.createElement('iframe'); document.body.append(frame);
  frame.contentDocument!.body.innerHTML = '<button id="refund:42">Frame</button>';
  expect(readElementFeedbackAnchor(frame.contentDocument!.querySelector('button')!, frame.contentDocument!)).toBeUndefined();
  const shadow = document.createElement('div'); document.body.append(shadow);
  const inner = document.createElement('button'); inner.id = 'shadow'; shadow.attachShadow({mode: 'open'}).append(inner);
  expect(readElementFeedbackAnchor(inner, document)).toBeUndefined();
});

function client(listPageFeedback = vi.fn()) {
  return {discovery: {server: {id: 'server'}, actor: {id: 'actor'}, endpoint: 'https://feedback.example/', spaces: [{id: 'one', capabilities: {create: true, attachmentUpload: true}}]}, listPageFeedback} as unknown as FeedbackClient;
}
it('keeps anchors on their own comment from explicit references/resources and never parses JSON attachments', () => {
  const adapter = createFeedbackServiceAdapter({client: client(), serverId: 'server', spaceId: 'one'});
  const snapshot = readElementContext(document.getElementById('refund:42')!, {document, isPagePermitted: () => true});
  const content: PromptContent = {body: 'Current', references: [{id: 1, context: snapshot}], nextId: 2, comments: [
    {id: 'prior', body: 'Earlier', references: [], resources: [{id: 1, source: 'file', name: 'context.json', mediaType: 'application/json', base64: btoa(JSON.stringify({feedbackAnchor: anchor()}))}], nextId: 2},
    {id: 'material', body: 'Image', references: [], resources: [{id: 1, source: 'file', name: 'sample.txt', mediaType: 'text/plain', base64: btoa('sample'), feedbackAnchor: anchor()}], nextId: 2},
  ]};
  const {original: prepared} = adapter.prepareMany({requestId: 'anchored', contents: [content]});
  const comments = prepared.conversations[0]!.comments;
  expect(comments[0]!.pageAnchors).toBeUndefined();
  expect(comments[1]!.pageAnchors).toEqual([anchor()]);
  expect(comments[2]!.pageAnchors).toEqual([anchor()]);
});

it('discards late results for an old page and aborts the request on close', async () => {
  vi.useFakeTimers();
  try {
    let resolve: (value: unknown) => void = () => {};
    const calls = vi.fn().mockImplementationOnce(() => new Promise(done => {resolve = done;}))
      .mockResolvedValue({serverId: 'server', spaceId: 'one', pageUrl: 'http://localhost:3000/other', items: [], complete: true});
    const host = document.createElement('div'); document.body.append(host); root = createRoot(host);
    await act(async () => root!.render(<PageFeedbackMarkers document={document} client={client(calls)} spaceId="one"/>));
    const original = document.URL, signal = calls.mock.calls[0]![1].signal;
    history.pushState({}, '', '/other');
    await act(async () => vi.advanceTimersByTime(1000));
    expect(signal.aborted).toBe(true);
    await act(async () => resolve({serverId: 'server', spaceId: 'one', pageUrl: original, complete: true, items: [{feedbackId: 'old', domIds: ['refund:42'], status: 'open'}]}));
    expect(host.querySelector('.dv-page-feedback-dot')).toBeNull();
    await act(async () => root!.unmount()); root = undefined;
  } finally {vi.useRealTimers();}
});
