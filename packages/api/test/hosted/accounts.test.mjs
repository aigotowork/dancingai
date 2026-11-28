import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdir, mkdtemp, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {createHostedApi} from '@dancingai/api/hosted';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {createFilesystemFeedbackBytes} from '../../../../service/scripts/feedback-bytes.mjs';

const issue = () => randomBytes(32).toString('hex');
const server = {id: 'acl-fixture', name: 'ACL fixture'};
const page = 'https://page.example.test';
const other = 'https://other.example.test';

async function fixture(t) {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'hosted-accounts-'));
  const directory = join(dataDirectory, 'ui');
  await mkdir(directory);
  await writeFile(join(directory, 'index.html'), '<html><head></head><body></body></html>');
  let hosted;
  t.after(async () => {await hosted?.close(); await rm(dataDirectory, {recursive: true, force: true});});
  const start = async (projects, resolveSecret, adminPassword) => {
    await hosted?.close();
    hosted = await createHostedApi({basePath: '/team/', workbench: {directory}, logger() {},
      managed: {configuration: {server, projects}, dataDirectory, resolveSecret, adminPassword},
      feedbackBytes: storageId => createFilesystemFeedbackBytes(dataDirectory, storageId, 'projects')});
  };
  const request = async (path, {method = 'GET', body, status = 200, cookie, token, origin, headers} = {}) => {
    const result = await fetch(hosted.endpoint + path, {method, redirect: 'manual',
      headers: {...(body === undefined ? {} : {'content-type': 'application/json'}), ...(cookie ? {cookie} : {}),
        ...(token ? {authorization: 'Bearer ' + token} : {}), ...(origin === false ? {} : {origin: origin ?? hosted.url}), ...headers},
      ...(body === undefined ? {} : {body: JSON.stringify(body)})});
    assert.equal(result.status, status, `${method} ${path} (${result.status}): ${result.ok ? '' : await result.clone().text()}`);
    return result;
  };
  const account = (path, cookie, body, options) => request('account/' + path, {cookie, body, method: body === undefined ? 'GET' : 'POST', ...options});
  const login = async (username, password) => {
    const response = await account('login', undefined, {username, password});
    const cookie = response.headers.get('set-cookie');
    assert.match(cookie, /; Path=\/team\/; HttpOnly; SameSite=Strict/);
    assert.doesNotMatch(cookie, /; Secure/); // Explicit local HTTP only.
    return cookie.split(';')[0];
  };
  const client = (id, {cookie, token}) => openFeedbackClient({endpoint: hosted.endpoint + `projects/${id}/`,
    headers: {...(cookie ? {cookie} : {}), ...(token ? {authorization: 'Bearer ' + token} : {}), origin:hosted.url}});
  const project = (id, suffix, options) => request(`projects/${id}/${suffix}`, options);
  const api = (id, method, options) => project(id, 'api/v1/feedback-service/' + method, {method: 'POST', body: {}, ...options,
    headers: {'x-feedback-server-id': server.id, ...options?.headers}});
  return {start, request, account, login, client, project, api, dataDirectory};
}

const manifest = id => ({id, name: id, allowedOrigins: [page], credentials: {
  submit: `${id.toUpperCase()}_SUBMIT`, manage: `${id.toUpperCase()}_MANAGE`, publish: `${id.toUpperCase()}_PUBLISH`}});

