/** @aiPurpose Borrow authenticated Inspection transport without importing Node implementations in browser clients. */
import {
  AUTHENTICATION_CLOCK_SKEW_MS, RPC_METHODS, isAuthenticatedSessionList,
  isConnectionTicketResult, isRpcResponse, isServerListSessionsResult,
  type RuntimeSession, type SaasBinding,
} from '@dancingai/inspection-contracts/protocol';
import {createBrowserDevtoolsTransport, type BrowserDevtoolsTransport, type DevtoolsWebSocketFactory} from '../inspection/transport/index.js';
import {boundedJsonFetch} from '../http-transport.js';
import type {FeedbackServiceDiscovery} from '../feedback-service/contract.js';
import {createServiceLayout, parseServiceEndpoint} from '../service/endpoint.js';

export type RemoteRuntimeOptions = {
  origin: string; endpoint?: string; discovery?: FeedbackServiceDiscovery; projectId?: string; spaceId?: string; nativeCredential?: string; clientOrigin?: string;
  fetch?: typeof globalThis.fetch; webSocketFactory?: DevtoolsWebSocketFactory;
};

function socketUrl(origin: string, path: string): string {
  if (!path.startsWith('/') || path.startsWith('//')) throw new TypeError('Inspection client path must be local to the selected service');
  const url = new URL(path, origin);
  if (url.origin !== origin || url.search || url.hash || url.username || url.password) throw new TypeError('Invalid Inspection client path');
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.href;
}

function clientBinding(options: RemoteRuntimeOptions): Extract<SaasBinding, {role: 'client'}> & {origin: string} {
  const inspection = options.discovery?.inspection;
  if (options.projectId === undefined && (!inspection || inspection.mode !== 'authenticated')) throw new TypeError('Authenticated Inspection discovery or explicit native project is required');
  if (!options.nativeCredential) throw new TypeError('Native Inspection credential is required separately from the Feedback service token');
  if (!options.clientOrigin) throw new TypeError('An independently approved client Origin is required for authenticated Inspection');
  const url = new URL(options.clientOrigin);
  if (url.origin !== options.clientOrigin && !new RegExp('^chrome-extension://[a-p]{32}$').test(options.clientOrigin)) throw new TypeError('Client Origin must be exact');
  if (options.projectId !== undefined) {
    if (!/^[A-Za-z0-9_-]{1,256}$/.test(options.projectId)) throw new TypeError('Invalid native project');
    return {role: 'client', profile: 'durable-v1', projectId: options.projectId, origin: options.clientOrigin};
  }
  if (!inspection || inspection.mode !== 'authenticated') throw new TypeError('Authenticated discovery required');
  const bindings = inspection.spaceBindings.filter(item => options.spaceId === undefined || item.spaceId === options.spaceId);
  if (bindings.length !== 1 || !options.discovery!.spaces.some(space => space.id === bindings[0]?.spaceId)) throw new TypeError('Select exactly one admitted Feedback space with an Inspection project binding');
  return {role: 'client', profile: inspection.profile, projectId: bindings[0]!.projectId, origin: options.clientOrigin};
}

export function createRemoteRuntime(options: RemoteRuntimeOptions) {
  let disposed = false;
  let transport: BrowserDevtoolsTransport | undefined;
  let binding: ReturnType<typeof clientBinding> | undefined;
  const inspection = options.discovery?.inspection;
  const authenticated = options.projectId !== undefined || inspection?.mode === 'authenticated';
  const layout = options.endpoint ? createServiceLayout(parseServiceEndpoint(options.endpoint)) : undefined;
  const clientPath = options.projectId !== undefined ? layout?.native.clientPath ?? '/client' : inspection?.clientPath;
  const ticketPath = inspection?.mode === 'authenticated' ? inspection.ticketPath : layout?.native.ticketPath ?? '/api/v1/connection-tickets';
  const getTransport = (): BrowserDevtoolsTransport => {
    if (disposed) throw new Error('Remote runtime is disposed');
    if (transport) return transport;
    if (!clientPath) throw new TypeError('This service does not advertise an Inspection client');
    const url = socketUrl(options.origin, clientPath);
    if (authenticated) binding = clientBinding(options);
    const authentication = binding ? {binding, acquireTicket: async ({signal}: {signal: AbortSignal}) => {
      const id = crypto.randomUUID();
      const response = await boundedJsonFetch(options.fetch ?? fetch, 1048576)(new Request(new URL(ticketPath, options.origin), {
        method: 'POST', headers: {'content-type': 'application/json', authorization: 'Bearer ' + options.nativeCredential!, origin: binding!.origin},
        body: JSON.stringify({id, type: 'request', method: RPC_METHODS.issueConnectionTicket, params: binding}),
        redirect: 'error', cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
      }));
      const value: unknown = await response.json();
      if (!response.ok || !isRpcResponse(value) || value.id !== id || !value.ok || !isConnectionTicketResult(value.result, binding!)) throw new Error('Native Inspection ticket request was refused or invalid');
      const delta = value.result.issuedAt - Date.now();
      if (delta > 0 && delta <= AUTHENTICATION_CLOCK_SKEW_MS) await new Promise<void>((resolve, reject) => {
        const abort = () => {clearTimeout(timer); reject(signal.reason);};
        const timer = setTimeout(() => {signal.removeEventListener('abort', abort); resolve();}, delta);
        signal.addEventListener('abort', abort, {once: true});
        if (signal.aborted) abort();
      });
      return value.result;
    }} : undefined;
    const webSocketFactory = options.webSocketFactory;
    transport = createBrowserDevtoolsTransport({url, ...(authentication ? {authentication} : {}), ...(webSocketFactory ? {webSocketFactory} : {})});
    return transport;
  };
  async function listSessions(): Promise<RuntimeSession[]> {
    const peer = getTransport(); await peer.connect();
    if (binding) {
      const authority = peer.getConnectionSnapshot().authentication;
      if (!authority || authority.binding.projectId !== binding.projectId) throw new Error('Authenticated Inspection authority is unavailable');
      const result = await peer.request({method: RPC_METHODS.listAuthenticatedSessions, params: {}});
      if (!isAuthenticatedSessionList(result, {projectId: binding.projectId, binding})) throw new Error('Invalid authenticated Inspection sessions');
      return result.sessions.map(item => item.session);
    }
    const result = await peer.request({method: RPC_METHODS.serverListSessions});
    if (!isServerListSessionsResult(result)) throw new Error('Invalid Inspection sessions');
    return result.sessions;
  }
  async function selected(sessionId: string): Promise<BrowserDevtoolsTransport> {
    if (!sessionId || !(await listSessions()).some(session => session.id === sessionId)) throw new TypeError('Select a currently discovered Inspection session');
    return getTransport();
  }
  return {
    async request(request: Parameters<BrowserDevtoolsTransport['request']>[0]) {
      const peer = request.sessionId ? await selected(request.sessionId) : getTransport();
      await peer.connect(); return peer.request(request);
    },
    get connection() {return transport?.getConnectionSnapshot() ?? {status: 'disconnected', failure: null};},
    connect: async () => {await getTransport().connect();},
    listSessions,
    dispose() {disposed = true; transport?.dispose(); transport = undefined;},
  };
}
