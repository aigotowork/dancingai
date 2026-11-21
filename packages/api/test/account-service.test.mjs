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
  assert.equal(saved.owner, 'admin');
  assert.notEqual(saved.storage_id, 'demo');
  assert.notEqual(saved.manage, tokens.manage);
  assert.notEqual(saved.submit, tokens.submit);
  assert.equal((await db.first("SELECT storage_id FROM acl_projects WHERE id='old'")).storage_id, 'old');
  assert.ok(await openAccountService({...legacy, configuration:{...configuration, projects:[]}, resolveSecret:() => undefined}));
  await assert.rejects(openAccountService({...legacy, configuration:{server:{id:'different', name:'Team'}}}), /another server/);
});
