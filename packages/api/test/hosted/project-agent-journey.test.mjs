import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import test from 'node:test';
import {promisify} from 'node:util';
import {createHostedApi} from '@dancingai/api/hosted';

const run = promisify(execFile);

test('a new project supplies its command and SDK to an Agent outside the checkout', async t => {
  const root = await mkdtemp(join(tmpdir(), 'project-agent-'));
  const cwd = join(root, 'consumer');
  const adminPassword = randomUUID();
  let service;
  t.after(async () => {
    await service?.close();
    await rm(root, {recursive:true, force:true});
  });
  await mkdir(cwd);
  service = await createHostedApi({basePath:'/team/', logger() {}, managed:{
    dataDirectory:root, configuration:{server:{id:'journey', name:'Journey'}, projects:[]},
    adminPassword, resolveSecret:() => undefined,
  }});
  async function account(path, body, cookie = '') {
    const response = await fetch(service.endpoint + 'account/' + path, {
      method:'POST', headers:{cookie, origin:service.url, 'content-type':'application/json'}, body:JSON.stringify(body),
    });
    assert.ok(response.ok, 'account/' + path + ' ' + response.status);
    return response;
  }
  const login = await account('login', {username:'admin', password:adminPassword});
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const {project,tokens} = await (await account('projects', {id:'demo', name:'Demo'}, cookie)).json();
  const endpoint = service.endpoint + 'projects/' + project.id + '/';
  const filename = 'dancingai-v5.mjs';
  const download = await fetch(endpoint + 'tools/' + filename, {redirect:'error'});
  assert.equal(download.status, 200);
  const cliBytes = Buffer.from(await download.arrayBuffer());
  if (process.env.DANCINGAI_EXPECT_PROJECT_CLI) {
    assert.deepEqual(cliBytes, await readFile(process.env.DANCINGAI_EXPECT_PROJECT_CLI),
      'The CLI in this independent consumer differs from the staged candidate');
  }
  await writeFile(join(cwd, filename), cliBytes);

  // Child processes receive only the user-facing config and project token.
  const configName = 'dancingai.connection.json';
  const config = {mode:'remote', endpoint, projectId:project.id};
  await writeFile(join(cwd, configName), JSON.stringify(config));
  await writeFile(join(cwd, 'submit.json'), JSON.stringify({...config, expectedRole:'submit', tokenEnv:'PROJECT_SUBMIT_TOKEN'}));
  await writeFile(join(cwd, 'wrong-project.json'), JSON.stringify({...config, projectId:'other'}));
  const env = {DANCINGAI_CONNECTION_CONFIG:configName, DANCINGAI_TOKEN:tokens.manage};
  const invoke = (args, commandEnv) => run(process.execPath, [filename, ...args], {cwd, env:commandEnv, timeout:30_000});
  async function command(args, token = tokens.manage) {
    return JSON.parse((await invoke(args, {...env, DANCINGAI_TOKEN:token})).stdout);
  }
  async function rejects(args, env, code, message) {
    await assert.rejects(invoke(args, env), error => {
      assert.equal(error.stdout, '');
      const failure = JSON.parse(error.stderr);
      assert.equal(failure.code, code);
      if (message) assert.match(failure.error, message);
      return true;
    });
  }
  const submitConfig = ['--connection-config','submit.json'];
  for (const path of [configName, '@' + configName]) {
    const args = ['--connection-config',path,'discover'];
    const staleEnv = {...env, DANCINGAI_ENDPOINT:'https://stale.invalid/projects/other/', DANCINGAI_PROJECT:'other'};
    assert.equal(JSON.parse((await invoke(args, staleEnv)).stdout).project.id, project.id);
    await rejects(args, {}, 'missing-project-token', /DANCINGAI_TOKEN/);
  }
  await rejects([...submitConfig,'discover'], env, 'missing-project-token', /PROJECT_SUBMIT_TOKEN/);
  await rejects([...submitConfig,'discover'], {...env, PROJECT_SUBMIT_TOKEN:tokens.manage}, 'project-role-mismatch');
  await rejects(['--connection-config','wrong-project.json','discover'], {}, 'project-identity-changed', /projectId/);
  const submitEnv = {...env, PROJECT_SUBMIT_TOKEN:tokens.submit};
  const submitActor = JSON.parse((await invoke([...submitConfig,'discover'], submitEnv)).stdout);
  assert.match(submitActor.actor.id, /:submit$/);
  assert.equal(submitActor.project.capabilities.read, false);
  const legacyEnv = {FEEDBACK_ENDPOINT: 'https://unused.invalid/', FEEDBACK_TOKEN: tokens.manage};
  const direct = ['--endpoint', endpoint, 'discover'];
  await assert.rejects(run(process.execPath, [filename, ...direct], {cwd, env:legacyEnv, timeout:30_000}), error => {
    assert.equal(JSON.parse(error.stderr).code, 'missing-project-token');
    return true;
  });
  const selected = await run(process.execPath, [filename, ...direct, '--token-env', 'FEEDBACK_TOKEN'], {cwd, env:legacyEnv, timeout:30_000});
  assert.equal(JSON.parse(selected.stdout).project.id, project.id);
  await assert.rejects(run(process.execPath, [filename, ...direct, '--token-env', 'FEEDBACK_TOKEN'], {
    cwd, env:{...legacyEnv, FEEDBACK_TOKEN:'invalid-project-token'}, timeout:30_000,
  }), error => {
    const failure = JSON.parse(error.stderr);
    assert.notEqual(failure.code, 'missing-project-token');
    assert.match(failure.error, /401/);
    return true;
  });
  const manager = await command(['discover']);
  assert.equal(manager.project.id, project.id);
  assert.equal(manager.project.capabilities.read, true);
  assert.equal((await command(['discover'], tokens.submit)).project.capabilities.read, false);
  const {collectSourceBuild, publishSourceBuild, openProjectClient} = await import(pathToFileURL(join(cwd, filename)).href);
  const build = {projectId: project.id, buildId: 'ci-123'};
  const output = join(cwd, 'dist');
  await mkdir(output);
  await writeFile(join(output, 'main.js'), 'console.log(true)');
  await writeFile(join(output, 'main.js.map'), JSON.stringify({version:3, sources:['../src/app.ts'], names:[], mappings:'AAAA'}));
  const assetsBase = 'https://app.example/shop/';
  const publication = await collectSourceBuild({...build, assetsBase, output, sourceRoot:cwd});
  await assert.rejects(publishSourceBuild({endpoint, token:tokens.submit, publication}), /HTTP 401/);
  assert.equal((await publishSourceBuild({endpoint, token:tokens.manage, publication})).state, 'published');
  const sourceCapture = {positions:[{markerId:1, evidence:{kind:'generated', script:assetsBase + 'main.js', line:1, column:0, build}}]};
  const created = await command(['--input', JSON.stringify({requestId:'first-feedback', body:'New feedback', contextRefs:[]}), 'feedback','create'], tokens.submit);
  assert.equal(created.state, 'saved');
  const simpleRequestId = randomUUID(), simpleBody = '-- Minimal CLI feedback';
  await writeFile(join(cwd, 'minimal.request.json'), JSON.stringify({requestId:simpleRequestId, body:simpleBody, contextRefs:[]}));
  await rejects([...submitConfig,'feedback','create','--request-id',simpleRequestId,'--body=' + simpleBody], {
    ...submitEnv, PROJECT_SUBMIT_TOKEN:tokens.manage,
  }, 'project-role-mismatch');
  assert.equal(JSON.parse((await invoke([...submitConfig,'feedback','request',simpleRequestId], submitEnv)).stdout).state, 'not-found');
  const simple = JSON.parse((await invoke([...submitConfig,'feedback','create','--request-id',simpleRequestId,'--body=' + simpleBody], submitEnv)).stdout);
  assert.equal(simple.state, 'saved');
  const simpleReceipt = JSON.parse((await invoke([...submitConfig,'feedback','request','--',simpleRequestId], submitEnv)).stdout);
  assert.equal(simpleReceipt.state, 'found');
  assert.equal(simpleReceipt.result.state, 'saved');
  assert.equal(simpleReceipt.result.feedbackId, simple.feedbackId);
  assert.deepEqual(simpleReceipt.result.originalRequest, JSON.parse(await readFile(join(cwd, 'minimal.request.json'), 'utf8')));
  const lostRequest = {requestId:randomUUID(), body:'Feedback with a lost response', contextRefs:[]};
  await writeFile(join(cwd, 'lost.request.json'), JSON.stringify(lostRequest));
  await writeFile(join(cwd, 'lose-create-response.mjs'), String.raw`
    import {appendFile} from 'node:fs/promises';
    const fetch = globalThis.fetch;
    globalThis.fetch = async (request, ...options) => {
      if (!new URL(request.url).pathname.endsWith('/feedback-service/create')) return fetch(request, ...options);
      await appendFile('create-attempts.txt', 'create\n');
      const response = await fetch(request, ...options);
      await response.arrayBuffer();
      throw new TypeError('Simulated transport loss after the server responds');
    };
  `);
  const lost = await run(process.execPath, ['--import','./lose-create-response.mjs',filename,
    ...submitConfig,'--input','@lost.request.json','feedback','create'], {cwd, env:submitEnv, timeout:30_000});
  const lostOutcome = JSON.parse(lost.stdout);
  assert.equal(lostOutcome.state, 'unknown');
  assert.deepEqual(lostOutcome.originalRequest, lostRequest);
  const recovered = JSON.parse((await invoke([...submitConfig,'feedback','request',lostRequest.requestId], submitEnv)).stdout);
  assert.equal(recovered.state, 'found');
  assert.equal(recovered.result.state, 'saved');
  assert.deepEqual(recovered.result.originalRequest, lostRequest);
  assert.equal(await readFile(join(cwd,'create-attempts.txt'), 'utf8'), 'create\n');
  assert.equal((await command(['feedback','list'])).items.length, 3);
  const client = await openProjectClient({endpoint, token:tokens.manage});
  const page = await openProjectClient({endpoint, token:tokens.submit});
  const submission = await page.submitFeedback({requestId:'page-feedback', conversations:[{comments:[
    {body:'Marked element', contextRefs:[], sourceBuild:build, sourceCapture},
  ]}]});
  assert.equal(submission.result.value.state, 'complete');
  const mapped = await client.listFeedback({filter:{sourceBuild:build}});
  assert.equal(mapped.items.length, 1);
  const positions = await client.readFeedbackSourcePositions({feedbackId:mapped.items[0].address});
  assert.deepEqual(positions.positions[0].outcome, {state:'located', basis:'source-map', location:{file:'src/app.ts', line:1, column:0}});
  const observed = await command(['feedback','observe','--feedback',created.feedbackId]);
  assert.equal(observed.ok, true);
  const requestId = randomUUID();
  await writeFile(join(cwd, 'report.json'), JSON.stringify({basis:observed.value, author:'Agent', explanation:'Verified the change', requestId}));
  const report = await command(['--input','@report.json','feedback','report']);
  assert.equal(report.state, 'returned');
  assert.equal(report.result.ok, true);
  const receipt = await command(['feedback','request',requestId]);
  assert.equal(receipt.state, 'found');
  assert.deepEqual(receipt.result, report);

  // The import example uses the exact same download in an empty consumer project.
  const script = [
    "import {openProjectClient} from './dancingai-v5.mjs';",
    "const client = await openProjectClient();",
    "console.log(JSON.stringify(await client.lookupRequest({requestId:process.argv[1]})));",
  ].join('\n');
  const sdk = await run(process.execPath, ['--input-type=module','-e',script, requestId], {cwd, env, timeout:30_000});
  assert.equal(JSON.parse(sdk.stdout).state, 'found');
  if (process.env.DANCINGAI_HOSTED_CLI_PROOF)
    await writeFile(process.env.DANCINGAI_HOSTED_CLI_PROOF, 'I2', {flag: 'wx', mode: 0o600});
});
