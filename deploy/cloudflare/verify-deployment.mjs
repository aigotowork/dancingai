import assert from 'node:assert/strict';
import {setTimeout} from 'node:timers/promises';
import {SERVICE_PROTOCOL} from '@dancingai/api/service/fetch';

const [origin, serverId] = process.argv.slice(2);
assert.ok(origin && serverId, 'Usage: node deploy/cloudflare/verify-deployment.mjs HTTPS_ORIGIN SERVER_ID');
assert.equal(new URL(origin).origin, origin);
assert.ok(origin.startsWith('https://'));

async function request(path, status = 200, method = 'GET') {
  const response = await fetch(origin + path, {method, redirect: 'manual', signal: AbortSignal.timeout(10000)});
  assert.equal(response.status, status, path);
  return response;
}

async function verify() {
  const descriptor = await (await request('/service.json')).json();
  assert.equal(descriptor.protocol, SERVICE_PROTOCOL);
  assert.equal(descriptor.mode, 'managed');
  assert.equal(descriptor.endpoint, origin + '/');
  assert.equal(descriptor.server.id, serverId);

  const ui = await (await request('/ui/')).text();
  const bootstrap = ui.match(/<script type="application\/json" id="inspection-service-bootstrap">([^<]+)<\/script>/);
  assert.ok(bootstrap, 'Missing Workbench bootstrap');
  const data = JSON.parse(bootstrap[1]);
  assert.equal(data.server.id, serverId);
  assert.equal(data.endpoint, descriptor.endpoint);
  assert.equal(data.protocol, SERVICE_PROTOCOL);

  await request('/projects/reading-room/service.json', 401);
  const pageScript = await request('/projects/reading-room/dancingai.js', 200, 'HEAD');
  assert.match(pageScript.headers.get('content-type') ?? '', /javascript/);
}

for (let attempt = 1; ; attempt++) {
  try {
    await verify();
    console.log(`Verified ${serverId} at ${origin}/ui/`);
    break;
  } catch (error) {
    if (attempt === 12) throw error;
    console.log(`Attempt ${attempt}: ${error.message}; waiting for the deployment to propagate`);
    await setTimeout(5000);
  }
}
