import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createFeedbackSessionCoordinator, installFeedbackSessionBridge, connectFeedbackSessionBridge, validateFeedbackSessionRequest, validateFeedbackSessionWire, FEEDBACK_SESSION_PROTOCOL as protocol} from '../../../dist/feedback-ui/feedback-session/index.js';
const scope = {documentGeneration: 'document-1', namespace: 'tools'};
const page = {ownerId: 'page-1', host: 'page'}, extension = {ownerId: 'extension-1', host: 'extension'};
const request = requestId => ({requestId, operation: 'show'});
const handler = show => ({show, addLocalCapture: async () => true, addRetainedCapture: async () => true});
const settle = async () => {for (let i = 0; i < 12; i++) await Promise.resolve();};
const retainedRequest = requestId => {
  const snapshot = {kind:'component',basis:'runtime',page:{url:'https://example.test/',title:'Example'},capturedAt:'2026-10-30T12:00:00Z',component:{id:'a',displayName:'Account'},scope:{sessionId:'original-runtime'},gaps:[]};
  return {requestId,operation:'add-retained',capture:{snapshot},retention:{state:'saved',reference:{resourceAddress:'contexts/a.json',readUrl:'http://localhost:6440/context/a',summary:{kind:'component',basis:'runtime',page:snapshot.page,capturedAt:snapshot.capturedAt,label:'Account',lanes:['summary','snapshot']}},steps:[]}};
};

test('both load orders claim once, later proxies never call their own handler, and tombstones deduplicate', async () => {
  for (const order of [[page,extension],[extension,page]]) {
    const coordinator = createFeedbackSessionCoordinator(scope); let firstCalls=0, secondCalls=0;
    const first = coordinator.connect(order[0],handler(async()=>{firstCalls++;return true;}));
    const second = coordinator.connect(order[1],handler(async()=>{secondCalls++;return true;}));
    assert.deepEqual(await second.currentOwner(),order[0]);
    const expected={requestId:'show-1',state:'accepted',ownerId:order[0].ownerId};
    assert.deepEqual(await second.request(request('show-1')),expected);
    assert.equal(await second.acknowledge('show-1'),true);
    assert.deepEqual(await first.request(request('show-1')),expected);
    assert.equal(firstCalls,1);assert.equal(secondCalls,0);
    first.dispose();assert.equal((await second.request(request('owner-gone'))).state,'unknown');
    assert.deepEqual(await second.currentOwner(),order[0]);
    const reconnected=coordinator.connect(order[0],handler(async()=>{firstCalls++;return true;}));
    assert.equal((await reconnected.request(request('new'))).state,'accepted');
    assert.equal(coordinator.release(order[0].ownerId),true);coordinator.dispose();
  }
});

test('timeout and concurrent duplicates observe original late result without redispatch', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const coordinator=createFeedbackSessionCoordinator(scope);let finish,calls=0;
  const client=coordinator.connect(page,handler(()=>{calls++;return new Promise(resolve=>{finish=resolve;});}));
  const a=client.request(request('slow')),b=client.request(request('slow'));await settle();
  t.mock.timers.tick(5000);assert.equal((await a).state,'unknown');assert.equal((await b).state,'unknown');assert.equal(calls,1);
  assert.equal(coordinator.release(page.ownerId),false);assert.equal(await client.acknowledge('slow'),false);
  finish(true);await settle();assert.equal((await client.outcome('slow')).state,'accepted');
  assert.equal(await client.acknowledge('slow'),true);assert.equal((await client.request(request('slow'))).state,'accepted');assert.equal(calls,1);
  coordinator.dispose();
});

