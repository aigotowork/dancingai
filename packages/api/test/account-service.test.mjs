import assert from 'node:assert/strict';
import {mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {openAccountService, accountSchema, inspectAccountMigration} from '../dist/service/fetch.js';
import {inspectHostedAccountMigration} from '../dist/hosted/host.mjs';

function database(t) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  accountSchema.forEach(sql => sqlite.exec(sql));
  return {
    async first(sql, args = []) {return sqlite.prepare(sql).get(...args);},
    async all(sql, args = []) {return sqlite.prepare(sql).all(...args);},
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        for (const {sql, args = []} of statements) sqlite.prepare(sql).run(...args);
        sqlite.exec('COMMIT');
      } catch (error) {sqlite.exec('ROLLBACK'); throw error;}
    },
  };
}

test('migration inspection is read only and reports the exact manifest and committed project namespace', async t => {
  const db = database(t), endpoint = 'https://test.example/team/';
  const adminPassword = 'fixture-only-bootstrap-password', roles = {MANAGE:'b'.repeat(64)};
  const configuration = {server:{id:'team', name:'Team'}, projects:[{
    id:'alpha', name:'Existing project', status:'disabled', inspection:true, allowedOrigins:['https://app.example'],
    credentials:{manage:'MANAGE'},
  }]};
  const readonly = {first:db.first, all:db.all};
  const options = {db:readonly, configuration, adminPassword, resolveSecret:ref => roles[ref]};
  const missing = await inspectAccountMigration({...options, resolveSecret:ref => ref === 'MANAGE' ? undefined : roles[ref]});
  assert.equal(missing.mode, 'blocked');
  assert.deepEqual(missing.issues, [{code:'invalid-credential', projectId:'alpha', role:'manage'}]);
  const planned = await inspectAccountMigration(options);
  assert.equal(planned.mode, 'manifest');
  assert.equal(planned.readyToImport, true);
  assert.deepEqual(planned.projects, [{id:'alpha', storageId:'alpha', name:'Existing project', status:'disabled',
    ownerUserId:'admin', allowedOrigins:['https://app.example'], inspection:true}]);
  assert.equal(await db.first('SELECT 1 FROM acl_instance'), undefined);
  const calls = new Map();
  await openAccountService({...options, db, endpoint, resolveSecret(ref) {
    assert.equal(calls.has(ref), false, 'The importer must store the same value that was validated');
    calls.set(ref, true); return roles[ref];
  }});
  assert.equal(calls.size, 1);
  const committed = await inspectAccountMigration({db:readonly, configuration:{server:configuration.server, projects:[]},
    resolveSecret() {assert.fail('No credential resolution after import');}});
  assert.equal(committed.mode, 'account');
  assert.deepEqual(committed.projects, planned.projects);
  assert.deepEqual(committed.issues, []);
  assert.ok(![...Object.values(roles), adminPassword].some(secret => JSON.stringify({planned, committed}).includes(secret)));
  assert.deepEqual((await inspectAccountMigration({...options, configuration:{server:{id:'other',name:'Other'},projects:[]}})).issues, [{code:'server-mismatch'}]);
});

test('a closed account database is inspected without sidecars or original byte changes', async t => {
  const dataDirectory = await mkdtemp(join(tmpdir(), 'account-preflight-'));
  t.after(() => rm(dataDirectory, {recursive:true, force:true}));
  const configuration = {server:{id:'rehearsal',name:'Rehearsal'},projects:[]};
  const inspect = () => inspectHostedAccountMigration({dataDirectory, configuration, resolveSecret() {
    assert.fail('No projects require credential resolution');
  }});
  assert.equal((await inspect()).mode, 'manifest');
  assert.deepEqual(await readdir(dataDirectory), []);
  const filename = join(dataDirectory, 'accounts.sqlite'), sqlite = new DatabaseSync(filename);
  try {
    sqlite.exec('PRAGMA journal_mode=WAL');
    accountSchema.forEach(sql => sqlite.exec(sql));
    sqlite.exec("INSERT INTO acl_instance VALUES (1,'rehearsal'); INSERT INTO acl_users VALUES ('admin','admin','fixture-hash')");
  } finally {sqlite.close();}
  const original = await readFile(filename);
  assert.equal((await inspect()).mode, 'account');
  assert.deepEqual(await readFile(filename), original);
  assert.deepEqual(await readdir(dataDirectory), ['accounts.sqlite']);
  await writeFile(filename + '-wal', '', {flag:'wx'});
  await assert.rejects(inspect, /closed account database copy/);
  assert.deepEqual(await readFile(filename), original);
});

