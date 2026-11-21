/** Admit exactly one Runtime generation into the shared public Investigation workspace. */
import {createBrowserId} from '@dancingai/ui/dom';
import {useEffect, useState} from 'react';
import {isRuntimeInfo, RPC_METHODS, type RuntimeSession, type InvokeComponentOperationParams} from '@dancingai/inspection-contracts/protocol';
import type {BrowserDevtoolsTransport} from '@dancingai/api/inspection/transport';
import {createInspectionInvestigation, type InspectionInvestigation} from '@dancingai/inspection-page/inspection-ui/workspace/investigation';
import {InvestigationWorkspace, INVESTIGATION_WORKSPACE_STYLES} from '@dancingai/inspection-page/inspection-ui/workspace/react/experience';
import {InspectionLanguage} from '@dancingai/inspection-page/inspection-ui/workspace/react';
import {INSPECTION_EXPERIENCE_STYLES} from '@dancingai/inspection-page/inspection-ui/presentation/experience';
import {installDocumentStyles} from '@dancingai/inspection-page/inspection-ui/presentation/foundation';
import {Notice} from '@dancingai/ui';
import type {InvestigationRecovery} from './investigation-recovery';
export type InspectionPeer = {transport: BrowserDevtoolsTransport; instanceId: string; listSessions(): Promise<readonly RuntimeSession[]>};
export function AdmittedInvestigation({session, peer, isSelected, recovery}: {session: RuntimeSession; peer: InspectionPeer; recovery: InvestigationRecovery; isSelected(): boolean}) {
  const [investigation, setInvestigation] = useState<InspectionInvestigation>(), [failure, setFailure] = useState(''), [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)'), changed = () => setNarrow(media.matches); changed(); media.addEventListener('change', changed);
    const lease = installDocumentStyles(document, INSPECTION_EXPERIENCE_STYLES + INVESTIGATION_WORKSPACE_STYLES, 'workbench-local-investigation');
    return () => {media.removeEventListener('change', changed); lease.dispose();};
  }, []);
  useEffect(() => {
    let active = true, admitted = true, owned: InspectionInvestigation | undefined, stopActivity: (() => void) | undefined;
    const lifetime = createBrowserId();
    const requests = new Map<string, Readonly<InvokeComponentOperationParams>>();
    function retainUnknown() {
      for (const item of owned?.getSnapshot().activity ?? []) {
        if (item.execution.status !== 'unknown') continue;
        recovery.retain({id: `${peer.instanceId}:${session.id}:${lifetime}:${item.execution.attemptId}`, instanceId: peer.instanceId, projectId: session.projectId, sessionId: session.id, componentId: item.componentId, componentName: item.componentLabel, operationId: item.execution.operationId, attemptId: item.execution.attemptId, observedAt: Date.now(), reason: item.execution.failure.message, request: requests.get(item.execution.attemptId) ?? null});
      }
    }
    const transport = peer.transport;
    const current = () => active && admitted && isSelected() && transport.getConnectionSnapshot().status === 'connected';
    const revoke = (message: string) => {admitted = false; owned?.dispose(); if (active) setFailure(message);};
    async function verify() {
      if (!current()) throw new Error('当前检查准入已撤回');
      const sessions = await peer.listSessions();
      if (!current() || !sessions.some(value => value.id === session.id && value.projectId === session.projectId && value.connectedAt === session.connectedAt)) {revoke('原 Runtime 已离线或身份已替换。'); throw new Error('原 Runtime 已离线或身份已替换');}
    }
    const stop = transport.subscribeConnection(snapshot => {if (owned && snapshot.status !== 'connected') revoke('连接已断开，原操作结果保留，重新连接不会重发。');});
    void (async () => {
      await transport.connect(); await verify();
      const info = await transport.request({method: RPC_METHODS.getRuntimeInfo, sessionId: session.id});
      if (!isRuntimeInfo(info)) throw new Error('当前 Runtime 能力无效');
      if (!current()) return;
      owned = createInspectionInvestigation({session, runtimeInfo: info, isCurrent: current, transport: {async request(request) {
        const execution = owned?.getSnapshot().operationView.operations.execution;
        const originalAttempt = request.method === RPC_METHODS.invokeComponentOperation && execution?.status === 'pending' ? execution.attemptId : undefined;
        await verify();
        if (request.sessionId !== session.id) throw new Error('请求不属于原 Runtime');
        if (request.method === RPC_METHODS.invokeComponentOperation) {
          const fresh = await transport.request({method: RPC_METHODS.getRuntimeInfo, sessionId: session.id});
          if (!isRuntimeInfo(fresh) || JSON.stringify([...fresh.capabilities].sort()) !== JSON.stringify([...info.capabilities].sort())) {revoke('Runtime 能力已变化。'); throw new Error('Runtime 能力已变化');}
          const params = request.params as InvokeComponentOperationParams;
          const pending = owned?.getSnapshot().operationView.operations.execution;
          if (!originalAttempt || pending?.status !== 'pending' || pending.attemptId !== originalAttempt || owned?.getSnapshot().components.selectedComponentId !== params.componentId) throw new Error('原组件或操作已改变，未派发。');
          requests.set(originalAttempt, structuredClone(params));
        }
        if (!current()) throw new Error('当前准入已撤回');
        const result = await transport.request(request);
        await verify();
        return result;
      }}});
      stopActivity = owned.subscribe(retainUnknown);
      setInvestigation(owned);
    })().catch(error => {if (active) setFailure(String(error.message));});
    return () => {active = false; admitted = false; owned?.dispose(); retainUnknown(); stopActivity?.(); stop();};
  }, [session, peer]);
  return <>{failure && <Notice title="原检查无法继续" tone="warning" role="alert">{failure}</Notice>}{investigation ? <InspectionLanguage language="zh-CN"><InvestigationWorkspace investigation={investigation} narrow={narrow} pageTarget={{key: `${peer.instanceId}:${session.id}`, label: session.appName, kind: 'page', location: session.route, identity: [{label: 'Runtime', value: session.id}, {label: 'Instance', value: peer.instanceId}]}}/></InspectionLanguage> : !failure && <p role="status">正在核对原页面与检查能力…</p>}</>;
}
