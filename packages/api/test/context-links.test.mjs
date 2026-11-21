import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate} from 'node:timers/promises';
import {request as httpRequest} from 'node:http';
import {createApiHost} from '../dist/host.js';
import {createContextBinding} from '../dist/context/node.js';
import {contextReadUrl, contextImageUrl} from '../dist/context/client.js';

const page = 'https://context.example', address = 'contexts/original.yaml';
const snapshot = {kind: 'component', basis: 'runtime', page: {url: page + '/original', title: 'Original'}, capturedAt: '2026-10-30T12:00:00.000Z', component: {id: 'button', displayName: 'Save'}, scope: {sessionId: 'original'}, state: {count: 3}, gaps: []};
// Real 2x2 image fixtures, encoded once with ffmpeg; no codec is needed by the route or tests.
const visual = [
  {role: 'selected', mediaType: 'image/png', base64: 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAABAAAAAQBPJcTWAAAAEElEQVR4nGOQS9gHRAwQCgAgHgTxEfw2RAAAAABJRU5ErkJggg=='},
  {role: 'parent', mediaType: 'image/jpeg', base64: '/9j/4AAQSkZJRgABAgAAAQABAAD//gAQTGF2YzYxLjE5LjEwMQD/2wBDAAgEBAQEBAUFBQUFBQYGBgYGBgYGBgYGBgYHBwcICAgHBwcGBwcHCAgICAkJCQgICAgJCQoKCgwMCwsODg4RERT/xABLAAEBAAAAAAAAAAAAAAAAAAAABgEBAAAAAAAAAAAAAAAAAAAABhABAAAAAAAAAAAAAAAAAAAAABEBAAAAAAAAAAAAAAAAAAAAAP/AABEIAAIAAgMBIgACEQADEQD/2gAMAwEAAhEDEQA/AJcA6Fn/2Q=='},
  {role: 'page', mediaType: 'image/webp', base64: 'UklGRjgAAABXRUJQVlA4ICwAAADQAQCdASoCAAIAAgA0JaACdLoB+AADsAD+71Ev/npmvMH9eH/izu6WddAAAA=='},
].map(image => ({...image, basis: 'runtime', capturedAt: snapshot.capturedAt}));
const imageAddresses = visual.map((_, index) => `contexts/image-${index}.yaml`);
const manifest = {schemaVersion: 'inspection-context/1', capture: {snapshot}, visual: visual.map(({base64, ...image}, index) => ({...image, resourceAddress: imageAddresses[index]}))};
const headers = {origin: page, authorization: 'Bearer context-owner-fixture'};

async function open(t, {beforeRead = async () => {}, closeTimeoutMs = 5000} = {}) {
  const reads = []; let writes = 0, disposed = false, host;
  const context = createContextBinding({directory: 'contexts', allowedOrigins: [page], publicOrigin: 'https://saved.example', authorize: async request => request.headers.authorization === headers.authorization, resources: {
    async importResource() {writes++; throw new Error('Image reads must not retain');},
    async readResource(resourceAddress) {
      reads.push(resourceAddress); await beforeRead(resourceAddress); assert.equal(disposed, false);
      let bytes;
      if (resourceAddress === address) bytes = Buffer.from(JSON.stringify(manifest));
      else if (resourceAddress === 'contexts/no-visual.yaml') bytes = Buffer.from(JSON.stringify({...manifest, visual: []}));
      else if (resourceAddress === 'contexts/external.yaml') return {ok: true, value: {state: 'external', uri: 'https://outside.example/image.png'}};
      else if (imageAddresses.includes(resourceAddress)) bytes = Buffer.from(visual[imageAddresses.indexOf(resourceAddress)].base64, 'base64');
      else return {ok: false, error: {code: 'not_found', message: 'Original Resource absent'}};
      return {ok: true, value: {state: 'bytes', bytes}};
    },
  }}, () => host?.origin());
  host = createApiHost({context, closeTimeoutMs, history: {routes: [], async handle() {return false;}, stopAdmission() {}, async whenDrained() {}, async dispose() {disposed = true;}}});
  t.after(async () => {await host.close(); assert.equal((await host.whenClosed()).providersClosed, true); assert.equal(writes, 0);});
  const origin = await host.start(), readUrl = `${origin}/api/v1/context/read?resourceAddress=${encodeURIComponent(address)}`;
  return {host, context, reads, readUrl, isDisposed: () => disposed};
}

test('public pure helpers preserve the canonical import origin/address and reject ambiguous URLs or indices', () => {
  const readUrl = 'https://saved.example:8822/api/v1/context/read?resourceAddress=contexts%2Foriginal%20capture.yaml';
  for (const lane of ['summary', 'snapshot', 'structure', 'source', 'state', 'visual']) {
    const url = new URL(contextReadUrl(readUrl, lane));
    assert.equal(url.origin, 'https://saved.example:8822'); assert.equal(url.pathname, '/api/v1/context/read');
    assert.deepEqual([...url.searchParams], [['resourceAddress', 'contexts/original capture.yaml'], ['lane', lane]]);
  }
  for (let index = 0; index < 4; index++) {
    const url = new URL(contextImageUrl(readUrl, index));
    assert.equal(url.origin, 'https://saved.example:8822'); assert.equal(url.pathname, '/api/v1/context/image');
    assert.deepEqual([...url.searchParams], [['resourceAddress', 'contexts/original capture.yaml'], ['index', String(index)]]);
  }
  assert.ok(contextImageUrl('http://127.0.0.1:9000/api/v1/context/read?resourceAddress=contexts%2Fx.yaml', 0).startsWith('http://127.0.0.1:9000/'));
  const mounted = readUrl.replace('/api/', '/team/tools/inspect/api/');
  assert.equal(new URL(contextReadUrl(mounted, 'snapshot')).pathname, '/team/tools/inspect/api/v1/context/read');
  assert.equal(new URL(contextImageUrl(mounted, 0)).pathname, '/team/tools/inspect/api/v1/context/image');
  for (const prefix of ['/team/../inspect/', '/team/%2e%2e/inspect/', '/team/%69nspect/', '/team//inspect/']) {
    const ambiguous = readUrl.replace('/api/', prefix + 'api/');
    assert.throws(() => contextReadUrl(ambiguous, 'snapshot'), TypeError);
    assert.throws(() => contextImageUrl(ambiguous, 0), TypeError);
  }
  for (const invalid of [readUrl + '&resourceAddress=contexts%2Fx.yaml', readUrl + '&lane=summary', readUrl + '&token=secret', readUrl + '#image', readUrl.replace('https://', 'https://user:password@'), readUrl.replace('https://', 'http://'), readUrl.replace('/read?', '/image?'), readUrl.replace('contexts%2Foriginal%20capture.yaml', '..%2Fescape'), '/api/v1/context/read?resourceAddress=contexts%2Fx.yaml']) {
    assert.throws(() => contextReadUrl(invalid, 'snapshot'), TypeError);
    assert.throws(() => contextImageUrl(invalid, 0), TypeError);
  }
  for (const index of [-1, 0.5, 4, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '0', null]) assert.throws(() => contextImageUrl(readUrl, index), TypeError);
  assert.throws(() => contextReadUrl(readUrl, 'image'), TypeError);
});

test('direct images return original PNG/JPEG/WebP bytes through the original visual lane without writes', async t => {
  const {readUrl, reads} = await open(t);
  for (let index = 0; index < visual.length; index++) {
    reads.length = 0;
    const response = await fetch(contextImageUrl(readUrl, index), {headers});
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), visual[index].mediaType);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.deepEqual(bytes, Buffer.from(visual[index].base64, 'base64'));
    assert.equal(response.headers.get('content-length'), String(bytes.length));
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('access-control-allow-origin'), page);
    assert.equal(response.headers.get('vary'), 'Origin');
    assert.deepEqual(reads, [address, ...imageAddresses]);
  }
  const state = await (await fetch(contextReadUrl(readUrl, 'state'), {headers})).json();
  assert.deepEqual(state.value, snapshot.state);
  const originalVisual = await (await fetch(contextReadUrl(readUrl, 'visual'), {headers})).json();
  assert.deepEqual(originalVisual.value, visual);
  for (const url of [contextImageUrl(readUrl, 3), contextImageUrl(readUrl.replace('original.yaml', 'missing.yaml'), 0), contextImageUrl(readUrl.replace('original.yaml', 'no-visual.yaml'), 0), contextImageUrl(readUrl.replace('original.yaml', 'external.yaml'), 0), contextImageUrl(readUrl.replace('contexts%2Foriginal.yaml', 'other%2Foriginal.yaml'), 0)]) {
    const response = await fetch(url, {headers}); assert.equal(response.status, 404); assert.match(response.headers.get('content-type'), /application\/json/);
  }
});

