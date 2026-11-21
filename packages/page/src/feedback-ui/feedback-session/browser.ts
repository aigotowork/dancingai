import {dispatchFeedbackRequest} from './dispatch.js';
import {notesProcedure} from '../context-composer/native-contract.js';
import type {ContextJson} from '@dancingai/inspection-contracts/context';
import {createCompactId} from '@dancingai/ui/dom';
import {createFeedbackSessionCoordinator} from './coordinator.js';
import {FEEDBACK_SESSION_PROTOCOL as protocol, FEEDBACK_SESSION_INFLIGHT, FEEDBACK_SESSION_IDS, FEEDBACK_SESSION_WAIT_MS, type FeedbackSessionBridgeOptions, type FeedbackSessionBridgeLease, type FeedbackSessionBridgeConnectionOptions, type FeedbackSessionClient, type FeedbackSessionCoordinator, type FeedbackSessionScope, type FeedbackSessionWire, type FeedbackSessionCall, type FeedbackSessionReply, type FeedbackOwner} from './contracts.js';
import {validateFeedbackSessionWire, validateOwner, validateScope} from './validation.js';
export type * from './contracts.js';
const SLOT = '__harnessFeedbackSessionBridgeV1__';
interface Installation {document: Document; scope: FeedbackSessionScope; coordinator: FeedbackSessionCoordinator; leases: number; ports: Set<() => void>; accept(port: MessagePort, owner: FeedbackOwner, connectionId: string): void; remove(): void}
interface BridgeWindow extends Window {[SLOT]?: Map<string, Installation>}
const id = createCompactId;
const sameScope = (a: FeedbackSessionScope, b: FeedbackSessionScope) => a.documentGeneration === b.documentGeneration && a.namespace === b.namespace;
function checkWindow(window: Window, namespace: string) {
  if (window.top !== window || namespace !== 'tools') throw Error('Only the top Document tools session uses the shared bridge; isolated subjects use a local coordinator.');
}
function decode(value: unknown): FeedbackSessionWire | undefined {try {const local = structuredClone(value); validateFeedbackSessionWire(local); return local;} catch {return undefined;}}
/** MAIN-world only. Synchronous Document slot reuse; leases never replace an existing owner. */
export function installFeedbackSessionBridge({window, namespace}: FeedbackSessionBridgeOptions): FeedbackSessionBridgeLease {
  checkWindow(window, namespace);
  const root = window as BridgeWindow;
  const registry = root[SLOT] ??= new Map();
  let installation = registry.get(namespace);
  if (installation && installation.document !== window.document) {installation.remove(); installation = undefined;}
  if (!installation) {
    const scope = {documentGeneration: id(), namespace};
    const coordinator = createFeedbackSessionCoordinator(scope);
    const ports = new Set<() => void>();
    let ended = false;
    const receive = (event: MessageEvent) => {
      if (ended || window.document !== entry.document || event.source !== window || event.ports.length !== 1) return;
      const message = decode(event.data);
      if (!message || message.type !== 'connect' || message.namespace !== namespace) return;
      accept(event.ports[0]!, message.owner, message.connectionId);
    };
    const accept = (port: MessagePort, owner: FeedbackOwner, connectionId: string) => {
      if (ended || window.document !== entry.document) {port.close(); return;}
      validateOwner(owner);
      if (ports.size >= 128) {port.close(); return;}
      const close = servePort(port, scope, coordinator, owner, connectionId, () => ports.delete(close));
      ports.add(close);
    };
    const pagehide = (event: PageTransitionEvent) => {if (!event.persisted) remove();};
    const remove = () => {
      if (ended) return; ended = true;
      window.removeEventListener('message', receive); window.removeEventListener('pagehide', pagehide);
      for (const close of [...ports]) close(); coordinator.dispose();
      if (registry.get(namespace) === entry) registry.delete(namespace);
    };
    const entry: Installation = {document: window.document, scope, coordinator, ports, leases: 0, accept, remove};
    installation = entry; registry.set(namespace, entry);
    window.addEventListener('message', receive); window.addEventListener('pagehide', pagehide);
  }
  const entry = installation; entry.leases++;
  let disposed = false;
  return {scope: {...entry.scope},
    releaseOwner(ownerId) {return !disposed && window.document === entry.document && registry.get(namespace) === entry && entry.coordinator.release(ownerId);},
    dispose() {if (disposed) return; disposed = true; entry.leases--; /* Installation lease is not ownership of the Document ledger. */}};
}

