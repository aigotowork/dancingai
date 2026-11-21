import assert from 'node:assert/strict';
import test from 'node:test';
import {request} from 'node:http';
import {once} from 'node:events';
import {WebSocket} from 'ws';
import {createApiHost} from '../dist/host.js';

const navigation = {'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document', 'sec-fetch-user': '?1'};
const html = '<h1>Configured Workbench</h1>';
const assets = new Map([
  ['/index.html', {contentType: 'text/html; charset=utf-8', body: new TextEncoder().encode(html)}],
  ['/app.js', {contentType: 'text/javascript', body: new TextEncoder().encode('export {};')}],
]);
const binding = (routes, handle) => ({routes, handle, stopAdmission() {}, async whenDrained() {}, async dispose() {}});

function read(origin, path, headers, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = request(origin + path, {method, headers}, response => {
      let body = ''; response.setEncoding('utf8'); response.on('data', chunk => {body += chunk;});
      response.on('end', () => resolve({status: response.statusCode, headers: response.headers, body}));
      response.on('error', reject);
    });
    req.on('error', reject); req.end();
  });
}

test('cross-site document navigation serves only configured HTML without calling domain bindings', async t => {
  let calls = 0;
  const host = createApiHost({assets, currentFeedback: binding([{path: '/current/', match: 'prefix'}], async () => {calls++; return false;})});
  t.after(() => host.close()); const origin = await host.start();
  for (const path of ['/', '/index.html', '/?entry=feedback']) {
    for (const from of [undefined, 'http://localhost:5173', `chrome-extension://${'a'.repeat(32)}`]) {
      const response = await read(origin, path, {...navigation, ...(from ? {origin: from} : {})});
      assert.equal(response.status, 200); assert.equal(response.body, html);
      assert.match(response.headers['content-security-policy'], /frame-ancestors 'none'/);
      assert.equal(response.headers['cache-control'], 'no-store');
      assert.equal(response.headers['access-control-allow-origin'], undefined);
    }
  }
  assert.equal(calls, 0, 'navigation must not dispatch into API handlers');
  const script = await read(origin, '/app.js', {origin, 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'no-cors', 'sec-fetch-dest': 'script'});
  assert.equal(script.status, 200, 'the opened UI can still load its same-origin assets');
});

test('navigation does not widen Host, API, subresource, mutation or WebSocket admission', async t => {
  let calls = 0;
  const unexpected = () => {calls++; return false;};
  const host = createApiHost({assets,
    localFeedback: {...binding([{path: '/files/', match: 'prefix'}], async () => unexpected()), allowsOrigin: () => false},
    currentFeedback: binding([{path: '/current/', match: 'prefix'}], async () => unexpected()),
    inspection: {httpRoutes: [], websocketPaths: ['/client'], async open() {}, async close() {}, handleRequest: unexpected, handleUpgrade: unexpected, listSessions: () => []},
  });
  t.after(() => host.close()); const origin = await host.start();
  const denied = [
    ['/', {...navigation, host: 'evil.test'}],
    ['/', {'sec-fetch-site': 'cross-site'}],
    ['/', {...navigation, 'sec-fetch-mode': 'cors'}],
    ['/', {...navigation, 'sec-fetch-dest': 'iframe'}],
    ['/', {...navigation, 'sec-fetch-dest': 'empty'}],
    ['/', navigation, 'POST'], ['/', navigation, 'HEAD'], ['/', navigation, 'OPTIONS'],
    ['/app.js', navigation], ['/missing.html', navigation],
    ['/api/v1/session', navigation], ['/current/read', navigation],
    ['/files/read', navigation], ['/files/write', navigation, 'POST'],
    ['/workbench/session', navigation], ['/client', navigation],
  ];
  for (const [path, headers, method] of denied) {
    const response = await read(origin, path, headers, method);
    assert.equal(response.status, 403, JSON.stringify({path, headers, method}));
  }
  const socket = new WebSocket(origin.replace('http:', 'ws:') + '/client', {origin: 'http://localhost:5173', headers: navigation});
  t.after(() => socket.terminate());
  assert.match((await once(socket, 'error'))[0].message, /403/);
  assert.equal(calls, 0, 'denied requests must not enter a capability');
});

test('the root index alias cannot bypass an exact domain claim for the root path', async t => {
  let calls = 0;
  const host = createApiHost({assets, currentFeedback: binding([{path: '/', match: 'exact'}], async () => {calls++; return false;})});
  t.after(() => host.close()); const origin = await host.start();
  assert.equal((await read(origin, '/', navigation)).status, 403);
  assert.equal((await read(origin, '/index.html', navigation)).status, 200);
  assert.equal(calls, 0);
});