test('image queries reject noncanonical/duplicate/extra values before any original Resource read', async t => {
  const {readUrl, reads, context} = await open(t);
  const url = new URL(contextImageUrl(readUrl, 0)), base = url.origin + url.pathname;
  const invalidQueries = ['resourceAddress=contexts%2Foriginal.yaml', 'index=0', 'resourceAddress=..%2Fescape&index=0'];
  for (const index of ['', '-1', '-0', '0.5', '4', '01', '1e0', '0x0', 'Infinity', 'NaN', '9007199254740992', '0suffix', '%200', '0%0A']) invalidQueries.push(`resourceAddress=contexts%2Foriginal.yaml&index=${index}`);
  for (const suffix of ['&index=0', '&resourceAddress=contexts%2Foriginal.yaml', '&lane=visual', '&token=secret']) invalidQueries.push(url.search.slice(1) + suffix);
  for (const query of invalidQueries) assert.equal((await fetch(base + '?' + query, {headers})).status, 400, query);
  assert.deepEqual(reads, []);
  context.stopAdmission();
  assert.equal((await fetch(url, {headers})).status, 503); assert.deepEqual(reads, []);
});

test('image links preserve configured authentication, exact Host/Origin and finite CORS admission', async t => {
  const {readUrl, reads} = await open(t), imageUrl = contextImageUrl(readUrl, 0);
  assert.equal((await fetch(imageUrl)).status, 401);
  assert.equal((await fetch(imageUrl, {headers: {origin: page, authorization: 'Bearer other-owner'}})).status, 401);
  assert.equal((await fetch(imageUrl + '&token=context-owner-fixture')).status, 401);
  assert.equal((await fetch(imageUrl, {headers: {...headers, origin: 'https://outside.example'}})).status, 403);
  const wrongHostStatus = await new Promise((resolve, reject) => {
    const request = httpRequest(imageUrl, {headers: {...headers, host: 'outside.example'}}, response => {response.resume(); resolve(response.statusCode);});
    request.on('error', reject); request.end();
  });
  assert.equal(wrongHostStatus, 403);
  assert.equal((await fetch(imageUrl, {headers: {authorization: headers.authorization, 'sec-fetch-site': 'cross-site'}})).status, 403);
  const preflight = await fetch(imageUrl, {method: 'OPTIONS', headers: {origin: page, 'access-control-request-method': 'GET', 'access-control-request-headers': 'authorization'}});
  assert.equal(preflight.status, 204); assert.equal(preflight.headers.get('access-control-allow-origin'), page);
  assert.equal((await fetch(imageUrl, {method: 'OPTIONS', headers: {origin: page, 'access-control-request-method': 'GET', 'access-control-request-headers': 'x-other-owner'}})).status, 403);
  assert.deepEqual(reads, []);
  // No-Origin tooling still requires original auth, just like the existing read route.
  assert.equal((await fetch(imageUrl, {headers: {authorization: headers.authorization}})).status, 200);
});

test('bounded host close drains an admitted image read before disposing the borrowed Resource owner', async t => {
  const entered = Promise.withResolvers(), held = Promise.withResolvers();
  t.after(() => held.resolve());
  const {host, readUrl, reads, isDisposed} = await open(t, {closeTimeoutMs: 10, beforeRead: async resourceAddress => {if (resourceAddress === address) {entered.resolve(); await held.promise;}}});
  // The existing deadline closes the socket; original admitted work must still drain.
  const request = fetch(contextImageUrl(readUrl, 1), {headers}).catch(() => undefined);
  await entered.promise;
  const closed = await host.close(); assert.equal(closed.drained, false); assert.equal(isDisposed(), false);
  let drained = false; const completion = host.whenClosed().then(value => {drained = true; return value;});
  await setImmediate(); assert.equal(drained, false);
  held.resolve();
  await request;
  assert.equal((await completion).providersClosed, true); assert.equal(isDisposed(), true);
  assert.deepEqual(reads, [address, ...imageAddresses]);
});
