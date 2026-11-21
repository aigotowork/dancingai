/** @aiPurpose Bind independent native authority to the selected service endpoint and current HTTP admission. */
import {createCompactId} from '@dancingai/ui/dom';
import {createBrowserDevtoolsTransport, type DevtoolsClientBinding} from '@dancingai/api/inspection/transport';
import {parseServiceEndpoint} from '@dancingai/api/service';
import {AUTHENTICATION_CLOCK_SKEW_MS, RPC_METHODS, isRpcResponse, isConnectionTicketResult, isAuthenticatedSessionList, isServerListSessionsResult} from '@dancingai/inspection-contracts/protocol';
import type {ServiceAdmission} from './admission';
import type {InspectionPeer} from '../inspection/AdmittedInvestigation';

export class NativeAdmissionDenied extends Error {}

/** @aiPurpose Admit the original native feature at its public advertised paths. @aiUsage Supply a separate memory-only native credential; the protocol and transport own tickets and RPC authority. */
export function createServiceInspectionPeer(admission: ServiceAdmission, spaceId: string, nativeCredential: string): InspectionPeer {
  const discovery = admission.client.discovery, inspection = discovery.inspection;
  if (!admission.isCurrent() || !discovery.spaces.some(space => space.id === spaceId)) throw new NativeAdmissionDenied('当前反馈范围未准入。');
  if (!inspection?.clientPath) throw Error('服务没有公布原生检查连接。');
  const endpoint = parseServiceEndpoint(admission.endpoint);
  function nativeUrl(path: string) {
    const url = new URL(path, endpoint.url);
    if (url.origin !== endpoint.origin || url.username || url.password || !url.pathname.startsWith(endpoint.basePath) || url.search || url.hash) throw Error('检查连接不属于所选服务。');
    return url;
  }
  const url = nativeUrl(inspection.clientPath);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  let binding: DevtoolsClientBinding | undefined;
  if (inspection.mode === 'authenticated') {
    const mappings = inspection.spaceBindings.filter(item => item.spaceId === spaceId);
    const selected = mappings.length === 1 ? mappings[0].projectId : undefined;
    if (!selected) throw new NativeAdmissionDenied('当前范围没有唯一的原生项目映射。');
    if (!nativeCredential) throw new NativeAdmissionDenied('请提供独立的原生项目凭据。');
    binding = {role: 'client', profile: inspection.profile, projectId: selected, origin: window.location.origin};
  }
  const signature = (value: typeof discovery) => JSON.stringify([value.endpoint, value.server.id, value.actor.id, value.profile, value.access, value.inspection, value.spaces]);
  const expected = signature(discovery);
  async function verifyDiscovery() {
    if (!admission.isCurrent()) throw Error('原服务准入已撤回。');
    const fresh = await admission.client.discover();
    if (!admission.isCurrent()) throw Error('原服务准入已撤回。');
    if (signature(fresh) !== expected) throw Error('原生检查能力已变化，请重新连接检查。');
  }
  const authentication = binding && inspection.mode === 'authenticated' ? {binding, async acquireTicket({signal}: {signal: AbortSignal}) {
    await verifyDiscovery();
    const id = createCompactId();
    const response = await fetch(nativeUrl(inspection.ticketPath), {method: 'POST', credentials: 'omit', headers: {'content-type':'application/json', ...(nativeCredential ? {authorization: 'Bearer ' + nativeCredential} : {})}, body: JSON.stringify({id, type:'request', method: RPC_METHODS.issueConnectionTicket, params: binding}), redirect:'error', cache:'no-store', signal: AbortSignal.any([signal, admission.signal, AbortSignal.timeout(15000)])});
    const value: unknown = await response.json();
    if (!admission.isCurrent() || !response.ok || !isRpcResponse(value) || value.id !== id || !value.ok || !isConnectionTicketResult(value.result, binding!)) throw Error('原生项目准入被拒绝或票据无效。');
    const delay = value.result.issuedAt - Date.now();
    if (delay > 0 && delay <= AUTHENTICATION_CLOCK_SKEW_MS) await new Promise<void>((resolve, reject) => {
      const abort = () => {clearTimeout(timer); reject(signal.reason);};
      const timer = setTimeout(() => {signal.removeEventListener('abort', abort); resolve();}, delay);
      signal.addEventListener('abort', abort, {once:true}); if (signal.aborted) abort();
    });
    if (!admission.isCurrent()) throw Error('原服务准入已撤回。');
    return value.result;
  }} : undefined;
  const transport = createBrowserDevtoolsTransport({url: url.href, ...(authentication ? {authentication} : {})});
  return {transport, instanceId: discovery.server.id, async listSessions() {
    await verifyDiscovery();
    if (binding) {
      const authority = transport.getConnectionSnapshot().authentication;
      if (!authority || authority.binding.projectId !== binding.projectId) throw new NativeAdmissionDenied('原生准入已撤回。');
      const value = await transport.request({method: RPC_METHODS.listAuthenticatedSessions, params: {}});
      if (!admission.isCurrent() || transport.getConnectionSnapshot().authentication?.generation !== authority.generation || !isAuthenticatedSessionList(value, {projectId: binding.projectId, binding})) throw Error('原生会话响应无效或准入已撤回。');
      return value.sessions.map(item => item.session);
    }
    const value = await transport.request({method: RPC_METHODS.serverListSessions});
    if (!admission.isCurrent() || !isServerListSessionsResult(value)) throw Error('检查会话响应无效或准入已撤回。');
    return value.sessions;
  }};
}
