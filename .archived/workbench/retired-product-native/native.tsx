/** Workbench entry for independently admitted, read-only online Documents. */
import {useLayoutEffect, useRef, useState} from 'react';
import {type RuntimeSession} from '@dancingai/inspection-contracts/protocol';
import {createServiceInspectionPeer} from '../../service-feedback/native-transport';
import type {InspectionPeer} from '../../inspection/AdmittedInvestigation';
import type {ServiceAdmission} from '../../service-feedback/admission';
import {serviceHref, serviceLocation, type ServiceLocation} from '../../service-feedback/navigation';
import * as UI from '../presentation';
import {NativeObjectInspector} from './native-inspector';
import {nativeAdmissionDenied, nativeSessionKey} from './native-session';
import './native.css';
import {ProductSubmission} from './mutations';

type Connection = {status: 'idle' | 'connecting'} | {status: 'failed' | 'denied'; message: string}
  | {status: 'connected'; peer: InspectionPeer; sessions: readonly RuntimeSession[]; refreshing: boolean; refreshError?: string};

export function ProductNative({admission, location}: {admission: ServiceAdmission; location: ServiceLocation}) {
  return <NativeWorkspace key={JSON.stringify([admission.namespace, admission.generation, location.spaceId])}
    admission={admission} location={location}/>;
}

