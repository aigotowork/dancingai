/** Page-owned admission/lifetime adapter over the single public Document coordinator. */
import {createFeedbackSessionCoordinator, type FeedbackSessionClient, type FeedbackSessionReply, type FeedbackSessionRequest} from '../feedback-ui/feedback-session/index.js';
import {installFeedbackSessionBridge, connectFeedbackSessionBridge} from '../feedback-ui/feedback-session/browser.js';
import type {ContextCapture, ContextRetainResult} from '../feedback-ui/context-composer/index.js';
import {createComposerOwner} from './composer-owner.js';
import {createLocalContractClient} from '@dancingai/service-contract';
import {notesContract, notesProcedure} from '../feedback-ui/context-composer/native-contract.js';
import type {ContextJson} from '@dancingai/inspection-contracts/context';
import {withFrameContext} from '../frames/context.js';
import {withFeedbackSource} from '../service-feedback/source-positions.js';
import {pageSessionId} from './identity.js';

// A new Page candidate waits for an old Page's asynchronous handshake cleanup.
// Ownership and request results still belong exclusively to the shared coordinator.
const retirementSlot = Symbol.for('@dancingai/inspection-page/feedback-retirement/1');
function pendingRetirement(document: Document) {return Reflect.get(document, retirementSlot) as Promise<void> | undefined;}
function retainRetirement(document: Document, cleanup: Promise<void>) {
  const previous = pendingRetirement(document);
  const pending = previous ? Promise.all([previous, cleanup]).then(() => {}) : cleanup;
  Reflect.set(document, retirementSlot, pending);
  void pending.then(() => {if (Reflect.get(document, retirementSlot) === pending) Reflect.deleteProperty(document, retirementSlot);});
}

