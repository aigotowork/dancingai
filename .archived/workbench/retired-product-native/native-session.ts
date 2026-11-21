/** Borrow one document generation for the canonical read-only component workspace. */
import {DevtoolsTransportError} from '@dancingai/api/inspection/transport';
import {isRuntimeInfo, RPC_ERROR_CODES, RPC_METHODS, type RuntimeSession} from '@dancingai/inspection-contracts/protocol';
import {createComponentWorkspaceReader} from '@dancingai/inspection-page/inspection-ui/workspace/components';
import type {InspectionPeer} from '../../inspection/AdmittedInvestigation';
import {NativeAdmissionDenied} from '../../service-feedback/native-transport';

export function nativeSessionKey(session: RuntimeSession) {
  return JSON.stringify([session.projectId, session.id, session.connectedAt]);
}

export function nativeAdmissionDenied(error: unknown) {
  return error instanceof NativeAdmissionDenied || error instanceof DevtoolsTransportError &&
    (error.failure.stage === 'authentication' || error.code === RPC_ERROR_CODES.authorizationDenied ||
      error.code === RPC_ERROR_CODES.authenticationFailed);
}

type RuntimePeer = Pick<InspectionPeer, 'listSessions'> & {
  transport: Pick<InspectionPeer['transport'], 'getConnectionSnapshot' | 'request'>;
};

const componentReads = new Set<string>([RPC_METHODS.getPageSnapshot, RPC_METHODS.diveIntoComponent,
  RPC_METHODS.getComponentSummary, RPC_METHODS.getComponentSource, RPC_METHODS.getComponentState]);

export async function openNativeComponentReader(peer: RuntimePeer, session: RuntimeSession, isSelected: () => boolean, revoke: (reason: string) => void) {
  const {transport} = peer, key = nativeSessionKey(session);
  const generation = transport.getConnectionSnapshot().authentication?.generation;
  let admitted = true;
  const current = () => {
    const connection = transport.getConnectionSnapshot();
    return admitted && isSelected() && connection.status === 'connected' && connection.authentication?.generation === generation;
  };
  function reject(reason: string): never {
    if (current()) revoke(reason);
    admitted = false;
    throw new Error(reason);
  }
  function assertCurrent() {
    if (!current()) throw new Error('原文档读取已撤回。');
  }
  async function verifySession() {
    assertCurrent();
    const sessions = await peer.listSessions().catch(error => {
      if (nativeAdmissionDenied(error)) reject('原项目检查准入已撤回。');
      throw error;
    });
    assertCurrent();
    if (sessions.filter(value => value.id === session.id).length !== 1 ||
        !sessions.some(value => nativeSessionKey(value) === key)) reject('原文档已离线或重新连接。请刷新在线文档。');
  }
  await verifySession();
  const info = await transport.request({method: RPC_METHODS.getRuntimeInfo, sessionId: session.id});
  await verifySession();
  if (!isRuntimeInfo(info)) throw new Error('原文档返回了无效的能力信息。');
  const reader = createComponentWorkspaceReader({session, runtimeInfo: info, isCurrent: current, transport: {
    async request(request) {
      if (request.sessionId !== session.id || !componentReads.has(request.method)) throw new Error('请求不属于此文档的组件读取。');
      await verifySession();
      try {
        const result = await transport.request(request);
        await verifySession();
        return result;
      } catch (error) {
        if (nativeAdmissionDenied(error)) reject('原项目检查准入已撤回。');
        throw error;
      }
    },
  }});
  return {reader, info};
}
