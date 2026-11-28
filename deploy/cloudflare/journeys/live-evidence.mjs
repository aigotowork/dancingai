import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {assertFullReceipt, loadCandidate, writeReceipt} from './candidate.mjs';

const dev = 'https://dancingai-dev.aigotowork.work';
const prod = 'https://dancingai.aigotowork.work';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const read = url => fetch(url, {cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15_000)});

export async function assertLivePublic(receipt, endpoint, projectId) {
  const {origin, pathname} = new URL(endpoint);
  assert.ok([dev, prod].includes(origin) && pathname === '/', 'Unexpected hosted smoke endpoint');
  const page = await read(endpoint + 'ui/');
  assert.equal(page.status, 200);
  const html = await page.text();
  const entry = html.match(/<script\b[^>]*\btype="module"[^>]*\bsrc="([^"]+)"/)?.[1];
  assert.ok(entry, 'Live Workbench has no module entry');
  const entryURL = new URL(entry, endpoint + 'ui/');
  assert.equal(entryURL.href, endpoint + receipt.digests.workbench.entry, 'Live Workbench serves another candidate');
  if (origin === prod) assert.ok(html.includes('name="dancingai-workbench-build" content="' + receipt.buildId + '"'));
  const files = [
    [entryURL, receipt.digests.workbench.js],
    [endpoint + 'tools/dancingai-browser-extension.zip', receipt.digests.extension],
  ];
  const denied = [[entryURL.href + '.map', 404], [endpoint + 'account/me', 401], [endpoint + 'account/projects', 401]];
  if (projectId !== undefined) {
    assert.match(projectId, /^[a-z0-9][a-z0-9_-]{0,63}$/);
    const project = endpoint + 'projects/' + projectId + '/';
    files.push([project + 'tools/dancingai-v5.mjs', receipt.digests.cli], [project + 'dancingai.js', receipt.digests.browser]);
    if (receipt.digests.reactVite !== undefined) files.push([project + 'tools/dancingai-react-vite.zip', receipt.digests.reactVite]);
    denied.push([project + 'service.json', 401]);
  }
  await Promise.all([
    ...files.map(async ([url, digest]) => {
      const response = await read(url);
      assert.equal(response.status, 200, 'A public candidate asset is missing');
      assert.equal(sha256(Buffer.from(await response.arrayBuffer())), digest, 'Live public asset has a different digest');
    }),
    ...denied.map(async ([url, status]) => {
      assert.equal((await read(url)).status, status, 'Public account/map access boundary changed');
    }),
  ]);
}

function cloudflareProof(expectedVersion, buildId, env) {
  const cli = (args) => JSON.parse(execFileSync('pnpm', ['exec', 'wrangler', ...args,
    '--config', env.WRANGLER_CONFIG, '--env=' + env.WRANGLER_ENV, '--json'],
  {encoding: 'utf8', timeout: 30_000, stdio: ['ignore', 'pipe', 'pipe']}));
  const active = cli(['deployments', 'status']);
  assert.equal(active.versions?.length, 1, 'Expected exactly one live Worker version');
  assert.equal(active.versions[0].percentage, 100);
  assert.equal(active.versions[0].version_id, expectedVersion);
  const version = cli(['versions', 'view', expectedVersion]);
  assert.equal(version.id, expectedVersion);
  assert.equal(version.annotations?.['workers/message'], 'GitHub ' + buildId);
  return {id: active.id, version: version.id};
}

async function hasExpectedAccountLoginCookie(login, path) {
  const headers = (await login.headerValues('set-cookie')).filter(header => /^dancingai_session_[^=]+=/.test(header));
  if (headers.length !== 1) return false;
  const attributes = headers[0].split(';').slice(1).map(part => part.trim());
  return ['Max-Age=7776000', 'Path=' + path, 'HttpOnly', 'SameSite=Strict', 'Secure'].every(part => attributes.includes(part)) &&
    !attributes.some(part => /^domain=/i.test(part));
}

// Keep the retained site fixture read-only apart from normal session lifecycle.
export async function revokeSyntheticSession(context, endpoint, requireSession = false) {
  const cookies = (await context.cookies(endpoint)).filter(cookie => cookie.name.startsWith("dancingai_session_"));
  if (!cookies.length && !requireSession) return;
  assert.equal(cookies.length, 1);
  const original = cookies[0];
  const logout = await context.request.post(new URL("account/logout", endpoint).href, {
    headers: {origin: new URL(endpoint).origin}, data: {}, maxRedirects: 0, timeout: 15_000,
  });
  assert.equal(logout.status(), 200);
  // Supply only this probe context’s original cookie to ensure it was revoked
  // on the server, not just removed from the browser jar.
  const revoked = await context.request.get(new URL("account/me", endpoint).href, {
    headers: {cookie: original.name + "=" + original.value},
    maxRedirects: 0, timeout: 15_000,
  });
  assert.equal(revoked.status(), 401);
}

