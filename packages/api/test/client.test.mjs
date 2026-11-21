import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';

test('retained SDK rejects malformed canonical pages, trace identity and inconsistent paging', async () => {
  const {openRetainedFeedbackClient} = await import('@dancingai/api/page-review/current');
  const session = {protocol: 'retained-feedback/1', projectId: 'project', instanceId: 'instance', authorityId: 'authority', catalog: true};
  let payload;
  const client = await openRetainedFeedbackClient({origin: 'http://127.0.0.1:12345', fetch: async request => Response.json(String(request.url).endsWith('/session') ? session : payload)});
  for (const value of [
    {status: 'ok', authorityId: 'authority', projectId: 'project', sessions: [], truncated: true, nextCursor: 'loop'},
    {status: 'ok', authorityId: 'authority', projectId: 'project', sessions: [], truncated: false, nextCursor: 'unexpected'},
    {status: 'ok', authorityId: 'foreign', projectId: 'project', sessions: [], truncated: false},
  ]) {payload = value; await assert.rejects(client.sessions(), /original scope/);}
  payload = {status: 'ok', authorityId: 'authority', projectId: 'project', sessionId: 'original', issues: [{id: 'issue'}], truncated: false};
  await assert.rejects(client.issues({retainedSessionId: 'original'}), /original scope/);
  payload = {status: 'found', snapshot: {identity: {authorityId: 'authority', projectId: 'foreign', sessionId: 'original', issueId: 'issue', revision: 1}, trace: {issue: {id: 'issue'}}}};
  await assert.rejects(client.trace({retainedSessionId: 'original', issueId: 'issue'}), /original scope/);
});

test('retained SDK preserves Project refusals and original reader errors as readable HTTP failures', async () => {
  const {openRetainedFeedbackClient, RetainedReadingError} = await import('@dancingai/api/page-review/current');
  for (const [body, message] of [
    [{error: {code: 'stale-instance', message: 'Project instance changed'}}, 'Project instance changed'],
    [{error: 'Original reader scope changed'}, 'Original reader scope changed'],
    [{error: {code: 'stale-instance'}}, 'Original retained material unavailable.'],
  ]) {
    let requests = 0;
    await assert.rejects(openRetainedFeedbackClient({origin: 'http://127.0.0.1:12345', fetch: async () => {
      requests++; return Response.json(body, {status: 409});
    }}), error => error instanceof RetainedReadingError && error.status === 409 && error.message === message);
    assert.equal(requests, 1);
  }
});

test('shared SDK bundles for browsers without Node providers or servers', async () => {
  const bundle = await build({entryPoints: [fileURLToPath(new URL('../dist/sdk/client.js', import.meta.url))], bundle: true, write: false, platform: 'browser', format: 'esm', metafile: true});
  const inputs = Object.keys(bundle.metafile.inputs);
  assert.equal(inputs.some(path => /(?:inspection-server|feedback\/application\/dist\/(?:composition|bindings)|(?:^|\/)sdk\/node\.js)/.test(path)), false);
  assert.equal(Object.values(bundle.metafile.outputs).flatMap(output => output.imports).some(item => item.path.startsWith('node:')), false);
});
