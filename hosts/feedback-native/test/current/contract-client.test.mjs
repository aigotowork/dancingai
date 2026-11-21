/** The public native session preserves framed bytes and validates domain calls before writing. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {createBrowserFileHostPort} from '../../dist/browser.js';
import {fixture, configuration, unwrap} from './fixture.mjs';

test('native Client preserves bytes and rejects invalid contract input without another annotation', async t => {
  const f = await fixture();
  t.after(() => f.close());
  const host = createBrowserFileHostPort({...configuration, runtime: f.runtime()});
  const session = unwrap(await host.acquire(f.profile));
  const input = {directory: '.', draft: {metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'directory', ref: '.'}}, content: 'Contract native annotation'}};
  const saved = unwrap(unwrap(await session.call('createAnnotation', input)));
  const bytes = Uint8Array.of(0, 1, 127, 128, 255);
  const resource = unwrap(unwrap(await session.call('importResource', {directory: '.', name: 'sample.bin', mediaType: 'application/octet-stream', bytes})));
  unwrap(unwrap(await session.call('attachResource', saved.address, resource.address)));
  const read = unwrap(unwrap(await session.call('readResource', resource.address, {owner: saved.address})));
  assert(read.bytes instanceof Uint8Array);
  assert.deepEqual(read.bytes, bytes);
  const invalid = await session.call('createAnnotation', {...input, unexpectedContractField: true});
  assert.equal(invalid.ok, false);
  const list = unwrap(await session.call('listDirectory', {directory: '.', limit: 50}));
  assert.equal(list.items.filter(item => item.schema === 'feedback-annotation').length, 1);
  unwrap(await session.close());
  for (const child of f.children) assert.equal((await child.exited).code, 0);
});
