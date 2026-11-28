/** Exercise the published script and downloaded CLI as an external project and a separate Agent. */
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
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
    const serviceOrigin = new URL(endpoint).origin;
    response.writeHead(200, {'content-type': 'text/html; charset=utf-8',
      'content-security-policy': `script-src 'self' ${serviceOrigin}; connect-src 'self' ${serviceOrigin}`}).end(`<!doctype html>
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

async function readInWorkbench(browser, endpoint, projectId, ownerCookie, feedbackId, body) {
  const page = await browser.newPage();
  try {
    const equals = ownerCookie.indexOf('=');
    await page.context().addCookies([{name: ownerCookie.slice(0, equals), value: ownerCookie.slice(equals + 1), url: new URL('/', endpoint).href}]);
    const workbench = new URL('ui/', endpoint);
    workbench.hash = '#/feedback?' + new URLSearchParams({space: projectId, collection: 'annotations', feedback: feedbackId});
    assert.equal((await page.goto(workbench.href)).status(), 200);
    await page.getByRole('article', {name: '当前反馈'}).getByText(body, {exact: true}).first().waitFor();
    const active = new URL(page.url());
    assert.equal(active.pathname, workbench.pathname);
    assert.equal(new URLSearchParams(active.hash.split('?')[1]).get('feedback'), feedbackId);
  } finally {await page.close();}
}

export async function verifyProjectOnboarding({fixture, endpoint, projectId, serverId, submitToken, manageToken,
  alternateEndpoint, alternateSubmitToken, ownerCookie, download, caFile}) {
  const cwd = await mkdtemp(join(tmpdir(), 'dancingai-deployment-consumer-'));
  let browser;
  try {
    browser = await chromium.launch({headless: true, executablePath: process.env.CHROME_EXECUTABLE ?? '/usr/bin/google-chrome', args: ['--no-sandbox']});
    const body = `External project feedback ${randomUUID()}`;
    const requestId = await submitFromPage({browser, fixture, endpoint, submitToken, body, caFile});
    const response = await download(endpoint + PROJECT_CLI_SUFFIX);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-disposition'), `attachment; filename="${PROJECT_CLI_FILENAME}"`);
    const expectedBytes = Buffer.from(await response.arrayBuffer());
    const guide = await (await download(endpoint + 'docs/guides/project-quickstart.md')).text();
    const install = guide.match(/^```bash\n(PROJECT_URL=[\s\S]*?)^```$/m)?.[1];
    assert.ok(install, 'Public guide must contain a copyable installer');
    const bin = join(cwd, '.dancingai', 'bin');
    const config = join(cwd, 'dancingai.connection.json');
    const submitConfig = join(cwd, 'submit.json');
    const foreignConfig = join(cwd, 'foreign.json');
    const bundle = join(bin, PROJECT_CLI_FILENAME);
    const connection = {endpoint, projectId, tokenEnv: 'DANCINGAI_TOKEN'};
    await writeFile(config, JSON.stringify({...connection, expectedRole: 'manage'}));
    await writeFile(submitConfig, JSON.stringify({...connection, expectedRole: 'submit'}));
    await writeFile(foreignConfig, JSON.stringify({...connection, endpoint: alternateEndpoint, expectedRole: 'submit'}));
    await writeFile(join(cwd, 'package.json'), '{"type":"commonjs"}');
    const env = {PATH: `${bin}:${process.env.PATH}`, DANCINGAI_CONNECTION_CONFIG: config,
      ...(caFile ? {NODE_EXTRA_CA_CERTS: caFile, CURL_CA_BUNDLE: caFile} : {})};
    const shell = (script, extra = {}) => run('bash', ['-c', script], {cwd, env: {...env, ...extra}, timeout: 30_000});
    const help = 'dancingai --help';
    const usage = /^dancingai \[--endpoint URL\]/;
    assert.match((await shell(install.trimEnd() + ' && ' + help)).stdout, usage);
    assert.deepEqual(await readFile(bundle), expectedBytes);
    await shell(install);
    await writeFile(bundle, '#!/usr/bin/env node\nconsole.log("older installation fixture");\n');
    assert.equal((await shell(help)).stdout.trim(), 'older installation fixture');
    await shell(install);
    assert.deepEqual(await readFile(bundle), expectedBytes);
    assert.match((await shell(help)).stdout, usage);
    const invalidInstall = install.replace('${PROJECT_URL}', '${PROJECT_URL}missing/');
    await assert.rejects(shell(invalidInstall), {code: 22});
    await assert.rejects(shell(install, {DANCINGAI_CLI_BIN: join(cwd, 'bin:invalid')}), /cannot contain a colon/);
    const configBytes = await readFile(config);
    await writeFile(config, '{');
    await assert.rejects(shell(install), {code: 1});
    await writeFile(config, configBytes);
    assert.deepEqual(await readFile(bundle), expectedBytes);
    const privateBin = join(cwd, 'another user bin');
    await shell(install, {DANCINGAI_CLI_BIN: privateBin});
    assert.deepEqual(await readFile(join(privateBin, PROJECT_CLI_FILENAME)), expectedBytes);
    assert.match((await shell('PATH="$DANCINGAI_CLI_BIN:$PATH" ' + help, {DANCINGAI_CLI_BIN: privateBin})).stdout, usage);
    const collision = join(cwd, 'unrelated host bin');
    await mkdir(collision);
    await writeFile(join(collision, 'dancingai'), 'existing executable');
    await assert.rejects(shell(install, {DANCINGAI_CLI_BIN: collision}), /Choose a different DANCINGAI_CLI_BIN/);
    assert.equal(await readFile(join(collision, 'dancingai'), 'utf8'), 'existing executable');

    const tokens = [submitToken, manageToken, alternateSubmitToken];
    const invoke = (token, args) => run('dancingai', args, {cwd, env: {...env, DANCINGAI_TOKEN: token}, timeout: 30_000});
    async function command(token, ...args) {
      const {stdout, stderr} = await invoke(token, args);
      assert.ok(!tokens.some(value => (stdout + stderr).includes(value)), 'CLI output contained a credential');
      return JSON.parse(stdout);
    }
    const discovery = await command(manageToken, 'discover');
    assert.equal(discovery.server.id, serverId);
    assert.equal(discovery.project.id, projectId);
    assert.equal(discovery.project.capabilities.read, true);
    const submit = ['--connection-config', submitConfig];
    const submitDiscovery = await command(submitToken, ...submit, 'discover');
    assert.equal(submitDiscovery.project.capabilities.read, false);
    assert.equal(submitDiscovery.project.capabilities.create, true);
    const lookup = await command(submitToken, ...submit, 'feedback', 'request', '--', requestId);
    assert.equal(lookup.state, 'found');
    assert.equal(lookup.result.state, 'returned');
    assert.equal(lookup.result.result.ok, true);
    assert.equal(lookup.result.result.value.state, 'complete');
    const feedbackId = lookup.result.result.value.steps.find(step => step.kind === 'annotation' && step.effect === 'saved')?.address;
    assert.ok(feedbackId);
    const read = await command(manageToken, 'feedback', 'read', '--', feedbackId);
    assert.equal(read.feedbackId, feedbackId);
    assert.equal(read.record.record.content, body);

    async function refused(token, args, reason) {
      await assert.rejects(invoke(token, args), error => {
        assert.equal(error.code, 1);
        assert.equal(error.stdout, '');
        assert.ok(!tokens.some(value => error.stderr.includes(value)), 'CLI error contained a credential');
        assert.match(error.stderr, reason);
        return true;
      });
    }
    await refused(submitToken, [...submit, 'feedback', 'read', '--', feedbackId], /403/);
    const cliBody = `Independent CLI feedback ${randomUUID()}`;
    const original = {requestId: randomUUID(), body: cliBody, contextRefs: []};
    await writeFile(join(cwd, `${original.requestId}.request.json`), JSON.stringify(original));
    const create = ['feedback', 'create', '--request-id', original.requestId, `--body=${cliBody}`];
    await refused(alternateSubmitToken, ['--connection-config', foreignConfig, ...create], /project-identity-changed/);
    await refused(alternateSubmitToken, [...submit, ...create], /401/);
    const request = [...submit, 'feedback', 'request', '--', original.requestId];
    assert.equal((await command(submitToken, ...request)).state, 'not-found');
    const saved = await command(submitToken, ...submit, ...create);
    assert.equal(saved.state, 'saved');
    const recovered = await command(submitToken, ...request);
    assert.equal(recovered.state, 'found');
    assert.equal(recovered.result.state, 'saved');
    assert.equal(recovered.result.feedbackId, saved.feedbackId);
    assert.deepEqual(recovered.result.originalRequest, original);
    await readInWorkbench(browser, endpoint, projectId, ownerCookie, saved.feedbackId, cliBody);
    return {projectId, webToCli: {requestId, feedbackId}, cliToWorkbench: {requestId: original.requestId, feedbackId: saved.feedbackId}};
  } finally {
    try {await browser?.close();} finally {await rm(cwd, {recursive: true, force: true});}
  }
}
