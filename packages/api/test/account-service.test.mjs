import assert from 'node:assert/strict';
import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {openAccountService, accountSchema} from '../dist/service/fetch.js';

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

test('account migration retries atomically and competing instances cannot bootstrap twice or claim the same project', async t => {
  const db = database(t);
  const endpoint = 'https://test.example/team/';
  const configuration = {server:{id:'team', name:'Team'}, projects:[
    {id:'old', name:'Existing project', credentials:{submit:'OLD_SUBMIT', manage:'OLD_MANAGE'}},
  ]};
  const secrets = {OLD_SUBMIT:'a'.repeat(64), OLD_MANAGE:'b'.repeat(64)};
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
  const {tokens} = await creates.find(r => r.status === 201).json();
  const saved = await db.first("SELECT * FROM acl_projects WHERE id='demo'");
  for (const role of ['submit','manage']) {
    assert.match(tokens[role], /^[A-Za-z0-9]{8}$/);
    const {token} = await (await clients[0]('projects/demo/tokens/' + role, {})).json();
    assert.match(token, /^[A-Za-z0-9]{8}$/);
    assert.notEqual(token, tokens[role]);
    const request = new Request(endpoint, {headers:{authorization:'Bearer ' + token}});
    assert.equal((await instances[0].project('demo', request)).role, role);
  }
  assert.equal(saved.owner, 'admin');
  assert.notEqual(saved.storage_id, 'demo');
  assert.notEqual(saved.manage, tokens.manage);
  assert.notEqual(saved.submit, tokens.submit);
  assert.equal((await db.first("SELECT storage_id FROM acl_projects WHERE id='old'")).storage_id, 'old');
  assert.ok(await openAccountService({...legacy, configuration:{...configuration, projects:[]}, resolveSecret:() => undefined}));
  await assert.rejects(openAccountService({...legacy, configuration:{server:{id:'different', name:'Team'}}}), /another server/);
});

test('temporary submit grants expire and revoke independently of the project token', async t => {
  const db = database(t), endpoint = 'https://service.example/team/', origin = 'https://app.example';
  const secret = 'submit-credential-for-this-fixture-only';
  const service = await openAccountService({db,endpoint,adminPassword:'test-admin-password',resolveSecret:key=>key==='SUBMIT'?secret:'manage-credential-for-this-fixture-only',
    configuration:{server:{id:'test',name:'Test'},projects:[{id:'alpha',name:'Alpha',allowedOrigins:[origin],credentials:{submit:'SUBMIT',manage:'MANAGE'}}]}});
  const request = (token, from=origin) => new Request(endpoint + 'projects/alpha/submit-session',{method:'POST',headers:{origin:from,authorization:'Bearer '+token}});
  const issue = async () => {
    const reply = await service.submitSession('alpha',request(secret),false);
    assert.equal(reply.status,200); assert.equal(reply.headers.get('cache-control'),'no-store');
    const grant = await reply.json();
    assert.ok(grant.expires > Date.now() && grant.expires <= Date.now()+1800000);
    return grant.token;
  };
  assert.equal((await service.submitSession('alpha',request('manage-credential-for-this-fixture-only'),false)).status,401);
  assert.equal((await service.submitSession('alpha',request(secret,'https://elsewhere.example'),false)).status,403);
  const token = await issue();
  assert.equal((await service.project('alpha',request(token))).role,'submit');
  assert.equal((await service.project('alpha',request(token,new URL(endpoint).origin))).role,undefined);
  assert.equal((await service.project('other',request(token))),undefined);
  assert.equal((await service.submitSession('alpha',request(token),false)).status,401);
  assert.equal((await service.submitSession('alpha',request(token),true)).status,204);
  assert.equal((await service.project('alpha',request(token))).role,undefined);
  const expired = await issue();
  await db.batch([{sql:'UPDATE acl_submit_sessions SET expires=0'}]);
  assert.equal((await service.project('alpha',request(expired))).role,undefined);
  const rotated = await issue();
  await db.batch([{sql:"UPDATE acl_projects SET submit=lower(hex(randomblob(32))) WHERE id='alpha'"}]);
  assert.equal((await service.project('alpha',request(rotated))).role,undefined);
});

test('submit token ciphertext does not replace the verifier and cannot be moved between projects', async t => {
  const db = database(t), endpoint = 'https://test.example/team/', origin = new URL(endpoint).origin;
  const service = await openAccountService({db,endpoint,adminPassword:'test-admin-password',projectTokenKey:'ba'.repeat(32),resolveSecret(){},
    configuration:{server:{id:'test',name:'Test'},projects:[]}});
  let cookie = '';
  const post = (path,body={}) => service.handle(new Request(endpoint+'account/'+path,{method:'POST',
    headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(body)}));
  const login = await post('login',{username:'admin',password:'test-admin-password'});
  cookie = login.headers.get('set-cookie').split(';')[0];
  const {tokens} = await (await post('projects',{id:'alpha',name:'Alpha'})).json();
  await post('projects',{id:'beta',name:'Beta'});
  const saved = await db.first("SELECT sealed FROM acl_project_submit_tokens WHERE project='alpha'");
  assert.ok(!saved.sealed.includes(tokens.submit));
  assert.ok((await (await post('projects/alpha/tokens/submit/reveal')).json()).token === tokens.submit);
  await db.batch([{sql:"UPDATE acl_project_submit_tokens SET sealed=? WHERE project='beta'",args:[saved.sealed]}]);
  assert.equal((await post('projects/beta/tokens/submit/reveal')).status,409);
  const {token} = await (await post('projects/alpha/tokens/submit')).json();
  assert.notEqual(token,tokens.submit);
  assert.ok((await (await post('projects/alpha/tokens/submit/reveal')).json()).token === token);
});
