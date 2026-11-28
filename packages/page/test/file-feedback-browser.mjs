/** @aiPurpose Exercise actual Runtime selection -> native files -> formal CLI reply -> refreshed page, including narrow rendering and unknown-save recovery. */
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, readFile, rm, cp, symlink, rename, readdir, stat} from 'node:fs/promises';
import {createServer as netServer} from 'node:net';
import {once} from 'node:events';
import {tmpdir} from 'node:os';
import {createRequire} from 'node:module';
import {join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createLocalInspectionBinding} from '../../api/dist/inspection/server/index.js';
import {debugToolsPlugin} from '../../vite-plugin/dist/index.js';
import {installPageControlProbe} from './inspection-ui/control/browser-journey.mjs';
const experienceScenario = process.argv.includes('--experience');
const resourcesScenario = process.argv.includes('--resources');
const repo = fileURLToPath(new URL('../../../', import.meta.url));
const pageDist = resolve(repo, process.env.INSPECTION_PAGE_DIST ?? 'apps/inspection-page/dist');
const cliRoot = resolve(repo, process.env.INSPECTION_PAGE_CLI_ROOT ?? 'hosts/cli');
const cliPackage = JSON.parse(await readFile(join(cliRoot, 'package.json'), 'utf8'));
const cliEntry = resolve(cliRoot, cliPackage.bin.dancingai);
const apiRoot = resolve(repo, process.env.INSPECTION_PAGE_API_ROOT ?? 'apps/api');
const apiPackage = JSON.parse(await readFile(join(apiRoot, 'package.json'), 'utf8'));
const apiClientEntry = resolve(apiRoot, apiPackage.exports['./local-feedback'].import);
const apiNodeEntry = resolve(apiRoot, apiPackage.exports['./local-feedback/node'].import);
const {createLocalFeedbackApplication} = await import(pathToFileURL(apiNodeEntry).href);
const {openLocalFeedbackClient} = await import(pathToFileURL(apiClientEntry).href);
const browserResolution = {dedupe: ['react', 'react-dom'], alias: [{find: /^@harness\/api\/local-feedback$/, replacement: apiClientEntry}]};
const example = join(repo, '.tools/inspection-development/examples/react-basic');
const req = createRequire(join(example, 'package.json'));
const runner = createRequire(join(repo, '.tools/inspection-development/package.json'));
const {chromium, selectors} = runner('@playwright/test');
const {createServer, build} = await import(pathToFileURL(req.resolve('vite')));
const react = req('@vitejs/plugin-react');
const fixture = await mkdtemp(join(repo, 'apps/inspection-page/test/.native-page-'));
const workspace = await mkdtemp(join(tmpdir(), 'ifx-runtime-data-'));
const outputRoot = resolve(repo, process.env.INSPECTION_PAGE_EVIDENCE_ROOT ?? (experienceScenario ? 'products/.controller/inspection-feedback-experience/evidence/runtime' : resourcesScenario ? 'apps/inspection-page/.docs/file-resources-evidence' : 'apps/inspection-page/.docs/file-feedback-evidence'));
const output = join(outputRoot, new Date().toISOString().replaceAll(':', '-'));
await mkdir(output, {recursive: true});
await mkdir(join(fixture, 'src'));
await symlink(join(example, 'node_modules'), join(fixture, 'node_modules'));
const reserve = netServer(); reserve.listen(0, '127.0.0.1'); await once(reserve, 'listening'); const port = reserve.address().port; await new Promise(done => reserve.close(done));
const pageOrigin = `http://127.0.0.1:${port}`;
const inspection = createLocalInspectionBinding({projectId: 'native-page-runtime'});
let host, vite, browser, page, admitted = true;
const errors = [], checkpoints = [];
let cliResources;
const buildInputs=[join(pageDist,'index.js'),join(pageDist,'index.d.ts'),apiClientEntry,apiNodeEntry,cliEntry,'capabilities/inspection/client/dist/index.js'];
await writeFile(join(output,'build.json'),JSON.stringify({apiRoot,cliRoot,pageDist,node:process.version,inputs:await Promise.all(buildInputs.map(async input=>{const path=resolve(repo,input), info=await stat(path);return {path,bytes:info.size,modifiedAt:info.mtime.toISOString()};}))},null,2));
await selectors.register('filepage', () => ({query(_root, selector) {return globalThis.inspectionClosedRoots?.find(root => root.querySelector('.dv-shell'))?.querySelector(selector) ?? null;}, queryAll(_root, selector) {return [...(globalThis.inspectionClosedRoots?.find(root => root.querySelector('.dv-shell'))?.querySelectorAll(selector) ?? [])];}}));
const cli = (...args) => {const result=spawnSync(process.execPath,[cliEntry,'file',...args,'--workspace',workspace],{encoding:'utf8'}); if(result.status!==0 && !(args[0]==='get' && result.status===2 && result.stdout.includes('(valid)'))) throw new Error(`CLI ${args[0]} exited ${result.status}: ${result.stdout?.slice(-5000)} ${result.stderr}`); return result.stdout;};
try {
  host = await createLocalFeedbackApplication({roots: [{directory: workspace, label: '页面测试目录', pageOrigins: [pageOrigin], admitDocument: () => admitted}], runtimeOrigins: [pageOrigin], pageClientOrigins: [pageOrigin], inspection: {...inspection, listSessions: () => inspection.inspection.listSessions(), listRuntimePages: () => inspection.inspection.listRuntimePages()}});
  const apiOrigin = await host.start();
  await writeFile(join(fixture, 'index.html'), '<html lang="zh"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>订单页面</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>');
  await writeFile(join(fixture, 'src/main.tsx'), 'import React from "react"; import {createRoot} from "react-dom/client"; import {App} from "./App"; createRoot(document.getElementById("root")!).render(<App/>);');
  await writeFile(join(fixture, 'src/App.tsx'), `import {useState} from 'react'; function OrderCard(){const [count,setCount]=useState(0); return <article style={{padding:24,border:'1px solid #ccd6ea',background:'white',width:280,borderRadius:12}}><h2>今日订单</h2><p>金额与订单编号需要对齐</p><button onClick={()=>setCount(count+1)}>处理订单 {count}</button></article>;} export function App(){return <main style={{fontFamily:'system-ui',padding:36,minHeight:'100vh',background:'#f4f7fc'}}><h1>订单工作台</h1><p>文件原生反馈验证页面</p><OrderCard/></main>;}`);
  await writeFile(join(fixture, 'src/screenshot.ts'), `import capture from ${JSON.stringify(join(pageDist, 'screenshot-provider.js'))}; export default request => globalThis.nativeMissingImage ? {status:'unavailable',code:'capture-unsupported'} : capture(request);`);
  await writeFile(join(fixture, 'src/page-host.ts'), `import {mountInspectionPage} from ${JSON.stringify(join(pageDist, 'index.js'))};
import {openLocalFeedbackClient} from ${JSON.stringify(apiClientEntry)};
export default function(bridge, options){ let live=true,mount,client; const listeners=new Set(); const originalUrl=location.href;
const element=document.createElement('div'); document.body.append(element);
const current=()=>live&&location.href===originalUrl; globalThis.nativeWithdraw=()=>{live=false;for(const listener of listeners)listener();}; const ready=(async()=>{const connection=await openLocalFeedbackClient({origin:${JSON.stringify(apiOrigin)}}); const root=connection.session.roots[0]; client=await connection.bind({rootId:root.rootId,directory:'.',document:{documentId:crypto.randomUUID(),url:originalUrl}}); if(!current()){await client.revoke({});return;} mount=mountInspectionPage(bridge,{...options,parent:element,inspectionClientUrl:${JSON.stringify(apiOrigin.replace('http:', 'ws:') + '/client')},fileFeedback:{client,root,isCurrent:current,onOpenFeedback(address){globalThis.nativeContinuation=address;},subscribe(listener){listeners.add(listener);return ()=>listeners.delete(listener);}}}); globalThis.nativePageMount=mount; await mount.ready;})();
return {element,ready,open(){mount?.open()},dispose(){live=false;for(const listener of listeners)listener();void client?.revoke({}).catch(()=>{});mount?.dispose();element.remove();listeners.clear();}};}`);
  process.env.DANCINGAI_E2E_INSTALLATION_ORACLE = '1';
  vite = await createServer({root: fixture, configFile: false, cacheDir: join(fixture, '.cache/node_modules/.vite'), logLevel: 'error', resolve: browserResolution, optimizeDeps: {include: ['react', 'react-dom/client']}, plugins: [react(), debugToolsPlugin({projectId:'native-page-runtime', serverUrl: apiOrigin.replace('http:', 'ws:') + '/runtime', reviewPageHostEntry:'/src/page-host.ts', screenshotProviderEntry:'/src/screenshot.ts'})], server: {watch:{ignored:[workspace+'/**']},host:'127.0.0.1', port, strictPort:true, fs: {allow:[repo,apiRoot]}}});
  await vite.listen();
  browser = await chromium.launch({headless:true, executablePath:process.env.PLAYWRIGHT_CHROME_EXECUTABLE ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
  page = await browser.newPage({viewport:{width:1440,height:1000}});
  page.on('pageerror', error => errors.push(error.stack));
  let initialSaveRequests = 0;
  page.on('request', request => {if(request.url() === apiOrigin+'/api/v1/local-feedback/rpc' && request.postDataJSON()?.method === 'save') initialSaveRequests++;});
  await page.context().addInitScript(()=>{const create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL);globalThis.nativeObjectUrls=new Set();URL.createObjectURL=value=>{const url=create(value);globalThis.nativeObjectUrls.add(url);return url;};URL.revokeObjectURL=url=>{globalThis.nativeObjectUrls.delete(url);return revoke(url);};});
  await installPageControlProbe(page);
  const v = css => page.locator(`filepage=${css}`);
  const button = label => v('button').filter({visible:true}).filter({hasText:new RegExp(`^${label}$`)});
  async function checkpoint(name) {await page.screenshot({path:join(output, name+'.png')}); const semantics=await v('.dv-shell').evaluate(node=>({text:node.innerText, width:node.clientWidth, scrollWidth:node.scrollWidth, state:globalThis.nativePageMount?.controller.getSnapshot(),controls:[...node.querySelectorAll('button,input,textarea')].map(el=>({role:el.tagName,label:el.getAttribute('aria-label')??el.textContent,disabled:el.disabled}))})); await writeFile(join(output,name+'.json'),JSON.stringify(semantics,null,2)); await writeFile(join(output,name+'.aria.yml'),await v('.dv-shell').ariaSnapshot()); checkpoints.push(name);}
  await page.goto(pageOrigin+'/?dancingai=true');
  await v('.dv-shell').waitFor();
  if (experienceScenario) {
    assert.equal(await v('textarea[aria-label="反馈正文"]').isVisible(), false, 'fresh mount keeps page as stage');
    assert.equal(await page.locator('[data-dancingai-page-tools]').evaluate(node=>node.shadowRoot?.mode), 'open', 'isolated shadow exposed to automation');
    await page.addStyleTag({content:'button{color:rgb(255,0,255)!important;font-size:37px!important} textarea{display:none!important}'});
    await page.evaluate(()=>{document.body.tabIndex=-1;document.body.focus();globalThis.businessKeys=[];document.addEventListener('keydown',event=>{if(!event.defaultPrevented)globalThis.businessKeys.push(event.key);});});
    await page.keyboard.press('s'); await page.keyboard.press('f');
    assert.equal(await v('.dv-selection-note').count(),0,'business shortcuts do not select');
    assert.deepEqual(await page.evaluate(()=>globalThis.businessKeys),['s','f']);
    await checkpoint('00-quiet-entry');
    await page.getByRole('button',{name:'处理订单 0'}).click();
    await page.getByRole('button',{name:'处理订单 1'}).waitFor();
  }
  await v('button[aria-label="展开面板"]').click();
  await v('textarea[aria-label="反馈正文"]').waitFor();
  if (experienceScenario) {
    assert.notEqual(await v('button').first().evaluate(node=>getComputedStyle(node).color),'rgb(255, 0, 255)','page CSS excluded');
    await v('textarea[aria-label="反馈正文"]').fill('点选取消仍保留的正文');
    await button('改选对象').click(); await v('.dv-selection-note').waitFor();
    await page.keyboard.press('Escape'); await v('.dv-selection-note').waitFor({state:'detached'});
    assert.equal(await v('textarea[aria-label="反馈正文"]').inputValue(),'点选取消仍保留的正文');
    assert.equal(await v('.dv-brand').evaluate(node=>node.getRootNode().activeElement===node),true,'cancel returns focus');
    await v('button[aria-label="收起面板"]').click();
    await v('button[aria-label="展开面板"]').click();
    assert.equal(await v('textarea[aria-label="反馈正文"]').inputValue(),'点选取消仍保留的正文');
    await button('整个页面').click();
    await v('textarea[aria-label="反馈正文"]').fill('');
    await v('.dv-toolbar [aria-label="关闭"]').click();
    await v('dialog[open]').waitFor();
    await page.keyboard.press('Tab');
    assert.equal(await v('dialog').evaluate(node=>node.contains(node.getRootNode().activeElement)),true,'native dialog contains keyboard focus');
    await page.keyboard.press('Escape'); await v('dialog[open]').waitFor({state:'detached'});
    assert.equal(await v('.dv-brand').evaluate(node=>node.getRootNode().activeElement===node),true,'dialog restores focus');
    await checkpoint('00b-cancel-draft');
  }
  await button('改选对象').click();
  await v('.dv-selection-note').waitFor();
  await page.getByRole('button',{name:experienceScenario ? '处理订单 1' : '处理订单 0'}).click();
  await v('.dv-selection-note').waitFor({state:'detached'});
  if (experienceScenario) {
    await page.getByRole('button',{name:'处理订单 1'}).waitFor();
    assert.equal(await v('textarea[aria-label="反馈正文"]').evaluate(node=>node.getRootNode().activeElement===node),true,'selection focuses editor');
    await button('调查').click(); await v('.dv-section h2').filter({hasText:'对象详情'}).waitFor();
    await checkpoint('00c-live-investigation'); await button('反馈').click();
  }
  if (experienceScenario) {
    // Reposition the business object itself, then pick against its actual new geometry.
    await page.locator('article').evaluate(node=>{node.style.marginLeft='980px';});
    await button('改选对象').click(); await v('.dv-selection-note').waitFor();
    await page.getByRole('button',{name:'处理订单 1'}).click(); await v('.dv-selection-note').waitFor({state:'detached'});
    const selected=await page.evaluate(()=>globalThis.nativePageMount.controller.getSnapshot().selection.selectionId);
    await button('面板可能遮住对象，移到另一侧').click();
    const panel=await v('.dv-shell').boundingBox(), target=await page.locator('article').boundingBox();
    assert(panel.x+panel.width<=target.x || panel.x>=target.x+target.width,'explicit side shift uncovers actual target');
    assert.equal(await page.evaluate(()=>globalThis.nativePageMount.controller.getSnapshot().selection.selectionId),selected);
    await button('面板可能遮住对象，移到另一侧').waitFor({state:'detached'});
    await checkpoint('00d-uncovered-target');
    await page.locator('article').evaluate(node=>{node.style.marginLeft='';});
    await button('改选对象').click(); await v('.dv-selection-note').waitFor();
    await page.getByRole('button',{name:'处理订单 1'}).click(); await v('.dv-selection-note').waitFor({state:'detached'});
    await button('面板可能遮住对象，移到另一侧').click();
  }
  if (resourcesScenario) {assert(await button('提交反馈').isDisabled(), 'untouched draft stays blocked despite automatic screenshots'); await checkpoint('00-empty-blocked');}
  else await v('textarea[aria-label="反馈正文"]').fill('订单金额的对齐不一致，请保留现场并核对。');
  const referenceBytes=await page.locator('article').screenshot();
  await writeFile(join(output,'reference-original.png'),referenceBytes);
  await v('input[type=file]').setInputFiles({name:'reference.png',mimeType:'image/png',buffer:referenceBytes});
  await v('[data-reference-images] img').first().waitFor();
  await checkpoint('01-selected-draft');
  const connection=await openLocalFeedbackClient({origin:apiOrigin,clientOrigin:pageOrigin});
  const reader=await connection.bind({rootId:connection.session.roots[0].rootId,directory:'.'});
  const filesBeforeCopy=(await readdir(workspace,{recursive:true})).sort();
  await page.context().grantPermissions(['clipboard-read','clipboard-write']);
  await button('采集现场并复制给 Agent').click();
  await v('[role="status"]').filter({hasText:'已复制，可直接粘贴'}).waitFor({timeout:45000});
  const directText=await v('textarea[aria-label="Agent 上下文"]').inputValue();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),directText);
  assert.match(directText,/# 页面问题上下文/); assert.match(directText,/OrderCard/); assert.match(directText,/App\.tsx/);
  if(!resourcesScenario) assert.match(directText,/订单金额的对齐不一致/);
  assert(!directText.includes('dancingai file get'),'direct context does not require a CLI');
  const directImages=await v('[aria-label="单独附加图片"] a').count(); assert(directImages>0,'captured images can be separately attached');
  await writeFile(join(output,'direct-context.txt'),directText);
  await v('textarea[aria-label="Agent 上下文"]').scrollIntoViewIfNeeded();
  await checkpoint('01a-direct-copy');
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw new Error('explicit acceptance denial');}}}));
  await button('仅复制文字与对象').click();
  await v('[role="status"]').filter({hasText:'手动复制全文'}).waitFor();
  const manualText=await v('textarea[aria-label="Agent 上下文"]').inputValue();
  await button('选择全文').click();
  assert.equal(await v('textarea[aria-label="Agent 上下文"]').evaluate(node=>node.selectionEnd-node.selectionStart),manualText.length);
  assert.match(manualText,/OrderCard/);
  assert.equal(initialSaveRequests,0,'direct copy sends no save');
  assert.deepEqual((await readdir(workspace,{recursive:true})).sort(),filesBeforeCopy,'copy writes no files');
  const beforeSave=await reader.list({scope:'directory',limit:100}); assert.equal(beforeSave.items.length,0,'copy creates no file records');
  const directSession=inspection.inspection.listSessions()[0];
  const directIssues=await inspection.inspection.listIssues({projectId:directSession.projectId,sessionId:directSession.id},{limit:100});
  assert.equal(directIssues.issues.length,0,'copy creates no Inspection Issue');
  const directCopy={clipboardMatchesVisibleText:true,manualSelection:true,capturedImages:directImages,saveRequests:initialSaveRequests,filesUnchanged:true,records:beforeSave.items.length,issues:directIssues.issues.length};
  await writeFile(join(output,'direct-copy.json'),JSON.stringify(directCopy,null,2));
  await checkpoint('01b-manual-copy');
  await page.evaluate(()=>{delete navigator.clipboard;});
  await button('提交反馈').click();
  await v('.dv-file-result h2').filter({hasText:'反馈已保存'}).waitFor({timeout:45000});
  await checkpoint('02-saved');
  await button('复制给 Agent').click();
  const command=await v('textarea[aria-label="Agent 读取命令"]').inputValue();
  assert.match(command,/dancingai file get --storage files --workspace/);
  await v('[role="status"]').filter({hasText:'读取命令已复制'}).waitFor();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),command);
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw new Error('explicit acceptance denial');}}}));
  await button('复制给 Agent').click();
  await v('[role="status"]').filter({hasText:'无法访问剪贴板，请手动复制'}).waitFor();
  await v('textarea[aria-label="Agent 读取命令"]').focus();
  assert.equal(await v('textarea[aria-label="Agent 读取命令"]').evaluate(node=>node.selectionEnd-node.selectionStart),command.length);
  assert.equal(initialSaveRequests,1,'copying retained handoff never resaves');
  await checkpoint('02a-saved-manual-copy');
  await page.evaluate(()=>{delete navigator.clipboard;});
  const address=await v('.dv-file-result .dv-code').innerText();
  if(experienceScenario){await button('在 Workbench 继续').click(); assert.equal(await page.evaluate(()=>globalThis.nativeContinuation),address);}
  assert.match(address,/#comments\/c100$/);
  const original=cli('get',address,'--format','text'); if (!resourcesScenario) assert.match(original,/订单金额/); await writeFile(join(output,'cli-read.txt'),original);
  const saved=await reader.materials({address}); assert.equal(saved.observation.selection.target.type,'component');
  const attachments=await reader.resources({address}); assert(attachments.ok);
  assert(attachments.value.items.some(item=>item.resource?.record.metadata.mediaType?.startsWith('image/')),'real screenshot saved');
  if(resourcesScenario){const discussion=await reader.discussion({address}); assert.equal(discussion.record.items[0].record.content,''); const ref=attachments.value.items.find(item=>item.resource?.record.metadata.name==='reference.png').resource; assert.deepEqual(await readFile(join(workspace,ref.location.file)),referenceBytes);}
  const session=inspection.inspection.listSessions()[0];
  const issues=await inspection.inspection.listIssues({projectId:session.projectId,sessionId:session.id},{limit:100});
  assert.equal(issues.issues.length,0,'file submission creates no Inspection Issue');
  await writeFile(join(output,'saved.json'),JSON.stringify({address,command,saved,attachments,issues},null,2));
  await button('查看目录反馈').click();
  await v('section[aria-label="目录反馈"]').filter({hasText:'原意见与当前讨论'}).waitFor();
  await v('.dv-resource').filter({hasText:'对象画面'}).locator('button').click();
  await v('section[aria-label="目录反馈"] img').first().waitFor();
  await checkpoint('03-original-material');
  // Close the actual page, then use formal CLI with no original Runtime online.
  await page.close();
  if(resourcesScenario){
    const file=join(fixture,'agent-report.bin'), picture=join(fixture,'agent-review.png');
    const bytes=Buffer.from([0,255,1,2,3,128,7]); await writeFile(file,bytes); await writeFile(picture,referenceBytes);
    const binary=JSON.parse(cli('resource','import',file,'--media-type','application/octet-stream','--format','json')).result;
    const image=JSON.parse(cli('resource','import',picture,'--media-type','image/png','--format','json')).result;
    assert(binary.ok); assert(image.ok);
    const attached=JSON.parse(cli('resource','attach',address,binary.value.address,'--format','json')).result; assert(attached.result.ok);
    const reply=JSON.parse(cli('reply',address,'--attach',image.value.address,'--format','json')).result; assert(reply.steps[0].result.ok);
    const exportPath=join(fixture,'exported.bin'); const exported=JSON.parse(cli('resource','export',binary.value.address,'--output',exportPath,'--format','json')).result; assert(exported.output.ok); assert.deepEqual(await readFile(exportPath),bytes);
    cliResources={binary,image,attached,reply,exported}; await writeFile(join(output,'cli-resources.json'),JSON.stringify(cliResources,null,2));
  }
  const replyFile=join(fixture,'reply.txt'); await writeFile(replyFile,'Agent 已核对并修复金额对齐，请人工验证。');
  cli('reply',address,'--body-file',replyFile);
  page=await browser.newPage({viewport:{width:390,height:844}}); page.on('pageerror', error=>errors.push(error.stack)); await installPageControlProbe(page);
  await page.addInitScript(()=>{const create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL);globalThis.nativeObjectUrls=new Set();URL.createObjectURL=value=>{const url=create(value);globalThis.nativeObjectUrls.add(url);return url;};URL.revokeObjectURL=url=>{globalThis.nativeObjectUrls.delete(url);return revoke(url);};});
  await page.goto(pageOrigin+'/?dancingai=true'); await v('button[aria-label="展开面板"]').click(); await v('textarea[aria-label="反馈正文"]').waitFor();
  await button('回看').click(); await v('.dv-history-item').filter({hasText:resourcesScenario ? 'c100' : '订单金额'}).click();
  await v('section[aria-label="目录反馈"]').filter({hasText:'Agent 已核对并修复金额对齐'}).waitFor();
  await checkpoint('04-reopened-cli-reply-mobile');
  if(resourcesScenario){
    const binary=v('.dv-resource[aria-label="附件 agent-report.bin"]'), image=v('.dv-resource[aria-label="附件 agent-review.png"]');
    await binary.waitFor(); await image.waitFor();
    assert.equal(await binary.locator('a').count(),0,'list does not fetch bytes');
    await binary.locator('button').click(); await binary.locator('a[download="agent-report.bin"]').waitFor(); assert.equal(await binary.locator('img').count(),0);
    await binary.scrollIntoViewIfNeeded(); await checkpoint('04a-cli-general-file');
    await image.locator('button').click(); await image.locator('img').waitFor(); await image.scrollIntoViewIfNeeded(); await checkpoint('04b-cli-image-reply');
    const file=join(workspace,cliResources.image.value.location.file); await rename(file,file+'.missing');
    await image.locator('button').click(); await image.locator('[role="alert"]').waitFor(); assert.equal(await image.locator('img').count(),0); assert.equal(await image.locator('a').count(),0);
    await checkpoint('04c-missing-image'); await rename(file+'.missing',file);
    await button('刷新回复索引').click(); await image.waitFor(); await image.locator('button').click(); await image.locator('img').waitFor();
  }

  await writeFile(replyFile,'Agent 第二次回复：已补充窄屏检查。'); cli('reply',address,'--body-file',replyFile);
  await button('刷新回复索引').click(); await v('section[aria-label="目录反馈"]').filter({hasText:'Agent 第二次回复'}).waitFor();
  await page.setViewportSize({width:320,height:740});
  const geometry=await v('.dv-shell').boundingBox(); assert(geometry.x>=0&&geometry.width<=320);
  await checkpoint('05-narrow');
  await v('.dv-pre').filter({hasText:'Agent 第二次回复'}).scrollIntoViewIfNeeded(); await checkpoint('05b-narrow-reply');
  const overflow=await v('.dv-body').evaluate(node=>({width:node.clientWidth,scroll:node.scrollWidth})); assert(overflow.scroll<=overflow.width,'narrow content has no horizontal overflow');
  // Current direct file edits are observed, and deleted identity is not guessed.
  const file=address.split('#')[0], body=await readFile(join(workspace,file),'utf8');
  if (!resourcesScenario) {
  await writeFile(join(workspace,file),body.replace('订单金额的对齐不一致','人工改文件后的意见'));
  await button('刷新回复索引').click(); await v('section[aria-label="目录反馈"]').filter({hasText:'人工改文件后的意见'}).waitFor();
  await checkpoint('06-file-edit');
  }
  await rename(join(workspace,file),join(workspace,file+'.moved')); await button('刷新回复索引').click(); await v('section[aria-label="目录反馈"]').filter({hasText:'原地址未读取到'}).waitFor(); await checkpoint('06b-missing-address'); await rename(join(workspace,file+'.moved'),join(workspace,file));
  await page.setViewportSize({width:1440,height:1000}); await button('反馈').click();
  await button('框选区域').click(); await v('.dv-selection-note').waitFor();
  await page.mouse.move(50,140); await page.mouse.down(); await page.mouse.move(360,330,{steps:6}); await page.mouse.up();
  await v('.dv-selection-note').waitFor({state:'detached'});
  await v('textarea[aria-label="反馈正文"]').fill('区域保存的响应未知时，不应重发。');
  admitted=false; await button('提交反馈').click(); await v('[role="alert"]').filter({hasText:'正文已保留'}).waitFor({timeout:45000}); assert.equal(await v('textarea[aria-label="反馈正文"]').inputValue(),'区域保存的响应未知时，不应重发。'); await v('[role="alert"]').filter({hasText:'正文已保留'}).scrollIntoViewIfNeeded(); await checkpoint('06c-refused-draft'); admitted=true;
  await page.reload(); await v('textarea[aria-label="反馈正文"]').waitFor(); assert.equal(await v('textarea[aria-label="反馈正文"]').inputValue(),'区域保存的响应未知时，不应重发。');
  await button('框选区域').click(); await v('.dv-selection-note').waitFor(); await page.mouse.move(50,140); await page.mouse.down(); await page.mouse.move(360,330,{steps:6}); await page.mouse.up(); await v('.dv-selection-note').waitFor({state:'detached'});
  let saveCount=0,lostReply;
  await page.route(apiOrigin+'/api/v1/local-feedback/rpc',async route=>{const payload=route.request().postDataJSON(); if(payload.method==='save'){saveCount++; lostReply=await (await route.fetch()).json(); await route.abort('failed');} else await route.continue();});
  await button('提交反馈').click(); await v('.dv-file-result h2').filter({hasText:'保存结果待核对'}).waitFor({timeout:45000});
  await checkpoint('07-unknown');
  await page.reload(); await v('.dv-file-result h2').filter({hasText:'保存结果待核对'}).waitFor();
  assert.equal(lostReply?.result.state,'saved',JSON.stringify(lostReply)); assert.equal(saveCount,1); assert.equal(await button('提交反馈').count(),0);
  const records=await reader.list({scope:'directory',limit:100}); assert.equal(records.items.filter(item=>item.kind==='summary'&&item.schema==='feedback-annotation').length,2);
  await checkpoint('08-unknown-after-reload');
  // Exercise a real producer-declared capture gap while the file API still saves the page comment.
  await page.unroute(apiOrigin+'/api/v1/local-feedback/rpc'); await button('已核对，开始新草稿').click();
  await page.evaluate(()=>{globalThis.nativeMissingImage=true;});
  await v('textarea[aria-label="反馈正文"]').fill('没有图片时仍保存整页意见，并说明材料缺口。'); await button('提交反馈').click();
  await v('.dv-file-result h2').filter({hasText:'反馈已保存'}).waitFor({timeout:45000});
  const partialAddress=await v('.dv-file-result .dv-code').innerText(), partial=await reader.materials({address:partialAddress});
  assert.equal(partial.observation.selection.target.type,'page'); assert(partial.gaps.length>0); const partialAttachments=await reader.resources({address:partialAddress}); assert(partialAttachments.ok);
  await v('.dv-file-result .dv-warning').first().scrollIntoViewIfNeeded(); await checkpoint('09-partial-without-image');
  await writeFile(join(output,'partial.json'),JSON.stringify({address:partialAddress,partial,partialAttachments,producer:'fixture screenshot provider explicitly returns capture-unsupported'},null,2));
  if(resourcesScenario){
    await button('查看目录反馈').click(); await v('.dv-resource').first().waitFor();
    await v('.dv-resource button').first().click(); await v('.dv-resource a').first().waitFor();
    assert(await page.evaluate(()=>globalThis.nativeObjectUrls.size)>0);
    await page.evaluate(()=>globalThis.nativeWithdraw());
    await v('section[aria-label="目录反馈"]').filter({hasText:'原目录连接已撤销'}).waitFor();
    assert.equal(await page.evaluate(()=>globalThis.nativeObjectUrls.size),0); await checkpoint('10-revoked-bytes-released');
  }
  if (experienceScenario) {
    await page.evaluate(()=>globalThis.nativePageMount.dispose());
    assert.equal(await page.locator('[data-dancingai-page-tools]').count(),0);
    assert.equal(await page.evaluate(()=>globalThis.inspectionClosedRoots.reduce((count,root)=>count+root.querySelectorAll('[data-hui-styles],.dv-shell').length,0)),0,'owned roots and styles released');
    assert.equal(await page.evaluate(()=>globalThis.nativeObjectUrls.size),0);
    await page.getByRole('button',{name:'处理订单 0'}).click();
    await page.getByRole('button',{name:'处理订单 1'}).waitFor();
    await page.reload(); await v('.dv-shell').waitFor();
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide')));
    await page.locator('[data-dancingai-page-tools]').waitFor({state:'detached'});
    await page.getByRole('button',{name:'处理订单 0'}).click(); await page.getByRole('button',{name:'处理订单 1'}).waitFor();
    const production=join(fixture,'production');
    await build({root:fixture,configFile:false,logLevel:'error',resolve:browserResolution,plugins:[react(),debugToolsPlugin({projectId:'native-page-runtime',serverUrl:apiOrigin.replace('http:','ws:')+'/runtime',reviewPageHostEntry:'/src/page-host.ts'})],build:{outDir:production}});
    const js=(await readdir(join(production,'assets'))).filter(name=>name.endsWith('.js'));
    const bundles=(await Promise.all(js.map(name=>readFile(join(production,'assets',name),'utf8')))).join('');
    assert(!bundles.includes('dv-shell')&&!bundles.includes('harness:page-tools')&&!bundles.includes('local-feedback/rpc'),'production excludes optional page UI');
    await writeFile(join(output,'lifecycle-production.json'),JSON.stringify({disposedOwnedDOM:true,styleLeaseReleased:true,objectUrlsReleased:true,pagehideClosed:true,businessPageUsable:true,productionAssets:js},null,2));
  }
  await cp(workspace,join(output,'files'),{recursive:true});
  assert.deepEqual(errors,[]);
  await writeFile(join(output,'result.json'),JSON.stringify({passed:true,resourcesScenario,experienceScenario,apiRoot,cliRoot,pageDist,apiOrigin,pageOrigin,checkedAt:new Date().toISOString(),checkpoints,address,directCopy,savedHandoff:{clipboardMatchesCommand:true,manualSelection:true,initialSaveRequests},saveCount,errors,limits:['Disposable Chrome, no installed user profile','No Journey Context in this scenario','Service restart covered by API owner; this scenario closes/reopens page']},null,2));
  console.log(JSON.stringify({passed:true,output,checkpoints},null,2));
} catch(error) {await cp(workspace,join(output,'failed-files'),{recursive:true}).catch(()=>{});await writeFile(join(output,'error.txt'),String(error));if(page&&!page.isClosed()){await page.screenshot({path:join(output,'failure.png')}).catch(()=>{});await writeFile(join(output,'failure.txt'),await page.evaluate(()=>globalThis.inspectionClosedRoots?.map(root=>root.textContent).join('\n')??document.body.innerText).catch(()=>''));} console.error({output,errors});throw error;}
finally {await browser?.close();await vite?.close();if(host){await host.close();await host.whenClosed();}await rm(fixture,{recursive:true,force:true});await rm(workspace,{recursive:true,force:true});await writeFile(join(output,'cleanup.json'),JSON.stringify({closedAt:new Date().toISOString(),browserClosed:!browser?.isConnected(),viteClosed:true,apiDrained:true,fixtureRemoved:fixture},null,2));}
