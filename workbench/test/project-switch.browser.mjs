import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {createHostedApi} from '@dancingai/api/hosted';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {projectControls} from '../src/product/application/project-controls.ts';
import {projectEndpoint, createServiceLayout} from '@dancingai/api/service';

test('Workbench changes projects without carrying the selected resource across', {timeout:60_000}, async t => {
  const directory = await mkdtemp(join(tmpdir(),'dancingai-project-switch-'));
  const token = ref => 'disposable-project-switch-secret-' + ref;
  let server, browser;
  t.after(async () => {await browser?.close();await server?.close();await rm(directory,{recursive:true,force:true});});
  server = await createHostedApi({managed:{dataDirectory:directory,resolveSecret:token,configuration:{server:{id:'fixture',name:'Fixture'},
    projects:['alpha','beta'].map(id=>({id,name:id,credentials:{submit:id.toUpperCase()+'_SUBMIT',manage:id.toUpperCase()+'_MANAGE'}}))}},
    ...(process.env.DANCINGAI_TEST_WORKBENCH ? {workbench:{directory:process.env.DANCINGAI_TEST_WORKBENCH}} : {}),logger(){}});
  for (const id of ['alpha','beta']) {
    const client = await openFeedbackClient({endpoint:projectEndpoint(server.endpoint,id),headers:{authorization:'Bearer '+token(id.toUpperCase()+'_MANAGE')}});
    const result = await client.submitFeedback({requestId:'original',conversations:[{title:`${id} conversation`,comments:[{title:`${id} comment`,body:`Only in ${id}`,contextRefs:[]}]}]});
    assert.equal(result.state,'returned');
  }
  browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE??'/usr/bin/google-chrome',args:['--no-sandbox']});
  const page = await browser.newPage();
  const control = name => page.locator('#' + projectControls[name]);
  const requests = [];
  page.on('request',request=>{
    const path = new URL(request.url()).pathname;
    if (path.includes('/api/v1/feedback-service/')) requests.push(path);
  });
  const feedbackPath = (id, method) => createServiceLayout(projectEndpoint(server.endpoint,id)).feedbackPath + method;
  const discovered = id => requests.filter(path=>path===feedbackPath(id,'discovery')).length;
  await page.goto(new URL(createServiceLayout(server.endpoint).uiPath, server.endpoint).href);
  async function connect(id, waitForList = true) {
    const prior = discovered(id);
    await control('projectId').fill(id);
    await control('manageToken').fill(token(id.toUpperCase()+'_MANAGE'));
    await control('connect').click();
    await page.waitForURL(url=>url.pathname===createServiceLayout(projectEndpoint(server.endpoint,id)).uiPath);
    if (waitForList) await page.getByText(`${id} conversation`,{exact:true}).first().waitFor();
    assert.equal(discovered(id)-prior,1,'each attempted project connection needs one discovery');
  }
  await control('projectId').fill('alpha');
  await control('manageToken').fill(token('BETA_MANAGE'));
  await control('connect').click();
  await page.getByText(/宿主会话已结束或访问身份未获认证/).first().waitFor();
  assert.equal(discovered('alpha'),1);
  assert.ok(!requests.includes(feedbackPath('alpha','conversations')));
  await connect('alpha');
  await page.getByText('alpha conversation',{exact:true}).first().click();
  await page.getByText('alpha comment',{exact:true}).first().waitFor();
  const original = page.url();
  let started, release;
  const observed = new Promise(resolve => {started = resolve;});
  const delayed = new Promise(resolve => {release = resolve;});
  const oldRead = '**/projects/beta/api/v1/feedback-service/conversations';
  await page.route(oldRead, async route => {
    const response = await route.fetch();
    started();
    await delayed;
    await route.fulfill({response}).catch(() => undefined);
  });
  await control('switch').selectOption('');
  await connect('beta', false);
  await observed;
  await control('switch').selectOption('alpha');
  await page.waitForURL(original);
  release();
  await page.unroute(oldRead);
  await page.getByText('alpha comment',{exact:true}).first().waitFor();
  assert.equal(await page.getByText('beta conversation',{exact:true}).count(),0);
  await control('switch').selectOption('beta');
  await page.getByText('beta conversation',{exact:true}).first().waitFor();
  assert.equal(await page.getByText('alpha comment',{exact:true}).count(),0);
  await control('switch').selectOption('alpha');
  await page.waitForURL(original);
  await page.getByText('alpha comment',{exact:true}).first().waitFor();
  await page.reload();
  if (await control('manageToken').count() === 0) {
    if (await control('openConnection').isVisible()) await control('openConnection').click();
  }
  await control('manageToken').waitFor();
  assert.equal(await control('projectId').inputValue(),'alpha');
  assert.equal(await control('manageToken').inputValue(),'');
  assert.equal(page.url(),original);
});