test('account migration retries atomically and competing instances cannot bootstrap twice or claim the same project', async t => {
  const db = database(t);
  const endpoint = 'https://test.example/team/';
  const configuration = {server:{id:'team', name:'Team'}, projects:[
    {id:'old', name:'Existing project', credentials:{manage:'OLD_MANAGE'}},
  ]};
  const secrets = {OLD_MANAGE:'b'.repeat(64)};
  const legacy = {db, endpoint, configuration, resolveSecret:ref => secrets[ref]};
  const options = {...legacy, adminPassword:'fixture-only-password'};
  assert.equal(await openAccountService(legacy), undefined);
  const failedImport = {...db, async batch(statements) {
    await db.batch([...statements, {sql:"INSERT INTO acl_users VALUES ('admin','admin','duplicate')"}]);
  }};
  await assert.rejects(openAccountService({...options, db:failedImport}));
  assert.equal(await db.first('SELECT * FROM acl_instance'), undefined);
  assert.equal(await db.first('SELECT * FROM acl_users'), undefined);
  const instances = await Promise.all([openAccountService(options), openAccountService(options)]);
  const clients = await Promise.all(instances.map(async service => {
    let cookie = '';
    const post = (path, body) => service.handle(new Request(endpoint + 'account/' + path, {
      method:'POST', headers:{cookie, origin:new URL(endpoint).origin, 'content-type':'application/json'}, body:JSON.stringify(body),
    }));
    const login = await post('login', {username:'admin', password:options.adminPassword});
    assert.equal(login.status, 200);
    const header = login.headers.get('set-cookie');
    assert.match(header, /Path=\/team\/; HttpOnly; SameSite=Strict;.*Secure/);
    cookie = header.split(';')[0];
    return post;
  }));
  const creates = await Promise.all(clients.map(post => post('projects', {id:'demo', name:'Demo'})));
  assert.deepEqual(creates.map(r => r.status).sort(), [201,409]);
  const created = await creates.find(r => r.status === 201).json();
  assert.deepEqual(Object.keys(created).sort(), ['project','token']);
  const saved = await db.first("SELECT * FROM acl_projects WHERE id='demo'");
  const projectTokenFormat = /^(?=.*[0-9])(?=.*[A-Za-z])[A-Za-z0-9]{12}$/;
  assert.ok(projectTokenFormat.test(created.token), 'New projects issue a 12-character alphanumeric token');
  const {token} = await (await clients[0]('projects/demo/token', {})).json();
  assert.ok(projectTokenFormat.test(token), 'Rotation issues a 12-character alphanumeric token');
  assert.notEqual(token, created.token);
  assert.match(saved.storage_id, /^[a-f0-9]{64}$/);
  const request = value => new Request(endpoint, {headers:{authorization:'Bearer ' + value}});
  assert.equal((await instances[0].project('demo', request(token))).role, 'manage');
  assert.equal((await instances[0].project('demo', request(created.token))).role, undefined);
  assert.equal((await instances[0].project('old', request(secrets.OLD_MANAGE))).role, 'manage');
  assert.equal(saved.owner, 'admin');
  assert.notEqual(saved.storage_id, 'demo');
  assert.notEqual(saved.manage, created.token);
  assert.equal((await db.first("SELECT storage_id FROM acl_projects WHERE id='old'")).storage_id, 'old');
  assert.ok(await openAccountService({...legacy, configuration:{...configuration, projects:[]}, resolveSecret:() => undefined}));
  await assert.rejects(openAccountService({...legacy, configuration:{server:{id:'different', name:'Team'}}}), /another server/);
});

async function accountSessionFixture(t) {
  const endpoint = 'https://service.example/team/', origin = new URL(endpoint).origin;
  const adminPassword = 'fixture-admin-password';
  const service = await openAccountService({db:database(t), endpoint, adminPassword, resolveSecret(){},
    configuration:{server:{id:'test',name:'Test'},projects:[]}});
  const request = (path, session = '', body) => service.handle(new Request(endpoint + 'account/' + path, body === undefined
    ? {headers:{cookie:session}}
    : {method:'POST',headers:{cookie:session,origin,'content-type':'application/json'},body:JSON.stringify(body)}));
  const login = async (username, password) => {
    const response = await request('login', '', {username,password});
    assert.equal(response.status, 200);
    const header = response.headers.get('set-cookie');
    assert.ok(header, 'Login must issue an account cookie');
    const [session, ...attributes] = header.split(';').map(part => part.trim());
    return {session, attributes};
  };
  return {request, login, adminPassword};
}

test('new account cookies and server sessions expire together after 90 days', async t => {
  const {request, login, adminPassword} = await accountSessionFixture(t);
  const issuedAt = Date.UTC(2026, 0, 1);
  t.mock.timers.enable({apis:['Date'], now:issuedAt});
  const {session, attributes} = await login('admin', adminPassword);
  assert.deepEqual(new Set(attributes), new Set(['Path=/team/', 'HttpOnly', 'SameSite=Strict', 'Secure', 'Max-Age=7776000']));

  for (const elapsed of [12 * 60 * 60 * 1000 + 1, 7_776_000_000 - 1]) {
    t.mock.timers.setTime(issuedAt + elapsed);
    assert.equal((await request('me', session)).status, 200);
  }
  t.mock.timers.setTime(issuedAt + 7_776_000_000);
  assert.equal((await request('me', session)).status, 401);
});

