/** Exercise the published script and downloaded CLI as an external project and a separate Agent. */
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {chromium, selectors} from 'playwright';
import {PROJECT_CLI_FILENAME, PROJECT_CLI_SUFFIX} from '@dancingai/api/service/fetch';

const run = promisify(execFile);

export async function externalPage() {
  let endpoint;
  const server = createServer((request, response) => {
    if (request.url !== '/' || !endpoint) return response.writeHead(404).end();
    response.writeHead(200, {'content-type': 'text/html; charset=utf-8'}).end(`<!doctype html>
      <meta charset="utf-8"><title>External feedback fixture</title><h1>External feedback fixture</h1>
      <script src="${endpoint}dancingai.js" data-endpoint="${endpoint}"></script>`);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    connect(value) {endpoint = value;},
    async close() {await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));},
  };
}

// Capture the closed overlay root so the check uses the same controls as a user.
let registered;
async function submitFromPage({browser, fixture, endpoint, submitToken, body, caFile}) {
  fixture.connect(endpoint);
  registered ??= selectors.register('deployment-overlay', () => ({
    query(root, selector) {return this.queryAll(root, selector)[0] ?? null;},
    queryAll(root, selector) {return window.deploymentRoots.filter(root => root.host.isConnected).flatMap(root => [...root.querySelectorAll(selector)]);},
  }));
  await registered;
  const page = await browser.newPage({ignoreHTTPSErrors: Boolean(caFile)});
  page.setDefaultTimeout(20_000);
  try {
    await page.addInitScript(() => {
      window.deploymentRoots = [];
      const attach = Element.prototype.attachShadow;
      Element.prototype.attachShadow = function(options) {const root = attach.call(this, options); window.deploymentRoots.push(root); return root;};
    });
    const scriptUrl = endpoint + 'dancingai.js';
    const script = page.waitForResponse(response => response.url() === scriptUrl);
    await page.goto(fixture.origin);
    assert.equal((await script).status(), 200);
    await page.waitForFunction(() => document.querySelector('script[data-endpoint]')?.dancingai?.open);
    await page.evaluate(() => document.querySelector('script[data-endpoint]').dancingai.open());
    const ui = selector => page.locator('deployment-overlay=' + selector);
    await ui('button[aria-label="反馈连接"]').click();
    assert.equal(await ui('#page-feedback-endpoint').inputValue(), endpoint);
    await ui('#page-feedback-project-token').fill(submitToken);
    await ui('#page-feedback-connect').click();
    await ui('#page-feedback-connection button').filter({hasText: '断开连接'}).waitFor();
    await page.keyboard.press('Escape');
    await ui('textarea.feedback-body').fill(body);
    const submitUrl = endpoint + 'api/v1/feedback-service/submit';
    const [response] = await Promise.all([
      page.waitForResponse(response => response.url() === submitUrl && response.request().method() === 'POST'),
      ui('button[aria-label="发送反馈"]').click(),
    ]);
    assert.equal(response.status(), 200);
    return response.request().postDataJSON().requestId;
  } finally {await page.close();}
}

export async function verifyProjectOnboarding({fixture, endpoint, projectId, serverId, submitToken, manageToken, download, caFile}) {
  const cwd = await mkdtemp(join(tmpdir(), 'dancingai-deployment-consumer-'));
  let browser;
  try {
    browser = await chromium.launch({headless: true, executablePath: process.env.CHROME_EXECUTABLE ?? '/usr/bin/google-chrome', args: ['--no-sandbox']});
    const body = `External project feedback ${randomUUID()}`;
    const requestId = await submitFromPage({browser, fixture, endpoint, submitToken, body, caFile});
    const response = await download(endpoint + PROJECT_CLI_SUFFIX);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-disposition'), `attachment; filename="${PROJECT_CLI_FILENAME}"`);
    await writeFile(join(cwd, PROJECT_CLI_FILENAME), Buffer.from(await response.arrayBuffer()));
    const env = {DANCINGAI_ENDPOINT: endpoint, ...(caFile ? {NODE_EXTRA_CA_CERTS: caFile} : {})};
    async function command(token, ...args) {
      const {stdout} = await run(process.execPath, [PROJECT_CLI_FILENAME, ...args], {cwd, env: {...env, DANCINGAI_TOKEN: token}, timeout: 30_000});
      return JSON.parse(stdout);
    }
    const discovery = await command(manageToken, 'discover');
    assert.equal(discovery.server.id, serverId);
    assert.equal(discovery.project.id, projectId);
    assert.equal(discovery.project.capabilities.read, true);
    assert.equal((await command(submitToken, 'discover')).project.capabilities.read, false);
    const lookup = await command(submitToken, 'feedback', 'request', requestId);
    assert.equal(lookup.state, 'found');
    assert.equal(lookup.result.state, 'returned');
    assert.equal(lookup.result.result.ok, true);
    assert.equal(lookup.result.result.value.state, 'complete');
    const feedbackId = lookup.result.result.value.steps.find(step => step.kind === 'annotation' && step.effect === 'saved')?.address;
    assert.ok(feedbackId);
    const read = await command(manageToken, 'feedback', 'read', '--input', JSON.stringify({feedbackId}));
    assert.equal(read.record.record.content, body);
  } finally {
    try {await browser?.close();} finally {await rm(cwd, {recursive: true, force: true});}
  }
}
