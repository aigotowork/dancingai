/** Own an isolated example unless a caller explicitly selects an existing public demo. */
import {mkdtemp, mkdir, readFile, writeFile, copyFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {startExample} from '../../server.mjs';
import {scenarios} from './scenarios.mjs';
const require = createRequire(import.meta.url), root = resolve(import.meta.dirname, '../..');
const reports = resolve(process.env.INSPECTION_EXAMPLE_REPORTS ?? resolve(root, '.local/e2e'));
const runId = new Date().toISOString().replace(/[:.]/g, '-') + '-' + process.pid;
const directory = resolve(reports, 'runs', runId);
await mkdir(directory, {recursive: true});
await copyFile(new URL('./scenarios.mjs', import.meta.url), resolve(directory, 'scenario-source.mjs'));
let app;
async function recordRunnerFailure(error) {
 let result;try{result=JSON.parse(await readFile(resolve(directory,'report.json'),'utf8'));}catch{result={id:runId,startedAt:new Date().toISOString(),scenarios:scenarios.map(s=>({...s,status:'not-run',checkpoints:[]}))};}
 result.status='failed';result.finishedAt=new Date().toISOString();result.runnerError=String(error);
 await writeFile(resolve(directory,'report.json'),JSON.stringify(result,null,2));
 const indexPath=resolve(reports,'index.json');let index={runs:[]};try{index=JSON.parse(await readFile(indexPath,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
 index.runs=index.runs.filter(r=>r.id!==runId);index.runs.unshift({id:runId,status:'failed',startedAt:result.startedAt,baseURL:result.baseURL});await writeFile(indexPath,JSON.stringify(index,null,2));
}
try {
  const supplied = process.env.E2E_BASE_URL;
  if (!supplied) app = await startExample({port: 0, host: '127.0.0.1', publicOrigin: null,
    workspace: await mkdtemp(resolve(tmpdir(), 'inspection-e2e-data-')), serverId: 'inspection-e2e-' + runId});
  const base = supplied ?? app.origin;
  const initial = {id: runId, startedAt: new Date().toISOString(), baseURL: base, status: 'running',
    data: app ? {kind: 'isolated', directory: app.workspace} : {kind: 'explicit-existing-example'},
    scenarios: scenarios.map(s => ({...s, status: 'not-run', checkpoints: []}))};
  await writeFile(resolve(directory, 'report.json'), JSON.stringify(initial, null, 2));
  const child = spawn(process.execPath, [resolve(require.resolve('playwright/package.json'), '../cli.js'), 'test', '--config', resolve(import.meta.dirname, 'config.mjs')], {
    cwd: import.meta.dirname, stdio: 'inherit', env: {...process.env, E2E_BASE_URL: base,
      E2E_RUN_DIRECTORY: directory, E2E_REPORTS: reports, E2E_RUN_ID: runId}});
  const code = await new Promise((yes, no) => {child.once('error', no); child.once('exit', (value, signal) => yes(value ?? (signal ? 1 : 0)));});
  const completed=JSON.parse(await readFile(resolve(directory,'report.json'),'utf8'));
  if(completed.status==='running')await recordRunnerFailure(`Playwright exited ${code} without a final report`);
  console.log(supplied ? `Scenario report: ${base}/scenarios/?run=${runId}` : `Isolated server closed after tests; copy retained reports to a persistent example report directory to browse /scenarios/?run=${runId}`);
  console.log(`Retained report: ${directory}`);
  process.exitCode = code;
} catch(error) {await recordRunnerFailure(error);console.error(error);process.exitCode=1;} finally {await app?.close();}
