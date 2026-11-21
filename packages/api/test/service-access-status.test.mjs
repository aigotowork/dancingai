/** S3/C3,C4: gateway session refusals keep their HTTP meaning, including interrupted mutations. Authored; not run. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {discoverFeedbackService, openFeedbackClient, ServiceConnectionError} from '@dancingai/api/feedback';

const endpoint = 'https://review.example/team/tools/inspect/';
const discovery = {protocol: 'feedback-service/v5', endpoint, profile: 'feedback-only', server: {id: 'server', name: 'Server'}, actor: {id: 'actor'},
  spaces: [{id: 'space', name: 'Space', capabilities: {create: true, reply: true, setStatus: true, handling: true, observeCurrent: false, attachmentUpload: true}}], access: {mode: 'session'}};
for (const status of [401, 403, 409]) for (const body of [null, '<html>Sign in</html>']) {
  test(`${status} ${body === null ? 'empty' : 'HTML'} discovery and read refuse with original status and revoke callback`, async () => {
    const errors = [];
    const options = {endpoint, onAccessError: error => errors.push(error), fetch: async () => new Response(body, {status})};
    await assert.rejects(discoverFeedbackService(options), error => error instanceof ServiceConnectionError && error.status === status);
    let writes = 0;
    const client = await openFeedbackClient({...options, serverId: 'server', fetch: async request => {
      if (request.url.endsWith('/discovery')) return Response.json(discovery);
      if (request.url.endsWith('/create')) writes++;
      return new Response(body, {status});
    }});
    await assert.rejects(client.readFeedback({spaceId: 'space', feedbackId: 'record'}), error => error instanceof ServiceConnectionError && error.status === status);
    const originalRequest = {spaceId: 'space', requestId: 'original', body: 'Keep original intent', contextRefs: []};
    assert.deepEqual(await client.createFeedback(originalRequest), {state: 'unknown', originalRequest});
    assert.equal(writes, 1); assert.equal(errors.length, 3); assert.ok(errors.every(error => error.status === status));
  });
}