async function syntheticReadOnly(browser, receipt, endpoint, env) {
  const {DANCINGAI_DEV_SMOKE_PROJECT: project, DANCINGAI_DEV_SMOKE_FEEDBACK: feedback,
    DANCINGAI_DEV_SMOKE_TITLE: title, DANCINGAI_DEV_SMOKE_USERNAME: username, DANCINGAI_DEV_SMOKE_PASSWORD: password} = env;
  if (![project, feedback, title, username, password].some(Boolean)) return 'unavailable';
  assert.ok(project && feedback && title && username && password, 'Incomplete authorized synthetic dev probe configuration');
  assert.match(project, /^release-[a-z0-9][a-z0-9_-]{0,55}$/);
  assert.match(feedback, /^feedback\/anno-[A-Za-z0-9_-]+$/);
  assert.notEqual(username, 'admin');
  const base = new URL('projects/' + project + '/', endpoint).pathname;
  const reads = new Set(['discovery', 'list', 'conversations', 'conversation', 'conversation-members', 'record', 'feedback',
    'feedback-subject', 'feedback-discussion', 'feedback-source-positions']);
  const context = await browser.newContext({viewport: {width: 390, height: 844}, serviceWorkers: 'block'});
  let signedIn = false, cookieMismatch = false;
  try {
    // Same-origin login is the only page-initiated non-read call. Scope requests before
    // visiting the fixture; no request can read/write a different project's feedback.
    await context.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url()), method = request.method();
      if (url.origin !== dev) return route.abort();
      const allowedGET = url.pathname === '/ui/' || url.pathname.startsWith('/ui/assets/') ||
        url.pathname === '/account/me' || url.pathname === '/account/projects' ||
        url.pathname === base + 'ui/' || url.pathname === base + 'service.json' ||
        (url.pathname.startsWith(base + 'api/v1/feedback-service/') && reads.has(url.pathname.split('/').at(-1)));
      if ((method === 'GET' || method === 'HEAD') && allowedGET) return route.continue();
      if (method === 'POST' && (url.pathname === '/account/login' ||
        (url.pathname.startsWith(base + 'api/v1/feedback-service/') && reads.has(url.pathname.split('/').at(-1))))) return route.continue();
      return route.abort();
    });
    const page = await context.newPage();
    await page.goto(endpoint + 'ui/', {waitUntil: 'domcontentloaded'});
    await page.getByRole('textbox', {name: '用户名'}).fill(username);
    await page.getByLabel('密码', {exact: true}).fill(password);
    const [login, projects] = await Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname === '/account/login' && response.ok()),
      page.waitForResponse(response => new URL(response.url()).pathname === '/account/projects' && response.ok()),
      page.getByRole('button', {name: '登录', exact: true}).click(),
    ]);
    signedIn = true;
    cookieMismatch = !await hasExpectedAccountLoginCookie(login, new URL(endpoint).pathname);
    assert.ok(!cookieMismatch);
    assert.equal((await login.json()).user?.role, 'user', 'Synthetic fixture account must be nonadmin');
    const projectIds = (await projects.json()).projects.map(item => item.id);
    assert.ok(projectIds.length === 1 && projectIds[0] === project, 'Synthetic reader is not confined to the configured project');
    const query = new URLSearchParams({space: project, collection: 'annotations', feedback});
    const [script, workspace] = await Promise.all([
      page.waitForResponse(response => response.url() === endpoint + receipt.digests.workbench.entry && response.ok()),
      page.goto(endpoint + base.slice(1) + 'ui/#/feedback?' + query, {waitUntil: 'domcontentloaded'}),
    ]);
    assert.equal(workspace.status(), 200);
    assert.equal(sha256(await script.body()), receipt.digests.workbench.js);
    await page.getByRole('heading', {name: title, exact: true}).waitFor({timeout: 15_000});
    return 'pass';
  } catch {
    // Playwright's locator logs can include filled values; do not expose them.
    throw new Error(cookieMismatch ? 'Synthetic dev login issued unexpected account Cookie attributes.'
      : 'Authorized synthetic dev read-only journey did not reach the fixed feedback.');
  } finally {
    try {
      await revokeSyntheticSession(context, endpoint, signedIn);
    } catch {
      throw new Error("The authorized synthetic dev session could not be confirmed revoked.");
    } finally {
      await context.close();
    }
  }
}

if (import.meta.main) {
  const [file, version] = process.argv.slice(2);
  assert.ok(file && version, 'Usage: node live-evidence.mjs RECEIPT DEPLOYED_VERSION');
  const candidate = loadCandidate(), env = process.env;
  const receipt = assertFullReceipt(JSON.parse(await readFile(file, 'utf8')), candidate);
  const endpoint = env.DANCINGAI_WORKER_ENDPOINT;
  const origin = candidate.target === 'dev' ? dev : prod;
  assert.equal(endpoint, origin + '/');
  const deployment = cloudflareProof(version, candidate.buildId, env);
  await assertLivePublic(receipt, endpoint, env.DANCINGAI_VERIFY_SELF_PROJECT);
  const {chromium} = await import('playwright');
  const browser = await chromium.launch({headless: true, executablePath: env.CHROME_EXECUTABLE ?? '/usr/bin/google-chrome', args: ['--no-sandbox']});
  try {
    const page = await browser.newPage({viewport: {width: 390, height: 844}});
    try {
      assert.equal((await page.goto(endpoint + 'ui/', {waitUntil: 'domcontentloaded'})).status(), 200);
      await page.getByRole('button', {name: '登录', exact: true}).waitFor({timeout: 15_000});
      await page.getByRole('link', {name: '下载浏览器插件'}).waitFor({timeout: 15_000});
    } finally {
      await page.close();
    }
    const syntheticReadOnlyState = origin === dev ? await syntheticReadOnly(browser, receipt, endpoint, env) : 'unavailable';
    if (origin === dev) {
      const {verifyWorkbenchModalSelection} = await import('./workbench-modal-selection.mjs');
      await verifyWorkbenchModalSelection(browser, endpoint);
    }
    const checks = {publicReadOnly: 'pass', syntheticReadOnly: syntheticReadOnlyState,
      ...(origin === dev ? {accountCookieAndLogout: syntheticReadOnlyState, workbenchModalSelection: 'pass'} : {})};
    await writeReceipt(file, {...receipt, deployed: {...deployment, origin, ...checks}});
    console.log(JSON.stringify({...checks, ...deployment}));
  } finally {
    await browser.close();
  }
}
