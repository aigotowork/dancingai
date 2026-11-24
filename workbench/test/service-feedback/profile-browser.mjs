/** Paired baseline/candidate browser timings against one frozen, synthetic files workload.
 * Usage: node …/profile-browser.mjs FIXTURE_DIR BASELINE_ASSETS CANDIDATE_ASSETS NEW_REPORT [PAIRS=12]
 */
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {cp, mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {loadavg, tmpdir} from 'node:os';
import {dirname, isAbsolute, join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {chromium, expect} from '@playwright/test';

const readOperations = new Set(['discovery','list','conversations','conversation-members','feedback-subject','feedback-discussion','feedback','conversation','attachments']);
const entry = fileURLToPath(import.meta.url);

async function serve(root, assets, spaceId, runtime) {
  // The parent copies the known fixture for each test and owns every listener/process.
  if (!process.send || !root.startsWith(tmpdir() + '/workbench-files-browser-')) throw Error('Use the isolated benchmark caller');
  const {createInspectionServiceBinding} = runtime
    ? await import(pathToFileURL(join(runtime,'packages/api/dist/hosted/binding/index.mjs')).href)
    : await import('@dancingai/api/binding');
  let binding;
  const server = createServer(async (request,response) => {
    const path = new URL(request.url, 'http://127.0.0.1').pathname;
    if (request.method !== 'GET' && request.method !== 'HEAD' &&
      (request.method !== 'POST' || !path.startsWith('/dancingai/api/v1/feedback-service/') || !readOperations.has(path.split('/').at(-1)))) {
      response.writeHead(405).end(); return;
    }
    try {if (!await binding?.handleRequest(request,response)) response.writeHead(404).end();}
    catch(error) {console.error(error); if (!response.headersSent) response.writeHead(500); response.end();}
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const ownership = {id:spaceId,name:'Synthetic Files Profile'};
  try {
    binding = await createInspectionServiceBinding({mount:{publicOrigin:origin,basePath:'/dancingai/'},server:ownership,
      feedback:{kind:'owned',input:{cwd:root,workspaceRoot:root,configFile:false,storage:{kind:'files'},
        query:{index:'memory',sourceCache:'off'}},space:{...ownership,directory:'annotations'}},
      access:{mode:'public',authenticate:()=>({id:'files-profile-reader'}),authorize:()=>({read:true,create:false,reply:false,setStatus:false})},
      workbench:{kind:'directory',directory:assets}});
    process.send({ui:origin+'/dancingai/ui/'});
    await once(process,'disconnect');
  } finally {
    server.close();
    server.closeAllConnections();
    await binding?.close();
  }
}

async function pressure() {
  const files = await Promise.all(['cpu','memory','io'].map(resource=>readFile('/proc/pressure/'+resource,'utf8').catch(()=>undefined)));
  return {load:loadavg(),cpu:files[0],memory:files[1],io:files[2]};
}

async function sample(browser, ui, {paths, replyIds, missing}, scenario) {
  const page = await browser.newPage({viewport:{width:1440,height:1000}});
  const failures = [];
  const received = new Map();
  page.on('pageerror',error=>failures.push(error.message));
  page.on('response', response => {
    const path = new URL(response.url()).pathname;
    const operation = path.split('/').at(-1);
    if (path.includes('/api/v1/feedback-service/') && ['conversation-members','feedback-discussion'].includes(operation)) received.set(operation,response);
  });
  await page.addInitScript(()=>{
    const marks = {start:0};
    window.workbenchReadMarks = marks;
    const visible = element => element?.checkVisibility();
    new MutationObserver(()=>{
      const queue = document.querySelector('.queue-scroll button:not(:disabled)');
      const subject = document.querySelector('[data-ui-block="feedback-subject"] h2');
      if (marks.queue===undefined && visible(queue)) marks.queue=performance.now()-marks.start;
      if (marks.subject===undefined && visible(subject)) marks.subject=performance.now()-marks.start;
      const replies = [...document.querySelectorAll('.discussion .comment')];
      if (marks.discussion===undefined && replies.length===8 && replies.every(visible)) marks.discussion=performance.now()-marks.start;
    }).observe(document,{subtree:true,childList:true,attributes:true,characterData:true});
  });
  const heading = page.getByRole('heading',{name:'Synthetic feedback 00',exact:true});
  const detailReady = async () => {
    await heading.waitFor({timeout:30000});
    await expect(page.locator('.discussion .comment')).toHaveCount(8,{timeout:30000});
    await expect(page.getByText('讨论未完整读取',{exact:true})).toBeVisible();
  };
  async function results(detail, warm = false) {
    assert.deepEqual(failures,[]);
    const result = await page.evaluate(()=>{
      const {start,...marks} = window.workbenchReadMarks;
      const requests = performance.getEntriesByType('resource').filter(entry=>entry.startTime>=start && entry.name.includes('/api/v1/feedback-service/'))
        .map(entry=>({operation:new URL(entry.name).pathname.split('/').at(-1),start:entry.startTime-start,elapsed:entry.duration,
          firstByte:entry.responseStart-entry.startTime,bytes:entry.decodedBodySize}));
      return {marks,requests};
    });
    if (detail) {
      assert.ok(result.marks.subject>=0 && result.marks.discussion>=result.marks.subject,result.marks);
      const staged = ['conversation-members','feedback-subject','feedback-discussion'];
      assert.deepEqual(result.requests.filter(row=>[...staged,'feedback','conversation'].includes(row.operation)).map(row=>row.operation),staged);
      const {value} = await received.get('conversation-members').json();
      const unresolved = value.members.items.find(item=>item.ref===missing);
      assert.equal(unresolved?.read.state,'unavailable');
      assert.equal(unresolved.relation.resolution,'missing');
      const {responses} = await received.get('feedback-discussion').json();
      assert.equal(responses.coverage.complete,false);
      assert.deepEqual(responses.items.map(item=>[item.address,item.read.state]),replyIds.map(id=>[id,'valid']));
      if (warm) delete result.marks.queue; // This already visible queue was never timed on the second navigation.
    } else {
      assert.ok(result.marks.queue>=0,result.marks);
      const expected = scenario==='annotations'?'list':'conversations';
      assert.deepEqual(result.requests.filter(row=>row.operation!=='discovery').map(row=>row.operation),[expected]);
    }
    return result;
  }
  try {
    const navigationAt = performance.now();
    await page.goto(ui+paths[scenario],{waitUntil:'domcontentloaded'});
    await page.locator('.queue-scroll button:not(:disabled)').first().waitFor({timeout:30000});
    const detail = scenario==='selected';
    if (detail) await detailReady();
    const cold = await results(detail);
    if (!detail) return {cold,navigationAt};
    await page.evaluate(route=>{location.hash=route;},paths.conversations);
    await heading.waitFor({state:'detached'});
    received.clear();
    await page.evaluate(route=>{
      const marks = window.workbenchReadMarks;
      delete marks.subject; delete marks.discussion;
      marks.start=performance.now();
      performance.clearResourceTimings();
      location.hash=route;
    },paths.selected);
    await detailReady();
    return {cold,navigationAt,warm:await results(true,true)};
  } finally {await page.close();}
}

async function run() {
  const [fixture, baseline, candidate, report, pairsText='12'] = process.argv.slice(2);
  const pairs = Number(pairsText);
  if (!fixture || !baseline || !candidate || !report || !Number.isInteger(pairs) || pairs<1 || pairs>20) throw Error('Select fixture, baseline, candidate, new output and 1–20 pairs');
  const manifest = JSON.parse(await readFile(join(fixture,'manifest.json'),'utf8'));
  const input = {};
  for (const [file,sha] of Object.entries(manifest.hashes)) {
    assert.ok(!isAbsolute(file) && !file.split('/').includes('..'), 'Fixture entries must be workspace-relative');
    const data = await readFile(join(fixture,'data',file));
    assert.equal(createHash('sha256').update(data).digest('hex'),sha,file);
    input[file] = data.byteLength;
  }
  const rows = [];
  const runtimes = {baseline:process.env.WORKBENCH_BASELINE_RUNTIME,candidate:process.env.WORKBENCH_CANDIDATE_RUNTIME};
  assert.equal(Boolean(runtimes.baseline),Boolean(runtimes.candidate),'Select both built runtimes or neither (UI-only comparison)');
  const scenarios = (process.env.WORKBENCH_PROFILE_SCENARIOS ?? 'conversations,annotations,selected').split(',');
  assert.ok(scenarios.length && scenarios.every(key=>['conversations','annotations','selected'].includes(key)),'Select known scenarios');
  const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE ?? '/usr/bin/google-chrome',args:['--no-sandbox']});
  try {
    for (let round=0;round<pairs;round++) {
      const candidates = [['baseline',baseline],['candidate',candidate]];
      if (round%2) candidates.reverse();
      for (const [version,assets] of candidates) for (const scenario of scenarios) {
        const root = await mkdtemp(join(tmpdir(),'workbench-files-browser-'));
        const data = join(root,'data');
        await mkdir(data);
        for (const file of Object.keys(input)) {
          const target = join(data,file);
          await mkdir(dirname(target),{recursive:true});
          await cp(join(fixture,'data',file),target);
        }
        const before = await pressure(), start = performance.now();
        const child = fork(entry,['--serve',data,resolve(assets),manifest.spaceId,runtimes[version] ?? ''],{stdio:['ignore','ignore','inherit','ipc']});
        const exited = once(child,'exit');
        try {
          const [{ui}] = await Promise.race([once(child,'message',{signal:AbortSignal.timeout(20000)}),exited.then(([code])=>{throw Error('Listener exited '+code);})]);
          const startupMs = performance.now()-start;
          const {cold,warm,navigationAt} = await sample(browser,ui,manifest,scenario);
          const after = await pressure();
          rows.push({round,version,scenario,state:'new-process',startupMs,startupToNavigationMs:navigationAt-start,before,...cold,after});
          if (warm) rows.push({round,version,scenario,state:'same-page',before,...warm,after});
        } catch(error) {
          rows.push({round,version,scenario,state:'new-process',before,error:String(error),after:await pressure()});
        } finally {
          if (child.connected) child.disconnect();
          await exited;
          await rm(root,{recursive:true,force:true});
        }
      }
      console.log('Paired samples completed:',round+1);
    }
  } finally {
    await browser.close();
    await writeFile(report,JSON.stringify({node:process.version,chrome:browser.version(),runtimes,scenarios,counts:manifest.counts,input,rows},null,2)+'\n',{flag:'wx'});
  }
  if (rows.some(row=>row.error)) process.exitCode=1;
}

if (process.argv[2]==='--serve') await serve(...process.argv.slice(3));
else await run();