function NativeWorkspace({admission, location}: {admission: ServiceAdmission; location: ServiceLocation}) {
  const {spaceId, sessionId} = location, native = admission.client.discovery.inspection;
  const local = native?.mode === 'local';
  const [credential, setCredential] = useState('');
  const [submission, setSubmission] = useState('');
  const [connection, setConnection] = useState<Connection>({status: 'idle'});
  const scope = useRef<{release(): void; connect(credential: string): void; refresh(): void}>(undefined);

  useLayoutEffect(() => {
    let owned: InspectionPeer | undefined, unsubscribe: (() => void) | undefined, refreshing = false;
    const current = (peer: InspectionPeer) => scope.current === lease && admission.isCurrent() && owned === peer;
    function release() {
      const peer = owned;
      owned = undefined;
      unsubscribe?.();
      unsubscribe = undefined;
      peer?.transport.dispose();
      refreshing = false;
    }
    function fail(error: unknown, message: string) {
      release();
      setConnection(nativeAdmissionDenied(error)
        ? {status: 'denied', message: error instanceof Error ? error.message : '项目拒绝了检查准入。'}
        : {status: 'failed', message});
    }
    async function connect(secret: string) {
      release();
      setConnection({status: 'connecting'});
      let peer: InspectionPeer | undefined;
      try {
        peer = createServiceInspectionPeer(admission, spaceId, secret);
        owned = peer;
        const attempt = peer;
        await peer.transport.connect();
        if (!current(peer)) return;
        unsubscribe = peer.transport.subscribeConnection(snapshot => {
          if (current(attempt) && snapshot.status !== 'connected') fail(
            undefined, '在线检查已断开。请重新连接。');
        });
        const sessions = await peer.listSessions();
        if (current(peer)) setConnection({status: 'connected', peer, sessions, refreshing: false});
      } catch (error) {
        if (scope.current === lease && admission.isCurrent() && (!peer || current(peer))) {
          fail(error, '无法连接在线检查。请检查服务地址或网络后重试。');
        }
      }
    }
    async function refresh() {
      const peer = owned;
      if (!peer || !current(peer) || refreshing) return;
      refreshing = true;
      setConnection(value => value.status === 'connected' ? {...value, refreshing: true, refreshError: undefined} : value);
      try {
        const sessions = await peer.listSessions();
        if (current(peer)) setConnection({status: 'connected', peer, sessions, refreshing: false});
      } catch (error) {
        if (!current(peer)) return;
        if (nativeAdmissionDenied(error)) fail(error, '原项目检查准入已撤回。');
        else setConnection({status: 'connected', peer, sessions: [], refreshing: false, refreshError: '无法刷新在线文档。请重试。'});
      } finally {
        if (current(peer)) refreshing = false;
      }
    }
    const lease = {release, connect, refresh};
    scope.current = lease;
    admission.signal.addEventListener('abort', release, {once: true});
    if (local && native?.clientPath && admission.isCurrent()) void connect('');
    return () => {
      scope.current = undefined;
      admission.signal.removeEventListener('abort', release);
      release();
    };
  }, [admission, local, native?.clientPath, spaceId]);

  const live = connection.status === 'connected' ? connection : undefined;
  const selected = live?.sessions.filter(value => value.id === sessionId);
  const session = selected?.length === 1 ? selected[0] : undefined;
  const go = (id: string) => {window.location.hash = serviceHref(location, {sessionId: id});};
  const isSelected = () => {
    const route = serviceLocation(window.location.hash);
    return admission.isCurrent() && route.area === 'inspection' && (!route.spaceId || route.spaceId === spaceId) && route.sessionId === sessionId;
  };
  const label = !native?.clientPath ? '未配置' : connection.status === 'connected' ? '已连接'
    : connection.status === 'connecting' ? '正在连接' : connection.status === 'denied' ? '未准入'
    : connection.status === 'failed' ? '连接失败' : '待准入';
  const actions = <form className="native-controls" onSubmit={event => {
    event.preventDefault(); scope.current?.connect(credential);
  }}>
    {!local && native?.clientPath && <label className="form-field">原生项目凭据<input type="password" autoComplete="off"
      value={credential} onChange={event => {
        scope.current?.release(); setConnection({status: 'idle'}); setCredential(event.target.value);
      }}/></label>}
    {native?.clientPath && (live
      ? <>{session && <UI.Button type="button" onClick={() => go('')}>返回在线文档</UI.Button>}<UI.Button type="button" pending={live.refreshing} disabled={live.refreshing} onClick={() => scope.current?.refresh()}>刷新在线文档</UI.Button>
        <UI.Button type="button" onClick={() => {scope.current?.release(); setConnection({status: 'idle'}); setCredential('');}}>断开检查</UI.Button></>
      : <UI.Button type="submit" pending={connection.status === 'connecting'} disabled={connection.status === 'connecting'}>
        {connection.status === 'failed' || connection.status === 'denied' ? '重新连接' : '连接在线检查'}
      </UI.Button>)}
  </form>;

  const documentPanel = <UI.InspectionDocument title={session?.appName ?? '在线文档'} meta={session?.route}>
      {session ? <dl className="padded-facts">
        <UI.Fact label="项目">{session.projectId}</UI.Fact><UI.Fact label="会话">{session.id}</UI.Fact>
        <UI.Fact label="连接代次">{session.connectedAt}</UI.Fact>
      </dl> : !native?.clientPath ? <UI.ProviderBoundary title="服务未提供在线检查" description="" actions={<a href={serviceHref(location, {area: 'connections'})}>查看连接设置</a>}/>
        : !live && !local && <p>使用独立的原生项目凭据连接。</p>}
    </UI.InspectionDocument>;

  return <><UI.InspectionLayout actions={actions} runtime={<>
    <UI.Status label={label} tone={live ? 'success' : 'neutral'}/>
    {live && <label className="native-document-picker">在线文档<select value={session?.id ?? ''} onChange={event => go(event.target.value)}>
      <option value="">选择在线文档</option>
      {live.sessions.map(item => <option key={nativeSessionKey(item)} value={item.id}>{item.appName} · {item.route || '/'}</option>)}
    </select></label>}
    {(connection.status === 'failed' || connection.status === 'denied') && <span role="alert">{connection.message}</span>}
    {live?.refreshError && <span role="alert">{live.refreshError}</span>}
    {live && !live.refreshError && !session && <span role="status">{sessionId ? '原文档不在线。请重新选择。'
      : !live.sessions.length ? '暂无在线文档。请打开已接入的页面，再刷新列表。' : ''}</span>}
  </>} tree={session && live && <NativeObjectInspector key={nativeSessionKey(session)} peer={live.peer} session={session}
    isSelected={isSelected} documentPanel={documentPanel} admission={admission} location={location} onDraft={setSubmission}/>}
    document={session ? null : documentPanel} inspector={null}/>
    {submission && <ProductSubmission admission={admission} location={location} initialConversationId={submission} open
      onOpenChange={open => {if (!open) setSubmission('');}} changed={() => {}}/>}
  </>;
}
