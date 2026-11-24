/** Paired baseline/candidate browser timings against one frozen, synthetic files workload.
 * Usage: node …/profile-browser.mjs FIXTURE_DIR BASELINE_ASSETS CANDIDATE_ASSETS NEW_REPORT [PAIRS=5]
 */
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {cp, mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {loadavg, tmpdir} from 'node:os';
import {dirname, isAbsolute, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createInspectionServiceBinding} from '@dancingai/api/binding';
import {chromium, expect} from '@playwright/test';

const readOperations = new Set(['discovery','list','conversations','conversation-members','feedback-subject','feedback-discussion','feedback','conversation','attachments']);
const entry = fileURLToPath(import.meta.url);

async function serve(root, assets, spaceId) {
  // The parent copies the known fixture for each test and owns every listener/process.
  if (!process.send || !root.startsWith(tmpdir() + '/workbench-files-browser-')) throw Error('Use the isolated benchmark caller');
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

async function sample(browser, ui, fragment, hasDetail) {
  const page = await browser.newPage({viewport:{width:1440,height:1000}});
  const failures = [];
  page.on('pageerror',error=>failures.push(error.message));
  await page.addInitScript(()=>{
    const marks = {};
    window.workbenchReadMarks = marks;
    new MutationObserver(()=>{
      for (const [key,selector] of Object.entries({queue:'.queue-scroll button',subject:'[data-ui-block="feedback-subject"] h2',discussion:'.discussion .comment'})) {
        if (marks[key]===undefined && document.querySelector(selector)) marks[key]=performance.now();
      }
    }).observe(document,{subtree:true,childList:true});
  });
  try {
    await page.goto(ui+fragment,{waitUntil:'domcontentloaded'});
    await page.locator('.queue-scroll button').first().waitFor({timeout:30000});
    if (hasDetail) {
      await page.getByRole('heading',{name:'Synthetic feedback 00',exact:true}).waitFor();
      await expect(page.locator('.discussion .comment')).toHaveCount(8,{timeout:30000});
    }
    assert.deepEqual(failures,[]);
    const result = await page.evaluate(()=>{
      const requests = performance.getEntriesByType('resource').filter(entry=>entry.name.includes('/api/v1/feedback-service/'))
        .map(entry=>({operation:new URL(entry.name).pathname.split('/').at(-1),start:entry.startTime,elapsed:entry.duration,
          firstByte:entry.responseStart-entry.startTime,bytes:entry.decodedBodySize}));
      return {marks:window.workbenchReadMarks,requests};
    });
    if (hasDetail) assert.deepEqual(result.requests.filter(row=>['conversation-members','feedback-subject','feedback-discussion','feedback','conversation'].includes(row.operation)).map(row=>row.operation),
      ['conversation-members','feedback-subject','feedback-discussion']);
    return result;
  } finally {await page.close();}
}

async function run() {
  const [fixture, baseline, candidate, report, pairsText='5'] = process.argv.slice(2);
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
  const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE ?? '/usr/bin/google-chrome',args:['--no-sandbox']});
  try {
    for (let round=0;round<pairs;round++) {
      const candidates = [['baseline',baseline],['candidate',candidate]];
      if (round%2) candidates.reverse();
      for (const [version,assets] of candidates) for (const scenario of ['annotations','selected']) {
        const root = await mkdtemp(join(tmpdir(),'workbench-files-browser-'));
        const data = join(root,'data');
        await mkdir(data);
        for (const file of Object.keys(input)) {
          const target = join(data,file);
          await mkdir(dirname(target),{recursive:true});
          await cp(join(fixture,'data',file),target);
        }
        const child = fork(entry,['--serve',data,resolve(assets),manifest.spaceId],{stdio:['ignore','ignore','inherit','ipc']});
        const exited = once(child,'exit');
        try {
          const [{ui}] = await Promise.race([once(child,'message',{signal:AbortSignal.timeout(20000)}),exited.then(([code])=>{throw Error('Listener exited '+code);})]);
          for (const state of ['new-process','same-process']) {
            const before = await pressure();
            const observed = await sample(browser,ui,manifest.paths[scenario],scenario==='selected');
            rows.push({round,version,scenario,state,before,...observed,after:await pressure()});
          }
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
    await writeFile(report,JSON.stringify({node:process.version,counts:manifest.counts,input,rows},null,2)+'\n',{flag:'wx'});
  }
}

if (process.argv[2]==='--serve') await serve(...process.argv.slice(3));
else await run();