export function createPageFeedbackSession(document: Document, isolated: boolean) {
  const id = () => pageSessionId(document);
  const owner = {ownerId: `page:${id()}`, host: 'page' as const};
  const frame = document.defaultView!.top !== document.defaultView;
  const namespace = isolated ? `isolated:${id()}` : frame ? `isolated:frame:${id()}` : 'tools';
  const local = isolated || frame ? createFeedbackSessionCoordinator({documentGeneration: id(), namespace}) : null;
  const bridge = local ? null : installFeedbackSessionBridge({window: document.defaultView!, namespace});
  const mount = createComposerOwner();
  let connection: Promise<FeedbackSessionClient> | undefined, disposed = false;
  let uncertain: FeedbackSessionReply | undefined;
  const retainedRequests = new WeakMap<ContextCapture, FeedbackSessionRequest>();
  const localRequests = new WeakMap<ContextCapture, FeedbackSessionRequest>();
  const handler = {
    async callNotes(method: string, input: ContextJson): Promise<ContextJson | undefined> {
      const composer = await (notesProcedure(method)?.['~orpc'].meta.effect === 'read' ? mount.ensure() : mount.show());
      if (!composer?.api) return undefined;
      const caller = createLocalContractClient(notesContract, composer.api);
      try {return JSON.parse(JSON.stringify(await caller.invoke(method, input)));}
      catch (error) {if (error && typeof error === 'object' && 'code' in error && error.code === 'UNAVAILABLE') return undefined; throw error;}
    },
    async show() {return !!await mount.show();},
    async addRetainedCapture(capture: ContextCapture, retention: Extract<ContextRetainResult, {state: 'saved'}>) {
      const composer = await mount.show();
      return composer?.addRetainedCapture(capture, retention) ?? false;
    },
    async addLocalCapture(capture: ContextCapture) {
      const composer = await mount.show();
      return composer?.addLocalCapture(capture) ?? false;
    },
  };
  function client() {
    if (disposed) return Promise.reject(new Error('Feedback会话已结束。'));
    // Connecting claims the first owner, so this is reached only through an explicit intent.
    if (!connection) {
      const connect = () => {
        if (disposed) throw new Error('Feedback会话已结束。');
        return local ? Promise.resolve(local.connect(owner, handler)) : connectFeedbackSessionBridge({window: document.defaultView!, namespace, owner, handler});
      };
      const pending = local ? undefined : pendingRetirement(document);
      connection = pending ? pending.then(connect) : connect();
    }
    return connection;
  }
  async function request(input: FeedbackSessionRequest): Promise<FeedbackSessionReply> {
    const observation = input.operation === 'notes' && notesProcedure(input.method)?.['~orpc'].meta.effect === 'read';
    if (uncertain && input.requestId !== uncertain.requestId && !observation) return uncertain;
    let reply: FeedbackSessionReply;
    try {
      const connected = await client();
      // Disposal can precede a MessagePort handshake; never send a new intent afterwards.
      if (disposed) throw new Error('Feedback会话已结束，未继续派发。');
      reply = await connected.request(input);
    }
    catch (error) {reply = {requestId: input.requestId, state: 'unknown', message: error instanceof Error ? error.message : 'Feedback连接结果未确认。'};}
    if (!observation) uncertain = reply.state === 'unknown' ? reply : undefined;
    return reply;
  }
  return {
    mount,
    request,
    async callNotes(method: string, input: ContextJson) {
      const requestId = input && typeof input === 'object' && !Array.isArray(input) && typeof input.requestId === 'string' ? input.requestId : id();
      const frozen = structuredClone(input);
      const reply = await request({requestId, operation: 'notes', method, input: frozen});
      if (reply.state !== 'accepted') throw Object.assign(new Error(reply.message), {code: reply.state === 'unknown' ? 'OUTCOME_UNKNOWN' : 'REJECTED', requestId: reply.requestId});
      if (reply.value === undefined) throw Object.assign(new Error('Original Notes result was acknowledged; use a new read or inspect the original request.'), {code: 'RESULT_RELEASED', requestId});
      return reply.value;
    },
    show: () => request({requestId: id(), operation: 'show'}),
    addRetained(capture: ContextCapture, retention: Extract<ContextRetainResult, {state: 'saved'}>) {
      let input = retainedRequests.get(capture);
      if (!input) {input = {requestId: id(), operation: 'add-retained', capture: structuredClone(withFrameContext(document, capture)), retention: structuredClone(retention)}; retainedRequests.set(capture, input);}
      return request(input);
    },
    async addLocal(capture: ContextCapture): Promise<boolean> {
      let input = localRequests.get(capture);
      if (!input) {input = {requestId: id(), operation: 'add-local', capture: structuredClone(withFeedbackSource(document, withFrameContext(document, capture)))}; localRequests.set(capture, input);}
      const reply = await request(input);
      if (reply.state === 'unknown') throw new Error(`${reply.message} 请核对原添加结果。`);
      if (reply.state === 'rejected') throw new Error(reply.message);
      await (await client()).acknowledge(reply.requestId);
      return true;
    },
    async outcome(requestId: string): Promise<FeedbackSessionReply> {
      try {
        const reply = await (await client()).outcome(requestId);
        if (uncertain?.requestId === requestId && reply.state !== 'unknown') uncertain = undefined;
        return reply;
      } catch (error) {return {requestId, state: 'unknown', message: error instanceof Error ? error.message : '原结果仍无法核对。'};}
    },
    async acknowledge(requestId: string) {return (await client()).acknowledge(requestId);},
    dispose() {
      if (disposed) return; disposed = true; mount.dispose();
      // Lease disposal alone intentionally preserves the Document owner/ledger.
      // Only an explicit, safe retirement permits a fresh Page owner to connect.
      bridge?.releaseOwner(owner.ownerId);
      if (connection) {
        const cleanup = connection.then(value => {
          try {bridge?.releaseOwner(owner.ownerId);} finally {value.dispose();}
        }).finally(() => bridge?.dispose()).catch(() => {});
        if (bridge) retainRetirement(document, cleanup);
      } else bridge?.dispose();
      local?.dispose();
    },
  };
}
export type PageFeedbackSession = ReturnType<typeof createPageFeedbackSession>;
