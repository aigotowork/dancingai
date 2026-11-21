import {useEffect, useRef, useState, useSyncExternalStore} from 'react';
import {Button, Field, Input, Select, Notice,Panel,PanelBody,StatusIndicator,RelationLink,Fact} from '@dancingai/ui';
import type {RuntimeSession} from '@dancingai/inspection-contracts/protocol';
import {createAuthenticatedHistoryReader, type AuthenticatedHistoryReader} from '@dancingai/inspection-page/inspection-ui/workspace/authenticated-history';
import {ReviewHistoryWorkspace, ISSUE_WORKSPACE_STYLES} from '@dancingai/inspection-page/inspection-ui/workspace/react';
import {installDocumentStyles} from '@dancingai/inspection-page/inspection-ui/presentation/foundation';
import {INSPECTION_EXPERIENCE_STYLES} from '@dancingai/inspection-page/inspection-ui/presentation/experience';
import {AdmittedInvestigation, type InspectionPeer} from '../inspection/AdmittedInvestigation';
import {createInvestigationRecovery, type InvestigationRecovery} from '../inspection/investigation-recovery';
import {InvestigationRecoveryNotice} from '../inspection/InvestigationRecoveryNotice';
import {createServiceInspectionPeer} from './native-transport';
import {serviceHref, type ServiceLocation} from './navigation';
import {CapabilityBoundary} from '../experience/ProductPage';
import {WorkspaceDialog} from '../experience/WorkspaceDialog';
import type {ServiceAdmission} from './admission';

