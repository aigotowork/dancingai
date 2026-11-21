import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from 'node:http';
import {createFeedback} from '@dancingai/feedback/node';
import {createLocalFeedbackApplication} from '@dancingai/api/local-feedback/node';
import {createFeedbackServiceBinding} from '@dancingai/api/feedback/node';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {observeFeedbackListWork} from './support/feedback-list-work.mjs';
const good=r=>{assert.equal(r.ok,true,JSON.stringify(r));return r.value;};
for(const kind of ['files','sqlite'])test(`${kind}: existing native directory history requires explicit admission, foreign ownership stays denied`,async t=>{
 const root=await mkdtemp(join(tmpdir(),'feedback-existing-'));await mkdir(join(root,'elsewhere'));
 const owner=await createFeedback({storage:kind==='files'?{kind}:{kind,database:join(root,'f.db')},cwd:root,workspaceRoot:root,configFile:false});let host;
 t.after(async()=>{await host?.close();await owner.close();await rm(root,{recursive:true,force:true});});
 const make=async(directory,extra={})=>good(await owner.createAnnotation({directory,draft:{metadata:{schema:'feedback-annotation',status:'open',target:{kind:'directory',ref:'.'},...extra},content:'Existing canonical feedback'}})).address;
 const existing=await make('.'),outside=await make('elsewhere'),foreign=await make('.',{feedbackService:{serverId:'other',spaceId:'one'}});
 const oldReply=good(await owner.createReply({to:existing,content:'Existing reply'})).address;
 const foreignReply=good(await owner.createReply({to:foreign,content:'Foreign discussion'})).address;
 const resource=good(await owner.importResource({directory:'.',name:'existing.txt',mediaType:'text/plain',bytes:Buffer.from('original bytes')}));
 good(await owner.attachResource(existing,resource.address));
 const before=(await owner.service.queries.read(existing)).items[0].record;
 const open=async(enabled,feedback=owner)=>{
  host=await createLocalFeedbackApplication({roots:[],feedbackService:createFeedbackServiceBinding({server:{id:'s',name:'S'},actor:async()=>({id:'a'}),spaces:[{id:'one',name:'One',feedback,directory:'.',...(enabled?{existingRecords:{access:'read-write'}}:{})}]})});
  return openFeedbackClient({origin:await host.start(),serverId:'s'});
 };
 let c=await open(false);assert.equal((await c.listFeedback({spaceId:'one'})).items.length,0);await assert.rejects(c.readFeedback({spaceId:'one',feedbackId:existing}));await host.close();
 c=await open(true);assert.deepEqual((await c.listFeedback({spaceId:'one'})).items.map(i=>i.address),[existing]);
 const read=await c.readFeedback({spaceId:'one',feedbackId:existing});assert.equal(read.discussion.responses.items[0].address,oldReply);
 assert.equal(Buffer.from((await c.readAttachment({spaceId:'one',feedbackId:existing,resourceId:read.attachments.items[0].resourceId})).bytesBase64,'base64').toString(),'original bytes');
 assert.deepEqual((await owner.service.queries.read(existing)).items[0].record,before); // Admission never stamps or migrates content.
 for(const address of [outside,foreign,foreignReply])await assert.rejects(c.readFeedback({spaceId:'one',feedbackId:address}));
 assert.deepEqual(await c.lookupRequest({spaceId:'one',requestId:'old-unknown'}),{state:'not-found'});
 assert.equal((await c.reply({spaceId:'one',feedbackId:oldReply,requestId:'new-reply',body:'New explicit reply'})).state,'saved');
 assert.equal((await c.setStatus({spaceId:'one',feedbackId:existing,requestId:'new-status',status:'resolved'})).state,'saved');
 const foreignChild=good(await owner.createReply({to:existing,content:'Foreign marked response',feedbackService:{serverId:'other',spaceId:'one'}})).address;
 await assert.rejects(c.readFeedback({spaceId:'one',feedbackId:foreignChild}));
 const after=await c.readFeedback({spaceId:'one',feedbackId:existing});assert.equal(after.discussion.responses.items.length,2);assert.equal(after.record.record.metadata.feedbackService,undefined);assert.equal(after.discussion.responses.coverage.complete,false);
 await host.close();
 c=await open(true,{...owner,async listDirectory(input){const result=await owner.listDirectory(input);return {...result,items:[],coverage:{...result.coverage,complete:false}};}});
 await assert.rejects(c.readFeedback({spaceId:'one',feedbackId:existing}),/503/);
});

