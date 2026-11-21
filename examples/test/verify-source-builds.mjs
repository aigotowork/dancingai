/** Verify Reading Room source positions in releases and Vite development, using disposable data. */
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {createHash, randomBytes} from 'node:crypto';
import {chromium, expect, selectors} from '@playwright/test';
import {createInspectionServiceBinding} from '@dancingai/api/binding';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {collectSourceBuild, publishSourceBuild} from '../../scripts/publish-source-build.mjs';

const run = promisify(execFile), repository = fileURLToPath(new URL('../../', import.meta.url));
const project = join(repository, 'examples/reading-room'), temporary = await mkdtemp(join(tmpdir(), 'dancingai-source-build-'));
const projectId = 'reading-room', publishToken = randomBytes(32).toString('hex');
const published = new Map();
let binding, browser, devServer;
const listener = createServer((request, response) => void dispatch(request, response).catch(error => {
  console.error(error.message);
  if (!response.headersSent) response.writeHead(500);
  response.end();
}));
await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
const port = listener.address().port, origin = `http://127.0.0.1:${port}`, subject = `http://localhost:${port}`;
const endpoint = `${origin}/dancingai/`;
const closeListener = () => listener.listening ? new Promise(resolve => listener.close(resolve)) : Promise.resolve();

async function dispatch(request, response) {
  const path = new URL(request.url, origin).pathname;
  if (path.startsWith('/dancingai/')) {
    if (binding && await binding.handleRequest(request, response)) return;
  } else {
    const parts = path.match(/^\/(release-[12])\/(index\.html|assets\/[\w.-]+\.(?:js|css))?$/);
    const release = parts && published.get(parts[1]);
    if (release) {
      const file = parts[2] ?? 'index.html';
      try {
        const body = await readFile(join(release.output, file));
        response.writeHead(200, {'content-type': file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html'}).end(body);
        return;
      } catch (error) {if (error.code !== 'ENOENT') throw error;}
    }
  }
  response.writeHead(404).end();
}

async function buildRelease(buildId) {
  const output = join(temporary, buildId), base = `/${buildId}/`, assetsBase = subject + base;
  await run('pnpm', ['exec', 'vite', 'build', '--base', base, '--outDir', output], {cwd: project, env: {...process.env, DANCINGAI_EXAMPLE_ENDPOINT: endpoint, DANCINGAI_EXAMPLE_BUILD_ID: buildId}});
  const publication = await collectSourceBuild({projectId, buildId, assetsBase, output, sourceRoot: project, ...(buildId === 'release-2' ? {commit: 'abcdef0'} : {})});
  published.set(buildId, {output, publication});
  return publication;
}

const sourceLine = (await readFile(join(project, 'src/reading-room.tsx'), 'utf8')).split('\n').findIndex(line => line.includes('markSource?.(element, new Error())')) + 1;
assert.ok(sourceLine);
try {
  const workbench = join(temporary, 'workbench');
  const [, first, second] = await Promise.all([
    run(process.execPath, ['scripts/build-current.mjs', '--out', workbench], {cwd: join(repository, 'workbench')}),
    buildRelease('release-1'), buildRelease('release-2'),
  ]);
  binding = await createInspectionServiceBinding({mount: {publicOrigin: origin, basePath: '/dancingai/'}, server: {id: 'position-example', name: 'Position test'},
    workbench: {kind: 'directory', directory: workbench}, allowedOrigins: [subject],
    feedback: {kind: 'owned', input: {cwd: temporary, workspaceRoot: temporary, configFile: false, storage: {kind: 'files'}}, space: {id: 'positions', name: 'Reading Room feedback', directory: 'annotations'}},
    sourceBuilds: {projectId, directory: join(temporary, 'private-maps'), publishToken},
    access: {mode: 'public', async authenticate() {return {id: 'service:position-example'};}, async authorize() {return {read: true, create: true, reply: true, setStatus: true};}},
  });
  const client = await openFeedbackClient({endpoint});
  const spaceId = 'positions';
  const publish = publication => publishSourceBuild({endpoint, token: publishToken, publication});
  const lookup = feedbackId => client.readFeedbackSourcePositions({spaceId, feedbackId});
  const catalogue = input => client.readSourceBuilds({spaceId, ...input});
  assert.deepEqual(await catalogue(), {state: 'available', serverId: 'position-example', spaceId, projectId, items: [], unavailable: 0});
  await assert.rejects(catalogue({spaceId: 'other-space'}), {status: 403});
  await assert.rejects(publishSourceBuild({endpoint, token: 'wrong-token', publication: first}), /401/);
  await assert.rejects(publish({...first, projectId: 'another-project'}), /403/);
  assert.equal((await publish(second)).state, 'published');
  const [secondSummary] = (await catalogue({buildId: second.buildId})).items;
  assert.deepEqual(secondSummary, {projectId, buildId: second.buildId, commit: second.commit, scripts: second.scripts.length, publishedAt: secondSummary.publishedAt});
  assert.ok(Number.isFinite(Date.parse(secondSummary.publishedAt)));
  assert.equal((await publish(second)).state, 'unchanged');
  assert.deepEqual((await catalogue({buildId: second.buildId})).items, [secondSummary]);
  assert.deepEqual(await catalogue({buildId: first.buildId}), {state: 'available', serverId: 'position-example', spaceId, projectId, items: [], unavailable: 0});
  await assert.rejects(publish({...second, commit: '0123456'}), /409/);

  await selectors.register('source-tools', () => ({
    query(_root, selector) {return this.queryAll(_root, selector)[0] ?? null;},
    queryAll(_root, selector) {return window.dancingSourceRoots.filter(root => root.host.isConnected).flatMap(root => [...root.querySelectorAll(selector)]);},
  }));
  browser = await chromium.launch({headless: true, executablePath: process.env.CHROME_EXECUTABLE ?? '/usr/bin/google-chrome'});
  const context = await browser.newContext({viewport: {width: 1440, height: 1000}, permissions: ['clipboard-read', 'clipboard-write']});
  await context.addInitScript(() => {
    window.dancingSourceRoots = [];
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function(options) {const root = attach.call(this, options); window.dancingSourceRoots.push(root); return root;};
    document.addEventListener('dancingai:pick-state', event => {window.sourcePicking = event.detail.active;});
  });
  const page = await context.newPage(), mapsRequested = [], pageFailures = [];
  page.on('pageerror', error => pageFailures.push(error.message));
  page.on('response', response => {if (response.status() >= 500) pageFailures.push(`${response.status()} ${response.url()}`);});
  page.on('request', request => {if (new URL(request.url()).pathname.endsWith('.map')) mapsRequested.push(request.url());});
  const ui = selector => page.locator(`source-tools=${selector}`).filter({visible: true}).first();

  async function sendFromRelease(buildId, target, message) {
    await page.goto(`${subject}/${buildId}/`, {waitUntil: 'domcontentloaded'});
    await page.waitForFunction(() => !!window.dancingai?.notes, undefined, {timeout: 30000});
    const ring = ui('[aria-label="展开 Inspection"]'), picker = ui('.dv-tool-launcher [aria-label="选择 HTML 元素"]');
    await expect(ring.or(picker).first()).toBeVisible({timeout: 30000});
    if (await ring.isVisible()) await ring.click();
    await expect(picker).toBeVisible();
    await page.keyboard.press('Alt+Shift+C');
    await page.waitForFunction(() => window.sourcePicking === true, undefined, {timeout: 15000});
    await page.locator(target).click();
    const readCapture = () => page.evaluate(async () => {
      const context = (await window.dancingai.notes.read({})).content.references.at(-1)?.context;
      return context && {anchor: context.feedbackAnchor, source: context.feedbackSource, element: context.element?.tag};
    });
    try {await expect.poll(readCapture, {timeout: 15000}).toBeDefined();}
    catch (error) {
      console.error(await page.evaluate(async () => ({picking: window.sourcePicking, draft: (await window.dancingai.notes.read({})).content,
        tools: window.dancingSourceRoots.filter(root => root.host.isConnected).flatMap(root => [...root.querySelectorAll('[role="status"], [role="alert"], textarea')].map(node => node.textContent ?? ''))})));
      throw error;
    }
    const captured = await readCapture();
    assert.equal(captured.anchor?.domId, target.slice(1), JSON.stringify(captured));
    return await sendFeedback(message, buildId);
  }

  async function sendFeedback(message, buildId) {
    const editor = ui('textarea.feedback-body');
    await expect(editor).toBeVisible();
    await editor.fill(`${await editor.inputValue()} ${message}`);
    const [response] = await Promise.all([
      page.waitForResponse(response => response.url() === `${endpoint}api/v1/feedback-service/submit`).catch(async error => {
        console.error({pageFailures, messages: await page.evaluate(() => window.dancingSourceRoots.filter(root => root.host.isConnected)
          .flatMap(root => [...root.querySelectorAll('[role="status"], [role="alert"]')].map(node => node.textContent)))});
        throw error;
      }),
      ui('button:is([aria-label="发送反馈"], [aria-label="提交反馈"])').click(),
    ]);
    assert.equal(response.status(), 200);
    const receipt = await response.json();
    assert.equal(receipt.result.value.state, 'complete');
    const comment = response.request().postDataJSON().conversations[0].comments[0];
    assert.deepEqual(comment.sourceBuild, buildId ? {projectId, buildId} : undefined);
    assert.ok(comment.sourceCapture, JSON.stringify({anchors: comment.pageAnchors, body: comment.body.slice(0, 250)}));
    assert.ok(!comment.attachments.some(attachment => attachment.name === 'source-snapshot.json'));
    return {feedbackId: receipt.result.value.steps.find(step => step.kind === 'annotation').address, evidence: comment.sourceCapture.positions[0].evidence};
  }
  const old = await sendFromRelease(first.buildId, '#reading-note', 'Older deployed release');
  assert.equal(old.evidence.kind, 'generated');
  assert.equal(old.evidence.build.buildId, first.buildId);
  assert.equal((await lookup(old.feedbackId)).positions[0].outcome.state, 'missing-build');
  const feedbackUrl = `${endpoint}ui/#/feedback?space=${spaceId}&collection=annotations&feedback=${encodeURIComponent(old.feedbackId)}`;
  await page.goto(feedbackUrl);
  await page.getByRole('link', {name: '源码版本：release-1'}).click({timeout: 30000});
  await expect(page.getByRole('heading', {name: '源码版本'})).toBeVisible();
  await expect(page.getByText('版本 release-1 未上传')).toBeVisible();
  await page.getByRole('link', {name: '查看此版本的反馈'}).click();
  await expect(page.getByRole('region', {name: '反馈队列'}).locator('.feedback-row')).toHaveCount(1);
  const recent = await sendFromRelease(second.buildId, '#reading-note', 'Newer deployed release');
  assert.equal(recent.evidence.build.buildId, second.buildId);
  assert.notEqual(recent.evidence.script, old.evidence.script);
  assert.equal((await publish(first)).state, 'published');
  const pageOne = await catalogue({limit: 1});
  assert.deepEqual(pageOne.items.map(item => item.buildId), [first.buildId]);
  assert.ok(pageOne.nextCursor);
  const pageTwo = await catalogue({limit: 1, cursor: pageOne.nextCursor});
  assert.deepEqual(pageTwo.items, [secondSummary]);
  assert.equal(pageTwo.nextCursor, undefined);
  for (const [saved, release] of [[old, first], [recent, second]]) {
    const {positions: [result]} = await lookup(saved.feedbackId);
    assert.equal(result.outcome.state, 'located', JSON.stringify(result));
    assert.equal(result.build.buildId, release.buildId);
    assert.equal(result.outcome.location.file, 'src/reading-room.tsx');
    assert.equal(result.outcome.location.line, sourceLine);
  }
  const withoutPosition = await sendFromRelease(second.buildId, '#reading-search', 'Unmarked target');
  assert.equal((await lookup(withoutPosition.feedbackId)).positions[0].outcome.state, 'no-position');
  assert.equal((await fetch(`${old.evidence.script}.map`)).status, 404);
  assert.deepEqual(mapsRequested, []);

  await page.goto(feedbackUrl);
  const located = page.getByLabel('源码定位');
  await expect(located).toContainText(`src/reading-room.tsx:${sourceLine}:`, {timeout: 30000});
  await page.getByRole('button', {name: '复制反馈上下文'}).click();
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), new RegExp(`src/reading-room\\.tsx:${sourceLine}:`));

  await page.getByRole('navigation', {name: '工作区'}).getByRole('link', {name: '源码版本'}).click();
  const builds = page.getByRole('table', {name: '已发布版本'});
  await expect(builds.getByRole('rowheader')).toHaveText([first.buildId, second.buildId]);
  await page.getByRole('searchbox', {name: 'Source Map 版本 ID'}).fill(second.buildId);
  await page.getByRole('button', {name: '筛选', exact: true}).click();
  await expect(builds.getByRole('rowheader')).toHaveText([second.buildId]);
  await expect(builds.getByText('已发布', {exact: true})).toBeVisible();
  await page.setViewportSize({width: 390, height: 844});
  await expect(builds.getByRole('rowheader', {name: second.buildId})).toBeVisible();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.getByRole('button', {name: '查看全部'}).click();
  await expect(builds.getByRole('rowheader')).toHaveCount(2);
  await page.setViewportSize({width: 1440, height: 1000});
  await builds.getByRole('link', {name: '查看版本 release-2 的反馈'}).click();
  const queue = page.getByRole('region', {name: '反馈队列'});
  await expect(queue.locator('.feedback-row')).toHaveCount(2);
  await expect(queue.getByRole('link', {name: '版本：release-2'})).toBeVisible();
  await queue.getByRole('button', {name: '清除版本筛选'}).click();
  await expect(queue.locator('.feedback-row')).toHaveCount(3);

  const hash = value => createHash('sha256').update(value).digest('hex');
  const recordPath = buildId => join(temporary, 'private-maps', hash(projectId), hash(buildId) + '.json');
  const legacy = {...second, buildId: 'legacy', scripts: [...second.scripts].sort((a, b) => a.url.localeCompare(b.url))};
  await writeFile(recordPath(legacy.buildId), JSON.stringify(legacy));
  await writeFile(recordPath('broken'), '{');
  assert.deepEqual((await catalogue({buildId: 'legacy'})).items, [{...secondSummary, buildId: 'legacy', publishedAt: null}]);
  assert.equal((await publish(legacy)).state, 'unchanged');
  assert.equal((await catalogue()).unavailable, 1);
  assert.equal((await catalogue({buildId: 'broken'})).unavailable, 1);

  await binding.close();
  binding = undefined;
  await closeListener();
  // Reuse the test's address with the actual Reading Room Vite configuration and isolated feedback data.
  const {createServer: createViteServer} = await import('vite');
  const previousData = process.env.DANCINGAI_EXAMPLE_DATA, previousPort = process.env.EXAMPLE_READING_PORT;
  process.env.DANCINGAI_EXAMPLE_DATA = join(temporary, 'vite-feedback');
  process.env.EXAMPLE_READING_PORT = String(port);
  try {
    devServer = await createViteServer({root: project, cacheDir: join(temporary, 'vite-cache'),
      optimizeDeps: {noDiscovery: true, include: ['react', 'react-dom/client', 'react/jsx-runtime']},
      server: {host: '127.0.0.1', port, strictPort: true, watch: null, hmr: false}});
  } finally {
    if (previousData === undefined) delete process.env.DANCINGAI_EXAMPLE_DATA;
    else process.env.DANCINGAI_EXAMPLE_DATA = previousData;
    if (previousPort === undefined) delete process.env.EXAMPLE_READING_PORT;
    else process.env.EXAMPLE_READING_PORT = previousPort;
  }
  await devServer.listen();
  try {
    await page.goto(origin + '/', {waitUntil: 'commit', timeout: 30000});
    await expect(page.locator('#reading-note')).toBeVisible({timeout: 120000});
  } catch (error) {
    console.error(pageFailures);
    throw error;
  }
  const ring = ui('[aria-label="展开 Inspection"]'), pickComponent = ui('.dv-tool-launcher [aria-label="选择组件"]');
  await expect(ring.or(pickComponent).first()).toBeVisible({timeout: 60000});
  if (await ring.isVisible()) await ring.click();
  await expect(pickComponent).toBeVisible({timeout: 30000});
  await page.keyboard.press('Alt+Shift+C');
  await page.waitForFunction(() => window.sourcePicking === true, undefined, {timeout: 15000});
  await page.locator('#reading-note').click();
  const capturedComponent = () => page.evaluate(async () => (await window.dancingai.notes.read({})).content.references.at(-1)?.context?.component);
  await expect.poll(capturedComponent, {timeout: 15000}).toMatchObject({source: {file: 'src/reading-room.tsx'}});
  const component = await capturedComponent();
  const local = await sendFeedback('Developing Reading Room in Vite');
  assert.deepEqual(local.evidence, {kind: 'original', basis: 'component', location: component.source});
  const localClient = await openFeedbackClient({endpoint});
  assert.equal((await localClient.readSourceBuilds({spaceId: 'reading-room'})).state, 'unconfigured');
  const stored = await localClient.readFeedbackSourcePositions({spaceId: 'reading-room', feedbackId: local.feedbackId});
  assert.deepEqual(stored.positions[0].outcome, {state: 'located', basis: 'component', location: component.source});
  console.log('Passed: private CI upload, publication catalogue and exact lookup, two Reading Room releases, late artifact recovery, Workbench and Agent clipboard, and local Vite source positions.');
} catch (error) {
  if (error.stderr) console.error(error.stderr);
  throw error;
} finally {
  await browser?.close();
  await devServer?.close();
  await binding?.close();
  await closeListener();
  await rm(temporary, {recursive: true, force: true});
}
