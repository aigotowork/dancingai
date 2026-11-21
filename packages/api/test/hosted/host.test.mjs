import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp, mkdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createServerServiceFoundation, createSqliteRepositories, migrateSqliteRepositories, createFilesystemBlobStore} from '@dancingai/api/inspection/node';
import {createHostedApi} from '../../dist/hosted/host.mjs';
import {createFeedbackClient, savedRecordUrl} from '../../dist/hosted/client.mjs';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const secret = 'disposable-test-operator-secret-at-least-32-characters';
const good = value => {assert.equal(value.state, 'returned', JSON.stringify(value)); assert.equal(value.result.ok, true, JSON.stringify(value)); return value.result.value;};

test('one authenticated SQLite host: Feedback, Inspection images, isolation, expiry, lost writes, restart and drain', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'hosted-api-'));
  t.after(() => rm(directory, {recursive: true, force: true}));
  const file = join(directory, 'inspection.sqlite');
  const empty = join(directory, 'empty-targets'); await mkdir(empty);
  let now = Date.now(); const clock = {now: () => now};
  const foundation = () => ({repositories: createSqliteRepositories({filename: file}), operatorSecret: secret, clock, operations: {blobStore: createFilesystemBlobStore({directory: join(directory, 'images')})}});
  await migrateSqliteRepositories({filename: file});
  const seed = createServerServiceFoundation(foundation()); await seed.open();
  const operator = seed.authenticateOperator(secret);
  const project = await seed.projects.create(operator, {name: 'Laptop A', allowedOrigins: ['http://localhost:5173'], mutationId: 'a'});
  const other = await seed.projects.create(operator, {name: 'Laptop B', allowedOrigins: ['http://localhost:5174'], mutationId: 'b'});
  const owner = await seed.forProject(operator, project.id);
  const credential = await seed.auth.createCredential(owner, {principalId: 'alice', preset: 'admin', issuanceId: 'alice', expiresAt: now + 60000});
  const viewer = await seed.auth.createCredential(owner, {principalId: 'reader', preset: 'viewer', issuanceId: 'reader', expiresAt: now + 60000});
  const expiring = await seed.auth.createCredential(owner, {principalId: 'short', preset: 'viewer', issuanceId: 'short', expiresAt: now + 1000});
  const otherCredential = await seed.auth.createCredential(await seed.forProject(operator, other.id), {principalId: 'bob', preset: 'admin', issuanceId: 'bob'});
  await seed.dispose();
  const options = () => ({inspection: {mode: 'hosted', profile: 'durable-v1', foundation: foundation()}, projects: [{projectId: project.id, database: join(directory, 'feedback.sqlite'), workspaceRoot: empty}]});
  let host = await createHostedApi(options()); t.after(() => host.close());
  const client = token => createFeedbackClient({origin: host.url, projectId: project.id, bearer: () => token});
  const call = (op, input, token = credential.token) => client(token).call(op, input, randomUUID());
  const rpc = '/api/feedback/v1/projects/' + project.id + '/rpc';
  const target = {address: 'targets/page', draft: {content: 'Original page source', metadata: {schema: 'feedback-resource', location: {uri: 'http://localhost:5173/settings'}, source: {domain: 'page', project: project.id}}}};
  good(await call('create', target));
  const image = good(await call('importResource', {name: 'original.png', mediaType: 'image/png', base64: PNG, source: {domain: 'inspection', documentId: 'original-document'}}));
  const annotation = {address: 'annotations/one', draft: {content: 'Make this label clearer <script>untrusted</script>', metadata: {schema: 'feedback-annotation', status: 'open', author: 'Alice', target: {kind: 'resource', ref: 'targets/page'}, resources: [image.address]}}};
  good(await call('create', annotation));
  good(await call('reply', {address: 'replies/one', to: annotation.address, content: 'First'}));
  good(await call('reply', {address: 'replies/two', to: 'replies/one', content: 'Nested'}));
  let discussion = await call('discussion', {address: annotation.address});
  assert.equal(discussion.state, 'returned');
  assert.deepEqual(discussion.result.responses.items.map(item => item.read.record.metadata.sequence), [1, 2]);
  assert.equal(discussion.result.record.items[0].record.metadata.status, 'open');
  assert.equal(discussion.result.responses.coverage.observation, 'database');
  assert.deepEqual(Buffer.from(await (await client(credential.token).resource(annotation.address, image.address)).arrayBuffer()), Buffer.from(PNG, 'base64'));
  const imagePath = '/api/feedback/v1/projects/' + project.id + '/resource?' + new URLSearchParams({owner: annotation.address, address: image.address});
  assert.equal((await fetch(host.url + imagePath)).status, 401);
  assert.equal((await fetch(host.url + imagePath.replace('annotations%2Fone', 'replies%2Fone'), {headers: {authorization: 'Bearer ' + credential.token}})).status, 404);
  assert.equal((await call('read', {address: annotation.address}, otherCredential.token)).state, 'refused');
  assert.equal((await call('create', {...annotation, address: 'annotations/no'}, viewer.token)).state, 'refused');
  const traversal = await call('read', {address: '../inspection.sqlite'}); assert.equal(traversal.state, 'refused');
  assert.equal((await call('create', {address: 'resources/unsafe', draft: {content: '', metadata: {schema: 'feedback-resource', location: {file: '/etc/passwd'}}}})).state, 'refused');
  const invalid = await call('reply', {address: 'replies/missing', to: 'missing', content: 'No parent'});
  assert.equal(invalid.state, 'returned'); assert.equal(invalid.result.ok, false); assert.equal(invalid.result.effect, 'none');
  const repeated = await call('create', annotation); assert.equal(repeated.result.ok, false);
  const wrongOrigin = await fetch(host.url + rpc, {method: 'POST', headers: {authorization: 'Bearer ' + credential.token, origin: 'https://evil.example', 'content-type': 'application/json'}, body: JSON.stringify({operation: 'read', requestId: 'read', input: {address: annotation.address}})});
  assert.equal(wrongOrigin.status, 403);
  let dispatches = 0;
  const lost = createFeedbackClient({origin: host.url, projectId: project.id, bearer: () => credential.token, fetch: async (...args) => {dispatches++; await fetch(...args); throw Error('lost reply');}});
  const original = {...annotation, address: 'annotations/lost'};
  const unknown = await lost.call('create', original, 'lost-response');
  assert.equal(unknown.state, 'unknown'); assert.equal(dispatches, 1); assert.deepEqual(unknown.originalRequest.input, original);
  assert.equal((await call('read', {address: original.address})).result.items[0].state, 'valid');
  const link = client(credential.token).recordUrl(annotation.address);
  assert(!link.includes(credential.token)); assert(!link.includes(directory));
  const shell = await fetch(link); assert.equal(shell.status, 200);
  const html = await shell.text(); assert(!html.includes(annotation.draft.content)); assert(html.includes('Project token'));
  assert.match(shell.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  for (const path of ['reader.mjs', 'client.mjs', 'validators.mjs']) assert.equal((await fetch(host.url + '/hosted-assets/' + path)).status, 200);
  // Optional browser checkpoint; explicitly entered tokens persist, never entering evidence.
  if (process.env.HOSTED_PLAYWRIGHT_MODULE) {
    const {chromium} = await import(process.env.HOSTED_PLAYWRIGHT_MODULE);
    const browser = await chromium.launch({headless: true, ...(process.env.HOSTED_CHROME ? {executablePath: process.env.HOSTED_CHROME} : {})});
    try {
      const context = await browser.newContext({permissions: ['clipboard-read', 'clipboard-write'], viewport: {width: 1100, height: 850}});
      const page = await context.newPage(); const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(link);
      assert.equal(await page.locator('article').count(), 0);
      await page.locator('#credential').fill(credential.token);
      await page.getByRole('button', {name: 'Save token and read', exact: true}).click();
      await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Current Feedback content'));
      assert.equal(await page.locator('article').count(), 3);
      assert.equal(await page.locator('article script').count(), 0);
      assert.equal(await page.locator('img').evaluateAll(images => images.every(image => image.complete && image.naturalWidth === 1)), true);
      await page.getByRole('button', {name: 'Copy saved record', exact: true}).click();
      const copy = await page.evaluate(() => navigator.clipboard.readText());
      assert(copy.includes(annotation.draft.content)); assert(copy.includes(link)); assert(!copy.includes(credential.token)); assert(!copy.includes(directory));
      assert.equal(await page.evaluate(() => localStorage.length), 1);
      assert.equal(await page.evaluate(() => sessionStorage.length), 0);
      assert.equal(await page.locator('#credential').inputValue(), '');
      await page.reload();
      await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Current Feedback content'));
      const second = await context.newPage(); await second.goto(link);
      await second.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Current Feedback content'));
      await second.close();
      await page.route('**/api/feedback/**/rpc', route => route.abort());
      await page.getByRole('button', {name: 'Retry', exact: true}).click();
      await page.waitForFunction(() => document.querySelector('#status').textContent.includes('retained'));
      assert.equal(await page.evaluate(() => localStorage.length), 1);
      await page.unroute('**/api/feedback/**/rpc');
      await page.getByRole('button', {name: 'Change token', exact: true}).click();
      await page.locator('#credential').fill('wrong-project-token');
      await page.getByRole('button', {name: 'Save token and read', exact: true}).click();
      await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Token invalid'));
      assert.equal(await page.evaluate(() => localStorage.length), 0);
      await page.locator('#credential').fill(credential.token);
      await page.getByRole('button', {name: 'Save token and read', exact: true}).click();
      await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Current Feedback content'));

      if (process.env.HOSTED_BROWSER_EVIDENCE) {
        await mkdir(process.env.HOSTED_BROWSER_EVIDENCE, {recursive: true});
        await page.screenshot({path: join(process.env.HOSTED_BROWSER_EVIDENCE, 'feedback-reader.png'), fullPage: true});
        await writeFile(join(process.env.HOSTED_BROWSER_EVIDENCE, 'feedback-reader.json'), JSON.stringify({scenario: 'authenticated-saved-feedback', viewport: {width: 1100, height: 850}, domain: 'feedback', record: annotation.address, articleCount: 3, originalImage: true, credentialInputCleared: true, projectTokenPersisted: true, copiedOriginalTextAndLink: true, errors, layout: await page.locator('body').ariaSnapshot()}, null, 2));
      }
      await page.getByRole('button', {name: 'Clear access and content', exact: true}).click();
      assert.equal(await page.locator('article').count(), 0); assert.equal(await page.locator('#copy').isDisabled(), true);
      assert.equal(await page.evaluate(() => localStorage.length), 0);
      assert.deepEqual(errors, []);
    } finally {await browser.close();}
  }

  const context = await host.service.authenticate(credential.token);
  const review = await host.service.reviews.create(context, {mutationId: 'review', label: 'Original review'});
  const runtime = await host.service.reviews.bindRuntime(context, {reviewSessionId: review.id});
  const scope = {projectId: project.id, sessionId: runtime.id};
  const evidence = Object.fromEntries(['state', 'visual', 'screenshot', 'operation', 'browser', 'anomaly', 'diff', 'timeline'].map(key => [key, {status: 'not-requested'}]));
  evidence.limitations = [];
  evidence.screenshot = {status: 'captured', capturedAt: 99, references: [{...scope, id: 'original-image', kind: 'screenshot', capturedAt: 99}], partial: false, truncated: false, limitations: []};
  const issue = {id: 'issue-one', revision: 1, scope, type: 'manual_review', target: {type: 'region', rect: {x: 0, y: 0, width: 20, height: 20}}, annotation: {content: 'Original Inspection comment', severity: 'bug'}, evidence, resolution: {status: 'open'}, createdAt: 100};
  const locator = {reviewSessionId: review.id, runtimeSessionId: runtime.id, issueId: issue.id};
  const lifecycle = {id: 'event-created', ...scope, type: 'issue_created', occurredAt: 100, summary: 'Issue created', correlationId: issue.id, evidence: []};
  await host.service.issues.retain(context, locator, {issue, events: [lifecycle]}, 'retain');
  await host.service.assets.store(context, locator, {status: 'found', ...scope, issueId: issue.id, referenceId: 'original-image', mimeType: 'image/png', width: 1, height: 1, base64: PNG, capturedAt: 99}, 'image');
  const issueLink = savedRecordUrl(host.url, {domain: 'inspection', projectId: project.id, ...locator});
  const issueApi = issueLink.replace('/records/', '/api/records/');
  const auth = {headers: {authorization: 'Bearer ' + credential.token}};
  assert.equal((await (await fetch(issueApi, auth)).json()).result.trace.issue.annotation.content, issue.annotation.content);
  assert.deepEqual(Buffer.from(await (await fetch(issueApi + '?referenceId=original-image', auth)).arrayBuffer()), Buffer.from(PNG, 'base64'));
  assert.equal((await fetch(issueApi)).status, 401);
  assert.equal((await fetch(issueApi, {headers: {authorization: 'Bearer ' + otherCredential.token}})).status, 403);
  if (process.env.HOSTED_PLAYWRIGHT_MODULE) {
    const {chromium} = await import(process.env.HOSTED_PLAYWRIGHT_MODULE);
    const browser = await chromium.launch({headless: true, ...(process.env.HOSTED_CHROME ? {executablePath: process.env.HOSTED_CHROME} : {})});
    try {
      const page = await browser.newPage(); await page.goto(issueLink);
      await page.locator('#credential').fill('wrong-inspection-token');
      await page.getByRole('button', {name: 'Save token and read', exact: true}).click();
      await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Token invalid'));
      assert.equal(await page.evaluate(() => localStorage.length), 0);
      await page.locator('#credential').fill(credential.token);
      await page.getByRole('button', {name: 'Save token and read', exact: true}).click();
      await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Original Inspection evidence'));
      await page.reload();
      await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Original Inspection evidence'));
      assert((await page.locator('#record').textContent()).includes(issue.annotation.content));
      assert.equal(await page.locator('img').evaluateAll(images => images.length === 1 && images.every(image => image.complete && image.naturalWidth === 1)), true);
      await page.getByRole('button', {name: 'Clear access and content', exact: true}).click();
      assert.equal(await page.evaluate(() => localStorage.length), 0);
    } finally {await browser.close();}
  }
  now += 2000;
  assert.equal((await call('read', {address: annotation.address}, expiring.token)).state, 'refused');
  const admin = await host.service.forProject(host.service.authenticateOperator(secret), project.id);
  await host.service.auth.revokeCredential(admin, viewer.credential.id, viewer.credential.revision, 'revoke-reader');
  assert.equal((await call('read', {address: annotation.address}, viewer.token)).state, 'refused');
  const oldUrl = host.url;
  await Promise.all([host.close(), host.close()]);
  host = await createHostedApi(options());
  discussion = await call('discussion', {address: annotation.address});
  assert.equal(discussion.result.responses.items.length, 2);
  assert.deepEqual(Buffer.from(await (await client(credential.token).resource(annotation.address, image.address)).arrayBuffer()), Buffer.from(PNG, 'base64'));
  assert.equal((await (await fetch(issueApi.replace(oldUrl, host.url), auth)).json()).result.trace.issue.id, issue.id);
  assert.equal((await call('read', {address: annotation.address}, viewer.token)).state, 'refused');
  const currentAdmin = await host.service.forProject(host.service.authenticateOperator(secret), project.id);
  const transient = await host.service.auth.createCredential(currentAdmin, {principalId: 'withdrawn', preset: 'editor', issuanceId: 'withdrawn'});
  const originalCheck = host.service.auth.check;
  host.service.auth.check = async (context, permission, runtime) => {
    // Revoke only after the actual provider has made the new record visible;
    // authentication call counts do not establish a committed write.
    if (context.principalId === 'withdrawn' && permission === 'issue:write' && (await call('read', {address: 'annotations/withdrawn'})).result?.items?.some(item => item.state === 'valid')) {
      await host.service.auth.revokeCredential(currentAdmin, transient.credential.id, transient.credential.revision, 'withdraw-after-write');
    }
    return originalCheck(context, permission, runtime);
  };
  const withdrawn = await call('create', {...annotation, address: 'annotations/withdrawn'}, transient.token);
  host.service.auth.check = originalCheck;
  assert.equal(withdrawn.state, 'unknown');
  assert.equal((await call('read', {address: 'annotations/withdrawn'})).result.items[0].state, 'valid');
  await host.close();
  await writeFile(join(empty, 'source.txt'), 'Not a source grant');
  await assert.rejects(createHostedApi(options()), /empty-target-root-required/);
});

test('SDK refuses bad configuration/input and never retries malformed or mismatched responses', async () => {
  assert.throws(() => savedRecordUrl('https://secret@example.com', {domain: 'feedback', projectId: 'p', address: 'one'}));
  let count = 0;
  const client = createFeedbackClient({origin: 'https://server.example', projectId: 'p', bearer: () => 'test', fetch: async () => {count++; return new Response(JSON.stringify({state: 'returned', requestId: 'wrong'}));}});
  assert.equal((await client.call('read', {address: 'one'}, 'request')).state, 'unknown');
  assert.equal(count, 1);
  assert.equal((await client.call('read', {address: 'one'}, '')).state, 'refused');
  assert.equal(count, 1);
});
