/** Connection settings and the preserved original-request index. */
import {useEffect} from 'react';
import {useNotify} from '../presentation/notifications';
import type {ServiceAdmission} from '../../service-feedback/admission';
import {serviceHref,type ServiceLocation} from '../../service-feedback/navigation';
import {useRecoveryController, recoveryFeedbackDestination} from './recovery-controller';
import {requestReturnLocation} from '../../service-feedback/recovery/request-location';
import type {useProductAdmission} from './admission-controller';
import {sourceStatus,type ProjectSource} from './project-source';
import * as UI from '../presentation';
import {PROJECT_ID_FORMAT, PROJECT_ID_MAX_LENGTH} from '@dancingai/api/service';
import {projectControls} from './project-controls';

type Connection = ReturnType<typeof useProductAdmission>;

type WorkbenchLinks = {
  location:ServiceLocation; source:ProjectSource; areas:{history:boolean}; close():void;
};
type SelfInspectionSettings={
  inspectWorkbench:boolean; setInspectWorkbench(value:boolean):void;
  inspectionIssue?:'fallback'|'unavailable'; retryInspection():void;
};
export function ProductSettings({connection,inspectWorkbench,setInspectWorkbench,inspectionIssue,retryInspection,...links}:{connection:Connection}&WorkbenchLinks&SelfInspectionSettings) {
  const admission = connection.admission;
  const discovery = admission?.client.discovery;
  const space = discovery?.spaces.find(item=>item.id===links.location.spaceId);
  return <div className="workbench-settings">
    {discovery && <section aria-label="当前访问">
      <h3>当前访问</h3>
      <dl>
        <UI.Fact label="服务">{discovery.server.name}</UI.Fact>
        <UI.Fact label="身份">{discovery.actor.displayName ?? discovery.actor.id}{discovery.actor.displayName && discovery.actor.displayName !== discovery.actor.id && <small>{discovery.actor.id}</small>}</UI.Fact>
        <UI.Fact label="工作范围">{space?.name ?? '未选中可访问范围'}</UI.Fact>
        {space && <UI.Fact label="反馈权限">{[
          space.capabilities.create && '新建', space.capabilities.reply && '回复', space.capabilities.setStatus && '更新状态',
        ].filter(Boolean).join(' · ') || '只读'}</UI.Fact>}
      </dl>
    </section>}
    {admission && <SettingsLinks admission={admission} {...links}/>}
    <section aria-label="当前页面"><h3>当前页面</h3><label><input type="checkbox" checked={inspectWorkbench} onChange={e=>setInspectWorkbench(e.target.checked)}/> 检查此工作台</label>
      {inspectWorkbench&&inspectionIssue&&<div className="workbench-settings-state"><p role="status">{inspectionIssue==='fallback'?'在线检查连接失败，已切换到浏览器检查。':'此工作台的检查工具未能启动。'}</p><UI.Button onClick={retryInspection}>重试检查工具</UI.Button></div>}
    </section>
    {!connection.managedSession && <section aria-label="服务连接"><h3>服务连接</h3><ConnectionForm connection={connection}/></section>}
  </div>;
}

function SettingsLinks({admission,location,source,areas,close}:WorkbenchLinks&{admission:ServiceAdmission}) {
  const {entries} = useRecoveryController({admission,location});
  const unresolved = entries.filter(item=>item.state==='unknown'||item.state==='partial').length;
  const sourceFailed = source.state === 'error' || source.state === 'denied';
  const hasSource = source.state === 'available' || sourceFailed;
  if (!hasSource && !areas.history && !entries.length) return null;
  return <section aria-label="工作台选项">
    <h3>工作台选项</h3>
    <ul className="workbench-settings-links">
      {hasSource && <li>{sourceFailed ? <><span>{sourceStatus[source.state]}</span><UI.Button onClick={source.refresh}>重新发现</UI.Button></>
        : <a href={serviceHref(location,{area:'files'})} onClick={close}>项目源码 · 只读</a>}</li>}
      {areas.history && <li><a href={serviceHref(location,{area:'history'})} onClick={close}>读取历史记录</a></li>}
      {entries.length>0 && <li><a href={serviceHref(location,{area:'recovery'})} onClick={close}>本窗口操作回执{unresolved>0 ? `（${unresolved} 项待核对）` : ''}</a></li>}
    </ul>
  </section>;
}