function servePort(port: MessagePort, scope: FeedbackSessionScope, coordinator: FeedbackSessionCoordinator, owner: FeedbackOwner, connectionId: string, onClose: () => void): () => void {
  let closed = false, calls = 0;
  const invocations = new Map<string, {resolve(value: {accepted: boolean; value?: ContextJson}): void; reject(error: Error): void}>();
  const send = (message: FeedbackSessionWire) => {if (!closed) port.postMessage(message);};
  const invoke = (input: import('./contracts.js').FeedbackSessionRequest) => new Promise<{accepted: boolean; value?: ContextJson}>((resolve, reject) => {
    if (closed || invocations.size >= FEEDBACK_SESSION_INFLIGHT) {reject(Error('Feedback owner connection unavailable.')); return;}
    const callId = id(); invocations.set(callId, {resolve, reject});
    try {send({protocol, type: 'invoke', scope, callId, input});} catch (error) {invocations.delete(callId); reject(error);}
  });
  const client = coordinator.connect(owner, {
    show: async () => (await invoke({requestId: id(), operation: 'show'})).accepted,
    callNotes: async (method, input) => {const result = await invoke({requestId: input && typeof input === 'object' && !Array.isArray(input) && typeof input.requestId === 'string' ? input.requestId : id(), operation: 'notes', method, input}); return result.accepted ? result.value : undefined;},
    addLocalCapture: async capture => (await invoke({requestId: id(), operation: 'add-local', capture})).accepted,
    addRetainedCapture: async (capture, retention) => (await invoke({requestId: id(), operation: 'add-retained', capture, retention})).accepted,
  });
  function close() {
    if (closed) return; closed = true;
    client.dispose(); for (const pending of invocations.values()) pending.reject(Error('Feedback owner connection closed; original outcome unknown.'));
    invocations.clear(); port.onmessage = null; port.onmessageerror = null; port.close(); onClose();
  }
  port.onmessage = event => {
    const message = decode(event.data);
    if (!message || !('scope' in message) || !sameScope(message.scope, scope)) return;
    if (message.type === 'disconnect') {close(); return;}
    if (message.type === 'result') {const pending = invocations.get(message.callId); if (pending) {invocations.delete(message.callId); if (message.error !== undefined) pending.reject(Error(message.error)); else pending.resolve({accepted: message.accepted === true, ...(message.value !== undefined ? {value: message.value} : {})});} return;}
    if (message.type !== 'call') return;
    if (calls >= FEEDBACK_SESSION_INFLIGHT) {
      const requestId = message.call.operation === 'request' ? message.call.input.requestId : 'requestId' in message.call ? message.call.requestId : message.callId;
      send({protocol, type: 'reply', scope, callId: message.callId, value: {requestId, state: 'unknown', message: 'Feedback bridge call budget reached.'}}); return;
    }
    calls++;
    const call = message.call;
    const result = call.operation === 'current-owner' ? client.currentOwner() : call.operation === 'request' ? client.request(call.input) : call.operation === 'outcome' ? client.outcome(call.requestId) : client.acknowledge(call.requestId);
    void result.then(value => send({protocol, type: 'reply', scope, callId: message.callId, value}), () => {
      const requestId = call.operation === 'request' ? call.input.requestId : 'requestId' in call ? call.requestId : message.callId;
      send({protocol, type: 'reply', scope, callId: message.callId, value: {requestId, state: 'unknown', message: 'Feedback connection outcome unavailable.'}});
    }).finally(() => {calls--;});
  };
  port.onmessageerror = close; port.start();
  send({protocol, type: 'connected', connectionId, scope});
  return close;
}