test('handler throw is sticky unknown, no owner takeover or automatic replay', async()=>{
  const coordinator=createFeedbackSessionCoordinator(scope);let calls=0;
  const client=coordinator.connect(page,handler(async()=>{calls++;throw Error('lost acknowledgement');}));
  assert.equal((await client.request(request('throw'))).state,'unknown');
  assert.equal(coordinator.release(page.ownerId),false);client.dispose();
  const other=coordinator.connect(extension,handler(async()=>{throw Error('must not execute');}));
  assert.equal((await other.request(request('throw'))).state,'unknown');assert.equal(calls,1);
  assert.equal((await other.request(request('other'))).state,'unknown');coordinator.dispose();
});

test('128 unacknowledged and 4096 lifetime IDs reject rather than evict; acknowledge frees result budget',async()=>{
  const coordinator=createFeedbackSessionCoordinator(scope);const client=coordinator.connect(page,handler(async()=>true));
  for(let i=0;i<128;i++)assert.equal((await client.request(request(`id-${i}`))).state,'accepted');
  assert.equal((await client.request(request('overflow'))).state,'rejected');
  for(let i=0;i<128;i++)assert.equal(await client.acknowledge(`id-${i}`),true);
  for(let i=128;i<4096;i++){assert.equal((await client.request(request(`id-${i}`))).state,'accepted');await client.acknowledge(`id-${i}`);}
  assert.equal((await client.request(request('lifetime-overflow'))).state,'rejected');
  assert.equal((await client.request(request('id-0'))).state,'accepted');coordinator.dispose();
});

test('eight running operations are bounded and Document disposal resolves waiters unknown',async()=>{
  const coordinator=createFeedbackSessionCoordinator(scope);const client=coordinator.connect(page,handler(()=>new Promise(()=>{})));
  const pending=Array.from({length:8},(_,i)=>client.request(request(`pending-${i}`)));
  assert.equal((await client.request(request('ninth'))).state,'rejected');coordinator.dispose();
  assert.ok((await Promise.all(pending)).every(reply=>reply.state==='unknown'));
});

test('retained payload is detached, conflicting ID rejected, and wire has no submit/capture capability',async()=>{
  const coordinator=createFeedbackSessionCoordinator(scope);let observed;
  const client=coordinator.connect(page,{show:async()=>true,addRetainedCapture:async capture=>{observed=capture;return true;}});
  const input=retainedRequest('frozen');const completion=client.request(input);input.capture.snapshot.component.displayName='Changed';await completion;
  assert.equal(observed.snapshot.component.displayName,'Account');assert.equal((await client.request(input)).state,'rejected');
  assert.throws(()=>validateFeedbackSessionRequest({...request('bad'),operation:'submit'}));
  assert.throws(()=>validateFeedbackSessionRequest({...retainedRequest('bad'),retention:{state:'failed',effect:'unknown',steps:[],message:'unknown'}}));
  assert.throws(()=>validateFeedbackSessionWire({protocol,type:'call',scope,callId:'call',call:{operation:'capture'}}));
  const isolated=createFeedbackSessionCoordinator({...scope,namespace:'isolated:subject'});const subject=isolated.connect(extension,handler(async()=>true));
  assert.deepEqual(await subject.currentOwner(),extension);assert.deepEqual(await client.currentOwner(),page);
  isolated.dispose();coordinator.dispose();
});

function fakeWindow(){
  const listeners=new Map();
  const window={document:{},MessageChannel,addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);},removeEventListener(type,fn){listeners.get(type)?.delete(fn);},postMessage(data,_origin,ports){queueMicrotask(()=>window.emit('message',{data,ports,source:window}));},emit(type,event){for(const fn of [...(listeners.get(type)??[])])fn(event);}};
  window.top=window;return window;
}