const accessLabels = {public:'本地／公开服务',session:'登录会话',token:'访问令牌',native:'原生凭据'} as const;
export function ConnectionForm({connection:c}:{connection:Connection}) {
  return <form id={c.managedBase ? projectControls.connectionForm : undefined} onSubmit={e=>{e.preventDefault();void c.connect();}}>
    {c.managedBase ? <label className="form-field">项目 ID<input id={projectControls.projectId} required pattern={PROJECT_ID_FORMAT} maxLength={PROJECT_ID_MAX_LENGTH} value={c.projectId} onChange={e=>c.selectProject(e.target.value)}/></label> : <><label className="form-field">服务地址<input type="url" autoComplete="url" required value={c.endpoint} onChange={e=>c.selectEndpoint(e.target.value)}/></label>
    <label className="form-field">访问方式<select value={c.mode} onChange={e=>c.selectMode(e.target.value as typeof c.mode)}>
      {Object.entries(accessLabels).map(([mode,label])=><option key={mode} value={mode}>{label}</option>)}
    </select></label></>}
    {c.needsToken && <label className="form-field">{c.managedBase?'项目令牌':'访问凭据'}<input id={c.managedBase ? projectControls.manageToken : undefined} type="password" autoComplete="off" value={c.token} onChange={e=>{if(!c.managedBase)c.withdraw();c.setToken(e.target.value);}}/></label>}
    {c.error && <p role="alert">{c.error}</p>}
    <div className="workbench-settings-actions"><UI.Button id={c.managedBase ? projectControls.connect : undefined} type="submit" disabled={c.pending}>{c.pending?'正在连接…':c.admission?'重新连接':'连接'}</UI.Button>
      {c.admission && <UI.Button onClick={()=>c.withdraw()}>断开</UI.Button>}
      {c.priorSessions.map(item=><UI.Button key={item.namespace} onClick={()=>c.restore(item)}>恢复第{item.generation}次连接的原草稿</UI.Button>)}
    </div>
  </form>;
}

export function ProductRecovery({admission,location}:{admission:ServiceAdmission;location:ServiceLocation}) {
  const c = useRecoveryController({admission,location}), notify = useNotify();
  useEffect(() => {if (c.message) notify(c.message,{tone:'error'});}, [c.message,notify]);
  const item = c.item;
  const original = item ? requestReturnLocation(admission.namespace,item.id) : undefined;
  const returnLocation = item && admission.client.discovery.spaces.some(space => space.id === item.spaceId)
    ? recoveryFeedbackDestination(item, original)
    : undefined;
  return <UI.RecoveryLayout directory={<UI.Panel title="本窗口原请求" meta={String(c.entries.length)}>
    {c.entries.map(e=><UI.HistoryRow key={e.id} id={e.id} title={e.title} state={e.state} selected={item?.id===e.id} onSelect={()=>c.choose(e.id)}/>)}
    {!c.entries.length&&<UI.ProviderBoundary title="尚无保留的原操作" description="实际发送的回复、处理和批次原请求会保留在此；这里仅核对原回执。"/>}
  </UI.Panel>} reader={item?<UI.RecoveryReader title={item.title} id={item.id}
    facts={<><UI.Fact label="原服务">{admission.client.discovery.server.id}</UI.Fact><UI.Fact label="原范围">{item.spaceId}</UI.Fact></>}
    input={<UI.CodeReading title="冻结原输入" value={JSON.stringify(item.input,null,2)}/>}
    result={<UI.CodeReading title="原回执与分步效果" value={JSON.stringify(item.result??{state:'pending'},null,2)}/>}
    actions={<><UI.Button disabled={!!c.busy||item.disabled} onClick={()=>void c.lookup(item.id,item.apply,item.spaceId)}>核对原请求回执</UI.Button>
      {returnLocation && <a href={serviceHref(returnLocation)}>{returnLocation.feedbackId || returnLocation.conversationId ? '返回原反馈' : '打开原范围反馈队列'}</a>}</>}/>
    : <UI.Panel title="原输入与回执"><p>选择原请求。</p></UI.Panel>}/>;
}
