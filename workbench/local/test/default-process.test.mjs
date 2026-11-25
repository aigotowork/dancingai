/** Normal manifest bin + pinned original producer artifacts → closed copies → public read-only recovery, under a legacy-import denial guard. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn, execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {mkdir, readFile, readdir, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium, expect} from '@playwright/test';
import {openLocalFeedbackClient} from '@dancingai/api/local-feedback';
import {parseWorkbenchLaunch, readWorkbenchConfiguration} from '../dist/focused/configuration.js';
import {closedFocusedFixture} from './closed-fixture.mjs';
const directory = fileURLToPath(new URL('..', import.meta.url)), guard = fileURLToPath(new URL('./deny-legacy.mjs', import.meta.url));
const bin = join(directory, 'dist/main.js');
async function inventory(root) {const rows = []; async function walk(dir) {for (const entry of await readdir(dir, {withFileTypes: true})) {const path = join(dir, entry.name); if(entry.isDirectory()) await walk(path); else rows.push([path.slice(root.length),createHash('sha256').update(await readFile(path)).digest('hex')]);}} await walk(root); return rows.sort();}
function launch(configPath, args = []) {
  const child = spawn(process.execPath, ['--import', guard, bin, '--config', configPath, ...args], {cwd: directory, stdio: ['ignore', 'pipe', 'pipe']});
  const exit = once(child, 'exit'); const lines = [], listeners = new Set(); let error = '';
  child.stderr.on('data', data => {error += data;});
  createInterface({input: child.stdout}).on('line', line => {lines.push(JSON.parse(line)); for(const listener of listeners) listener();});
  const message = status => new Promise((resolve, reject) => {const timer = setTimeout(() => {listeners.delete(check); reject(new Error('No '+status+': '+error));},10000); const check = () => {const found=lines.find(row=>row.status===status); if(found){clearTimeout(timer);listeners.delete(check);resolve(found);}};listeners.add(check);check();});
  return {child, message, async close(signal='SIGTERM') {if(child.exitCode === null && child.signalCode === null) child.kill(signal); const closed=await message('closed');assert.equal(closed.drained,true);assert.equal(closed.transportClosed,true);assert.deepEqual(await exit,[0,null],error);}, async cleanup(){if(child.exitCode === null && child.signalCode === null){child.kill('SIGTERM');const timer=setTimeout(()=>child.kill('SIGKILL'),5000);try{await exit;}finally{clearTimeout(timer);}}}};
}
test('default public entries are inert and configuration never guesses old authority', async t => {
  const inert = execFileSync(process.execPath, ['--import', guard, '--input-type=module', '-e', "const before=['SIGINT','SIGTERM'].map(s=>process.listenerCount(s));for(const name of ['./dist/index.js','./dist/focused/configuration.js','./dist/main.js']) await import(new URL(name, 'file://' + process.cwd() + '/'));if(JSON.stringify(before)!==JSON.stringify(['SIGINT','SIGTERM'].map(s=>process.listenerCount(s))))throw Error('Signal acquired by import');"], {cwd:directory,encoding:'utf8'}); assert.equal(inert,'');
  assert.match(execFileSync(process.execPath,['--import',guard,bin,'--help'],{encoding:'utf8'}),/read-only original history/);
  assert.throws(()=>parseWorkbenchLaunch([],{}),/Select --config/);
  assert.throws(()=>parseWorkbenchLaunch(['--config','/tmp/focused.json','--session','/tmp/original'],{}),/Unknown option/);
  const closed=await closedFocusedFixture(t), old=join(closed.root,'old-config.json');
  await writeFile(old,JSON.stringify({schemaVersion:'icomment.local/1',dataDir:closed.f.storage.dataDir,actor:closed.f.scope.actor}));
  await assert.rejects(readWorkbenchConfiguration(parseWorkbenchLaunch(['--config',old],{})),/Original icomment.local/);
  const ui=join(closed.root,'ui');await mkdir(ui);await writeFile(join(ui,'index.html'),'<!doctype html><title>config only</title>');
  const file=join(closed.root,'focused.json'); await writeFile(file,JSON.stringify({roots:[],history:[],ui,port:32123}));
  const config=await readWorkbenchConfiguration(parseWorkbenchLaunch(['--config',file,'--port','0'],{ICOMMENT_WORKBENCH_PORT:'45678'})); assert.equal(config.port,0); assert.deepEqual(config.roots,[]);
});
test('normal bin reads pinned original unknown/receipt and serves the actual browser without a legacy runtime', {timeout:60000}, async t => {
  const closed=await closedFocusedFixture(t), {f,known,unknown,current,journal}=closed, copied=closed.copy, config=join(closed.root,'focused.json');
  const roots=[closed.originalStore,closed.originalJournal,copied,journal], before=await Promise.all(roots.map(inventory));
  await writeFile(config,JSON.stringify({port:0,ui:join(directory,'ui/dist'),roots:[{directory:current,writable:true}],history:[{sourceId:'original-store',backend:'sqlite',dataDirectory:copied,projectId:f.scope.projectId}],recovery:[{sourceId:'original-actions',directory:journal,target:{backend:'sqlite',dataDir:f.storage.dataDir,...f.scope},historySourceId:'original-store'}]}));
  const running=launch(config);t.after(()=>running.cleanup());const listening=await running.message('listening'), origin=listening.address;
  const sources=await fetch(origin+'/api/feedback-recovery/sources').then(r=>r.json());assert.equal(sources.sources[0].records.value.length,2);
  const readUrl = ref => {const record=sources.sources[0].records.value.find(row=>row.reference===ref);return origin+'/api/feedback-recovery/read?'+new URLSearchParams({instance:sources.instanceId,source:'original-actions',reference:ref,digest:record.digest});};
  const recorded=await fetch(readUrl(known)).then(r=>r.json());assert.equal(recorded.value.provider.state,'recorded');assert.equal(recorded.value.record.inspection.outcome.status,'committed');assert.equal(recorded.value.record.key.clientMutationId,known);
  const missing=await fetch(readUrl(unknown)).then(r=>r.json());assert.equal(missing.value.provider.state,'unknown');assert.equal(missing.value.record.inspection.dispatch,'prepared');
  assert.equal((await fetch(readUrl(known),{method:'POST'})).status,405);
  assert.equal((await fetch(readUrl(known),{headers:{origin:'http://foreign.invalid'}})).status,403);
  assert.equal((await fetch(readUrl(known).replace(sources.instanceId,'foreign'))).status,409);
  assert.equal((await fetch(readUrl(known).replace(/digest=[^&]+/,'digest=foreign'))).status,409);
  assert.equal((await fetch(origin+'/workbench/session')).status,404);
  const connection=await openLocalFeedbackClient({origin,clientOrigin:origin}),client=await connection.bind({rootId:connection.session.roots[0].rootId,directory:'.'});
  const saved=await client.createAnnotation({requestId:'current-normal-bin',target:{kind:'file',ref:'target.txt'},content:'Current normal bin feedback'});assert.equal(saved.state,'saved');await client.revoke({});
  if(process.env.FOCUSED_BROWSER_EVIDENCE){
    const browser=await chromium.launch({executablePath:process.env.CHROME_BIN ?? process.env.PLAYWRIGHT_CHROME_EXECUTABLE,headless:true});
    try {
      const page=await browser.newPage({viewport:{width:1280,height:900}}),requests=[];page.on('request',req=>requests.push({url:req.url(),method:req.method()}));
      await page.goto(origin+'/recovery');
      const retained = {key:'icomment:review-command:original-scope:createReview',raw:JSON.stringify({reference:unknown,input:{title:'Original unsent title'}})};
      await page.evaluate(value=>localStorage.setItem(value.key,value.raw),retained);await page.getByRole('tab',{name:'浏览器原输入'}).click();await page.getByRole('button',{name:'读取本浏览器原输入',exact:true}).click();await page.getByText('localStorage · '+retained.key,{exact:true}).click();await expect(page.getByText(retained.raw,{exact:true})).toBeVisible();assert.equal(await page.evaluate(key=>localStorage.getItem(key),retained.key),retained.raw);
      await page.getByRole('tab',{name:'原操作副本'}).click();
      const knownLink=page.getByRole('link',{name:new RegExp(known)});
      const unknownLink=page.getByRole('link',{name:new RegExp(unknown)});
      const knownHref=await knownLink.getAttribute('href'), unknownHref=await unknownLink.getAttribute('href');
      assert.equal(new URL(knownHref,origin).searchParams.get('source'),'original-actions');
      assert.equal(new URL(knownHref,origin).searchParams.get('reference'),known);
      assert.equal(new URL(knownHref,origin).searchParams.get('digest'),sources.sources[0].records.value.find(row=>row.reference===known).digest);
      assert.equal(new URL(unknownHref,origin).searchParams.get('reference'),unknown);
      await knownLink.click();await expect(page.getByRole('article',{name:'原操作资料'})).toContainText('原副本记录了回执');
      await page.getByText('独立原回执',{exact:true}).click();
      await expect(page.getByRole('region',{name:'原副本回执'})).toContainText(known);
      await page.screenshot({path:join(process.env.FOCUSED_BROWSER_EVIDENCE,'original-intent-known-1280.png'),fullPage:true});
      await page.setViewportSize({width:390,height:844});
      await page.getByRole('button',{name:'返回原操作目录'}).click();
      await unknownLink.click();
      const unknownArticle=page.getByRole('article',{name:'原操作资料'});
      await expect(unknownArticle).toContainText('未记录结果，效果未知');
      await expect(unknownArticle).not.toContainText(known);
      const refreshed=page.waitForRequest(req=>req.url()===readUrl(unknown));
      await page.getByRole('button',{name:'刷新原副本观察'}).click();
      assert.equal((await refreshed).method(),'GET');
      await page.screenshot({path:join(process.env.FOCUSED_BROWSER_EVIDENCE,'original-intent-unknown-390.png')});
      await page.reload();
      await expect(unknownArticle).toContainText('原效果仍未知');
      assert.equal(new URL(page.url()).pathname+new URL(page.url()).search,unknownHref);
      await page.goto(origin+unknownHref.replace(/digest=[^&]+/,'digest=wrong'));
      await expect(page.getByText('原操作暂不可读',{exact:true})).toBeVisible();
      await expect(unknownArticle).toHaveCount(0);
      await page.setViewportSize({width:1280,height:900});
      await page.goto(origin+`/projects/${f.scope.projectId}/review?review=${f.initRequest.initialization.review.reviewId}`);await expect(page.getByRole('link',{name:/original-store/})).toBeVisible();
      await page.goto(origin+'/current?'+new URLSearchParams({workspace:current,address:saved.address}));await expect(page.getByRole('heading',{name:'Current normal bin feedback',exact:true})).toBeVisible();
      await page.route('**/api/focused/session',route=>route.fulfill({status:404,body:'missing'}));const original=`/projects/${f.scope.projectId}/review?review=${f.initRequest.initialization.review.reviewId}`;await page.goto(origin+original);await expect(page.getByText('工作台配置不可用')).toBeVisible();assert.equal(new URL(page.url()).pathname+new URL(page.url()).search,original);assert.equal(requests.some(({url})=>new URL(url).pathname.startsWith('/workbench/')),false);
      assert.ok(requests.filter(({url})=>url.includes('/api/feedback-recovery/')).every(({method})=>method==='GET'));
    } finally {await browser.close();}
  }
  await running.close('SIGINT'); assert.deepEqual(await Promise.all(roots.map(inventory)),before);await assert.rejects(fetch(origin+'/api/focused/session'));
  const restarted=launch(config);t.after(()=>restarted.cleanup());const next=await restarted.message('listening');assert.notEqual(next.instanceId,listening.instanceId);await restarted.close();
});