test('a same-origin child connects the outer Document installation without relaxing Window message admission', async () => {
  const window = fakeWindow(), lease = installFeedbackSessionBridge({window, namespace: 'tools'});
  const previous = globalThis.window;
  let client, calls = 0;
  globalThis.window = {document: {}};
  window.postMessage = () => {throw Error('Cross-Document postMessage has the wrong source');};
  try {
    client = await connectFeedbackSessionBridge({window, namespace: 'tools', owner: page, handler: handler(async () => {calls++; return true;})});
    assert.equal((await client.request(request('outer-from-child'))).state, 'accepted');
    assert.deepEqual(await client.currentOwner(), page);
    assert.equal(calls, 1);
    window.emit('pagehide', {persisted: false});
    await assert.rejects(client.currentOwner(), /disposed|unavailable|ended/);
  } finally {
    client?.dispose(); lease.dispose();
    if (previous === undefined) delete globalThis.window; else globalThis.window = previous;
  }
});

test('native Notes results cross MessagePorts to the original owner and older owners refuse without takeover', async t => {
  for (const supported of [true, false]) {
    const window = fakeWindow(), lease = installFeedbackSessionBridge({window, namespace: 'tools'}); let calls = 0, other = 0;
    const original = await connectFeedbackSessionBridge({window, namespace: 'tools', owner: page, handler: {...handler(async () => true), ...(supported ? {callNotes: async (_method, input) => {calls++; return {state: 'accepted', version: input.expected};}} : {})}});
    const proxy = await connectFeedbackSessionBridge({window, namespace: 'tools', owner: extension, handler: {...handler(async () => true), callNotes: async () => {other++; throw Error('must not dispatch');}}});
    t.after(() => {original.dispose(); proxy.dispose(); lease.dispose(); window.emit('pagehide', {persisted: false});});
    const input = {requestId: 'notes-cross', operation: 'notes', method: 'update', input: {requestId: 'notes-cross', expected: {draftId: 'original', revision: 2}, body: 'Original editor'}};
    const reply = await proxy.request(input);
    assert.equal(reply.state, supported ? 'accepted' : 'rejected');
    if (supported) assert.deepEqual(reply.value, {state: 'accepted', version: input.input.expected});
    assert.deepEqual(await proxy.request(input), reply);
    assert.equal(calls, supported ? 1 : 0); assert.equal(other, 0);
  }
});

test('Notes observations do not consume the lifetime mutation ledger', async () => {
  const coordinator = createFeedbackSessionCoordinator(scope);
  const client = coordinator.connect(page, {...handler(async () => true), callNotes: async () => ({content: 'observation'})});
  for (let index = 0; index < 4100; index++) assert.equal((await client.request({requestId: `read-${index}`, operation: 'notes', method: 'read', input: {}})).state, 'accepted');
  assert.equal((await client.request(request('after-observations'))).state, 'accepted');
  coordinator.dispose();
});

test('add-local freezes material, has no retention authority and preserves original ID outcomes', async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const coordinator = createFeedbackSessionCoordinator(scope); let calls = 0, finish, observed;
  const client = coordinator.connect(page, {...handler(async () => true), addLocalCapture: capture => {calls++; observed = capture; return new Promise(resolve => {finish = resolve;});}});
  const {capture} = retainedRequest('fixture'); const input = {requestId: 'local-once', operation: 'add-local', capture};
  const first = client.request(input); capture.snapshot.component.displayName = 'changed after dispatch'; await settle();
  assert.equal(observed.snapshot.component.displayName, 'Account'); assert.equal(calls, 1);
  assert.throws(() => validateFeedbackSessionRequest({...input, retention: retainedRequest('x').retention}), /Unsupported/);
  t.mock.timers.tick(5000); assert.equal((await first).state, 'unknown'); assert.equal(await client.acknowledge('local-once'), false);
  finish(true); await settle(); assert.equal((await client.outcome('local-once')).state, 'accepted');
  await client.acknowledge('local-once'); assert.equal((await client.request(input)).state, 'accepted'); assert.equal(calls, 1);
  coordinator.dispose();
});