for (const kind of ['files', 'sqlite']) test(`${kind}: list admission observes fresh records and withholds a revoked result`, async t => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-list-admission-'));
  await mkdir(join(root, 'annotations'));
  const owner = await createFeedback({cwd: root, workspaceRoot: root, configFile: false,
    storage: kind === 'files' ? {kind} : {kind, database: join(root, 'feedback.sqlite')}});
  let host, beforeRead, afterList, actor = {id: 'reader', spaceIds: ['one']};
  t.after(async () => {await host?.close(); await owner.close(); await rm(root, {recursive: true, force: true});});
  const seed = async (name, marker) => good(await owner.service.create(`annotations/${name}.yaml`, {metadata: {
    schema: 'feedback-annotation', status: 'open', target: {kind: 'directory', ref: '.'},
    ...(marker === undefined ? {} : {feedbackService: marker}),
  }, content: name})).address;
  const matching = await seed('matching', {serverId: 's', spaceId: 'one'});
  const foreign = await seed('foreign', {serverId: 'other', spaceId: 'one'});
  const unmarked = await seed('unmarked');
  const changing = await seed('changing', {serverId: 's', spaceId: 'one'});
  const measured = observeFeedbackListWork(owner);
  const originalRead = measured.feedback.service.queries.read;
  const feedback = {...measured.feedback,
    async listDirectory(input) {const value = await measured.feedback.listDirectory(input); await afterList?.(); return value;},
    service: {...measured.feedback.service, queries: {...measured.feedback.service.queries,
      async read(...args) {await beforeRead?.(args[0]); return originalRead(...args);},
    }},
  };
  const binding = createFeedbackServiceBinding({server: {id: 's', name: 'Server'},
    actor: measured.actor(async () => actor), spaces: [{id: 'one', name: 'One', feedback, directory: 'annotations', existingRecords: {access: 'read-write'}}]});
  host = await createLocalFeedbackApplication({roots: [], feedbackService: binding});
  const client = await openFeedbackClient({origin: await host.start(), serverId: 's'});
  afterList = async () => {
    good(await owner.service.edit(changing, {metadata: {set: {feedbackService: {serverId: 'other', spaceId: 'one'}}}}));
    afterList = undefined;
  };
  measured.begin();
  const list = await client.listFeedback({spaceId: 'one', filter: {limit: 200}});
  assert.deepEqual(list.items.map(item => item.address).sort(), [matching, unmarked].sort());
  assert.equal(list.complete, true);
  const work = measured.snapshot();
  assert.equal(work.phases.listDirectory.calls, 1);
  assert.equal(work.phases['queries.read'].calls, 4);
  assert.equal(work.distinctReadAddresses, 4);
  assert.ok(work.events.every(event => event.endMs >= event.startMs));
  assert.equal((await owner.service.queries.read(foreign)).items[0].record.metadata.feedbackService.serverId, 'other');
  // A new request must read the now-foreign marker again; neither a summary nor an earlier admission is a grant.
  measured.begin();
  beforeRead = address => {if (address === matching) actor = undefined;};
  await assert.rejects(client.listFeedback({spaceId: 'one', filter: {limit: 200}}), error => error.status === 401);
  await measured.whenDrained();
  assert.equal(measured.snapshot().phases['queries.read'].calls, 4);
});

for (const mode of ['client-abort', 'binding-stop']) test(`files: list cancellation drains the admitted call without starting another read (${mode})`, {timeout: 10000}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-list-cancel-'));
  await mkdir(join(root, 'annotations'));
  const owner = await createFeedback({cwd: root, workspaceRoot: root, configFile: false, storage: {kind: 'files'}});
  const entered = Promise.withResolvers(), release = Promise.withResolvers(), responseClosed = Promise.withResolvers();
  let binding, server, reads = 0, listCalls = 0;
  t.after(async () => {
    release.resolve(); binding?.stopAdmission(); await binding?.whenDrained(); await binding?.dispose();
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    await owner.close(); await rm(root, {recursive: true, force: true});
  });
  for (const name of ['a', 'b']) good(await owner.service.create(`annotations/${name}.yaml`, {metadata: {
    schema: 'feedback-annotation', status: 'open', target: {kind: 'directory', ref: '.'}, feedbackService: {serverId: 's', spaceId: 'one'},
  }, content: name}));
  const feedback = {...owner,
    async listDirectory(...args) {
      listCalls++; const value = await owner.listDirectory(...args);
      if (mode === 'binding-stop') {entered.resolve(); await release.promise;}
      return value;
    },
    service: {...owner.service, queries: {...owner.service.queries,
      async read(...args) {
        reads++; const value = await owner.service.queries.read(...args);
        if (mode === 'client-abort' && reads === 1) {entered.resolve(); await release.promise;}
        return value;
      },
    }},
  };
  server = createServer((request, response) => {
    if (request.url.endsWith('/list')) response.once('close', () => {if (!response.writableFinished) responseClosed.resolve();});
    void binding.handle(request, response).then(handled => {if (!handled) response.writeHead(404).end();}, () => {response.writeHead(503).end();});
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const endpoint = `http://127.0.0.1:${server.address().port}/team/tools/inspect/`;
  binding = createFeedbackServiceBinding({endpoint, server: {id: 's', name: 'Server'}, actor: async () => ({id: 'reader', spaceIds: ['one']}),
    spaces: [{id: 'one', name: 'One', feedback, directory: 'annotations'}]});
  const client = await openFeedbackClient({endpoint, serverId: 's'}), caller = new AbortController();
  const aborted = new Error('Original list caller closed');
  const outcome = client.listFeedback({spaceId: 'one', filter: {limit: 200}}, {signal: caller.signal})
    .then(value => ({value}), error => ({error}));
  await entered.promise;
  if (mode === 'client-abort') {
    caller.abort(aborted);
    assert.ok((await outcome).error, 'The cancelled client must receive no list payload');
    await responseClosed.promise; // Observe the real HTTP close before releasing the original native call.
  } else binding.stopAdmission();
  let drained = false;
  const draining = binding.whenDrained().then(() => {drained = true;});
  await Promise.resolve();
  assert.equal(drained, false, 'An admitted public native call is still pending');
  release.resolve(); await draining;
  const result = await outcome;
  assert.equal(result.value, undefined);
  if (mode === 'binding-stop') assert.equal(result.error.status, 503);
  assert.equal(listCalls, 1);
  assert.equal(reads, mode === 'client-abort' ? 1 : 0, 'No next record admission begins after cancellation');
  assert.equal((await owner.service.queries.read('annotations/a.yaml')).items[0].state, 'valid', 'The borrowed owner stays open');
});
