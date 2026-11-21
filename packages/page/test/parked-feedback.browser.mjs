/** Isolated browser acceptance against two managed SQLite projects. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium, expect as playwrightExpect, selectors} from '@playwright/test';
import {createHostedApi} from '@dancingai/api/hosted';
import {openFeedbackClient} from '@dancingai/api/feedback';

test('Page parks a lost reply and reconciles it when the original project is selected again', {timeout: 120_000}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'dancingai-parked-page-'));
  const script = await readFile(process.env.DANCINGAI_TEST_PAGE ?? new URL('../dist/browser/dancingai.global.js', import.meta.url));
  let browser, service;
  const pageServer = createServer((request, response) => {
    if (request.url === '/page.js') response.writeHead(200, {'content-type': 'text/javascript'}).end(script);
    else response.writeHead(200, {'content-type': 'text/html'}).end(`<!doctype html><html lang="zh"><body><h1>Feedback recovery</h1>
      <script src="/page.js"></script><script>window.demo = DancingAI.mount({mode:'html',service:false,frames:false});</script></body></html>`);
  });
  t.after(async () => {await browser?.close(); await service?.close(); await new Promise(resolve => pageServer.close(resolve)); await rm(root, {recursive:true,force:true});});
  await new Promise(resolve => pageServer.listen(0, '127.0.0.1', resolve));
  const pageOrigin = `http://127.0.0.1:${pageServer.address().port}`;
  const secret = ref => 'disposable-parked-confirmation-' + ref.toUpperCase();
  const ids = ['alpha','beta'];
  service = await createHostedApi({managed:{dataDirectory:root,resolveSecret:secret,configuration:{server:{id:'fixture',name:'Fixture'},
    projects:ids.map(id=>({id,name:id,allowedOrigins:[pageOrigin],credentials:{submit:id.toUpperCase()+'_SUBMIT',manage:id.toUpperCase()+'_MANAGE'}}))}},
    ...(process.env.DANCINGAI_TEST_WORKBENCH ? {workbench:{directory:process.env.DANCINGAI_TEST_WORKBENCH}} : {}), logger(){}});
  const endpoint = id => service.endpoint + `projects/${id}/`;
  const clients = Object.fromEntries(await Promise.all(ids.map(async id => [id, await openFeedbackClient({endpoint:endpoint(id),headers:{authorization:'Bearer '+secret(id+'_manage')}})])));
  await selectors.register('parked-page', () => ({
    query(root, selector) {return this.queryAll(root, selector)[0] ?? null;},
    queryAll(root, selector) {return window.testRoots.flatMap(root => [...root.querySelectorAll(selector)]);},
  }));
  browser = await chromium.launch({headless:true, executablePath:process.env.CHROME_EXECUTABLE ?? '/usr/bin/google-chrome', args:['--no-sandbox']});
  const page = await browser.newPage();
  const expect = playwrightExpect.configure({timeout: 15000});
  page.setDefaultTimeout(15000);
  await page.addInitScript(() => {
    window.testRoots = [];
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function(options) {const root = attach.call(this, options); window.testRoots.push(root); return root;};
  });
  const ui = selector => page.locator('parked-page=' + selector);
  const body = ui('textarea.feedback-body');
  const send = ui('button[aria-label="发送反馈"]');
  async function connect(id) {
    await ui('button[aria-label="反馈连接"]').click();
    await ui('#page-feedback-endpoint').fill(endpoint(id));
    await ui('#page-feedback-project-token').fill(secret(id+'_manage'));
    await ui('#page-feedback-connect').click();
    await expect(ui('#page-feedback-connection button').filter({hasText:'断开连接'})).toBeVisible();
    await page.keyboard.press('Escape');
  }
  await page.goto(pageOrigin);
  await page.evaluate(() => window.demo.open());
  await connect('alpha');
  await expect(send).toBeEnabled();
  let requestId, dispatched = 0;
  await page.route('**/projects/alpha/api/v1/feedback-service/submit', async route => {
    if (route.request().method() !== 'POST') {await route.continue(); return;}
    dispatched++;
    requestId = route.request().postDataJSON().requestId;
    const response = await route.fetch();
    assert.equal((await response.json()).result.value.state, 'complete');
    await route.abort();
  });
  await body.fill('Alpha original, response lost');
  await send.click();
  const park = ui('[data-control="feedback-park-request"]');
  await expect(park).toBeVisible();
  await park.click();
  await expect(body).toHaveValue('');
  await body.fill('Beta independent draft');
  await connect('beta');
  await expect(body).toHaveValue('Beta independent draft');
  await send.click();
  await expect.poll(async () => (await clients.beta.listFeedback({spaceId:'beta'})).items.length).toBe(1);
  await expect(body).toHaveValue('');
  await connect('alpha');
  await body.fill('Draft survives token loss');
  await ui('button[aria-label="反馈记录"]').click();
  await ui('#feedback-sent-tab').click();
  await ui('[data-control="feedback-parked-request"]').click();
  await expect(ui('textarea[aria-label="原稿快照"]')).toHaveValue(/Alpha original, response lost/);
  await ui('[data-control="feedback-lookup-parked"]').click();
  await expect(ui('[aria-label="待核对反馈"]')).toContainText('原请求已保存。');
  const saved = await clients.alpha.lookupRequest({spaceId:'alpha',requestId});
  assert.equal(saved.result.result.value.state,'complete');
  assert.equal(dispatched,1);
  assert.equal((await clients.alpha.listFeedback({spaceId:'alpha'})).items.length,1);

  const originalReader = '**/projects/alpha/api/v1/feedback-service/feedback';
  let refusal = 403;
  await page.route(originalReader, async route => {
    if (route.request().method() !== 'POST') return route.continue();
    const response = await route.fetch();
    await route.fulfill({response,status:refusal,json:{error:refusal===401?'unauthorized':'operation-not-admitted'}});
  });
  await ui('.composer-history-row').filter({hasText:'Alpha original'}).click();
  await expect(ui('.composer-history-state[role="alert"]')).toContainText('operation-not-admitted');
  // Retry the same selected record. The first refusal left the admitted reader intact.
  refusal = 401;
  await ui('.composer-history-state[role="alert"] button').filter({hasText:'重新读取'}).click();
  await expect(ui('.composer-history-state[role="alert"]')).toContainText('未连接');
  await page.keyboard.press('Escape');
  await expect(body).toHaveValue('Draft survives token loss');
  await page.unroute(originalReader);
  await connect('alpha');
  await expect(body).toHaveValue('Draft survives token loss');
});