/** Call on explicit Feedback intent. Failure never mounts a fallback editor or selects another owner. */
export function connectFeedbackSessionBridge({window, namespace, owner, handler}: FeedbackSessionBridgeConnectionOptions): Promise<FeedbackSessionClient> {
  checkWindow(window, namespace); validateOwner(owner);
  // A same-origin child may install the outer host. Its postMessage source would
  // be the child, so pass the private port to the known Document installation.
  const foreignHost = typeof globalThis.window !== 'undefined' && window !== globalThis.window;
  const Channel = foreignHost ? globalThis.MessageChannel : (window as unknown as {MessageChannel: typeof MessageChannel}).MessageChannel ?? globalThis.MessageChannel;
  const channel = new Channel(), port = channel.port1, connectionId = id();
  let closed = false, scope: FeedbackSessionScope | undefined;
  const pending = new Map<string, {resolve(value: unknown): void; reject(error: Error): void; timer: ReturnType<typeof setTimeout>}>();
  const invokes = new Map<string, {accepted?: boolean; value?: ContextJson; error?: string} | null>();
  return new Promise((resolve, reject) => {
    const handshake = setTimeout(() => {reject(Error('Feedback bridge unavailable; no fallback editor was created.')); close();}, FEEDBACK_SESSION_WAIT_MS);
    function close() {
      if (closed) return;
      if (scope) port.postMessage({protocol, type: 'disconnect', scope});
      closed = true; clearTimeout(handshake); reject(Error('Feedback connection disposed.'));
      for (const item of pending.values()) {clearTimeout(item.timer); item.reject(Error('Feedback connection ended; original outcome may be unknown.'));}
      pending.clear(); invokes.clear(); window.removeEventListener('pagehide', pagehide); port.onmessage = null; port.close(); channel.port2.close();
    }
    const pagehide = (event: PageTransitionEvent) => {if (!event.persisted) close();};
    const call = (input: FeedbackSessionCall): Promise<unknown> => {
      if (closed || !scope) return Promise.reject(Error('Feedback connection unavailable.'));
      if (pending.size >= FEEDBACK_SESSION_INFLIGHT) return Promise.reject(Error('Feedback bridge call budget reached.'));
      return new Promise((done, fail) => {
        const callId = id();
        const timer = setTimeout(() => {
          pending.delete(callId);
          if (input.operation === 'request' || input.operation === 'outcome') done({requestId: input.operation === 'request' ? input.input.requestId : input.requestId, state: 'unknown', message: 'Feedback request timed out; query the original ID.'});
          else fail(Error('Feedback bridge response unavailable.'));
        }, FEEDBACK_SESSION_WAIT_MS);
        pending.set(callId, {resolve: done, reject: fail, timer});
        port.postMessage({protocol, type: 'call', scope, callId, call: input});
      });
    };
    const operation = async (input: FeedbackSessionCall, requestId: string): Promise<FeedbackSessionReply> => {
      try {return await call(input) as FeedbackSessionReply;} catch (error) {return {requestId, state: 'unknown', message: error instanceof Error ? error.message : String(error)};}
    };
    port.onmessage = event => {
      const message = decode(event.data);
      if (!message) return;
      if (message.type === 'connected' && message.connectionId === connectionId && !scope) {
        validateScope(message.scope); if (message.scope.namespace !== namespace) return;
        scope = message.scope; clearTimeout(handshake);
        resolve({currentOwner: async () => {const result = await call({operation: 'current-owner'}); if (result !== null) validateOwner(result); return result as FeedbackOwner | null;}, request: input => operation({operation: 'request', input}, input.requestId), outcome: requestId => operation({operation: 'outcome', requestId}, requestId), acknowledge: async requestId => (await call({operation: 'acknowledge', requestId})) === true, dispose: close}); return;
      }
      if (!scope || !('scope' in message) || !sameScope(message.scope, scope)) return;
      if (message.type === 'reply') {const item = pending.get(message.callId); if (item) {clearTimeout(item.timer); pending.delete(message.callId); item.resolve(message.value);} return;}
      if (message.type !== 'invoke') return;
      if (invokes.has(message.callId)) {const original = invokes.get(message.callId); if (original) port.postMessage({protocol, type: 'result', scope, callId: message.callId, ...original}); return;}
      if (invokes.size >= FEEDBACK_SESSION_IDS || [...invokes.values()].filter(value => value === null).length >= FEEDBACK_SESSION_INFLIGHT) return;
      invokes.set(message.callId, null);
      const observation = message.input.operation === 'notes' && notesProcedure(message.input.method)?.['~orpc'].meta.effect === 'read';
      void dispatchFeedbackRequest(handler, message.input).then(result => { invokes.set(message.callId, result);
        if (!closed) port.postMessage({protocol, type: 'result', scope, callId: message.callId, ...result});
        if (message.input.operation === 'notes') {
          if (observation) invokes.delete(message.callId);
          else invokes.set(message.callId, {error: 'Result delivered; query the original request ID rather than invoking its call ID again.'});
        }
      }, error => {
        const result = {error: error instanceof Error ? error.message.slice(0, 4096) : 'Feedback handler outcome unknown.'}; invokes.set(message.callId, result);
        if (!closed) port.postMessage({protocol, type: 'result', scope, callId: message.callId, ...result});
        if (observation) invokes.delete(message.callId);
      });
    };
    port.onmessageerror = close; window.addEventListener('pagehide', pagehide); port.start();
    if (foreignHost) {
      const installation = (window as BridgeWindow)[SLOT]?.get(namespace);
      if (!installation || installation.document !== window.document) {reject(Error('Original outer Feedback installation unavailable.')); close(); return;}
      installation.accept(channel.port2, structuredClone(owner), connectionId);
    } else window.postMessage({protocol, type: 'connect', namespace, connectionId, owner}, '*', [channel.port2]);
  });
}
