/** WB-3 against an already-running local Workbench; the Native document relay is a browser-only fixture. */
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium, expect} from '@playwright/test';
import {PROTOCOL_VERSION as protocolVersion, RPC_METHODS as rpc} from '@dancingai/inspection-contracts/protocol';

const endpoint = process.env.WORKBENCH_TEST_ENDPOINT;
const projectId = process.env.WORKBENCH_TEST_SPACE;
if (!endpoint?.endsWith('/') || !projectId) throw Error('Set WORKBENCH_TEST_ENDPOINT (trailing slash) and WORKBENCH_TEST_SPACE.');
const mount = new URL(endpoint).pathname, stamp = Date.now();
const exportMaterials = process.env.WORKBENCH_TEST_EXPORT === '1';
if (exportMaterials && process.env.WORKBENCH_TEST_FIXTURE !== '1') throw Error('Export test requires browser-only fixture mode.');
const documents = ['a', 'b'].map(id => ({id, projectId, connectedAt: stamp, appName: 'Fixture ' + id, route: '/' + id}));
const component = {id: 'sample', useSiteId: 'dus_' + 'a'.repeat(32), childCount: 0, flags: {hasState: true, hasOperations: false}, lastSeenAt: stamp};
const browser = await chromium.launch({executablePath: process.env.CHROME_EXECUTABLE, args: ['--no-proxy-server']});
try {
  const page = await browser.newPage({viewport: {width: 1440, height: 960}});
  const errors = [], calls = [];
  if (process.env.WORKBENCH_TEST_FIXTURE === '1') {
    const root = fileURLToPath(new URL('../../../', import.meta.url));
    const buildResult = await build({stdin: {contents: `
      import {useEffect,useState} from 'react';
      import {createRoot} from 'react-dom/client';
      import {ProductNative} from './workbench/src/product/application/native';
      import {ProductFrame} from './workbench/src/product/presentation';
      import {NotificationProvider} from './workbench/src/product/presentation/notifications';
      import {feedbackSubmissions} from './workbench/src/service-feedback/conversations/drafts';
      import {serviceLocation, serviceHref} from './workbench/src/service-feedback/navigation';
      import '@dancingai/ui/styles.css';
      const discovery = {server:{id:'fixture',name:'Fixture'},actor:{id:'reader'},spaces:[{id:${JSON.stringify(projectId)},name:'Fixture',capabilities:{create:true}}],
        inspection:{mode:'local',clientPath:${JSON.stringify(mount + 'client')},
          ...(${exportMaterials} ? {feedbackExport:{projectId:${JSON.stringify(projectId)},spaceId:${JSON.stringify(projectId)},fields:['identity','state','source']}} : {})}};
      const admission = {namespace:'fixture',generation:1,endpoint:${JSON.stringify(endpoint)},signal:new AbortController().signal,
        isCurrent:()=>true,withdraw:()=>{},client:{discovery,discover:async()=>discovery,listContexts:async()=>({items:[],complete:true})}};
      window.nativeFixture={draft:()=>feedbackSubmissions.get(JSON.stringify(['fixture',${JSON.stringify(projectId)},'']))};
      function TestNative(){
        const [route,setRoute]=useState(()=>serviceLocation(location.hash));
        useEffect(()=>{const changed=()=>setRoute(serviceLocation(location.hash));window.addEventListener('hashchange',changed);
          return()=>window.removeEventListener('hashchange',changed);},[]);
        return <NotificationProvider><ProductFrame area="inspection" identity={{workspace:'Fixture',actor:'reader'}} navigationHref={area=>serviceHref(route,{area})}>
          <ProductNative admission={admission} location={route}/>
        </ProductFrame></NotificationProvider>;
      }
      createRoot(document.getElementById('root')).render(<TestNative/>);
    `, resolveDir: root, loader: 'tsx'}, bundle: true, platform: 'browser', format: 'esm', jsx: 'automatic',
      outfile: '/virtual/native-fixture.js', write: false});
    const javascript = buildResult.outputFiles.find(file => file.path.endsWith('.js')).text;
    const css = buildResult.outputFiles.find(file => file.path.endsWith('.css'))?.text ?? '';
    await page.route(endpoint + 'ui/**', route => route.fulfill({contentType:'text/html',
      body:'<!doctype html><html><head><style>'+css+'</style></head><body><div id="root"></div><script type="module">'+javascript.replaceAll('</script','<\/script')+'</script></body></html>'}));
  }
  let sessions = [], holdSource = false, releaseSource, componentMounted = true;
  page.on('pageerror', error => errors.push(error.message));
  await page.route(url => url.pathname.includes('virtual:dancingai-client'), route => route.fulfill({contentType: 'application/javascript', body: ''}));
  await page.routeWebSocket(url => url.pathname.startsWith(mount), socket => {
    if (new URL(socket.url()).pathname !== mount + 'client') return socket.close();
    socket.onMessage(data => {
      const {id, method, sessionId, params} = JSON.parse(String(data));
      calls.push(method);
      const reply = result => socket.send(JSON.stringify({id, type: 'response', ok: true, result}));
      switch (method) {
        case rpc.serverListSessions: return reply({sessions});
        case rpc.getRuntimeInfo: return reply({protocolVersion, appName: 'Runtime fixture', componentCount: 1,
          capabilities: sessionId === 'a' ? ['component-index', 'hook-state'] : ['component-index']});
        case rpc.getPageSnapshot: return reply({components: [{...component, displayName: 'Sample ' + sessionId}], capturedAt: stamp, truncated: false});
        case rpc.getComponentSource: {
          const send = () => reply({componentId: params.componentId, source: {file: 'fixture-' + sessionId + '.tsx', line: 12}});
          if (holdSource) {releaseSource = send; return;}
          return send();
        }
        case rpc.getComponentState: return reply(componentMounted ? {status: 'found', componentId: component.id,
          snapshot: {componentId: component.id, capturedAt: stamp, hooks: [{index: 0, value: 'fixture-state'}]}, adapterErrors: [], cacheStatus: 'miss'}
          : {status: 'not-found', componentId: component.id});
        default: throw Error('Unexpected online component RPC: ' + method);
      }
    });
  });

  await page.goto(endpoint + 'ui/#/service-inspection?space=' + encodeURIComponent(projectId), {waitUntil: 'domcontentloaded'});
  await expect(page.getByText(/暂无在线文档/)).toBeVisible();
  sessions = documents;
  await page.getByRole('button', {name: '刷新在线文档'}).click();
  const picker = page.getByRole('combobox', {name: '在线文档', exact: true});
  await picker.selectOption('a');
  const a = page.getByRole('button', {name: 'Sample a', exact: true});
  await a.click();
  await expect(page.getByText('fixture-a.tsx:12', {exact: true})).toBeVisible();
  const state = page.getByText('状态', {exact: true});
  await state.click();
  await page.getByRole('button', {name: '读取状态', exact: true}).click();
  await expect(page.getByText(/fixture-state/)).toBeVisible();
  if (exportMaterials) {
    await page.getByLabel('组件身份', {exact:true}).check();
    await page.getByLabel('已读状态', {exact:true}).check();
    await page.getByRole('button', {name:'反馈此组件',exact:true}).click();
    await expect(page.getByText('native-component.json',{exact:true})).toBeVisible();
    const material=await page.evaluate(()=>JSON.parse(atob(window.nativeFixture.draft().conversations[0].comments[0].attachments[0].bytesBase64)));
    assert.deepEqual(material.fields,['identity','state']);
    assert.equal(material.origin.sessionId,'a');
    assert.equal(material.source,undefined);
    assert.equal(material.state.hooks[0].value,'fixture-state');
    await page.getByRole('dialog').getByRole('button',{name:'关闭',exact:true}).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  } else {
    await expect(page.getByText(/只读 · 当前服务未授权/)).toBeVisible();
  }
  componentMounted = false;
  await page.getByRole('button', {name: '刷新状态', exact: true}).click();
  await expect(page.getByText(/原组件已卸载/)).toBeVisible();
  await expect(page.getByText(/fixture-state/)).toHaveCount(0);

  holdSource = true;
  await a.click();
  await expect.poll(() => typeof releaseSource).toBe('function');
  holdSource = false;
  await picker.selectOption('b');
  await page.getByRole('button', {name: 'Sample b', exact: true}).click();
  releaseSource();
  await expect(page.getByText('fixture-b.tsx:12', {exact: true})).toBeVisible();
  await expect(page.getByText('fixture-a.tsx:12', {exact: true})).toHaveCount(0);
  await state.click();
  await expect(page.getByText('此文档未提供组件状态读取。')).toBeVisible();
  await page.setViewportSize({width: 390, height: 844});
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.getByRole('button', {name: '返回在线文档', exact: true}).click();
  await expect(picker).toHaveValue('');
  assert.deepEqual(errors, []);
  assert.equal(calls.filter(method => method === rpc.getComponentState).length, 2);
  console.log((exportMaterials ? 'WB-3 explicit JSON → ProductSubmission passed; ' : '') + 'WB-3 passed: empty list, source, state, unmount, unsupported capability, late source, narrow viewport and return.');
} finally {
  await browser.close();
}
