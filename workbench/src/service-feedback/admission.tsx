import {useProductAdmission} from '../product/application/admission-controller';
/** @aiPurpose Own one endpoint admission and withdraw stale views, requests and native credentials together. */
import {createContext, useContext, useEffect, useRef, useState, type ReactNode} from 'react';
import {discoverFeedbackService, openFeedbackClient, ServiceConnectionError, type FeedbackClient} from '@dancingai/api/feedback';
import {parseServiceEndpoint, type ServiceAccess} from '@dancingai/api/service';
import {Button, Field, Input, Select, Notice} from '@dancingai/ui';
import {PlugZap} from 'lucide-react';
import {WorkspaceDialog} from '../experience/WorkspaceDialog';
import {SelfInspectionControl} from '../experience/SelfInspection';
import {readMountedWorkbenchBootstrap} from './connection/bootstrap';
import {isServiceHash, serviceHref, serviceLocation} from './navigation';

export {AdmittedServiceProvider,useService} from './service-context';
import {ServiceContext,type ServiceAdmission} from './service-context';
export type {ServiceAdmission} from './service-context';
const ConnectionContext = createContext<{label:string; pending:boolean; error:string; connected:boolean; open():void} | undefined>(undefined);
/** A presentation entry into the sole boundary-owned admission dialog. */
export function ServiceConnection() {
  const connection = useContext(ConnectionContext);
  if (!connection) return null;
  return <div className="service-connection-summary"><span className="service-connection-identity" title={connection.label}>{connection.label}</span><Button variant="quiet" aria-label={connection.connected ? '连接设置' : '连接服务'} title={connection.label} aria-haspopup="dialog" onClick={connection.open}><PlugZap size={16} aria-hidden="true"/><span>{connection.connected ? '连接设置' : connection.pending ? '连接中…' : '连接服务'}</span></Button></div>;
}
export function ServiceAccessNotice() {
  const connection = useContext(ConnectionContext);
  return connection?.error ? <Notice title="服务访问不可用" tone="warning" role="alert">{connection.error}</Notice> : null;
}

/** @aiPurpose Admit the bootstrap endpoint or an explicit user-selected endpoint. @aiUsage Mount once; secrets stay in memory and bootstrap never grants access. */
export function ServiceBoundary({children}: {children: ReactNode}) {
  const [bootstrap] = useState(() => readMountedWorkbenchBootstrap(document, window.location));
  const {admission,endpoint,mode,token,pending,error,settingsOpen,setSettingsOpen,selectEndpoint,selectMode,setToken,connect,withdraw,discovery,needsToken,priorSessions,restore}=useProductAdmission(bootstrap);
  return <ServiceContext.Provider value={admission}><ConnectionContext.Provider value={{label:discovery ? `${discovery.server.name} ／ ${discovery.actor.displayName ?? discovery.actor.id}` : pending ? '正在确认服务访问…' : '尚未连接服务', pending, error, connected:!!admission, open:()=>setSettingsOpen(true)}}>
      <WorkspaceDialog open={settingsOpen} onOpenChange={setSettingsOpen} title="服务连接" description="完整地址确定服务位置；访问身份由服务独立确认。">
        {discovery && <><p>{discovery.server.name} ／ {discovery.actor.displayName ?? discovery.actor.id}</p><p className="service-origin">{admission?.endpoint} · {discovery.server.id}</p></>}
        {bootstrap.state === 'invalid' && <Notice title="管理页入口无效" tone="warning">{bootstrap.message}</Notice>}
        {bootstrap.state === 'missing' && !endpoint && <p role="status">本页未提供服务入口，请填写完整服务地址。</p>}
        <form className="service-connect-form" onSubmit={event => {event.preventDefault(); void connect();}}>
          <Field label="服务地址">{props => <Input {...props} type="url" required value={endpoint} onChange={event => selectEndpoint(event.target.value)}/>}</Field>
          <Field label="访问方式">{props => <Select {...props} value={mode} onChange={event => selectMode(event.target.value as ServiceAccess['mode'])}><option value="session">宿主会话</option><option value="public">公开访问</option><option value="token">访问令牌</option><option value="native">服务项目凭据</option></Select>}</Field>
          {needsToken && <Field label="服务访问凭据">{props => <Input {...props} type="password" autoComplete="off" value={token} onChange={event => {withdraw('', !!admission); setToken(event.target.value);}}/>}</Field>}
          <Button type="submit" variant="primary" pending={pending}>{pending ? '正在发现…' : '连接'}</Button>
          {admission && <Button type="button" variant="quiet" onClick={() => {withdraw(); setToken('');}}>断开</Button>}
        </form>
        {error && <Notice title="连接未完成" tone="warning">{error}</Notice>}
      {priorSessions.length > 0 && <details><summary>原工作区草稿与回执</summary><p>重新准入后可显式读取本窗口的原输入；原写入不会重发。</p><div className="service-queues">{priorSessions.map(value => <Button key={value.namespace} variant="quiet" onClick={() => restore(value)}>读取第 {value.generation} 次连接的原输入</Button>)}</div></details>}
      <p className="service-read-note">访问凭据仅保留在本窗口。原生检查使用独立项目凭据。</p>
      <SelfInspectionControl/>
      </WorkspaceDialog>
    {children}
  </ConnectionContext.Provider></ServiceContext.Provider>;
}