test('add-local crosses MessagePorts to the original owner once without invoking retain or another editor', async t => {
  const window = fakeWindow(), lease = installFeedbackSessionBridge({window, namespace: 'tools'}); let local = 0, other = 0;
  const original = await connectFeedbackSessionBridge({window, namespace: 'tools', owner: page, handler: {show: async () => true, addLocalCapture: async () => {local++; return true;}, addRetainedCapture: async () => {throw Error('retain must not run');}}});
  const proxy = await connectFeedbackSessionBridge({window, namespace: 'tools', owner: extension, handler: {...handler(async () => {other++; return true;}), addLocalCapture: async () => {other++; return true;}}});
  t.after(() => {original.dispose(); proxy.dispose(); lease.dispose(); window.emit('pagehide', {persisted: false});});
  const input = {requestId: 'local-cross-world', operation: 'add-local', capture: retainedRequest('fixture').capture};
  assert.equal((await proxy.request(input)).state, 'accepted'); assert.equal((await proxy.request(input)).state, 'accepted');
  assert.equal(local, 1); assert.equal(other, 0);
});

test('shared MAIN installation leases and MessagePorts route two worlds through original owner',async t=>{
  const window=fakeWindow();const leaseA=installFeedbackSessionBridge({window,namespace:'tools'}),leaseB=installFeedbackSessionBridge({window,namespace:'tools'});
  assert.deepEqual(leaseA.scope,leaseB.scope);let pageCalls=0,extensionCalls=0;
  const a=await connectFeedbackSessionBridge({window,namespace:'tools',owner:page,handler:handler(async()=>{pageCalls++;return true;})});
  const b=await connectFeedbackSessionBridge({window,namespace:'tools',owner:extension,handler:handler(async()=>{extensionCalls++;return true;})});
  t.after(()=>{a.dispose();b.dispose();leaseA.dispose();leaseB.dispose();});
  assert.deepEqual(await b.currentOwner(),page);assert.equal((await b.request(request('cross-world'))).state,'accepted');
  assert.equal(await b.acknowledge('cross-world'),true);assert.equal((await b.request(request('cross-world'))).state,'accepted');
  assert.equal(pageCalls,1);assert.equal(extensionCalls,0);leaseA.dispose();
  assert.equal((await b.request(request('second'))).state,'accepted');
  assert.throws(()=>installFeedbackSessionBridge({window,namespace:'isolated:subject'}));
});

test('bridge missing installation rejects after finite wait instead of creating another coordinator',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});const window=fakeWindow();
  const connected=connectFeedbackSessionBridge({window,namespace:'tools',owner:page,handler:handler(async()=>true)});
  const rejected=assert.rejects(connected,/unavailable/);t.mock.timers.tick(5000);await rejected;
});

test('last installation lease release and BFCache preserve same Document owner, pending result and generation',async t=>{
  const window=fakeWindow();let finish,calls=0;
  const lease=installFeedbackSessionBridge({window,namespace:'tools'});
  const original=await connectFeedbackSessionBridge({window,namespace:'tools',owner:page,handler:handler(()=>{calls++;return new Promise(resolve=>{finish=resolve;});})});
  const result=original.request(request('survives-reinstall'));
  for(let i=0;i<20&&!finish;i++)await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls,1);lease.dispose();window.emit('pagehide',{persisted:true});
  const replacement=installFeedbackSessionBridge({window,namespace:'tools'});
  assert.deepEqual(replacement.scope,lease.scope);
  const proxy=await connectFeedbackSessionBridge({window,namespace:'tools',owner:extension,handler:handler(async()=>{throw Error('second owner forbidden');})});
  t.after(()=>{original.dispose();proxy.dispose();replacement.dispose();window.emit('pagehide',{persisted:false});});
  assert.deepEqual(await proxy.currentOwner(),page);finish(true);assert.equal((await result).state,'accepted');
  assert.equal((await proxy.outcome('survives-reinstall')).state,'accepted');assert.equal(calls,1);
});