test('ACL migration preserves original project data and tokens; updates stay authoritative after restart', async t => {
  const {start, account, login, client, project, api} = await fixture(t);
  const imported = manifest('imported');
  const secrets = Object.fromEntries(Object.values(imported.credentials).map(ref => [ref, issue()]));
  const submit = secrets.IMPORTED_SUBMIT, manage = secrets.IMPORTED_MANAGE, publish = secrets.IMPORTED_PUBLISH;
  const resolve = ref => secrets[ref];
  await start([imported], resolve);
  await account('me', undefined, undefined, {status:404});
  const legacy = await client('imported', {token:manage});
  const {attachment} = await legacy.uploadAttachment({spaceId:'imported', requestId:'original-file', name:'original.txt', mediaType:'text/plain', bytes:Buffer.from('original')});
  const saved = await legacy.createFeedback({requestId:'original-request', body:'Preserve imported feedback', contextRefs:[], attachmentRefs:[{resourceId:attachment.resourceId}]});
  assert.equal(saved.state, 'saved');
  await start([imported], resolve, 'first-password');
  const admin = await login('admin', 'first-password');
  const shell = await project('imported', 'ui/', {cookie:admin});
  assert.match(await shell.text(), /"accounts":true/);
  const owner = await client('imported', {cookie:admin});
  assert.equal(owner.discovery.project.capabilities.read, true);
  assert.equal((await owner.readAttachment({feedbackId:saved.feedbackId, resourceId:attachment.resourceId})).bytesBase64, Buffer.from('original').toString('base64'));
  assert.deepEqual((await (await client('imported', {token:manage})).lookupRequest({requestId:'original-request'})).result, saved);
  assert.equal((await (await account('projects', admin)).json()).projects[0].ownerUserId, 'admin');
  await account('projects/imported', admin, {name:'Renamed online', allowedOrigins:[other]}, {method:'PATCH'});
  assert.equal((await client('imported', {cookie:admin})).discovery.project.name, 'Renamed online');
  await api('imported', 'discovery', {token:manage, origin:page, status:403});
  const allowed = await api('imported', 'discovery', {token:manage, origin:other});
  assert.equal(allowed.headers.get('access-control-allow-origin'), other);
  assert.equal(allowed.headers.get('access-control-allow-credentials'), null);
  await api('imported', 'discovery', {cookie:admin, origin:other, status:404});
  const submitRotation = await (await account('projects/imported/tokens/submit', admin, {})).json();
  await assert.rejects(() => client('imported', {token:submit}), {status:401});
  assert.equal((await client('imported', {token:submitRotation.token})).discovery.project.capabilities.read, false);
  const body = {projectId:'imported', buildId:'original-build', scripts:[{url:page + '/app.js', sha256:'1'.repeat(64), map:{version:3, sources:['src/app.ts'], names:[], mappings:'AAAA'}}]};
  const publication = (token, status, opts) => project('imported', 'api/v1/source-builds', {method:'POST', token, status, body, origin:false, ...opts});
  await publication(publish, 200);
  const publishRotation = await (await account('projects/imported/tokens/publish', admin, {})).json();
  await publication(publish, 401);
  assert.equal((await (await publication(publishRotation.token, 200)).json()).state, 'unchanged');
  await publication(publishRotation.token, 401, {origin:page});
  await account('projects/imported', admin, {status:'disabled'}, {method:'PATCH'});
  await project('imported', 'ui/', {cookie:admin, status:404});
  await assert.rejects(() => client('imported', {token:manage}), {status:404});
  await account('projects/imported', admin, {status:'active'}, {method:'PATCH'});
  assert.deepEqual((await owner.lookupRequest({requestId:'original-request'})).result, saved);
  await account('password', admin, {currentPassword:'first-password', password:'changed-password'});
  await account('me', admin, undefined, {status:401});
  await start([], () => {throw new Error('Legacy secrets must not be read');});
  await account('login', undefined, {username:'admin', password:'first-password'}, {status:401});
  const restarted = await login('admin', 'changed-password');
  assert.equal((await client('imported', {cookie:restarted})).discovery.project.name, 'Renamed online');
  assert.deepEqual((await (await client('imported', {token:manage})).lookupRequest({requestId:'original-request'})).result, saved);
  await assert.rejects(() => client('imported', {token:submit}), {status:401});
  await client('imported', {token:submitRotation.token});
});

