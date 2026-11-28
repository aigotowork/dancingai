import {usePageIds} from '../automation.js';
/** The canonical feedback heading owns optional host connection controls. */
import {useLayoutEffect, useRef, useState, useSyncExternalStore} from 'react';
import {Button, Dialog, Input, Select} from '@dancingai/ui';
import {Link2} from 'lucide-react';
import {addressedProject} from '@dancingai/api/service';
import {StudioTool} from '../context-workspace/studio-controls.js';
import {ToolPanelTools} from '../v2/layouts/two-panel-layout.js';
import {projectAccessMessages, type FeedbackConnectionState} from './local/contracts.js';

export interface FeedbackConnectionSnapshot {
  readonly connection: FeedbackConnectionState;
  readonly message: string;
  readonly serviceAttention: string;
  readonly connectionRequest?: number;
  readonly enhancements: readonly {id: string; label: string; busy: boolean; active: boolean}[];
}
export interface FeedbackConnectionControls {
  getSnapshot(): FeedbackConnectionSnapshot;
  subscribe(listener: () => void): () => void;
  connect(endpoint: string, token?: string, remember?: boolean): Promise<void>;
  check(endpoint: string, token?: string): Promise<string>;
  selectSpace(id: string): Promise<void>;
  disconnect(): Promise<void>;
  enhance(id: string): void;
}

export function FeedbackConnection({controls, active}: {controls: FeedbackConnectionControls; active: boolean}) {
  const ids = usePageIds();
  const state = useSyncExternalStore(controls.subscribe, controls.getSnapshot), connection = state.connection;
  const message = state.serviceAttention || state.message || connection.message;
  const [open, setOpen] = useState(false), [endpoint, setEndpoint] = useState(connection.endpoint), [error, setError] = useState('');
  const [token, setToken] = useState('');
  const [checking, setChecking] = useState(false), [report, setReport] = useState('');
  const [guided, setGuided] = useState(false);
  const offered = useRef(new Set<string>());
  const handled = useRef(0);
  const checkId = useRef(0);
  function resetCheck() {checkId.current++; setReport(''); setChecking(false); setError('');}
  async function check() {
    const id = ++checkId.current; setChecking(true); setReport(''); setError('');
    try {const result = await controls.check(endpoint, token || undefined); if (id === checkId.current) setReport(result);}
    catch {if (id === checkId.current) setError('无法检查，请核对完整项目地址。');}
    finally {if (id === checkId.current) setChecking(false);}
  }
  let project = false; try {project = !!addressedProject(endpoint);} catch { /* incomplete address */ }
  const trigger = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {if (!open) {setEndpoint(connection.endpoint); resetCheck(); setToken('');}}, [connection.endpoint, open]);
  useLayoutEffect(() => {
    if (!active) return;
    const request = state.connectionRequest ?? 0;
    const firstEntry = connection.rememberEndpoint === connection.endpoint &&
      (connection.projectAccess === 'missing-token' || connection.projectAccess === 'invalid-token') &&
      !offered.current.has(connection.endpoint);
    if (request > handled.current || firstEntry) {
      handled.current = request;
      offered.current.add(connection.endpoint);
      setGuided(true); setOpen(true);
    }
  }, [active, connection.endpoint, connection.projectAccess, connection.rememberEndpoint, state.connectionRequest]);
  async function run(action: () => Promise<void>) {try {setError(''); await action();} catch (error) {setError(error instanceof Error ? error.message : String(error));}}
  return <>
    <style>{connectionStyles}</style>
    <ToolPanelTools><StudioTool {...ids('feedback-connection-open')} ref={trigger} label="反馈连接" title={message || (connection.status === 'connected' ? '反馈服务已连接' : '连接反馈服务')}
      aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? ids("feedback-connection-dialog").id : undefined} data-attention={!!(message || connection.projectAccess)} onClick={() => {offered.current.add(connection.endpoint);setGuided(false);setOpen(true);}}><Link2/></StudioTool></ToolPanelTools>
    {open && <span onKeyDown={event => {if (event.key === 'Escape') event.stopPropagation();}}><Dialog {...ids('feedback-connection-dialog')} open title="反馈连接" returnFocus={trigger.current} onOpenChange={setOpen}>
      <div {...ids("feedback-connection-form", "page-feedback-connection")} className="dv-feedback-connection">
        <label>服务地址<Input {...ids("feedback-connection-endpoint", "page-feedback-endpoint")} aria-label="反馈服务地址" value={endpoint} onChange={event => {resetCheck(); setToken(''); setEndpoint(event.target.value);}} disabled={connection.busy || connection.locked}/></label>
        {project && <label>项目令牌<Input {...ids("feedback-connection-project-token", "page-feedback-project-token")} type="password" autoComplete="off" value={token} onChange={event => {resetCheck();setToken(event.target.value);}} disabled={connection.busy}/></label>}
        {connection.sessionExpires && <p>连接有效期至 {new Date(connection.sessionExpires).toLocaleString()}</p>}
        <div>{project && <Button {...ids('feedback-connection-check')} variant="quiet" disabled={checking || connection.busy} onClick={()=>void check()}>{checking ? '检查中…' : '检查接入'}</Button>}<Button {...ids("feedback-connection-connect", "page-feedback-connect")} disabled={connection.busy} onClick={() => {resetCheck(); void run(async () => {
          const credential = token.trim() || undefined;
          await controls.connect(endpoint, credential, !!credential && endpoint.trim() === connection.rememberEndpoint);
          const admitted = controls.getSnapshot().connection;
          if (admitted.status !== 'connected' || admitted.projectAccess) return;
          setToken('');
          if (guided) setOpen(false);
        });}}>{connection.busy ? '连接中…' : '连接 / 重连'}</Button>{(connection.status === 'connected' || connection.sessionExpires) && <Button {...ids('feedback-connection-disconnect')} variant="quiet" onClick={()=>{resetCheck(); setToken(''); void run(()=>controls.disconnect());}}>断开连接</Button>}</div>
        {!connection.project && connection.spaces.length > 0 && <label>反馈空间<Select {...ids('feedback-connection-space')} aria-label="反馈空间" value={connection.spaceId} disabled={connection.status !== 'connected' || connection.busy || (connection.locked && !!connection.spaceId)} onChange={event => void run(() => controls.selectSpace(event.target.value))}>
          <option value="" disabled>选择空间</option>{connection.spaces.map(space => <option key={space.id} value={space.id}>{space.name}</option>)}</Select></label>}
        {report && <p role="status">{report}</p>}
        {(error || !report && (connection.projectAccess || message)) && <p role="status">{error || (connection.projectAccess ? projectAccessMessages[connection.projectAccess] : message)}</p>}
        {state.enhancements.length > 0 && <div>{state.enhancements.map(action => <Button key={action.id} variant="quiet" aria-pressed={action.active} disabled={action.busy} onClick={() => {setOpen(false); controls.enhance(action.id);}}>{action.label}</Button>)}</div>}
      </div>
    </Dialog></span>}
  </>;
}
const connectionStyles = `
.dv-heading-tools [data-attention=true]{color:var(--hui-warning)}
.dv-feedback-connection{display:flex;flex-direction:column;gap:var(--hui-studio-gap);min-width:0}
.dv-feedback-connection label{display:flex;flex-direction:column;gap:var(--hui-studio-xs)}
.dv-feedback-connection label>input,.dv-feedback-connection label>select{min-width:0;width:100%;box-sizing:border-box}
.dv-feedback-connection p{margin:0;color:var(--hui-muted);font-size:var(--hui-studio-font-xs);overflow-wrap:anywhere}
`;