test('explicit idle owner retirement allows a new owner while preserving generation, tombstones and proxies', async t => {
  const window = fakeWindow(), lease = installFeedbackSessionBridge({window, namespace: 'tools'});
  const clients = []; let originalCalls = 0, nextCalls = 0, proxyCalls = 0;
  t.after(() => {for (const client of clients) client.dispose(); lease.dispose(); window.emit('pagehide', {persisted: false});});
  const original = await connectFeedbackSessionBridge({window, namespace: 'tools', owner: page, handler: handler(async () => {originalCalls++; return true;})}); clients.push(original);
  const proxy = await connectFeedbackSessionBridge({window, namespace: 'tools', owner: extension, handler: handler(async () => {proxyCalls++; return true;})}); clients.push(proxy);
  const accepted = await proxy.request(request('before-retirement'));
  assert.equal(accepted.state, 'accepted'); assert.equal(await proxy.acknowledge('before-retirement'), true);
  assert.equal(lease.releaseOwner('somebody-else'), false);
  assert.equal(lease.releaseOwner(page.ownerId), true);
  const nextOwner = {ownerId: 'page-remounted', host: 'page'};
  const next = await connectFeedbackSessionBridge({window, namespace: 'tools', owner: nextOwner, handler: handler(async () => {nextCalls++; return true;})}); clients.push(next);
  assert.deepEqual(await proxy.currentOwner(), nextOwner);
  assert.deepEqual(await proxy.outcome('before-retirement'), accepted);
  assert.deepEqual(await next.request(request('before-retirement')), accepted);
  assert.equal((await original.request(request('stale-retired-client'))).state, 'unknown');
  assert.equal((await next.request(request('after-retirement'))).state, 'accepted');
  const reinstall = installFeedbackSessionBridge({window, namespace: 'tools'});
  assert.deepEqual(reinstall.scope, lease.scope); reinstall.dispose();
  assert.equal(originalCalls, 1); assert.equal(nextCalls, 1); assert.equal(proxyCalls, 0);
  lease.dispose(); assert.equal(lease.releaseOwner(nextOwner.ownerId), false);
});

test('explicit retirement refuses pending and unknown work without allowing a replacement handler', async t => {
  const window = fakeWindow(), lease = installFeedbackSessionBridge({window, namespace: 'tools'});
  let finish, replacementCalls = 0;
  const original = await connectFeedbackSessionBridge({window, namespace: 'tools', owner: page, handler: handler(() => new Promise(resolve => {finish = resolve;}))});
  const pending = original.request(request('pending-retirement'));
  for (let count = 0; count < 20 && !finish; count++) await new Promise(resolve => setImmediate(resolve));
  assert.equal(typeof finish, 'function'); assert.equal(lease.releaseOwner(page.ownerId), false);
  const proxy = await connectFeedbackSessionBridge({window, namespace: 'tools', owner: extension, handler: handler(async () => {replacementCalls++; return true;})});
  t.after(() => {original.dispose(); proxy.dispose(); lease.dispose(); window.emit('pagehide', {persisted: false});});
  original.dispose();
  assert.equal((await pending).state, 'unknown');
  // Wait for the server to record disconnect, rather than treating client closure as a result.
  for (let count = 0; count < 3; count++) await new Promise(resolve => setImmediate(resolve));
  assert.equal((await proxy.outcome('pending-retirement')).state, 'unknown');
  assert.equal(lease.releaseOwner(page.ownerId), false);
  assert.equal((await proxy.request(request('new-after-unknown'))).state, 'unknown');
  assert.deepEqual(await proxy.currentOwner(), page); assert.equal(replacementCalls, 0);
  finish(true); // A late owner callback cannot revoke the retained unknown or dispatch elsewhere.
});