test('fresh account projects isolate owners and never adopt files from a retired slug', async t => {
  const {start, account, login, client, project, api, dataDirectory} = await fixture(t);
  const retired = manifest('retired'), secrets = Object.fromEntries(Object.values(retired.credentials).map(ref => [ref, issue()]));
  await start([retired], ref => secrets[ref]);
  const previous = await client('retired', {token:secrets.RETIRED_MANAGE});
  const old = await previous.createFeedback({requestId:'old-request', body:'Retired private data', contextRefs:[]});
  assert.equal(old.state, 'saved');
  await start([], () => undefined, 'fixture-password');
  await account('projects', undefined, undefined, {status:401});
  await account('register', undefined, {username:'public', password:'public-password'}, {status:401});
  await account('login', undefined, {username:'admin', password:'fixture-password'}, {origin:other, status:403});
  const admin = await login('admin', 'fixture-password');
  assert.deepEqual((await (await account('projects', admin)).json()).projects, []);
  for (const username of ['alice', 'bob']) await account('users', admin, {username, password:'user-password'}, {status:201});
  const alice = await login('alice', 'user-password'), bob = await login('bob', 'user-password');
  await account('users', alice, {username:'eve', password:'user-password'}, {status:403});
  const first = await (await account('projects', alice, {id:'retired', name:'Alice project', allowedOrigins:['*']}, {status:201})).json();
  const second = await (await account('projects', bob, {id:'bob', name:'Bob project'}, {status:201})).json();
  assert.equal(first.project.ownerUserId, 'alice');
  assert.equal(second.project.ownerUserId, 'bob');
  assert.deepEqual((await (await account('projects', alice)).json()).projects.map(p => p.id), ['retired']);
  assert.deepEqual((await (await account('projects', admin)).json()).projects.map(p => p.id), ['bob', 'retired']);
  await account('me', undefined, undefined, {token:first.tokens.manage, status:403});
  await account('projects/retired/tokens/manage', bob, {}, {status:404});
  await account('projects/retired', bob, undefined, {status:404});
  await account('projects/retired', admin, {name:'Alice renamed by admin'}, {method:'PATCH'});
  assert.equal((await (await account('projects/retired', admin)).json()).project.ownerUserId, 'alice');
  const active = await client('retired', {cookie:alice});
  assert.equal((await active.listFeedback({})).items.length, 0);
  await assert.rejects(() => active.readFeedback({feedbackId:old.feedbackId}), {status:404});
  const saved = await active.createFeedback({requestId:'new-request', body:'Current private data', contextRefs:[]});
  assert.equal(saved.state, 'saved');
  const wrong = await api('retired', 'feedback', {cookie:bob, body:{feedbackId:saved.feedbackId}, status:404});
  const missing = await api('missing', 'feedback', {cookie:bob, body:{feedbackId:saved.feedbackId}, status:404});
  assert.deepEqual(await wrong.json(), await missing.json());
  await api('retired', 'attachments', {cookie:bob, body:{feedbackId:saved.feedbackId, resourceId:'unknown'}, status:404});
  await project('retired', 'api/v1/context/image?resourceAddress=private&index=0', {cookie:bob, status:404});
  await project('retired', 'service.json', {cookie:bob, status:404});
  await project('retired', 'ui/', {cookie:bob, status:404});
  await api('retired', 'discovery', {cookie:alice, origin:other, status:404});
  await api('retired', 'discovery', {token:first.tokens.submit, origin:other});
  const directories = await readdir(join(dataDirectory, 'projects'));
  assert.ok(directories.includes('retired'));
  assert.ok(directories.some(name => /^[a-f0-9]{64}$/.test(name)));
  await account('users/alice/password', admin, {password:'alice-reset'});
  await api('retired', 'discovery', {cookie:alice, status:401});
  const next = await login('alice', 'alice-reset');
  await account('logout', next, {});
  await account('me', next, undefined, {status:401});
  await api('retired', 'discovery', {cookie:next, status:401});
  await client('retired', {token:first.tokens.manage});
});
