import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createMessageHistory} from '../dist/service-feedback/history.js';

test('message history preserves exact addresses and reads retained text/material links without bytes or writes', async () => {
  const id = 'annotations/原消息 ?#.yaml', resourceId = 'resources/原图 ?#.yaml', calls = [];
  const client = {
    discovery: {server: {id: 'server'}, actor: {id: 'actor'}, endpoint: 'http://example.test/dancingai/'},
    async listFeedback(input, options) {calls.push({kind: 'list', input}); assert(options.signal); return {complete: false, items: [{address: id, preview: {text: 'Original message'}, created_at: '2026-11-17T00:00:00Z'}]};},
    async readFeedback(input, options) {calls.push({kind: 'read', input}); assert(options.signal); return {
      record: {state: 'valid', record: {content: 'Original message', metadata: {schema: 'feedback-annotation', title: 'Saved title', feedbackService: {target: {kind: 'url', ref: 'http://example.test/source'}}}}},
      attachments: {complete: true, items: [{resourceId, ref: './original', name: 'image.png'}]},
    };},
  };
  const history = createMessageHistory(client, 'space', () => true, 'http://example.test/dancingai/ui/'), signal = new AbortController().signal;
  const listing = await history.list(signal); assert.equal(listing.complete, false); assert.equal(listing.items[0].id, id);
  const {text, href} = await history.read(id, signal); assert.match(text, /^Saved title\n\nOriginal message/); assert.match(text, /Original page: http:\/\/example.test\/source/);
  const route = new URLSearchParams(new URL(href).hash.split('?')[1]); assert.equal(route.get('feedback'), id); assert.equal(route.get('space'), 'space');
  const image = new URL(text.split('image.png: ')[1]); assert.equal(image.searchParams.get('feedbackId'), id); assert.equal(image.searchParams.get('resourceId'), resourceId);
  assert.deepEqual(calls, [{kind: 'list', input: {spaceId: 'space', filter: {limit: 500}}}, {kind: 'read', input: {spaceId: 'space', feedbackId: id}}]);
});

test('a changed service or aborted reader cannot expose a late history result', async () => {
  let current = true, finish;
  const client = {discovery: {server: {id: 'server'}, actor: {id: 'actor'}, endpoint: 'http://example.test/'}, listFeedback: () => new Promise(resolve => {finish = resolve;})};
  const history = createMessageHistory(client, 'space', () => current), controller = new AbortController();
  const pending = history.list(controller.signal); current = false; finish({items: [], complete: true});
  await assert.rejects(pending, /服务已变化/);
  current = true; controller.abort(); await assert.rejects(history.list(controller.signal), {name: 'AbortError'});
});
