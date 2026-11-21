import assert from 'node:assert/strict';
import {mkdtemp, mkdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {createHostedApi} from '@dancingai/api/hosted';
import {openFeedbackClient} from '@dancingai/api/feedback';
import {createContextClient} from '@dancingai/api/context';
import {createServerServiceFoundation, createSqliteRepositories, migrateSqliteRepositories} from '@dancingai/api/inspection/node';
import {PROTOCOL_VERSION, RPC_METHODS} from '@dancingai/inspection-contracts/protocol';
import {WebSocket} from 'ws';

test('managed projects bind request, resource and credential authority to the same namespace', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dancingai-projects-'));
  const ui = join(root, 'ui');
  await mkdir(ui);
  await writeFile(join(ui, 'index.html'), '<html><head></head><body></body></html>');
  const pageOrigin = 'https://same.example';
  const project = id => ({id, name: id, allowedOrigins: id === 'alpha' ? [pageOrigin] : [], credentials: {manage: id.toUpperCase() + '_MANAGE', submit: id.toUpperCase() + '_SUBMIT', publish: id.toUpperCase() + '_PUBLISH'}});
  const configuration = {server: {id:'fixture',name:'Fixture'}, projects: [project('alpha'), project('beta')]};
  const secrets = Object.fromEntries(configuration.projects.flatMap(item => Object.values(item.credentials).map(id => [id, `test-only-secret-${id}-1234567890123456`])));
  let server;
  t.after(async () => {await server?.close(); await rm(root, {recursive: true, force: true});});
  const start = async () => server = await createHostedApi({managed: {dataDirectory:root,configuration,resolveSecret: ref => secrets[ref]}, basePath:'/team/', workbench:{directory:ui}, logger() {}});
  await start();
  const options = (id, credential) => ({endpoint:server.endpoint + `projects/${id}/`,headers:{authorization:'Bearer ' + secrets[credential]}});
  const alpha = await openFeedbackClient(options('alpha','ALPHA_MANAGE'));
  const submit = await openFeedbackClient(options('alpha','ALPHA_SUBMIT'));
  const beta = await openFeedbackClient(options('beta','BETA_MANAGE'));
  const preflight = id => fetch(options(id,'ALPHA_SUBMIT').endpoint+'service.json', {method:'OPTIONS',headers:{origin:pageOrigin,
    'access-control-request-method':'GET','access-control-request-headers':'authorization'}});
  const allowed = await preflight('alpha');
  assert.equal(allowed.status,204);
  assert.equal(allowed.headers.get('access-control-allow-origin'),pageOrigin);
  assert.equal((await preflight('beta')).status,403);
  assert.equal(submit.discovery.project.capabilities.read, false);
  await assert.rejects(() => openFeedbackClient(options('beta','ALPHA_MANAGE')), {status:401});
  await assert.rejects(() => submit.listFeedback({}), {status:403});
  const post = (id, credential, method, input) => {
    const {endpoint, headers} = options(id, credential);
    return fetch(endpoint + 'api/v1/feedback-service/' + method, {method:'POST',headers:{...headers,'x-feedback-server-id':'fixture','content-type':'application/json'},body:JSON.stringify(input)});
  };
  assert.equal((await post('alpha','ALPHA_MANAGE','list',{spaceId:'alpha'})).status,409);
  assert.equal((await fetch(server.endpoint + 'api/v1/feedback-service/discovery')).status,404);
  const discovery = await post('alpha','ALPHA_MANAGE','discovery',{}).then(res => res.json());
  assert.equal(discovery.protocol,'feedback-service/v5');
  assert.equal(discovery.project.id,'alpha');
  assert.ok(!Object.hasOwn(discovery,'spaces'));
  const publication = projectId => ({projectId,buildId:'same-build',scripts:[{url:'https://same.example/main.js',sha256:'1'.repeat(64),map:{version:3,sources:['src/index.ts'],names:[],mappings:'AAAA'}}]});
  const publish = (projectId, credential, body) => {
    const {endpoint, headers} = options(projectId,credential);
    return fetch(endpoint+'api/v1/source-builds',{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify(body)});
  };
  assert.equal((await publish('beta','ALPHA_PUBLISH',publication('beta'))).status,401);
  assert.equal((await publish('alpha','ALPHA_PUBLISH',publication('beta'))).status,403);
  for (const [id, credential, client] of [['alpha','ALPHA_PUBLISH',alpha],['beta','BETA_PUBLISH',beta]]) {
    assert.equal((await publish(id,credential,publication(id))).status,200);
    assert.equal((await client.readSourceBuilds({buildId:'same-build'})).items[0].projectId,id);
  }
  const capture = {snapshot:{kind:'component',basis:'runtime',page:{url:'https://same.example/',title:'Same'},capturedAt:'2026-11-21T00:00:00.000Z',component:{id:'fixture',displayName:'Fixture'},scope:{sessionId:'fixture'},gaps:[]}};
  const own = createContextClient(options('alpha','ALPHA_SUBMIT'));
  const managed = createContextClient(options('alpha','ALPHA_MANAGE'));
  const imported = await own.importCapture({capture});
  assert.equal(imported.result.state,'saved');
  assert.equal((await managed.read({resourceAddress:imported.result.reference.resourceAddress})).state,'available');
  assert.notEqual((await createContextClient(options('beta','BETA_MANAGE')).read({resourceAddress:imported.result.reference.resourceAddress})).state,'available');
  const managerResource = await managed.importCapture({capture});
  assert.notEqual((await own.read({resourceAddress:managerResource.result.reference.resourceAddress})).state,'available');
  const attachment = await submit.uploadAttachment({spaceId:'alpha', requestId:'alpha-upload', name:'proof.txt', mediaType:'text/plain', bytes:Buffer.from('proof')});
  assert.equal(attachment.state, 'saved');
  const body = {requestId:'same-request', conversations:[{comments:[{body:'alpha',contextRefs:[{markerId:1,reference:imported.result.reference}],attachmentRefs:[{resourceId:attachment.attachment.resourceId}],pageAnchors:[{pageUrl:'https://same.example/',domId:'same'}]}]}]};
  const result = await submit.submitFeedback(body);
  assert.equal(result.state,'returned',JSON.stringify(result));
  const feedbackId = result.result.value.steps.find(step => step.kind === 'annotation').address;
  assert.equal((await alpha.listPageFeedback({pageUrl:'https://same.example/'})).items.length,1);
  assert.equal((await beta.listFeedback({})).items.length,0);
  await assert.rejects(() => beta.readFeedback({feedbackId}), {status:404});
  const original = await alpha.readFeedback({feedbackId});
  assert.equal((await alpha.readAttachment({feedbackId,resourceId:original.attachments.items[0].resourceId})).bytesBase64,'cHJvb2Y=');
  assert.equal((await beta.submitFeedback({requestId:'same-request',conversations:[{comments:[{body:'beta',contextRefs:[]}]}]})).state,'returned');
  assert.equal((await submit.lookupRequest({requestId:'same-request'})).state,'found');
  await server.close();
  secrets.ALPHA_SUBMIT += '-rotated';
  configuration.projects[1].status = 'disabled';
  await start();
  assert.equal((await (await openFeedbackClient(options('alpha','ALPHA_SUBMIT'))).lookupRequest({requestId:'same-request'})).state,'found');
  await assert.rejects(() => openFeedbackClient(options('beta','BETA_MANAGE')), {status:404});
});