test('logout revokes the current account session and password changes revoke all affected sessions', async t => {
  const {request, login, adminPassword} = await accountSessionFixture(t);
  const username = 'session-test', password = 'fixture-initial-password', changedPassword = 'fixture-changed-password';
  const {session:admin} = await login('admin', adminPassword);
  assert.equal((await request('users', admin, {username,password})).status, 201);
  const open = async secret => (await login(username, secret)).session;

  const first = await open(password), second = await open(password);
  const logout = await request('logout', first, {});
  assert.equal(logout.status, 200);
  assert.ok(logout.headers.get('set-cookie')?.split(';').some(part => part.trim() === 'Max-Age=0'));
  assert.equal((await request('me', first)).status, 401);
  assert.equal((await request('me', second)).status, 200);

  const third = await open(password);
  assert.equal((await request('password', second, {currentPassword:password,password:changedPassword})).status, 200);
  for (const session of [second, third]) assert.equal((await request('me', session)).status, 401);

  const fourth = await open(changedPassword), fifth = await open(changedPassword);
  assert.equal((await request('users/' + username + '/password', admin, {password:'fixture-reset-password'})).status, 200);
  for (const session of [fourth, fifth]) assert.equal((await request('me', session)).status, 401);
  assert.equal((await request('me', admin)).status, 200);
});

test('temporary project grants expire and revoke independently of the project token', async t => {
  const db = database(t), endpoint = 'https://service.example/team/', origin = 'https://app.example';
  const secret = 'project-token-for-this-fixture-only';
  const service = await openAccountService({db,endpoint,adminPassword:'test-admin-password',resolveSecret:()=>secret,
    configuration:{server:{id:'test',name:'Test'},projects:[{id:'alpha',name:'Alpha',allowedOrigins:[origin],credentials:{manage:'MANAGE'}}]}});
  const request = (token, from=origin) => new Request(endpoint + 'projects/alpha/project-session',{method:'POST',headers:{origin:from,authorization:'Bearer '+token}});
  const issue = async () => {
    const reply = await service.projectSession('alpha',request(secret),false);
    assert.equal(reply.status,200); assert.equal(reply.headers.get('cache-control'),'no-store');
    const grant = await reply.json();
    assert.ok(grant.expires > Date.now() && grant.expires <= Date.now()+30*24*60*60*1000);
    return grant.token;
  };
  assert.equal((await service.projectSession('alpha',request('manage-credential-for-this-fixture-only'),false)).status,401);
  assert.equal((await service.projectSession('alpha',request(secret,'https://elsewhere.example'),false)).status,403);
  const token = await issue();
  assert.equal((await service.project('alpha',request(token))).role,'manage');
  assert.equal((await service.project('alpha',request(token,new URL(endpoint).origin))).role,undefined);
  assert.equal((await service.project('other',request(token))),undefined);
  assert.equal((await service.projectSession('alpha',request(token),false)).status,401);
  assert.equal((await service.projectSession('alpha',request(token),true)).status,204);
  assert.equal((await service.project('alpha',request(token))).role,undefined);
  const expired = await issue();
  await db.batch([{sql:'UPDATE acl_project_sessions SET expires=0'}]);
  assert.equal((await service.project('alpha',request(expired))).role,undefined);
  const rotated = await issue();
  await db.batch([{sql:"UPDATE acl_projects SET manage=lower(hex(randomblob(32))) WHERE id='alpha'"}]);
  assert.equal((await service.project('alpha',request(rotated))).role,undefined);
});

test('project token ciphertext does not replace the verifier and cannot be moved between projects', async t => {
  const db = database(t), endpoint = 'https://test.example/team/', origin = new URL(endpoint).origin;
  const service = await openAccountService({db,endpoint,adminPassword:'test-admin-password',projectTokenKey:'ba'.repeat(32),resolveSecret(){},
    configuration:{server:{id:'test',name:'Test'},projects:[]}});
  let cookie = '';
  const post = (path,body={}) => service.handle(new Request(endpoint+'account/'+path,{method:'POST',
    headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(body)}));
  const login = await post('login',{username:'admin',password:'test-admin-password'});
  cookie = login.headers.get('set-cookie').split(';')[0];
  const {token: initialToken} = await (await post('projects',{id:'alpha',name:'Alpha'})).json();
  await post('projects',{id:'beta',name:'Beta'});
  const saved = await db.first("SELECT sealed FROM acl_project_token_vault WHERE project='alpha'");
  assert.ok(!saved.sealed.includes(initialToken));
  assert.ok((await (await post('projects/alpha/token/reveal')).json()).token === initialToken);
  await db.batch([{sql:"UPDATE acl_project_token_vault SET sealed=? WHERE project='beta'",args:[saved.sealed]}]);
  assert.equal((await post('projects/beta/token/reveal')).status,409);
  const {token} = await (await post('projects/alpha/token')).json();
  assert.notEqual(token,initialToken);
  assert.ok((await (await post('projects/alpha/token/reveal')).json()).token === token);
});
