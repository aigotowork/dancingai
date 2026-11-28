import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {once} from 'node:events';
import {copyFile, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {promisify} from 'node:util';

const filename = 'dancingai-v5.mjs';
const asset = new URL('../assets/project-cli/' + filename, import.meta.url);
const exec = promisify(execFile);

async function standalone(t) {
  const cwd = await mkdtemp(join(tmpdir(), 'dancingai-project-cli-'));
  t.after(() => rm(cwd, {recursive: true, force: true}));
  await copyFile(asset, join(cwd, filename));
  return {cwd, run: (args, env = {}) => exec(process.execPath, args, {cwd, env, timeout: 15_000})};
}

test('the copied file supports offline help, a portable-only catalog, and quiet SDK imports', async t => {
  const {run} = await standalone(t);
  const env = {DANCINGAI_CONNECTION_CONFIG: '@missing.json'};
  const help = await run([filename, '--help'], env);
  assert.equal(help.stderr, '');
  assert.match(help.stdout, /Portable project Feedback and Context/);
  assert.doesNotMatch(help.stdout, /native-token-env|local\|remote/);
  const {stdout} = await run([filename, 'catalog'], env);
  const commands = JSON.parse(stdout);
  assert.ok(commands.every(({path}) => path[0] === 'portable' && ['feedback', 'context'].includes(path[1])));
  for (const expected of ['discover', 'feedback report', 'feedback request', 'context http-read']) {
    assert.ok(commands.some(({command}) => command.join(' ') === expected), expected);
  }
  const imported = await run(['--input-type=module', '-e',
    "import {openProjectClient} from './dancingai-v5.mjs'; console.log(typeof openProjectClient);"], env);
  assert.deepEqual(imported, {stdout: 'function\n', stderr: ''});
  await assert.rejects(run([filename, 'discover', '--connection', 'local'], env), error => {
    assert.equal(error.code, 1);
    assert.equal(error.stdout, '');
    assert.match(JSON.parse(error.stderr).error, /remote project endpoint/);
    return true;
  });
});

test('the downloaded Context command uses the admitted project mount and shared connection config', async t => {
  const {cwd, run} = await standalone(t);
  const requests = [];
  const resourceAddress = 'contexts/original.context.json';
  const context = {state: 'available', resourceAddress, lane: 'state', value: {count: 2}};
  const server = createServer((request, response) => {
    const {method, url, headers} = request;
    requests.push({method, url, token: headers.authorization, actor: headers['x-feedback-actor-id']});
    request.resume();
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify(method === 'POST' ? {
      protocol: 'feedback-service/v5', endpoint, profile: 'feedback-only',
      server: {id: 'smoke', name: 'Smoke'}, actor: {id: 'manager'},
      project: {id: 'demo', name: 'Demo', capabilities: {read: true, create: true, reply: true, setStatus: true,
        handling: true, observeCurrent: true, attachmentUpload: true}},
    } : context));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const mount = '/team/projects/demo/', endpoint = 'http://127.0.0.1:' + server.address().port + mount;
  await writeFile(join(cwd, 'connection.json'), JSON.stringify({endpoint, token: 'config-token'}));
  const result = await run([filename, 'context', 'http-read', resourceAddress, '--lane', 'state'],
    {DANCINGAI_CONNECTION_CONFIG: '@connection.json', DANCINGAI_TOKEN: 'env-token'});
  assert.equal(result.stderr, '');
  assert.deepEqual(JSON.parse(result.stdout), context);
  assert.deepEqual(requests, [
    {method: 'POST', url: mount + 'api/v1/feedback-service/discovery', token: 'Bearer env-token', actor: undefined},
    {method: 'GET', url: mount + 'api/v1/context/read?resourceAddress=contexts%2Foriginal.context.json&lane=state',
      token: 'Bearer env-token', actor: 'manager'},
  ]);
});

test('missing CLI credentials identify the private variable and keep invalid supplied credentials distinct', async t => {
  const {run} = await standalone(t);
  const server = createServer((request,response) => {request.resume(); response.writeHead(401).end();});
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  server.listen(0,'127.0.0.1'); await once(server,'listening');
  const env = {DANCINGAI_ENDPOINT:'http://127.0.0.1:'+server.address().port+'/projects/demo/'};
  await assert.rejects(run([filename,'discover'],env),e=>JSON.parse(e.stderr).code === 'missing-project-token' && e.stderr.includes('DANCINGAI_TOKEN'));
  await assert.rejects(run([filename,'discover'],{...env,DANCINGAI_TOKEN:'invalid-fixture'}),e=>!e.stderr.includes('missing-project-token') && !e.stderr.includes('invalid-fixture'));
});
