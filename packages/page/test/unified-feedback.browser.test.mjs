/** Actual Page Notes/Ideas, browser journal and temporary SQLite service; no user instance. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile, mkdtemp, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {chromium} from 'playwright';
import {createFeedback} from '@dancingai/feedback/node';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {createFeedbackServiceBinding} from '@dancingai/api/feedback/node';
import {preflightBrowserExecutable} from '../../../scripts/browser-executable.mjs';

test('browser submits multiple conversations and reconciles a lost reply without recreating comments', {timeout: 60000}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'page-unified-feedback-'));
  const owner = await createFeedback({cwd: root, workspaceRoot: root, configFile: false, storage: {kind: 'sqlite', database: join(root, 'feedback.db')}});
  let binding, endpoint, loseNextSubmit = false, submissions = 0;
  const bundle = await readFile(new URL('../dist/browser/dancingai.global.js', import.meta.url));
  const server = createServer((request, response) => {
    if (request.url === '/dancingai.js') {response.setHeader('Content-Type', 'text/javascript'); response.end(bundle); return;}
    if (request.url === '/service.json') {response.setHeader('Content-Type', 'application/json'); response.end(JSON.stringify({protocol: 'feedback-service/v5', endpoint, server: {id: 'browser-test', name: 'Browser test'}, profile: 'feedback-only', capabilities: {feedback: true, context: true, inspection: false, observeCurrent: false}})); return;}
    if (request.url === '/page') {response.setHeader('Content-Type', 'text/html'); response.end('<!doctype html><title>Feedback acceptance</title><button id="subject">Original target</button><script src="/dancingai.js"></script>'); return;}
    if (request.url?.endsWith('/submit')) {
      submissions++;
      if (loseNextSubmit) {
        loseNextSubmit = false;
        // Truncate the response after the native operation finishes. A socket
        // reset can be retried transparently by Chrome on a reused connection.
        const end = response.end;
        response.write = () => true;
        response.end = function () {this.removeHeader('Content-Length'); return end.call(this, '{');};
      }
    }
    void binding.handle(request, response).then(handled => {if (!handled) response.writeHead(404).end();}).catch(error => {response.destroy(error);});
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  endpoint = `http://127.0.0.1:${server.address().port}/`;
  binding = createFeedbackServiceBinding({endpoint, server: {id: 'browser-test', name: 'Browser test'}, spaces: [{id: 'one', name: 'One', feedback: owner, directory: '.'}], actor: async () => ({id: 'alice', spaceIds: ['one']})});
  t.after(async () => {await binding.dispose(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await owner.close(); await rm(root, {recursive: true, force: true});});
  const browser = await chromium.launch({executablePath: await preflightBrowserExecutable(), headless: true, args: ['--no-sandbox']});
  t.after(() => browser.close());
  const page = await browser.newPage({viewport: {width: 1100, height: 820}}), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  async function open() {
    await page.goto(endpoint + 'page');
    await page.evaluate(async endpoint => {window.mount = window.DancingAI.mount({endpoint, mode: 'html', frames: false, initiallyOpen: true}); await window.mount.ready;}, endpoint);
    await page.waitForFunction(() => window.dancingai?.page?.describe({method: 'feedback.submitFeedback'}).operations[0]?.availability.status === 'available');
  }
  await open();
  const client = await openFeedbackClient({endpoint});
  const attachment = await client.uploadAttachment({spaceId: 'one', requestId: 'reply-material-test', name: 'answer.txt', mediaType: 'text/plain', bytes: new TextEncoder().encode('response material')});
  assert.equal(attachment.state, 'saved');
  const submitted = await page.evaluate(async resourceId => {
    const api = window.dancingai.page, id = () => crypto.randomUUID();
    const update = async patch => api.notes.update({requestId: id(), expected: (await api.notes.read({})).version, ...patch});
    await api.notes.addResource({requestId: id(), resource: {source: 'file', name: 'same.txt', mediaType: 'text/plain', base64: btoa('first comment material')}});
    const resource = (await api.resources.list({})).items[0];
    await update({title: 'First conversation', body: 'First independently handled comment [#1]'});
    await api.notes.comments.commit({requestId: id(), expected: (await api.notes.read({})).version});
    await update({body: 'Second independently handled comment'});
    await api.notes.addResource({requestId: id(), resource: {source: 'file', name: 'same.txt', mediaType: 'text/plain', base64: btoa('second comment material')}});
    if ((await api.resources.read({id: resource.id})).value !== 'first comment material') throw Error('Original resource handle changed owner');
    await api.notes.flush({requestId: id()});
    let library = await api.notes.library.list({}); const first = library.activeId;
    const created = await api.notes.library.create({requestId: id(), expectedRevision: library.revision});
    if (created.state !== 'saved') throw Error('Cannot create independent idea');
    await update({title: 'Second conversation', body: 'Third independent comment'});
    await api.notes.flush({requestId: id()});
    library = await api.notes.library.list({});
    const result = await api.notes.library.submit({requestId: id(), ids: [first, library.activeId], expectedRevision: library.revision});
    if (result.state !== 'saved' || !('conversationIds' in result)) throw Error(JSON.stringify(result));
    const read = await api.feedback.readConversation({spaceId: 'one', conversationId: result.conversationIds[0]});
    if (!read.ok || read.value.members.items.length !== 2) throw Error('Conversation lost its ordered comments');
    const commentId = read.value.members.items[0].read.record.address;
    const reply = await api.feedback.reply({spaceId: 'one', requestId: id(), feedbackId: commentId, body: 'Agent response', attachmentRefs: [{resourceId}]});
    if (reply.state !== 'saved' || !reply.responseId) throw Error('Response identity unavailable');
    await api.feedback.setStatus({spaceId: 'one', requestId: id(), feedbackId: commentId, status: 'addressed'});
    const progress = await api.feedback.readConversation({spaceId: 'one', conversationId: result.conversationIds[0]});
    return {result, progress: progress.value.progress, responseId: reply.responseId};
  }, attachment.attachment.resourceId);
  assert.equal(submitted.result.conversationIds.length, 2); assert.equal(submitted.progress.addressed, 1); assert.equal(submissions, 1);
  loseNextSubmit = true;
  const unknown = await page.evaluate(async () => {
    const api = window.dancingai.page, requestId = () => crypto.randomUUID();
    const library = await api.notes.library.list({});
    await api.notes.library.create({requestId: requestId(), expectedRevision: library.revision});
    const note = await api.notes.read({});
    await api.notes.update({requestId: requestId(), expected: note.version, title: 'Lost transport reply', body: 'Fourth independent comment'});
    const current = await api.notes.read({});
    return api.notes.submission.submit({requestId: requestId(), expected: current.version});
  });
  assert.equal(unknown.state, 'unknown', JSON.stringify({submissions, unknown})); assert.equal(submissions, 2);
  await page.screenshot({path: join(tmpdir(), 'unified-feedback-page-wide.png'), fullPage: true});
  await page.setViewportSize({width: 390, height: 844});
  await page.screenshot({path: join(tmpdir(), 'unified-feedback-page-narrow.png'), fullPage: true});
  await open();
  const recovered = await page.evaluate(() => window.dancingai.page.notes.submission.recover({requestId: crypto.randomUUID()}));
  assert.equal(recovered.state, 'saved', JSON.stringify(recovered)); assert.equal(submissions, 2);
  const records = await owner.service.queries.summaries({kind: 'annotations', match: 'all'});
  assert.equal(records.items.length, 4); assert.deepEqual(errors, []);
});