test('native ticket URLs admit only the selected managed project', async t => {
  const root = await mkdtemp(join(tmpdir(), 'dancingai-managed-native-'));
  let server;
  t.after(async () => {await server?.close(); await rm(root, {recursive: true, force: true});});
  const filename = join(root, 'inspection.sqlite'), ui = join(root, 'ui'), operatorSecret = 'disposable-managed-native-operator-credential';
  await mkdir(ui);
  await writeFile(join(ui, 'index.html'), '<html><head></head><body></body></html>');
  await migrateSqliteRepositories({filename});
  const foundation = () => ({repositories: createSqliteRepositories({filename}), operatorSecret});
  const seed = createServerServiceFoundation(foundation());
  await seed.open();
  const operator = seed.authenticateOperator(operatorSecret), origin = 'https://fixture.example';
  const projects = [];
  let credential;
  try {
    for (const name of ['alpha', 'beta']) {
      const project = await seed.projects.create(operator, {name, mutationId:name, allowedOrigins:[origin]});
      const owner = await seed.forProject(operator, project.id);
      const issued = await seed.auth.createCredential(owner, {principalId:name, preset:'admin', issuanceId:name});
      if (name === 'alpha') credential = issued.token;
      else await seed.projects.setStatus(operator, project.id, {expectedRevision:project.revision,status:'disabled',mutationId:'disable-native-beta'});
      projects.push({id:project.id, name, allowedOrigins:[origin], credentials:{manage:name.toUpperCase()+'_MANAGE',submit:name.toUpperCase()+'_SUBMIT'}, inspection:true});
    }
  } finally {await seed.dispose();}
  const secret = name => 'disposable-managed-feedback-credential-' + name;
  server = await createHostedApi({managed:{dataDirectory:root,configuration:{server:{id:'fixture',name:'Fixture'},projects},resolveSecret:secret},
    inspection:{mode:'hosted',profile:'durable-v1',foundation:foundation()},workbench:{directory:ui},logger(){}});
  const [alpha,beta] = projects.map(p => server.endpoint + `projects/${p.id}/`);
  const client = await openFeedbackClient({endpoint:alpha,headers:{authorization:'Bearer '+secret('ALPHA_MANAGE')}});
  assert.equal(client.discovery.inspection.clientPath, new URL('client',alpha).pathname);
  const feedbackOnly = await openFeedbackClient({endpoint:beta,headers:{authorization:'Bearer '+secret('BETA_MANAGE')}});
  assert.equal(feedbackOnly.discovery.inspection,undefined);
  assert.equal((await feedbackOnly.createFeedback({requestId:'native-disabled-feedback',body:'Feedback remains available',contextRefs:[]})).state,'saved');
  const ticket = (endpoint, token, projectId) => fetch(endpoint+'api/v1/connection-tickets', {method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json',origin},
    body: JSON.stringify({type:'request',id:'fixture-request',method:RPC_METHODS.issueConnectionTicket,params:{role:'client',profile:'durable-v1',projectId,origin}})});
  assert.equal((await ticket(beta,credential,projects[0].id)).status,403);
  assert.equal((await ticket(alpha,secret('ALPHA_MANAGE'),projects[0].id)).status,401);
  const issued = await ticket(alpha,credential,projects[0].id);
  assert.equal(issued.status,200);
  const {ok, result} = await issued.json();
  assert.equal(ok,true);
  const connect = endpoint => new Promise((resolve,reject) => {
    const socket = new WebSocket(new URL('client',endpoint).href.replace('http:', 'ws:'),{origin});
    const timer = setTimeout(() => {socket.terminate(); reject(new Error('Native authentication timed out'));},5000);
    socket.once('open',()=>socket.send(JSON.stringify({id:'socket-auth',type:'request',method:RPC_METHODS.authenticate,
      params:{protocolVersion:PROTOCOL_VERSION,role:'client',profile:'durable-v1',ticket:result.ticket}})));
    socket.once('message',data=>{resolve(JSON.parse(data.toString()));socket.close();});
    socket.once('error',reject);
    socket.once('close',()=>{clearTimeout(timer);resolve(undefined);});
  });
  assert.notEqual((await connect(beta))?.ok,true);
  assert.equal((await connect(alpha))?.ok,true,'a foreign route cannot consume the original ticket');
});