test('bridge owner disconnect and handler exception remain unknown without replacement',async t=>{
  const window=fakeWindow();const lease=installFeedbackSessionBridge({window,namespace:'tools'});let ownerCalls=0,otherCalls=0;
  const original=await connectFeedbackSessionBridge({window,namespace:'tools',owner:page,handler:handler(async()=>{ownerCalls++;throw Error('original failed after dispatch');})});
  const proxy=await connectFeedbackSessionBridge({window,namespace:'tools',owner:extension,handler:handler(async()=>{otherCalls++;return true;})});
  t.after(()=>{original.dispose();proxy.dispose();lease.dispose();window.emit('pagehide',{persisted:false});});
  assert.equal((await proxy.request(request('throw-bridge'))).state,'unknown');
  assert.equal((await proxy.outcome('throw-bridge')).state,'unknown');original.dispose();
  for(let i=0;i<3;i++)await new Promise(resolve=>setImmediate(resolve));
  assert.equal((await proxy.request(request('after-disconnect'))).state,'unknown');
  assert.equal(ownerCalls,1);assert.equal(otherCalls,0);assert.deepEqual(await proxy.currentOwner(),page);
});

test('wire rejects non-JSON handles, extra authority fields, bad generations and oversized data',()=>{
  const scope={documentGeneration:'same-document',namespace:'tools'};
  assert.throws(()=>validateFeedbackSessionWire({protocol,type:'call',scope,callId:'c',call:{operation:'current-owner',directory:'/tmp'}}));
  assert.throws(()=>validateFeedbackSessionWire({protocol,type:'connect',namespace:'tools',connectionId:'c',owner:page,execute:'code'}));
  assert.throws(()=>validateFeedbackSessionWire({protocol,type:'disconnect',scope:{...scope,namespace:'arbitrary-page-input'}}));
  const input=retainedRequest('not-json');input.retention.steps=[{kind:'resource',address:'a',effect:'saved',handle:()=>{}}];
  assert.throws(()=>validateFeedbackSessionRequest(input));
  assert.throws(()=>validateFeedbackSessionWire({protocol,type:'reply',scope,callId:'c',value:{requestId:'r',state:'unknown',message:'x'.repeat(9*1024*1024)}}));
});


test('ordinary HTTP crypto without randomUUID connects MAIN and isolated clients and deduplicates show', async t => {
  const originalCrypto = globalThis.crypto;
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  let randomCalls = 0, pageCalls = 0, proxyCalls = 0;
  Object.defineProperty(globalThis, 'crypto', {configurable: true, value: {
    getRandomValues(bytes) {randomCalls++; return originalCrypto.getRandomValues(bytes);},
  }});
  t.after(() => Object.defineProperty(globalThis, 'crypto', descriptor));
  assert.equal(globalThis.crypto.randomUUID, undefined);
  const window = fakeWindow(), connections = [];
  const post = window.postMessage;
  window.postMessage = (message, origin, ports) => {connections.push(message.connectionId); post(message, origin, ports);};
  const lease = installFeedbackSessionBridge({window, namespace: 'tools'});
  const clients = [];
  t.after(() => {for (const client of clients) client.dispose(); lease.dispose(); window.emit('pagehide', {persisted: false});});
  clients.push(await connectFeedbackSessionBridge({window, namespace: 'tools', owner: page, handler: handler(async () => {pageCalls++; return true;})}));
  clients.push(await connectFeedbackSessionBridge({window, namespace: 'tools', owner: extension, handler: handler(async () => {proxyCalls++; return true;})}));
  const proxy = clients[1];
  assert.deepEqual(await proxy.currentOwner(), page);
  assert.equal((await proxy.request(request('http-show'))).state, 'accepted');
  assert.equal((await proxy.request(request('http-show'))).state, 'accepted');
  assert.equal((await proxy.outcome('http-show')).state, 'accepted');
  assert.equal(pageCalls, 1); assert.equal(proxyCalls, 0);
  const generated = [lease.scope.documentGeneration, ...connections];
  assert.equal(new Set(generated).size, 3);
  for (const uuid of generated) assert.match(uuid, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.ok(randomCalls >= 7); // Generation, connections, call IDs and owner invocation all use the fallback.
});