// Literal unknown attempts stay with the original authority, including after view withdrawal.
const recoveries = new Map<string, InvestigationRecovery>();
/** @aiPurpose Admit the independent native feature under the current HTTP service scope. @aiUsage A Feedback session never supplies the native credential. */
export function NativeInspection({admission, location}: {admission: ServiceAdmission; location: ServiceLocation}) {
  const recoveryKey = JSON.stringify([admission.namespace, location.spaceId]);
  if (!recoveries.has(recoveryKey)) recoveries.set(recoveryKey, createInvestigationRecovery());
  const recovery = recoveries.get(recoveryKey)!;
  const [settingsOpen,setSettingsOpen]=useState(false);
  const [credential, setCredential] = useState(''), [peer, setPeer] = useState<InspectionPeer>(), [error, setError] = useState(''), [pending, setPending] = useState(false);
  const [sessions, setSessions] = useState<readonly RuntimeSession[]>([]), [narrow, setNarrow] = useState(false), sequence = useRef(0), owned = useRef<InspectionPeer | undefined>(undefined);
  const authenticated = admission.client.discovery.inspection?.mode === 'authenticated';
  const native = admission.client.discovery.inspection;
  const lan = native?.mode === 'local';
  const available = !!admission.client.discovery.inspection?.clientPath;
  useEffect(() => {
    const media = matchMedia('(max-width: 767px)'), update = () => setNarrow(media.matches); update(); media.addEventListener('change', update);
    const style = installDocumentStyles(document, INSPECTION_EXPERIENCE_STYLES + ISSUE_WORKSPACE_STYLES, 'workbench-service-history');
    return () => {sequence.current++; owned.current?.transport.dispose(); media.removeEventListener('change', update); style.dispose();};
  }, []);
  async function connect() {
    const current = ++sequence.current; owned.current?.transport.dispose(); owned.current = undefined; setPeer(undefined); setSessions([]); setError(''); setPending(true);
    let next: InspectionPeer | undefined;
    try {
      next = createServiceInspectionPeer(admission, location.spaceId, credential); owned.current = next;
      await next.transport.connect(); const sessions = await next.listSessions();
      if (sequence.current === current) {setPeer(next); setSessions(sessions);} else next.transport.dispose();
    } catch (error) {next?.transport.dispose(); if (sequence.current === current) setError(String(error instanceof Error ? error.message : error));}
    finally {if (sequence.current === current) setPending(false);}
  }
  useEffect(() => {if (lan && !location.history) void connect();}, [admission, location.spaceId, lan, location.history]);
  function changeCredential(value: string) {
    sequence.current++; owned.current?.transport.dispose(); owned.current = undefined;
    setPeer(undefined); setSessions([]); setPending(false); setError(''); setCredential(value);
  }
  const selected = sessions.find(item => item.id === location.sessionId);
  if(location.history&&!authenticated)return <CapabilityBoundary profile="服务工作台 · 当前Native模式" title="原历史资料" description="当前连接没有提供认证Native历史。保存的Context与反馈仍可独立读取；本地工作台的历史来源必须另外明确配置。" links={[{href:serviceHref(location,{area:'contexts'}),label:'阅读保存的现场'}]}/>;
  if(!available)return <CapabilityBoundary profile="服务工作台" title="在线项目未配置" description="当前服务没有Native检查入口。反馈与保存材料继续沿当前HTTP身份独立读取。" links={[{href:serviceHref(location,{area:'contexts'}),label:'保存的现场'},{href:serviceHref(location,{area:'connections'}),label:'连接与权限'}]}/>;
  return <div className="product-native-task"><InvestigationRecoveryNotice recovery={recovery}/>
  <Panel fit="container" title={location.history?'认证历史':'在线检查'} meta={<StatusIndicator label={peer?'已连接':pending?'正在准入':'未连接'} tone={peer?'success':'neutral'}/>} actions={<Button variant="quiet" aria-haspopup="dialog" onClick={()=>setSettingsOpen(true)}>项目连接</Button>}>
    {!location.history&&<CurrentDocumentContext sessions={sessions} selected={selected} onSelect={sessionId=>{window.location.hash=serviceHref(location,{sessionId});}}/>}
    {error&&<div className="product-native-error"><Notice title="检查准入不可用" tone="warning" role="alert">{error}</Notice></div>}
    <div className="product-native-stage">{location.history?peer?<AuthenticatedHistory key={peer.instanceId} peer={peer} narrow={narrow}/>:<PanelBody><Notice title="独立认证后读取历史">在项目连接中选择原凭据；不会由反馈HTTP身份自动准入。</Notice></PanelBody>:selected?<AdmittedInvestigation key={`${selected.id}:${selected.connectedAt}`} session={selected} peer={peer!} recovery={recovery} isSelected={()=>admission.isCurrent()&&new URLSearchParams(window.location.hash.split('?')[1]).get('session')===selected.id&&window.location.hash.startsWith('#/service-inspection')}/>:<PanelBody><Notice title={pending?'正在连接原生项目':location.sessionId?'原页面离线或已替换':sessions.length?'选择一个在线页面':'当前范围没有在线页面'}>{location.sessionId?'不会以其他页面代替原session。':'保存材料和历史仍分别成立。'}</Notice></PanelBody>}</div>
  </Panel>
  <WorkspaceDialog open={settingsOpen} onOpenChange={setSettingsOpen} title="原生项目连接"><form className="product-create-feedback" onSubmit={event=>{event.preventDefault();void connect();}}><p>反馈HTTP身份不替代Native项目准入，连接或凭据变更会撤回旧页面检查。</p><dl><Fact label="模式">{native?.mode}</Fact><Fact label="当前连接">{peer?'已连接':pending?'正在准入':'未连接'}</Fact><Fact label="已读取页面">{sessions.length}</Fact>{peer&&<Fact label="原实例">{peer.instanceId}</Fact>}</dl>{authenticated&&!lan&&<Field label="原生项目凭据">{props=><Input {...props} type="password" autoComplete="off" value={credential} onChange={event=>changeCredential(event.target.value)}/>}</Field>}<Button type="submit" disabled={pending}>{pending?'正在准入…':peer?'刷新原连接':'连接检查'}</Button>{error&&<Notice title="检查准入不可用" tone="warning">{error}</Notice>}<RelationLink href={serviceHref(location,{area:'connections'})} title="核对身份与权限"/></form></WorkspaceDialog>
  </div>;

}
/** RuntimeSession supplies identity and route facts, not a safe embeddable page URL or preview bytes. */
function CurrentDocumentContext({sessions,selected,onSelect}:{sessions:readonly RuntimeSession[];selected?:RuntimeSession;onSelect(sessionId:string):void}){
 return <div className="product-native-toolbar" data-ui-block="native-document-context" role="region" aria-label="当前页面与目标上下文"><Field label="在线页面">{props=><Select {...props} value={selected?.id??''} onChange={event=>onSelect(event.target.value)}><option value="">选择原页面</option>{sessions.map(item=><option key={item.id} value={item.id}>{item.appName} · {item.route||'/'}</option>)}</Select>}</Field>{selected&&<details className="product-native-identity"><summary>原页面身份</summary><dl><Fact label="原页面">{selected.appName}</Fact><Fact label="原路由">{selected.route||'/'}</Fact><Fact label="原session">{selected.id}</Fact><Fact label="原项目">{selected.projectId}</Fact><Fact label="连接代次">{selected.connectedAt}</Fact><Fact label="页面预览">当前会话未提供可读取的页面预览</Fact></dl></details>}</div>;
}
function AuthenticatedHistory({peer, narrow}: {peer: InspectionPeer; narrow: boolean}) {
  const [reader, setReader] = useState<AuthenticatedHistoryReader>();
  useEffect(() => {const reader = createAuthenticatedHistoryReader({transport: peer.transport}); setReader(reader); return () => reader.dispose();}, [peer]);
  return reader ? <HistoryReader reader={reader} narrow={narrow}/> : <p role="status">正在准备历史读取…</p>;
}
function HistoryReader({reader, narrow}: {reader: AuthenticatedHistoryReader; narrow: boolean}) {
  const value = useSyncExternalStore(reader.subscribe, reader.getState);
  useEffect(() => {void reader.commands.refreshReviews();}, [reader]);
  return <div data-dai-surface><ReviewHistoryWorkspace connection={value.connection} history={value.history} commands={reader.commands} narrow={narrow} active/></div>;
}
